# AsWeChat

Self-hosted WhatsApp AI assistant — QR device linking, live chat sync, Gemini auto-chat,
Sarvam voice cloning, bulk messaging, and scheduling in one dashboard.

## Features

- **QR device linking** via Baileys (no Chromium), session persisted and auto-reconnecting
- **Live sync** of contacts and messages into SQLite, pushed to the UI over Socket.IO
- **Dashboard + Chats** — searchable contacts, conversation view, manual send
- **Add person** — name + number, verified against WhatsApp
- **Auto-chat** — per-person toggle, reads the last 20 messages, replies in the conversation's
  language/tone, detects emotion, and follows your **strict instructions**
- **Guardrails** — 45s cooldown per person, 40 replies/day, groups skipped, spam/scam silence
- **AI Voice** — Sarvam STT for incoming voice notes, TTS for replies, and **Instant Voice
  Cloning** from a 10–30s sample
- **Bulk** — up to 50 individual contacts per job, 4–8s randomized gap, live progress
- **Schedule** — one-off, daily, or weekly sends
- **Global search** — `⌘K` / `Ctrl+K` from anywhere
- **Futuristic UI** — Motion, GSAP, Lenis, Three.js/R3F, Lucide, custom logo

## Run locally

```bash
cp .env.example .env   # fill in GEMINI_API_KEY and SARVAM_API_KEY
npm install
npm run dev            # server on :3000, web on :5173
```

Open http://127.0.0.1:5173 and scan the QR with WhatsApp → Linked devices.

## Run with Docker

```bash
cp .env.example .env
docker compose up --build
```

Open http://127.0.0.1:3000. The image includes ffmpeg for voice-note conversion.

## Voice cloning

1. Go to **AI Voice**.
2. Upload a 10–30 second sample (WAV, MP3, M4A, or OGG).
3. Hit **Test voice** to preview.
4. Toggle **Voice** on for the people who should receive voice replies.

Replies use Sarvam `voices/clone` with your sample; if no sample is set, they fall back to the
preset `bulbul:v3` speaker.

## Notes

- Unofficial WhatsApp automation carries a ban risk. Limits are deliberately conservative.
- Bulk sends only to individual contacts, never groups.
- Keys live in `.env` and are never sent to the browser.
