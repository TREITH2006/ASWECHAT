import { db } from '../db.js'
import { config } from '../config.js'
import { generateReply } from './gemini.js'
import { synthesizeVoice } from './sarvam.js'
import { sendText, sendVoice, canonicalJid, setPresence } from '../whatsapp.js'

const COOLDOWN_SECONDS = 5
const DAILY_CAP = Number(process.env.AUTOCHAT_DAILY_CAP || 100)
const HISTORY_LIMIT = 10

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
    result = await generateReply({
      contactName: contact.name || contact.push_name || chatJid.split('@')[0],
      history,
      rules,
      language: contact.language || 'auto',
      gender: contact.gender || 'unknown',
    })
  } catch (err) {
    console.error('auto-chat generate failed:', err.message)
    if (attempt < 3) {
      setTimeout(() => {
        handleInbound(msg, attempt + 1).catch(() => {})
      }, 5000 * (attempt + 1))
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
