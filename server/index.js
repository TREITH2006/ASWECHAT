import express from 'express'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { Server as SocketServer } from 'socket.io'
import { config } from './config.js'
import { db } from './db.js'
import {
  startWhatsApp,
  getState,
  onState,
  onInbound,
  logoutWhatsApp,
  restartWhatsApp,
  sendText,
  sendVoice,
  checkNumber,
  canonicalJid,
} from './whatsapp.js'
import { handleInbound, onReport } from './ai/autochat.js'
import { synthesizeVoice, convertToWav, voiceSampleExists } from './ai/sarvam.js'

const app = express()
const server = http.createServer(app)
const io = new SocketServer(server, { cors: { origin: true } })
const bulkJobs = new Map()

app.use(express.json({ limit: '30mb' }))

onInbound((msg) => {
  try {
    const jid = canonicalJid(msg)
    if (jid && !jid.endsWith('@g.us') && jid !== 'status@broadcast') {
      const contact = db.prepare('SELECT * FROM contacts WHERE jid = ?').get(jid)
      if (contact && !contact.watched) {
        const last = db
          .prepare('SELECT text FROM messages WHERE chat_jid = ? ORDER BY timestamp DESC LIMIT 1')
          .get(jid)
        io.emit('message:new', {
          jid,
          name: contact.name || contact.push_name || jid.split('@')[0],
          text: last?.text || '',
        })
      }
    }
  } catch {
    /* notification errors must not block auto-chat */
  }
  handleInbound(msg).catch((err) => console.error('auto-chat:', err))
})

onReport((report) => {
  io.emit('report:new', report)
})

app.get('/api/status', (_req, res) => {
  res.json({
    ...getState(),
    keys: { gemini: !!config.gemini.apiKey, sarvam: !!config.sarvam.apiKey },
  })
})

app.get('/api/stats', (_req, res) => {
  const one = (sql) => db.prepare(sql).get().n
  res.json({
    contacts: one('SELECT COUNT(*) n FROM contacts'),
    messages: one('SELECT COUNT(*) n FROM messages'),
    autoChat: one('SELECT COUNT(*) n FROM contacts WHERE auto_chat = 1'),
    voice: one('SELECT COUNT(*) n FROM contacts WHERE voice_reply = 1'),
  })
})

app.get('/api/contacts', (req, res) => {
  const q = String(req.query.q || '').trim()
  const like = `%${q}%`
  const rows = db
    .prepare(
      `WITH last AS (
         SELECT chat_jid, text AS last_text, timestamp AS last_timestamp,
                ROW_NUMBER() OVER (PARTITION BY chat_jid ORDER BY timestamp DESC) AS rn
         FROM messages
       )
       SELECT c.*, l.last_text, l.last_timestamp
       FROM contacts c
       LEFT JOIN last l ON l.chat_jid = c.jid AND l.rn = 1
       WHERE (? = '' OR c.name LIKE ? OR c.push_name LIKE ? OR c.jid LIKE ?)
       ORDER BY COALESCE(l.last_timestamp, c.updated_at) DESC
       LIMIT 500`,
    )
    .all(q, like, like, like)
  res.json(rows)
})

app.post('/api/contacts', async (req, res) => {
  const name = String(req.body?.name || '').trim() || null
  const raw = String(req.body?.phone || '').trim()
  if (!raw) return res.status(400).json({ error: 'phone is required' })

  let jid
  let exists = null

  if (raw.includes('@')) {
    jid = raw
  } else {
    const digits = raw.replace(/\D/g, '')
    if (!digits) return res.status(400).json({ error: 'phone is required' })
    jid = `${digits}@s.whatsapp.net`
    const found = await checkNumber(digits)
    if (found?.jid) {
      jid = found.jid
      exists = found.exists ?? null
    }
  }

  db.prepare(
    `INSERT INTO contacts (id, jid, name, push_name, is_group, updated_at)
     VALUES (?, ?, ?, ?, 0, unixepoch())
     ON CONFLICT(jid) DO UPDATE SET
       name = COALESCE(excluded.name, contacts.name),
       updated_at = unixepoch()`,
  ).run(jid, jid, name, name)

  res.json({ ok: true, jid, exists })
})

app.patch('/api/contacts/:jid', (req, res) => {
  const sets = []
  const vals = []
  if (req.body?.auto_chat !== undefined) {
    sets.push('auto_chat = ?')
    vals.push(req.body.auto_chat ? 1 : 0)
  }
  if (req.body?.voice_reply !== undefined) {
    sets.push('voice_reply = ?')
    vals.push(req.body.voice_reply ? 1 : 0)
  }
  if (req.body?.watched !== undefined) {
    sets.push('watched = ?')
    vals.push(req.body.watched ? 1 : 0)
  }
  if (req.body?.language !== undefined) {
    sets.push('language = ?')
    vals.push(String(req.body.language))
  }
  if (req.body?.gender !== undefined) {
    sets.push('gender = ?')
    vals.push(String(req.body.gender))
  }
  if (req.body?.auto_chat || req.body?.voice_reply) {
    sets.push('watched = 1')
  }
  if (!sets.length) return res.status(400).json({ error: 'nothing to update' })
  vals.push(req.params.jid)
  db.prepare(`UPDATE contacts SET ${sets.join(', ')}, updated_at = unixepoch() WHERE jid = ?`).run(
    ...vals,
  )
  res.json({ ok: true })
})

app.delete('/api/contacts/:jid', (req, res) => {
  db.prepare('DELETE FROM contacts WHERE jid = ?').run(req.params.jid)
  res.json({ ok: true })
})

app.get('/api/messages/:jid', (req, res) => {
  const rows = db
    .prepare(`SELECT * FROM messages WHERE chat_jid = ? ORDER BY timestamp ASC LIMIT 500`)
    .all(req.params.jid)
  res.json(rows)
})

app.post('/api/send', async (req, res) => {
  const jid = String(req.body?.jid || '')
  const text = String(req.body?.text || '').trim()
  if (!jid || !text) return res.status(400).json({ error: 'jid and text are required' })
  try {
    const sent = await sendText(jid, text)
    res.json({ ok: true, id: sent?.key?.id || null })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

app.post('/api/voice/send', async (req, res) => {
  const jid = String(req.body?.jid || '')
  const text = String(req.body?.text || '').trim()
  if (!jid || !text) return res.status(400).json({ error: 'jid and text are required' })
  try {
    const ogg = await synthesizeVoice(text)
    const sent = await sendVoice(jid, ogg, { auto: false })
    res.json({ ok: true, id: sent?.key?.id || null })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

const DEFAULT_QUICK_REPLIES = [
  'Hi! How are you? 😊',
  'Okay, noted 👍',
  'I will get back to you shortly.',
  'Thanks! 🙏',
]

app.get('/api/quick-replies', (_req, res) => {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'quick_replies'").get()
  let list = DEFAULT_QUICK_REPLIES
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value)
      if (Array.isArray(parsed)) list = parsed
    } catch {
      /* ignore */
    }
  }
  res.json(list)
})

app.put('/api/quick-replies', (req, res) => {
  const list = Array.isArray(req.body?.replies)
    ? req.body.replies.map(String).filter(Boolean).slice(0, 20)
    : []
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('quick_replies', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(JSON.stringify(list))
  res.json({ ok: true, replies: list })
})

app.get('/api/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

app.put('/api/settings', (req, res) => {
  const entries = Object.entries(req.body || {})
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  )
  const tx = db.transaction(() => {
    for (const [k, v] of entries) stmt.run(k, String(v))
  })
  tx()
  res.json({ ok: true })
})

/* ---------------- voice ---------------- */

app.get('/api/voice/status', (_req, res) => {
  res.json({ configured: voiceSampleExists(), samplePath: config.sarvam.samplePath })
})

app.post('/api/voice/sample', async (req, res) => {
  const match = String(req.body?.audio || '').match(/^data:([^;]+);base64,(.+)$/)
  if (!match) return res.status(400).json({ error: 'audio data URL is required' })

  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length > 25 * 1024 * 1024) {
    return res.status(413).json({ error: 'sample too large (max 25MB)' })
  }

  try {
    const wav = await convertToWav(buffer, { maxSeconds: 15 })
    fs.mkdirSync(config.sarvam.voiceDir, { recursive: true })
    fs.writeFileSync(config.sarvam.samplePath, wav)
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('voice_sample_path', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(config.sarvam.samplePath)
    res.json({ ok: true, bytes: wav.length })
  } catch (err) {
    res.status(500).json({ error: `Could not process audio: ${err.message}` })
  }
})

app.delete('/api/voice/sample', (_req, res) => {
  fs.rmSync(config.sarvam.samplePath, { force: true })
  db.prepare("DELETE FROM settings WHERE key = 'voice_sample_path'").run()
  res.json({ ok: true })
})

app.post('/api/voice/test', async (req, res) => {
  const text = String(req.body?.text || 'Hello, this is my cloned voice.').slice(0, 300)
  try {
    const ogg = await synthesizeVoice(text)
    res.json({ audio: `data:audio/ogg;base64,${ogg.toString('base64')}` })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------------- bulk ---------------- */

app.post('/api/bulk', (req, res) => {
  const jids = Array.isArray(req.body?.jids) ? req.body.jids.map(String).filter(Boolean) : []
  const text = String(req.body?.text || '').trim()
  if (!jids.length || !text) return res.status(400).json({ error: 'jids and text are required' })
  if (jids.length > config.bulk.maxRecipients) {
    return res.status(400).json({ error: `Max ${config.bulk.maxRecipients} recipients per job` })
  }

  const id = crypto.randomUUID()
  const job = {
    id,
    total: jids.length,
    sent: 0,
    failed: 0,
    status: 'running',
    startedAt: Date.now(),
    errors: [],
  }
  bulkJobs.set(id, job)

  ;(async () => {
    for (const jid of jids) {
      try {
        await sendText(jid, text)
        job.sent++
      } catch (err) {
        job.failed++
        job.errors.push({ jid, error: err.message })
      }
      io.emit('bulk:progress', job)
      const delay =
        config.bulk.minDelayMs + Math.random() * (config.bulk.maxDelayMs - config.bulk.minDelayMs)
      await new Promise((r) => setTimeout(r, delay))
    }
    job.status = 'done'
    job.finishedAt = Date.now()
    io.emit('bulk:progress', job)
  })().catch((err) => {
    job.status = 'failed'
    job.error = err.message
    io.emit('bulk:progress', job)
  })

  res.json({ ok: true, job })
})

app.get('/api/bulk/:id', (req, res) => {
  const job = bulkJobs.get(req.params.id)
  if (!job) return res.status(404).json({ error: 'not found' })
  res.json(job)
})

/* ---------------- schedules ---------------- */

app.get('/api/schedules', (_req, res) => {
  res.json(db.prepare('SELECT * FROM schedules ORDER BY send_at ASC').all())
})

app.post('/api/schedules', (req, res) => {
  const jid = String(req.body?.jid || '')
  const text = String(req.body?.text || '').trim()
  const sendAt = Number(req.body?.send_at || 0)
  const repeat = ['none', 'daily', 'weekly'].includes(req.body?.repeat) ? req.body.repeat : 'none'
  if (!jid || !text || !sendAt) {
    return res.status(400).json({ error: 'jid, text, and send_at are required' })
  }

  const id = crypto.randomUUID()
  db.prepare(
    'INSERT INTO schedules (id, jid, text, send_at, repeat) VALUES (?, ?, ?, ?, ?)',
  ).run(id, jid, text, sendAt, repeat)
  io.emit('schedules:changed')
  res.json({ ok: true, id })
})

app.delete('/api/schedules/:id', (req, res) => {
  db.prepare('DELETE FROM schedules WHERE id = ?').run(req.params.id)
  io.emit('schedules:changed')
  res.json({ ok: true })
})

/* ---------------- red-flag reports ---------------- */

app.get('/api/reports', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, c.name, c.push_name FROM reports r
       LEFT JOIN contacts c ON c.jid = r.chat_jid
       ORDER BY r.created_at DESC LIMIT 200`,
    )
    .all()
  res.json(rows)
})

app.delete('/api/reports/:id', (req, res) => {
  db.prepare('DELETE FROM reports WHERE id = ?').run(req.params.id)
  io.emit('reports:changed')
  res.json({ ok: true })
})

async function runScheduler() {
  const now = Math.floor(Date.now() / 1000)
  const due = db
    .prepare("SELECT * FROM schedules WHERE status = 'pending' AND send_at <= ?")
    .all(now)
  if (!due.length) return

  for (const s of due) {
    try {
      await sendText(s.jid, s.text)
      db.prepare("UPDATE schedules SET status = 'sent', sent_at = ? WHERE id = ?").run(now, s.id)
      if (s.repeat === 'daily' || s.repeat === 'weekly') {
        const next = s.send_at + (s.repeat === 'daily' ? 86400 : 604800)
        db.prepare(
          'INSERT INTO schedules (id, jid, text, send_at, repeat) VALUES (?, ?, ?, ?, ?)',
        ).run(crypto.randomUUID(), s.jid, s.text, next, s.repeat)
      }
    } catch {
      db.prepare("UPDATE schedules SET status = 'failed' WHERE id = ?").run(s.id)
    }
  }
  io.emit('schedules:changed')
}

setInterval(() => {
  runScheduler().catch((err) => console.error('scheduler:', err))
}, 30000)

app.post('/api/reconnect', async (_req, res) => {
  try {
    await restartWhatsApp()
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

app.post('/api/logout', async (_req, res) => {
  await logoutWhatsApp()
  res.json({ ok: true })
})

// Serve the built frontend when it exists (production / docker).
if (fs.existsSync(config.webDist)) {
  app.use(
    express.static(config.webDist, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store')
        } else {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      },
    }),
  )
  app.get(/.*/, (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return res.status(404).end()
    }
    if (!req.accepts('html')) return res.status(404).end()
    const indexFile = path.join(config.webDist, 'index.html')
    if (!fs.existsSync(indexFile)) {
      return res.status(503).send('UI not built yet. Run `npm run build`.')
    }
    res.sendFile(indexFile, { headers: { 'Cache-Control': 'no-store' } })
  })
}

io.on('connection', (socket) => {
  socket.emit('state', {
    ...getState(),
    keys: { gemini: !!config.gemini.apiKey, sarvam: !!config.sarvam.apiKey },
  })
})

onState((state) => {
  io.emit('state', {
    ...state,
    keys: { gemini: !!config.gemini.apiKey, sarvam: !!config.sarvam.apiKey },
  })
})

server.listen(config.port, config.host, () => {
  console.log(`AsWeChat running at http://${config.host}:${config.port}`)
  startWhatsApp().catch((err) => console.error('WhatsApp start failed:', err))
})
