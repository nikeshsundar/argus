/**
 * Drawing on the screen while explaining.
 *
 * "The button is in the top right" makes someone hunt for it. A circle round it
 * does not. The model ends its answer with one block saying what to mark, which
 * is taken out of the text before anyone sees it and drawn over the real UI.
 *
 * A block in the text rather than a function call, because Talk Mode runs on
 * whichever provider the user picked and text is what all of them share.
 */

export type MarkShape = 'circle' | 'box' | 'arrow' | 'underline'

/** Centre and size on the same 0-1000 grid as every other coordinate here. */
export interface Mark {
  shape: MarkShape
  x: number
  y: number
  w: number
  h: number
  /** The words on the control, so it can be matched to the real one. */
  text?: string
  /** A few words drawn beside it. */
  note?: string
}

/** More than this and the drawing hides the thing it is explaining. */
export const MAX_MARKS = 5

const OPEN = '[[draw:'
const SHAPES: MarkShape[] = ['circle', 'box', 'arrow', 'underline']

/** Told to every Talk provider. Lives here so the format and its parser agree. */
export const MARKS_PROMPT = `Drawing on the screen:
- When the answer is about something visible - where it is, what to click, which part means what - finish with ONE draw block on its own last line, and Argus draws it over the user's real screen:
[[draw:[{"shape":"circle","x":512,"y":88,"w":90,"h":40,"text":"Settings","note":"Click this"}]]]
- x,y is the CENTRE and w,h the size, on a 0-1000 grid for both axes with (0,0) top-left. Fit it tightly around the thing itself.
- shape: "circle" for a button or icon, "arrow" for something small, "underline" for a line of text, "box" for a whole region.
- text: the exact words shown on that control, copied from the screen. Leave it out if it has none.
- note: at most four words, in the language of your answer.
- At most four marks, in the order you mention them. Mark only what you can see. If nothing on screen is worth pointing at, leave the block out entirely.
- Never mention the block, coordinates or drawing in your written answer.`

function number(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

function words(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, max) : undefined
}

function toMark(raw: unknown): Mark | null {
  if (typeof raw !== 'object' || raw === null) return null
  const entry = raw as Record<string, unknown>
  const x = number(entry['x'])
  const y = number(entry['y'])
  // A mark with nowhere to go is dropped. Defaulting it to the middle of the
  // screen would confidently circle something unrelated.
  if (x === null || y === null || x < 0 || x > 1000 || y < 0 || y > 1000) return null

  const shape = SHAPES.find((one) => one === entry['shape']) ?? 'circle'
  const text = words(entry['text'], 80)
  const note = words(entry['note'], 40)
  return {
    shape,
    x,
    y,
    w: clamp(number(entry['w']) ?? 40, 8, 1000),
    h: clamp(number(entry['h']) ?? 40, 8, 1000),
    ...(text ? { text } : {}),
    ...(note ? { note } : {})
  }
}

/**
 * Where the JSON array starting at `from` ends, or -1 if it never does.
 *
 * Counted rather than searched for: the block closes with "]]" straight after
 * an array that ends in "]", and a note can hold a bracket of its own, so no
 * search for the last "]" can tell which one is which.
 */
function arrayEnd(text: string, from: number): number {
  let depth = 0
  let quoted = false
  for (let i = from; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '\\') i++
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '[') depth++
    else if (char === ']' && --depth === 0) return i + 1
  }
  return -1
}

/** Reads one JSON array of marks. Anything malformed is dropped, not guessed. */
export function parseMarks(json: string): Mark[] {
  try {
    const parsed: unknown = JSON.parse(json)
    if (!Array.isArray(parsed)) return []
    return parsed.map(toMark).filter((mark): mark is Mark => mark !== null).slice(0, MAX_MARKS)
  } catch {
    return []
  }
}

/** Splits a finished answer into what to read and what to draw. */
export function splitAnswer(answer: string): { text: string; marks: Mark[] } {
  const at = answer.indexOf(OPEN)
  if (at < 0) return { text: answer, marks: [] }

  const before = answer.slice(0, at).trim()
  const start = answer.indexOf('[', at + OPEN.length)
  const end = start < 0 ? -1 : arrayEnd(answer, start)
  // Cut off mid-block: there is nothing safe to draw, and half a block of
  // coordinates is not something to show a person.
  if (end < 0) return { text: before, marks: [] }

  const after = answer.slice(end).replace(/^\s*\]{0,2}/, '').trim()
  return {
    text: [before, after].filter(Boolean).join('\n\n'),
    marks: parseMarks(answer.slice(start, end))
  }
}

/**
 * Keeps the block out of an answer that is still streaming.
 *
 * The opening can arrive split across chunks, so anything that might be the
 * start of it is held back until the next chunk settles the question. Once it
 * has opened nothing more is passed on: a trailing note is restored from the
 * finished answer by `splitAnswer`.
 */
export class MarkFilter {
  private held = ''
  private inBlock = false

  constructor(private readonly emit: (text: string) => void) {}

  push(delta: string): void {
    if (this.inBlock) return
    this.held += delta

    const at = this.held.indexOf(OPEN)
    if (at >= 0) {
      this.inBlock = true
      this.release(this.held.slice(0, at).trimEnd())
      this.held = ''
      return
    }

    // Trailing whitespace is held too, so a block does not leave blank lines
    // hanging under the answer.
    const keep = possibleOpening(this.held)
    this.release(this.held.slice(0, this.held.length - keep))
    this.held = this.held.slice(this.held.length - keep)
  }

  end(): void {
    if (!this.inBlock) this.release(this.held.trimEnd())
    this.held = ''
  }

  private release(text: string): void {
    if (text) this.emit(text)
  }
}

/** How many characters at the end of `text` could still become the opening. */
function possibleOpening(text: string): number {
  let partial = 0
  for (let size = Math.min(OPEN.length - 1, text.length); size > 0; size--) {
    if (OPEN.startsWith(text.slice(text.length - size))) {
      partial = size
      break
    }
  }
  const before = text.slice(0, text.length - partial)
  return partial + (before.length - before.trimEnd().length)
}
