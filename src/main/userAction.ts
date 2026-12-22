import { uIOhook, UiohookKey } from 'uiohook-napi'
import { createStepWatcher, type StepInput, type StepVerdict } from '../shared/lesson'
import type { TeachStep } from '../shared/teach'
import { startInputHook } from './hotkey'
import { isOverlayInteractive } from './overlayState'

/** How the learner ended a step. Clicks are in desktop pixels. */
export type UserAction = StepVerdict | { kind: 'asked'; notes: string[] } | { kind: 'stopped' }

export interface WaitHooks {
  /** True while the bar is open over the lesson: what is typed there is for Argus. */
  paused(): boolean
  /** Questions typed or spoken since last time. */
  takeNotes(): string[]
  /** Letters typed so far, to fill in the text on the card. */
  onProgress?(progress: { typed: number; needsEnter: boolean }): void
  /** Hands over a way for the card's own Next button to end the step. */
  onNext?(next: () => void): void
}

const KEY_BY_CODE = new Map<number, string>()
for (const [name, code] of Object.entries(UiohookKey)) {
  // Left and right are the same key to a person: "Ctrl", "CtrlRight".
  const plain = name.replace(/^(Ctrl|Alt|Shift|Meta)Right$/, '$1').replace(/^Meta$/, 'Win')
  if (!KEY_BY_CODE.has(code)) KEY_BY_CODE.set(code, plain === 'NumpadEnter' ? 'Enter' : plain)
}

const POLL_MS = 120

/**
 * Blocks until the learner has done this step, then reports how.
 *
 * This is what separates a lesson from a slideshow: the step stays on screen
 * for as long as the person needs, and nothing advances on a timer. The overlay
 * is click-through, so their input reaches the real UI underneath and is only
 * observed. Letters are counted, never kept or sent anywhere.
 *
 * Every listener is removed before resolving, including on abort, so a stopped
 * lesson leaves nothing attached to the global hook.
 */
export function waitForStep(step: TeachStep, signal: AbortSignal, hooks: WaitHooks): Promise<UserAction> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve({ kind: 'stopped' })

    const watcher = createStepWatcher(step)
    let quietTimer: ReturnType<typeof setTimeout> | null = null
    let shown = ''

    const finish = (action: UserAction): void => {
      if (quietTimer) clearTimeout(quietTimer)
      clearInterval(poll)
      uIOhook.off('keydown', onKeydown)
      uIOhook.off('keyup', onKeyup)
      uIOhook.off('mousedown', onMousedown)
      uIOhook.off('mouseup', onMouseup)
      uIOhook.off('wheel', onWheel)
      signal.removeEventListener('abort', onAbort)
      resolve(action)
    }

    const feed = (event: StepInput): void => {
      if (hooks.paused()) return watcher.letGo()
      const verdict = watcher.input(event, Date.now())
      if (verdict) return finish(verdict)

      const progress = watcher.progress()
      const now = `${progress.typed}/${progress.needsEnter}`
      if (now !== shown) hooks.onProgress?.(progress)
      shown = now

      if (quietTimer) clearTimeout(quietTimer)
      const wait = watcher.quietAfter()
      quietTimer = wait === null ? null : setTimeout(settle, wait)
    }
    const settle = (): void => {
      const verdict = hooks.paused() ? null : watcher.quiet()
      if (verdict) finish(verdict)
    }

    // Pressed and released, not uiohook's own "click": that one is only sent
    // when the mouse did not move by a single pixel in between, and a real hand
    // moves it.
    const mouse = (type: 'mousedown' | 'mouseup') => (event: { x: number; y: number; button: unknown }): void => {
      // On the card's own buttons, which have their own meaning.
      if (isOverlayInteractive()) return
      feed({ type, x: event.x, y: event.y, button: Number(event.button) })
    }
    const key = (type: 'keydown' | 'keyup') => (event: { keycode: number }): void => {
      const name = KEY_BY_CODE.get(event.keycode)
      // Escape is watched for separately, all through the lesson.
      if (name && name !== 'Escape') feed({ type, key: name })
    }
    const onMousedown = mouse('mousedown')
    const onMouseup = mouse('mouseup')
    const onKeydown = key('keydown')
    const onKeyup = key('keyup')
    const onWheel = (): void => feed({ type: 'wheel' })
    const onAbort = (): void => finish({ kind: 'stopped' })

    const poll = setInterval(() => {
      const notes = hooks.takeNotes()
      if (notes.length > 0) finish({ kind: 'asked', notes })
    }, POLL_MS)

    startInputHook()
    uIOhook.on('keydown', onKeydown)
    uIOhook.on('keyup', onKeyup)
    uIOhook.on('mousedown', onMousedown)
    uIOhook.on('mouseup', onMouseup)
    uIOhook.on('wheel', onWheel)
    signal.addEventListener('abort', onAbort, { once: true })
    hooks.onNext?.(() => finish({ kind: 'done', how: 'told' }))
  })
}
