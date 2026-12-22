import { calm } from './motion'

/**
 * Things to say, typed into the empty box one after another.
 *
 * Nobody reads a list of features, but everybody looks at a bar that is typing.
 * It goes round once and then rests: help, not a distraction.
 */
const EXAMPLES = [
  'open notepad and write a list',
  'where is the export button?',
  'teach me how to edit a video',
  'what does this error mean?'
]

const FIRST_MS = 2600
const HOLD_MS = 1500
const TYPE_MS = 34
const ERASE_MS = 14

export interface Prompter {
  /** Shows `words`, and starts on the examples if nobody types. */
  rest(words: string): void
  /** Shows `words` and nothing else. */
  stop(words: string): void
}

export function createPrompter(input: HTMLInputElement): Prompter {
  let timer = 0
  let resting = ''

  const show = (text: string): void => {
    input.placeholder = text
  }

  /** From what is there now to `text`, a letter at a time. */
  const write = (text: string, then: () => void): void => {
    const now = input.placeholder
    if (now === text) return then()
    const typing = text.startsWith(now)
    show(typing ? text.slice(0, now.length + 1) : now.slice(0, -1))
    timer = window.setTimeout(() => write(text, then), typing ? TYPE_MS : ERASE_MS)
  }

  const play = (index: number): void => {
    // Hidden, it would be typing to nobody, and be halfway through on return.
    if (document.hidden) return show(resting)
    const example = EXAMPLES[index]
    write(example ?? resting, () => {
      if (example) timer = window.setTimeout(() => play(index + 1), HOLD_MS)
    })
  }

  const stop = (words: string): void => {
    window.clearTimeout(timer)
    resting = ''
    show(words)
  }

  return {
    stop,
    rest(words) {
      // Asked again on every key and every change; only a new start is one.
      if (resting === words) return
      stop(words)
      resting = words
      if (!calm()) timer = window.setTimeout(() => play(0), FIRST_MS)
    }
  }
}
