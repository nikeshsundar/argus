import { isBareApiKey } from './commands'
import { parseJobCommand } from './jobs'
import { parseTeachRequest } from './teach'
import { parseMode, type Mode } from './types'

/**
 * The rows under the bar while something is being typed: what Argus can do
 * with those words, with what Enter will do first.
 *
 * The bar guesses between asking and acting. The guess is usually right, but a
 * guess nobody can see is one they only discover by pressing Enter. Listing the
 * other choices makes it visible, and puts the right one a single key away.
 */
export type ActionKind = 'agent' | 'talk' | 'teach' | 'background'

export interface Action {
  kind: ActionKind
  label: string
  hint: string
  /** What to send. The first row always sends exactly what was typed. */
  text: string
  /** Set when the choice has to outrank what the wording looks like. */
  mode?: Mode
}

const WORDS: Record<ActionKind, { label: string; hint: string }> = {
  agent: { label: 'Do it for me', hint: 'uses your mouse and keyboard' },
  talk: { label: 'Just tell me', hint: 'answers from your screen' },
  teach: { label: 'Show me how', hint: 'I point, you click' },
  background: { label: 'Do it in the background', hint: 'while you keep working' }
}

/** Work that can be done away from the screen: finding things out, and writing. */
const DESK_WORK = /^(?:research|compare|find|look\s+up|write|draft|plan|list|collect|investigate)\b/i
/** Anything about what is on screen needs the screen, which a background job never sees. */
const ABOUT_SCREEN = /\b(?:this|that|these|those|here|screen|page|window|tab)\b/i
const HOW_TO = /^how\s+(?:to|do\s+i)\b/i

/** `pinned` is the mode chosen by hand, which outranks the wording. */
export function actionsFor(input: string, pinned: Mode | null = null): Action[] {
  const text = input.trim()
  if (!text || text.startsWith('/') || isBareApiKey(text)) return []

  const { mode, prompt } = parseMode(text)
  const lesson = parseTeachRequest(prompt)
  const row = (kind: ActionKind, send: string, forced?: Mode): Action => ({
    kind,
    ...WORDS[kind],
    text: send,
    ...(forced ? { mode: forced } : {})
  })

  if (parseJobCommand(text).kind === 'start') return [row('background', text)]

  const bare = lesson.teach ? lesson.topic : prompt
  const first: ActionKind =
    (pinned ?? mode) === 'talk' ? 'talk' : lesson.teach ? 'teach' : 'agent'
  const rows = [row(first, text)]
  // Nothing after "ask" or "teach me" yet, so there is nothing to offer.
  if (!bare) return rows

  if (first !== 'agent') rows.push(row('agent', bare, 'agent'))
  if (first !== 'talk') rows.push(row('talk', bare, 'talk'))
  // "teach me how to where is Settings" is not a sentence, so only an
  // instruction or a how-to question can be turned into a lesson.
  if (first !== 'teach' && (mode === 'agent' || HOW_TO.test(bare))) {
    rows.push(row('teach', HOW_TO.test(bare) ? `teach me ${bare}` : `teach me how to ${bare}`, 'agent'))
  }
  if (DESK_WORK.test(bare) && !ABOUT_SCREEN.test(bare)) rows.push(row('background', `/bg ${bare}`))
  return rows
}
