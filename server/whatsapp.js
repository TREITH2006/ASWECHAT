import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  makeCacheableSignalKeyStore,
  jidNormalizedUser,
  downloadMediaMessage,
} from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import pino from 'pino'
import fs from 'node:fs'
import { config } from './config.js'
import { db } from './db.js'
import { transcribeAudio } from './ai/sarvam.js'

const logger = pino({ level: process.env.BAILEYS_LOG || 'silent' })

let sock = null
let starting = false
let reconnectTimer = null

let state = {
  status: 'disconnected', // disconnected | connecting | qr | connected | logged_out
  qr: null,
  me: null,
  lastError: null,
  startedAt: null,
  lastMessageAt: null,
  contactsVersion: null,
}

const listeners = new Set()
const inboundListeners = new Set()

export function onState(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function onInbound(fn) {
  inboundListeners.add(fn)
  return () => inboundListeners.delete(fn)
}

export function getState() {
  return state
}

function emit(patch) {
  state = { ...state, ...patch }
  for (const fn of listeners) {
    try {
      fn(state)
    } catch {
      /* listener errors must not break the socket */
    }
  }
}

const upsertContactStmt = db.prepare(`
  INSERT INTO contacts (id, jid, name, push_name, is_group, updated_at)
  VALUES (@id, @jid, @name, @push_name, @is_group, unixepoch())
  ON CONFLICT(jid) DO UPDATE SET
    name = COALESCE(excluded.name, contacts.name),
    push_name = COALESCE(excluded.push_name, contacts.push_name),
    updated_at = unixepoch()
`)

const insertMessageStmt = db.prepare(`
  INSERT INTO messages (id, chat_jid, sender_jid, from_me, type, text, media_path, timestamp, raw, auto, emotion)
  VALUES (@id, @chat_jid, @sender_jid, @from_me, @type, @text, @media_path, @timestamp, @raw, @auto, @emotion)
  ON CONFLICT(id) DO UPDATE SET
    chat_jid = excluded.chat_jid,
    sender_jid = excluded.sender_jid,
    from_me = excluded.from_me,
    type = excluded.type,
    text = CASE WHEN excluded.text != '' THEN excluded.text ELSE messages.text END,
    media_path = COALESCE(excluded.media_path, messages.media_path),
    timestamp = excluded.timestamp,
    raw = excluded.raw,
    auto = MAX(messages.auto, excluded.auto),
    emotion = COALESCE(messages.emotion, excluded.emotion)
`)

function extractText(msg) {
  const m = msg.message
  if (!m) return ''
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    ''
  )
}

function messageType(msg) {
  const m = msg.message
  if (!m) return 'unknown'
  return Object.keys(m).find((k) => k !== 'messageContextInfo') || 'unknown'
}

export function canonicalJid(msg) {
  const jid = msg?.key?.remoteJid
  if (!jid) return null
  if (jid.endsWith('@lid') && msg.key.remoteJidAlt) return msg.key.remoteJidAlt
  return jid
}

function storeMessage(msg, extra = {}) {
  if (!msg?.message) return
  const rawJid = msg.key?.remoteJid
  if (!rawJid) return
  const chatJid = canonicalJid(msg)
  const senderJid = msg.key.participantAlt || msg.key.participant || chatJid
  const ts = Number(msg.messageTimestamp || Math.floor(Date.now() / 1000))

  // WhatsApp LID addressing: merge anything stored under the LID into the phone JID.
  if (chatJid !== rawJid) {
    try {
      db.prepare('UPDATE messages SET chat_jid = ? WHERE chat_jid = ?').run(chatJid, rawJid)
      db.prepare('DELETE FROM contacts WHERE jid = ?').run(rawJid)
      db.prepare('DELETE FROM auto_state WHERE chat_jid = ?').run(rawJid)
    } catch {
      /* ignore merge errors */
    }
  }

  try {
    insertMessageStmt.run({
      id: msg.key.id,
      chat_jid: chatJid,
      sender_jid: senderJid,
      from_me: msg.key.fromMe ? 1 : 0,
      type: messageType(msg),
      text: extra.text ?? extractText(msg),
      media_path: null,
      timestamp: ts,
      raw: JSON.stringify(msg).slice(0, 20000),
      auto: extra.auto ? 1 : 0,
      emotion: extra.emotion || null,
    })
    upsertContactStmt.run({
      id: jidNormalizedUser(senderJid),
      jid: chatJid,
      name: msg.pushName || null,
      push_name: msg.pushName || null,
      is_group: chatJid.endsWith('@g.us') ? 1 : 0,
    })
  } catch (err) {
    logger.error({ err }, 'failed to store message')
  }
}

function storeContact(c) {
  if (!c?.id) return
  try {
    upsertContactStmt.run({
      id: jidNormalizedUser(c.id),
      jid: c.id,
      name: c.name || c.notify || null,
      push_name: c.notify || null,
      is_group: c.id.endsWith('@g.us') ? 1 : 0,
    })
  } catch {
    /* ignore malformed contact */
  }
}

export async function startWhatsApp() {
  if (starting) return
  starting = true
  try {
    fs.mkdirSync(config.authDir, { recursive: true })
    const { state: authState, saveCreds } = await useMultiFileAuthState(config.authDir)

    let version
    try {
      ;({ version } = await fetchLatestBaileysVersion())
    } catch {
      version = undefined
    }

    emit({ status: 'connecting', lastError: null, startedAt: Date.now() })

    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: {
        creds: authState.creds,
        keys: makeCacheableSignalKeyStore(authState.keys, logger),
      },
      logger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: true,
      generateHighQualityLinkPreview: false,
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update

      if (qr) {
        try {
          const dataUrl = await QRCode.toDataURL(qr, {
            margin: 1,
            width: 360,
            errorCorrectionLevel: 'M',
          })
          emit({ status: 'qr', qr: dataUrl })
        } catch (err) {
          emit({ lastError: err.message })
        }
      }

      if (connection === 'open') {
        emit({ status: 'connected', qr: null, me: sock.user || null, lastError: null })
      }

      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode
        const loggedOut = code === DisconnectReason.loggedOut
        emit({
          status: loggedOut ? 'logged_out' : 'disconnected',
          qr: null,
          me: loggedOut ? null : state.me,
          lastError: lastDisconnect?.error?.message || null,
        })

        if (loggedOut) {
          try {
            fs.rmSync(config.authDir, { recursive: true, force: true })
          } catch {
            /* ignore */
          }
        } else if (!reconnectTimer) {
          const qrRefsEnded = lastDisconnect?.error?.message?.includes('QR refs attempts ended')
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null
            startWhatsApp().catch(() => {})
          }, qrRefsEnded ? 2000 : 3000)
        }
      }
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const msg of messages) {
        let transcript = null
        if (!msg.key.fromMe && msg.message?.audioMessage) {
          try {
            const buffer = await downloadMediaMessage(msg, 'buffer', {})
            const result = await transcribeAudio(buffer)
            transcript = result.transcript
          } catch (err) {
            logger.error({ err }, 'voice transcription failed')
          }
        }

        storeMessage(msg, transcript ? { text: transcript } : {})

        // Owner can stop auto-chat by texting "stop" to the contact.
        if (msg.key.fromMe) {
          const text = extractText(msg).trim().toLowerCase()
          if (text === 'stop' || text === '/stop') {
            try {
              db.prepare('UPDATE contacts SET auto_chat = 0 WHERE jid = ?').run(canonicalJid(msg))
            } catch {
              /* ignore */
            }
          }
        }

        if (!msg.key.fromMe) {
          for (const fn of inboundListeners) {
            try {
              fn(msg)
            } catch {
              /* listener errors must not break the socket */
            }
          }
        }
      }
      emit({ lastMessageAt: Date.now() })
    })

    sock.ev.on('messaging-history.set', ({ contacts, messages }) => {
      for (const c of contacts || []) storeContact(c)
      for (const m of messages || []) storeMessage(m)
      emit({ contactsVersion: Date.now(), lastMessageAt: Date.now() })
    })

    sock.ev.on('contacts.upsert', (contacts) => {
      for (const c of contacts) storeContact(c)
      emit({ contactsVersion: Date.now() })
    })

    sock.ev.on('contacts.update', (contacts) => {
      for (const c of contacts) storeContact(c)
      emit({ contactsVersion: Date.now() })
    })
  } catch (err) {
    emit({ status: 'disconnected', lastError: err.message })
    if (!reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        startWhatsApp().catch(() => {})
      }, 5000)
    }
  } finally {
    starting = false
  }
}

export async function setPresence(jid, state) {
  if (!sock) return
  try {
    await sock.sendPresenceUpdate(state, jid)
  } catch {
    /* presence is best-effort */
  }
}

export async function sendText(jid, text, extra = {}) {
  if (!sock) throw new Error('WhatsApp is not connected')
  const sent = await sock.sendMessage(jid, { text })
  if (sent?.key) {
    storeMessage(
      {
        key: sent.key,
        message: { conversation: text },
        messageTimestamp: sent.messageTimestamp || Math.floor(Date.now() / 1000),
        pushName: state.me?.name || null,
      },
      extra,
    )
    emit({ lastMessageAt: Date.now() })
  }
  return sent
}

export async function sendVoice(jid, buffer, extra = {}) {
  if (!sock) throw new Error('WhatsApp is not connected')
  const sent = await sock.sendMessage(jid, {
    audio: buffer,
    mimetype: 'audio/ogg; codecs=opus',
    ptt: true,
  })
  if (sent?.key) {
    storeMessage(
      {
        key: sent.key,
        message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true } },
        messageTimestamp: sent.messageTimestamp || Math.floor(Date.now() / 1000),
        pushName: state.me?.name || null,
      },
      { text: '🎙 Voice note', ...extra },
    )
    emit({ lastMessageAt: Date.now() })
  }
  return sent
}

export async function checkNumber(phone) {
  if (!sock) return null
  try {
    const [result] = await sock.onWhatsApp(String(phone).replace(/\D/g, ''))
    return result || null
  } catch {
    return null
  }
}

export async function restartWhatsApp() {
  try {
    if (sock) sock.end(undefined)
  } catch {
    /* ignore */
  }
  sock = null
  starting = false
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  await startWhatsApp()
}

export async function logoutWhatsApp() {
  try {
    if (sock) await sock.logout()
  } catch {
    /* ignore */
  }
  try {
    fs.rmSync(config.authDir, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
  emit({ status: 'disconnected', qr: null, me: null })
}

export function getSocket() {
  return sock
}

// Watchdog: if the socket is stuck disconnected, try to bring it back.
setInterval(() => {
  if (state.status === 'disconnected' && !starting && !reconnectTimer) {
    startWhatsApp().catch(() => {})
  }
}, 30000)
