import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { config } from '../config.js'

const execFileAsync = promisify(execFile)
const BASE = 'https://api.sarvam.ai'

// Sarvam is the only voice provider. Restrict TTS/clone to Indian language codes
// so the accent always stays Indian.
const INDIAN_LANGUAGES = new Set([
  'hi-IN',
  'kn-IN',
  'ta-IN',
  'te-IN',
  'ml-IN',
  'mr-IN',
  'bn-IN',
  'gu-IN',
  'pa-IN',
  'or-IN',
  'en-IN',
])

function apiKey() {
  if (!config.sarvam.apiKey) throw new Error('SARVAM_API_KEY is not set')
  return config.sarvam.apiKey
}

function tmpPath(ext) {
  fs.mkdirSync(config.dataDir, { recursive: true })
  return path.join(config.dataDir, `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`)
}

export async function convertToWav(buffer, { maxSeconds } = {}) {
  const input = tmpPath('in')
  const output = tmpPath('wav')
  fs.writeFileSync(input, buffer)
  try {
    const args = ['-y', '-loglevel', 'error', '-i', input]
    if (maxSeconds) args.push('-t', String(maxSeconds))
    args.push('-ar', '16000', '-ac', '1', output)
    await execFileAsync('ffmpeg', args)
    return fs.readFileSync(output)
  } finally {
    fs.rmSync(input, { force: true })
    fs.rmSync(output, { force: true })
  }
}

export async function convertToOggOpus(wavBuffer) {
  const input = tmpPath('wav')
  const output = tmpPath('ogg')
  fs.writeFileSync(input, wavBuffer)
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      input,
      '-c:a',
      'libopus',
      '-b:a',
      '32k',
      '-ar',
      '48000',
      '-ac',
      '1',
      output,
    ])
    return fs.readFileSync(output)
  } finally {
    fs.rmSync(input, { force: true })
    fs.rmSync(output, { force: true })
  }
}

export async function transcribeAudio(buffer) {
  const wav = await convertToWav(buffer)
  const form = new FormData()
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav')
  form.append('model', config.sarvam.sttModel)
  form.append('language_code', 'unknown')

  const res = await fetch(`${BASE}/speech-to-text`, {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey() },
    body: form,
  })
  const raw = await res.text()
  if (!res.ok) throw new Error(`Sarvam STT ${res.status}: ${raw.slice(0, 200)}`)
  const data = JSON.parse(raw)
  return { transcript: data.transcript || '', language: data.language_code || null }
}

export async function synthesizeVoice(text, { samplePath, language } = {}) {
  const sample = samplePath || config.sarvam.samplePath
  const lang = INDIAN_LANGUAGES.has(language) ? language : config.sarvam.ttsLanguage
  let wav

  if (fs.existsSync(sample)) {
    // Sarvam's clone endpoint accepts at most 15 seconds of reference audio.
    const sampleWav = await convertToWav(fs.readFileSync(sample), { maxSeconds: 15 })
    const form = new FormData()
    form.append('ref_audio', new Blob([sampleWav], { type: 'audio/wav' }), 'sample.wav')
    form.append('text', text)
    form.append('name', 'AsWeChat Voice')
    form.append('target_language_code', lang)

    const res = await fetch(`${BASE}/voices/clone`, {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey() },
      body: form,
    })
    const raw = await res.text()
    if (!res.ok) throw new Error(`Sarvam clone ${res.status}: ${raw.slice(0, 200)}`)
    const data = JSON.parse(raw)
    wav = Buffer.from(data.audio_b64 || '', 'base64')
  } else {
    const res = await fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputs: [text],
        target_language_code: lang,
        speaker: config.sarvam.ttsSpeaker,
        model: config.sarvam.ttsModel,
      }),
    })
    const raw = await res.text()
    if (!res.ok) throw new Error(`Sarvam TTS ${res.status}: ${raw.slice(0, 200)}`)
    const data = JSON.parse(raw)
    wav = Buffer.from(data.audios?.[0] || '', 'base64')
  }

  if (!wav.length) throw new Error('Sarvam returned empty audio')
  return convertToOggOpus(wav)
}

export function voiceSampleExists() {
  return fs.existsSync(config.sarvam.samplePath)
}
