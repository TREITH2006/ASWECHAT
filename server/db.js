import Database from 'better-sqlite3'
import fs from 'node:fs'
import { config } from './config.js'

fs.mkdirSync(config.dataDir, { recursive: true })

export const db = new Database(config.dbPath)
db.pragma('journal_mode = WAL')

db.exec(`
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  jid TEXT UNIQUE NOT NULL,
  name TEXT,
  push_name TEXT,
  is_group INTEGER DEFAULT 0,
  auto_chat INTEGER DEFAULT 0,
  voice_reply INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_jid TEXT NOT NULL,
  sender_jid TEXT,
  from_me INTEGER DEFAULT 0,
  type TEXT,
  text TEXT,
  media_path TEXT,
  timestamp INTEGER,
  raw TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_jid, timestamp);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS auto_state (
  chat_jid TEXT PRIMARY KEY,
  last_message_id TEXT,
  last_reply_at INTEGER,
  replies_today INTEGER DEFAULT 0,
  day TEXT
);

CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  jid TEXT NOT NULL,
  text TEXT NOT NULL,
  send_at INTEGER NOT NULL,
  repeat TEXT DEFAULT 'none',
  status TEXT DEFAULT 'pending',
  created_at INTEGER DEFAULT (unixepoch()),
  sent_at INTEGER
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  chat_jid TEXT NOT NULL,
  message_id TEXT,
  category TEXT,
  reason TEXT,
  text TEXT,
  created_at INTEGER DEFAULT (unixepoch())
);
`)

function addColumn(table, column, definition) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  } catch {
    /* column already exists */
  }
}

addColumn('messages', 'auto', 'INTEGER DEFAULT 0')
addColumn('messages', 'emotion', 'TEXT')
addColumn('contacts', 'watched', 'INTEGER DEFAULT 0')
addColumn('contacts', 'language', "TEXT DEFAULT 'auto'")
addColumn('contacts', 'gender', "TEXT DEFAULT 'unknown'")

// One-time cleanup: WhatsApp LID chats were stored under <lid>@lid. Move those
// messages to the phone-number JID so they appear in the right conversation.
function migrateLidChats() {
  try {
    const rows = db.prepare("SELECT id, chat_jid, raw FROM messages WHERE chat_jid LIKE '%@lid'").all()
    if (!rows.length) return
    const update = db.prepare('UPDATE messages SET chat_jid = ? WHERE id = ?')
    const delContact = db.prepare('DELETE FROM contacts WHERE jid = ?')
    const delState = db.prepare('DELETE FROM auto_state WHERE chat_jid = ?')
    for (const row of rows) {
      let key
      try {
        key = JSON.parse(row.raw).key
      } catch {
        continue
      }
      const alt = key?.remoteJidAlt || key?.participantAlt
      if (alt && alt.endsWith('@s.whatsapp.net')) {
        update.run(alt, row.id)
        delContact.run(row.chat_jid)
        delState.run(row.chat_jid)
      }
    }
  } catch {
    /* ignore migration errors */
  }
}

migrateLidChats()

// Contacts with auto-chat or voice enabled should always appear in Chats.
try {
  db.prepare('UPDATE contacts SET watched = 1 WHERE auto_chat = 1 OR voice_reply = 1').run()
} catch {
  /* ignore */
}
