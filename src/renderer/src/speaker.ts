import { missingVoiceHint, pickVoice, scriptLanguage } from '../../shared/speech'

/**
 * Speaks through the voices Windows already has. Offline, and free.
 *
 * Sentences queue up and play in order, so an answer can start being read
 * while the rest of it is still being written.
 */

/** Told once per language, not once per sentence. */
const warned = new Set<string>()
/** Kept alive while speaking: Chromium can drop an utterance nobody holds. */
let current: SpeechSynthesisUtterance[] = []

/** The voice list arrives late the first time it is asked for. */
function voices(): Promise<SpeechSynthesisVoice[]> {
  const ready = speechSynthesis.getVoices()
  if (ready.length > 0) return Promise.resolve(ready)
  return new Promise((resolve) => {
    const done = (): void => {
      window.clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', done)
      resolve(speechSynthesis.getVoices())
    }
    const timer = window.setTimeout(done, 1500)
    speechSynthesis.addEventListener('voiceschanged', done)
  })
}

/** Goes up whenever speech is cut off, so nothing still being prepared starts. */
let generation = 0
/** Chained, so two sentences asked for together are heard in order. */
let queue: Promise<void> = Promise.resolve()

export function speak(text: string, rate: number, onProblem: (hint: string) => void): void {
  const mine = generation
  queue = queue.then(async () => {
    const available = await voices()
    if (mine !== generation) return

    const language = scriptLanguage(text)
    const voice = pickVoice(available, language)
    if (!voice) {
      // Reading Tamil with an English voice comes out as silence or noise.
      const key = language ?? 'any'
      if (!warned.has(key)) onProblem(missingVoiceHint(language))
      warned.add(key)
      return
    }

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = rate
    const finished = (): void => {
      current = current.filter((one) => one !== utterance)
    }
    utterance.onend = finished
    utterance.onerror = finished
    current.push(utterance)
    speechSynthesis.speak(utterance)
  })
}

export function stopSpeaking(): void {
  generation++
  current = []
  speechSynthesis.cancel()
}
