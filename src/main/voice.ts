import { SentenceStream, shouldSpeak, toSpeech } from '../shared/speech'
import { getRequestBar } from './requestBar'
import { loadSettings } from './settingsStore'

/**
 * Argus's voice. The speaking itself happens in the bar's window, which exists
 * for as long as the app does and has the browser's speech engine.
 */

/** Whether the request being handled was spoken rather than typed. */
let askedAloud = false

export function noteAskedAloud(aloud: boolean): void {
  askedAloud = aloud
}

export function voiceWanted(): boolean {
  return shouldSpeak(loadSettings().voiceMode, askedAloud)
}

function send(text: string | null): void {
  const bar = getRequestBar()
  if (bar && !bar.isDestroyed()) {
    bar.webContents.send('argus:speak', text, loadSettings().voiceRate)
  }
}

/** Says this if the user wants to hear things. Queued after anything already being said. */
export function say(text: string): void {
  const spoken = toSpeech(text)
  if (spoken && voiceWanted()) send(spoken)
}

/** Says it whatever the setting - for "/voice test". */
export function sayAnyway(text: string): void {
  send(toSpeech(text))
}

/** Stops talking at once. */
export function hush(): void {
  send(null)
}

/** Speaks an answer sentence by sentence as it streams in. Null when silent. */
export function speakAsItComes(): SentenceStream | null {
  return voiceWanted() ? new SentenceStream((sentence) => send(sentence)) : null
}
