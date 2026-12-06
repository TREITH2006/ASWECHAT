import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(__dirname, '..')

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
  dataDir: path.join(ROOT, 'data'),
  authDir: path.join(ROOT, 'data', 'auth'),
  dbPath: path.join(ROOT, 'data', 'aswechat.db'),
  webDist: path.join(ROOT, 'web', 'dist'),
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  },
  sarvam: {
    apiKey: process.env.SARVAM_API_KEY || '',
    ttsModel: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
    ttsSpeaker: process.env.SARVAM_TTS_SPEAKER || 'priya',
    ttsLanguage: process.env.SARVAM_TTS_LANGUAGE || 'hi-IN',
    sttModel: process.env.SARVAM_STT_MODEL || 'saaras:v3',
    voiceDir: path.join(ROOT, 'data', 'voice'),
    samplePath: path.join(ROOT, 'data', 'voice', 'sample.wav'),
  },
  bulk: {
    maxRecipients: Number(process.env.BULK_MAX_RECIPIENTS || 50),
    minDelayMs: Number(process.env.BULK_MIN_DELAY_MS || 4000),
    maxDelayMs: Number(process.env.BULK_MAX_DELAY_MS || 8000),
  },
  autochat: {
    typingBaseMs: Number(process.env.AUTOCHAT_TYPING_BASE_MS || 1800),
    typingMsPerChar: Number(process.env.AUTOCHAT_TYPING_MS_PER_CHAR || 55),
    typingMaxMs: Number(process.env.AUTOCHAT_TYPING_MAX_MS || 15000),
  },
}
