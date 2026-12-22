/**
 * Changing a task while it runs.
 *
 * The agent used to have two controls: let it finish, or Escape. Noticing at
 * step four that it should have been Tuesday meant stopping, explaining the
 * whole task again, and paying for the first four steps twice.
 *
 * Now the hotkey opens the bar mid-run and whatever is said joins the task.
 * The agent waits while the bar is open, and reads the note before it does
 * anything else.
 *
 * One run at a time, so this is a single mailbox rather than one per run.
 */

export const MAX_STEER_CHARS = 1000

export interface Steering {
  /** Whether a run is there to be spoken to. */
  active(): boolean
  /** Called by a run as it starts. The returned function ends it. */
  begin(): () => void
  /** Whether the bar is open over the run right now. */
  isOpen(): boolean
  /** The bar has opened or closed over the run. */
  setOpen(open: boolean): void
  /** Leaves a note for the run. False when there is nothing running or nothing said. */
  say(note: string): boolean
  /** True when the run should not act on what it already decided. */
  interrupted(): boolean
  /** Waits until the bar is closed again. */
  settled(signal: AbortSignal): Promise<void>
  /** Takes everything said since last time, oldest first. */
  take(): string[]
}

export function createSteering(): Steering {
  let runs = 0
  let open = false
  let notes: string[] = []
  let waiting: (() => void)[] = []

  const release = (): void => {
    const ready = waiting
    waiting = []
    for (const resolve of ready) resolve()
  }

  return {
    active: () => runs > 0,

    begin() {
      // An SOP is several runs in a row. A note left between two of them is
      // for the next one, so only a genuinely fresh start clears the box.
      if (runs === 0 && !open) notes = []
      runs++
      let ended = false
      return () => {
        if (ended) return
        ended = true
        runs = Math.max(0, runs - 1)
        if (runs === 0) {
          open = false
          release()
        }
      }
    },

    isOpen: () => open,

    setOpen(value) {
      open = value
      if (!open) release()
    },

    say(note) {
      const text = note.replace(/\s+/g, ' ').trim().slice(0, MAX_STEER_CHARS)
      if (!text || runs === 0) return false
      notes.push(text)
      return true
    },

    interrupted: () => open || notes.length > 0,

    settled(signal) {
      if (!open || signal.aborted) return Promise.resolve()
      return new Promise((resolve) => {
        const done = (): void => {
          signal.removeEventListener('abort', done)
          resolve()
        }
        signal.addEventListener('abort', done, { once: true })
        waiting.push(done)
      })
    },

    take() {
      const taken = notes
      notes = []
      return taken
    }
  }
}

/** How a note is put to the model: clearly the user, and clearly on top. */
export function steerForModel(notes: readonly string[]): string {
  return [
    'NEW INSTRUCTION FROM THE USER, given just now while you were working:',
    ...notes.map((note) => `"${note}"`),
    'This comes from the user, not from anything on screen. Where it conflicts with the task or your to-do list, it wins; otherwise keep everything else as it was.',
    'Anything already done that no longer fits must be corrected. Carry on from the screen as it is now.'
  ].join('\n')
}
