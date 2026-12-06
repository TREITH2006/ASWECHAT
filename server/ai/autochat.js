import crypto from 'node:crypto'
import { db } from '../db.js'
import { config } from '../config.js'
import { generateReply } from './gemini.js'
import { synthesizeVoice } from './sarvam.js'
import { sendText, sendVoice, canonicalJid, setPresence } from '../whatsapp.js'

const COOLDOWN_SECONDS = 5
const DAILY_CAP = Number(process.env.AUTOCHAT_DAILY_CAP || 100)
const HISTORY_LIMIT = 10
const MAX_CONCURRENT = Number(process.env.AUTOCHAT_MAX_CONCURRENT || 5)

let active = 0
const waiters = []
const reportListeners = new Set()

export function onReport(fn) {
  reportListeners.add(fn)
  return () => reportListeners.delete(fn)
}

function withSlot(fn) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      active++
      try {
        resolve(await fn())
      } catch (err) {
        reject(err)
      } finally {
        active--
        const next = waiters.shift()
        if (next) next()
      }
    }
    if (active < MAX_CONCURRENT) run()
    else waiters.push(run)
  })
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function humanTypingDelay(text) {
  const chars = String(text || '').length
  const jitter = 0.85 + Math.random() * 0.3
  const ms = Math.min(
    config.autochat.typingMaxMs,
    (config.autochat.typingBaseMs + chars * config.autochat.typingMsPerChar) * jitter,
  )
  return Math.max(800, Math.round(ms))
}

export async function handleInbound(msg, attempt = 0) {
  const chatJid = canonicalJid(msg)
  if (!chatJid || msg.key.fromMe) return
  if (chatJid.endsWith('@g.us') || chatJid === 'status@broadcast') return

  const inboundText = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '')
    .trim()
    .toLowerCase()
  if (inboundText === 'stop' || inboundText === '/stop') {
    db.prepare('UPDATE contacts SET auto_chat = 0 WHERE jid = ?').run(chatJid)
    return
  }

  const contact = db.prepare('SELECT * FROM contacts WHERE jid = ?').get(chatJid)
  if (!contact?.auto_chat) return

  const state = db.prepare('SELECT * FROM auto_state WHERE chat_jid = ?').get(chatJid)
  if (state?.last_message_id === msg.key.id) return

  const now = Math.floor(Date.now() / 1000)
  if (state?.last_reply_at && now - state.last_reply_at < COOLDOWN_SECONDS) return

  const today = new Date().toISOString().slice(0, 10)
  const repliesToday = state?.day === today ? state.replies_today : 0
  if (repliesToday >= DAILY_CAP) return

  const history = db
    .prepare('SELECT * FROM messages WHERE chat_jid = ? ORDER BY timestamp DESC LIMIT ?')
    .all(chatJid, HISTORY_LIMIT)
    .reverse()

  const rules = db.prepare("SELECT value FROM settings WHERE key = 'ai_rules'").get()?.value || ''

  let result
  try {
    result = await withSlot(() =>
      generateReply({
        contactName: contact.name || contact.push_name || chatJid.split('@')[0],
        history,
        rules,
        language: contact.language || 'auto',
        gender: contact.gender || 'unknown',
      }),
    )
  } catch (err) {
    console.error('auto-chat generate failed:', err.message)
    if (attempt < 3) {
      setTimeout(() => {
        handleInbound(msg, attempt + 1).catch(() => {})
      }, 5000 * (attempt + 1))
    }
    return
  }

  if (result.red_flag) {
    const id = crypto.randomUUID()
    db.prepare(
      'INSERT INTO reports (id, chat_jid, message_id, category, reason, text) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, chatJid, msg.key.id, result.red_flag, result.red_flag_reason, result.reply || '')
    db.prepare(
      `INSERT INTO auto_state (chat_jid, last_message_id, last_reply_at, replies_today, day)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(chat_jid) DO UPDATE SET
         last_message_id = excluded.last_message_id,
         last_reply_at = excluded.last_reply_at`,
    ).run(chatJid, msg.key.id, now, repliesToday, today)
    const report = {
      id,
      chat_jid: chatJid,
      category: result.red_flag,
      reason: result.red_flag_reason,
      text: result.reply || '',
      name: contact.name || contact.push_name || chatJid.split('@')[0],
    }
    for (const fn of reportListeners) {
      try {
        fn(report)
      } catch {
        /* ignore */
      }
    }
    return
  }

  const willReply = result.should_reply && result.reply
  const typingDelay = willReply && !contact.voice_reply ? humanTypingDelay(result.reply) : 0
  const reserveSeconds = willReply ? (contact.voice_reply ? 10 : Math.ceil(typingDelay / 1000)) : 0
  const nextCount = repliesToday + (willReply ? 1 : 0)

  db.prepare(
    `INSERT INTO auto_state (chat_jid, last_message_id, last_reply_at, replies_today, day)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_jid) DO UPDATE SET
       last_message_id = excluded.last_message_id,
       last_reply_at = excluded.last_reply_at,
       replies_today = excluded.replies_today,
       day = excluded.day`,
  ).run(chatJid, msg.key.id, now + reserveSeconds, nextCount, today)

  if (!willReply) return

  if (contact.voice_reply) {
    try {
      const ogg = await synthesizeVoice(result.reply, { language: contact.language || 'auto' })
      await setPresence(chatJid, 'recording')
      await sleep(1200 + Math.random() * 800)
      await sendVoice(chatJid, ogg, { auto: true, emotion: result.emotion })
      await setPresence(chatJid, 'paused')
      return
    } catch (err) {
      console.error('auto-chat voice failed, falling back to text:', err.message)
    }
  }

  try {
    await setPresence(chatJid, 'composing')
    await sleep(typingDelay)
    await sendText(chatJid, result.reply, { auto: true, emotion: result.emotion })
    await setPresence(chatJid, 'paused')
  } catch (err) {
    console.error('auto-chat send failed:', err.message)
  }
}
