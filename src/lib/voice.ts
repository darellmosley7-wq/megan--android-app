// ---------------------------------------------------------------------------
// Megan — voice. Device speech synthesis only.
//
// Both styles are original voices from the phone's own speech engine, tuned
// with pitch/speed — never recordings or clones of the real people.
// ---------------------------------------------------------------------------

import type { Bot, VoiceStyle } from './store'
import { VOICE_STYLE_PRESETS } from './store'

function pickVoice(style: VoiceStyle): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  const femaleHints =
    style === 'cardi'
      ? ['zira', 'jenny', 'aria', 'samantha', 'ava', 'emma', 'joanna', 'female', 'woman', 'google us english', 'salli', 'kimberly', 'ivy', 'karen', 'moira', 'fiona', 'victoria', 'allison', 'susan']
      : ['samantha', 'google us english', 'karen', 'moira', 'fiona', 'victoria', 'allison', 'susan', 'zira', 'jenny', 'aria', 'ava', 'emma', 'joanna', 'salli', 'kimberly', 'ivy', 'female', 'woman']
  const maleHints = ['david', 'daniel', 'alex', 'fred', 'male', 'man', 'guy']
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
  const pool = english.length > 0 ? english : voices
  for (const hint of femaleHints) {
    const hit = pool.find((v) => v.name.toLowerCase().includes(hint))
    if (hit) return hit
  }
  return pool.find((v) => !maleHints.some((h) => v.name.toLowerCase().includes(h))) ?? pool[0] ?? null
}

export function speakText(
  text: string,
  bot: Bot,
  onSpeaking: (speaking: boolean) => void,
): void {
  if (!('speechSynthesis' in window) || !bot.voiceEnabled) {
    onSpeaking(false)
    return
  }
  try {
    window.speechSynthesis.cancel()
    const spoken = bot.voiceStyle === 'cardi' ? text.replace(/\s*\n+\s*/g, ' ').slice(0, 500) : text.slice(0, 700)
    const utterance = new SpeechSynthesisUtterance(spoken)
    const voice = pickVoice(bot.voiceStyle)
    if (voice) utterance.voice = voice
    utterance.pitch = bot.voicePitch / 100
    utterance.rate = bot.voiceRate / 100
    utterance.onstart = () => onSpeaking(true)
    utterance.onend = () => onSpeaking(false)
    utterance.onerror = () => onSpeaking(false)
    window.speechSynthesis.speak(utterance)
  } catch {
    onSpeaking(false)
  }
}

export function stopSpeaking() {
  try {
    window.speechSynthesis?.cancel()
  } catch {
    /* ignore */
  }
}

export function playVoiceSample(bot: Bot, onSpeaking: (speaking: boolean) => void) {
  speakText(VOICE_STYLE_PRESETS[bot.voiceStyle].sample(bot.name), bot, onSpeaking)
}

export function voiceInputSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    (('webkitSpeechRecognition' in window) as unknown as boolean)
  )
}

export function startVoiceInput(
  onFinal: (text: string) => void,
  onError: () => void,
): (() => void) | null {
  const w = window as unknown as {
    webkitSpeechRecognition?: new () => {
      lang: string
      interimResults: boolean
      continuous: boolean
      onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
      onerror: (() => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
    }
  }
  if (!w.webkitSpeechRecognition) return null
  try {
    const rec = new w.webkitSpeechRecognition()
    rec.lang = 'en-US'
    rec.interimResults = false
    rec.continuous = false
    rec.onresult = (e) => {
      const last = e.results[e.results.length - 1]
      if (last?.isFinal) onFinal(last[0].transcript)
    }
    rec.onerror = () => onError()
    rec.start()
    return () => {
      try {
        rec.stop()
      } catch {
        /* ignore */
      }
    }
  } catch {
    return null
  }
}
