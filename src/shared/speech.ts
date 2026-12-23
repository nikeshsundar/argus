/**
 * Talking back.
 *
 * Windows ships its own voices, they work offline, and Chromium exposes them
 * through speechSynthesis - so speech costs no quota, no key and no network.
 * What is left to get right is what is worth saying aloud, and when.
 *
 * Kept free of Electron and the DOM so the rules can be tested directly.
 */

/**
 * - auto: answers aloud when the question was asked aloud (the default)
 * - on: always
 * - off: never
 *
 * Auto is the default because it needs no explaining: speak and it speaks
 * back, type and it stays quiet - nobody's laptop starts talking in a meeting
 * because they typed something into it.
 */
export type VoiceMode = 'auto' | 'on' | 'off'

export const DEFAULT_VOICE_MODE: VoiceMode = 'auto'
export const DEFAULT_VOICE_RATE = 1
export const MIN_VOICE_RATE = 0.5
export const MAX_VOICE_RATE = 2

export type VoiceCommand =
  | { kind: 'none' }
  | { kind: 'status' }
  | { kind: 'mode'; mode: VoiceMode }
  | { kind: 'rate'; rate: number }
  | { kind: 'test' }
  | { kind: 'bad'; raw: string }

const RATE_WORDS: Record<string, number> = { slow: 0.8, normal: 1, fast: 1.25 }

/** Reads "/voice", "/voice on", "/voice slow", "/voice 1.2", "/voice test". */
export function parseVoiceCommand(input: string): VoiceCommand {
  const match = /^\/voice(?:[\s=:]+(.*))?$/i.exec(input.trim())
  if (!match) return { kind: 'none' }
  const arg = (match[1] ?? '').trim().toLowerCase()
  if (!arg) return { kind: 'status' }
  if (arg === 'on' || arg === 'off' || arg === 'auto') return { kind: 'mode', mode: arg }
  if (arg === 'test') return { kind: 'test' }
  if (Object.hasOwn(RATE_WORDS, arg)) return { kind: 'rate', rate: RATE_WORDS[arg]! }

  const rate = Number(arg.replace(/x$/, ''))
  if (Number.isFinite(rate) && rate >= MIN_VOICE_RATE && rate <= MAX_VOICE_RATE) {
    return { kind: 'rate', rate }
  }
  return { kind: 'bad', raw: arg }
}

export function describeVoice(mode: VoiceMode, rate: number): string {
  const speed = rate === 1 ? '' : ` Speed ${rate}x.`
  switch (mode) {
    case 'auto':
      return `Voice: auto — ask with the mic and Argus answers aloud, type and it stays quiet.${speed}`
    case 'on':
      return `Voice: on — answers, lessons and results are read aloud.${speed}`
    case 'off':
      return 'Voice: off. "/voice auto" or "/voice on" brings it back.'
  }
}

/** Whether to say something, given how the request arrived. */
export function shouldSpeak(mode: VoiceMode, askedAloud: boolean): boolean {
  return mode === 'on' || (mode === 'auto' && askedAloud)
}

/** Text as it should be heard: no link spelled out, no formatting read aloud. */
export function toSpeech(text: string): string {
  return text
    .trim()
    .replace(/https?:\/\/(?:www\.)?([^\s/)\]]+)\S*/gi, '$1')
    .replace(/[*_`#>|]+/g, ' ')
    .replace(/[→⇒]/g, ', ')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/([.!?:;,])\s*\.\s/g, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Cuts streamed text into sentences as they finish.
 *
 * Waiting for the whole answer before speaking adds the model's entire writing
 * time to the silence. The first sentence is usually done in well under a
 * second, so it can be heard while the rest is still arriving.
 */
export class SentenceStream {
  private held = ''

  constructor(private readonly emit: (sentence: string) => void) {}

  push(delta: string): void {
    this.held += delta
    for (;;) {
      const end = sentenceEnd(this.held)
      if (end < 0) return
      this.send(this.held.slice(0, end))
      this.held = this.held.slice(end)
    }
  }

  /** Says whatever is left. A last line without a full stop still counts. */
  end(): void {
    this.send(this.held)
    this.held = ''
  }

  private send(raw: string): void {
    const spoken = toSpeech(raw)
    if (/[\p{L}\p{N}]/u.test(spoken)) this.emit(spoken)
  }
}

/** Common shortenings whose full stop does not end a sentence. */
const ABBREVIATION = /(?:^|\s)(?:e\.g|i\.e|etc|mr|mrs|ms|dr|vs|no|st)\.$/i

/**
 * Index just past the first finished sentence, or -1.
 *
 * A full stop only counts with a space after it: "example.com", "3.5" and a
 * file name are all mid-word, and mid-stream the next character may simply not
 * have arrived yet. "1." opens a list item rather than ending a sentence.
 *
 * The full stops of Chinese, Japanese and Hindi end one by themselves. The
 * first two put no space after it, so waiting for one meant silence until the
 * whole answer was in.
 */
function sentenceEnd(text: string): number {
  const pattern = /[.!?]+["')\]]*(?=\s)|[。！？।]+["')\]」』]*|\n+/gu
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const end = match.index + match[0].length
    const before = text.slice(0, end).trimEnd()
    if (/(?:^|\s)\d+\.$/.test(before) || ABBREVIATION.test(before)) continue
    if (!before) continue
    return end
  }
  return -1
}

/** Scripts that name their language well enough to choose a voice by. */
const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Tamil}/u, 'ta'],
  [/\p{Script=Telugu}/u, 'te'],
  [/\p{Script=Kannada}/u, 'kn'],
  [/\p{Script=Malayalam}/u, 'ml'],
  [/\p{Script=Bengali}/u, 'bn'],
  [/\p{Script=Gujarati}/u, 'gu'],
  [/\p{Script=Gurmukhi}/u, 'pa'],
  [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Arabic}/u, 'ar'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  [/\p{Script=Hangul}/u, 'ko'],
  [/\p{Script=Han}/u, 'zh'],
  [/\p{Script=Cyrillic}/u, 'ru']
]

/**
 * The language of a piece of text, from the script it is written in.
 *
 * Null for Latin script: French and English cannot be told apart by their
 * letters, so the default voice is left to handle those. A button name quoted
 * in English inside a Tamil sentence must not switch the whole sentence, so
 * any non-Latin script present wins.
 */
export function scriptLanguage(text: string): string | null {
  for (const [pattern, language] of SCRIPTS) if (pattern.test(text)) return language
  return null
}

export interface VoiceInfo {
  name: string
  lang: string
  /** True when it runs on this machine rather than on someone's server. */
  localService: boolean
  default: boolean
}

/**
 * The voice to use, or null when this machine has none for the language.
 *
 * Only local voices. Chromium can list network ones too, and using one would
 * quietly send everything Argus says about your screen to a third party.
 */
export function pickVoice<T extends VoiceInfo>(voices: readonly T[], language: string | null): T | null {
  const local = voices.filter((voice) => voice.localService)
  const matching = language
    ? local.filter((voice) => voice.lang.toLowerCase().split(/[-_]/)[0] === language)
    : local
  if (matching.length === 0) return null
  return matching.find((voice) => voice.default) ?? matching[0]!
}

const LANGUAGE_NAMES: Record<string, string> = {
  ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', bn: 'Bengali',
  gu: 'Gujarati', pa: 'Punjabi', hi: 'Hindi', ar: 'Arabic', ja: 'Japanese',
  ko: 'Korean', zh: 'Chinese', ru: 'Russian'
}

/** What to tell someone whose machine cannot say this out loud yet. */
export function missingVoiceHint(language: string | null): string {
  const name = language ? (LANGUAGE_NAMES[language] ?? language) : null
  return name
    ? `This PC has no ${name} voice yet. Add it free: Windows Settings → Time & language → Speech → Add voices → ${name}, then restart Argus.`
    : 'Windows has no speech voice installed. Add one free: Settings → Time & language → Speech → Add voices.'
}
