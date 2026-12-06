# AsWeChat

Self-hosted WhatsApp AI assistant — QR device linking, live chat sync, Gemini auto-chat,
Sarvam Indian-language voice cloning, bulk messaging, and scheduling in one dashboard.

## Features

- **QR device linking** via Baileys (no Chromium), session persisted and auto-reconnecting
- **Live sync** of contacts and messages into SQLite, pushed to the UI over Socket.IO
- **Dashboard + Chats** — watched contacts, conversation view, manual send, quick replies
- **Contacts** — full directory, search, paste phone/JID, per-person Chats/Auto-chat/Voice toggles
- **Auto-chat** — up to 5 conversations concurrently, reads recent context, replies in the
  contact's Indian language with emojis, gender-aware respectful terms, and time-of-day awareness
- **Guardrails** — 5s cooldown per person, 100 replies/day, groups skipped, spam/scam silence
- **Red-flag reports** — spam/scam/abuse/threat/harassment detection with a Reports page
- **AI Voice** — Sarvam STT for incoming voice notes, TTS for replies, and **Instant Voice
  Cloning** from a 10–15s sample (Indian accent)
- **Bulk** — up to 50 individual contacts per job, 4–8s randomized gap, live progress
- **Schedule** — one-off, daily, or weekly sends
- **Global search** — `⌘K` / `Ctrl+K` from anywhere
- **Futuristic UI** — Motion, GSAP, Lenis, Three.js/R3F, Lucide, custom logo

## How to run in VS Code

### 1. Prerequisites
- Node.js **22+** and npm **10+**
- **ffmpeg** (required for voice notes)
- Git

### 2. Clone and open
```bash
git clone git@github-aswechat:TREITH2006/ASWECHAT.git
cd ASWECHAT
code .
```
On a new machine, add the deploy key first (see [SSH setup](#ssh-setup-new-machine)) or clone over HTTPS.

### 3. Environment
```bash
cp .env.example .env
```
Edit `.env` and set:
```
GEMINI_API_KEY=your-gemini-key
SARVAM_API_KEY=your-sarvam-key
```
Optional: `GEMINI_MODEL`, `SARVAM_TTS_LANGUAGE`, `AUTOCHAT_DAILY_CAP`,
`AUTOCHAT_MAX_CONCURRENT`, `AUTOCHAT_TYPING_*`, `BULK_*`.

### 4. Install
```bash
npm install
```

### 5. Run (development)
```bash
npm run dev
```
- Server: http://127.0.0.1:3000
- Web: http://127.0.0.1:5173

### 6. Run (production build)
```bash
npm run build
npm start
```
- http://127.0.0.1:3000

### 7. Run with Docker
```bash
docker compose up --build
```
- http://127.0.0.1:3000
- The image includes ffmpeg.

### 8. First login
Open the URL, then scan the QR with WhatsApp → **Linked devices** → **Link a device**.

### 9. Useful commands
```bash
npm run dev:server   # server only
npm run dev:web      # web only
npm run build        # build frontend
npm start            # production server
git push             # push to GitHub (SSH key configured)
```

## Voice cloning

1. Go to **AI Voice**.
2. Upload or record a **10–15 second** sample (WAV, MP3, M4A, or OGG).
3. Hit **Clone voice**, then **Test voice** to preview.
4. Toggle **Voice** on for the people who should receive voice replies.

Sarvam is the only voice provider. TTS and cloning are restricted to Indian language codes
(`hi-IN`, `kn-IN`, `ta-IN`, `te-IN`, `ml-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `pa-IN`, `or-IN`,
`en-IN`), so the accent stays Indian. Longer samples are trimmed to 15s automatically.

## SSH setup (new machine)

```bash
ssh-keygen -t ed25519 -C "aswechat-deploy" -f ~/.ssh/aswechat_deploy -N ""
cat ~/.ssh/aswechat_deploy.pub
```
Add the public key at:
https://github.com/TREITH2006/ASWECHAT/settings/keys
→ **Add deploy key** → check **Allow write access**.

Then add to `~/.ssh/config`:
```
Host github-aswechat
  HostName github.com
  User git
  IdentityFile ~/.ssh/aswechat_deploy
  IdentitiesOnly yes
```

## Notes

- Unofficial WhatsApp automation carries a ban risk. Limits are deliberately conservative.
- Bulk sends only to individual contacts, never groups.
- Auto-chat stops for a contact when either side sends `stop` or `/stop`.
- Keys live in `.env` and are never sent to the browser.
- `.env` and `data/` are gitignored — API keys and the WhatsApp session stay local.
