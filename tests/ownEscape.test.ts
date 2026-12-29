import { beforeEach, describe, expect, it, vi } from 'vitest'

const hook = vi.hoisted(() => ({ listeners: [] as ((event: { keycode: number }) => void)[] }))
const sent = vi.hoisted(() => [] as number[])
const ESCAPE = 1
const DISPLAY = { width: 1, height: 1, origin: { x: 0, y: 0 } }

vi.mock('electron', () => ({ clipboard: {}, shell: {}, globalShortcut: { register: vi.fn(), unregister: vi.fn() } }))
vi.mock('uiohook-napi', () => ({
  UiohookKey: { Escape: 1 },
  uIOhook: {
    on: (type: string, listener: (event: { keycode: number }) => void) => {
      if (type === 'keydown') hook.listeners.push(listener)
    },
    off: vi.fn(),
    start: vi.fn(),
    stop: vi.fn()
  }
}))
// The real hook sees keys Argus sends as well as keys a person presses.
vi.mock('@nut-tree-fork/nut-js', () => ({
  // Escape really is zero there, which once made it an "unknown key".
  Key: { Escape: 0, Enter: 103 },
  keyboard: {
    config: {},
    pressKey: async (...keys: number[]) => {
      sent.push(...keys)
      if (keys.includes(0)) press()
    },
    releaseKey: async () => undefined
  }
}))
vi.mock('../src/main/cursor', () => ({}))
vi.mock('../src/main/appIndex', () => ({}))
vi.mock('../src/main/activeWindow', () => ({}))
vi.mock('../src/main/settingsStore', () => ({ loadSettings: () => ({ cursorPace: 'natural' }) }))

import { expectOwnEscape, watchEscape } from '../src/main/hotkey'
import { executeAction } from '../src/main/inputSim'

function press(): void {
  for (const listener of hook.listeners) listener({ keycode: ESCAPE })
}

describe('Escape pressed by the agent', () => {
  const stop = vi.fn()
  beforeEach(() => {
    vi.useRealTimers()
    stop.mockClear()
  })

  it('is pressed, and does not stop its own run', async () => {
    const unwatch = watchEscape(stop)
    const also = watchEscape(stop)
    await executeAction({ type: 'keys', keys: ['escape'] }, DISPLAY)
    expect(sent).toEqual([0])
    expect(stop).not.toHaveBeenCalled()

    // The user's own, straight afterwards, still does - for everyone watching.
    press()
    expect(stop).toHaveBeenCalledTimes(2)
    unwatch()
    also()
    press()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('never costs the user more than a moment if it is not heard', () => {
    vi.useFakeTimers()
    const unwatch = watchEscape(stop)
    expectOwnEscape()
    vi.advanceTimersByTime(501)
    press()
    expect(stop).toHaveBeenCalledOnce()
    unwatch()
  })
})
