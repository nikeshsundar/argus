import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Everything that would have reached the desktop, in order. */
let did: string[] = []
let title: string | null = null
/** Runs when text is typed, to press Escape in the middle of it. */
let whileTyping: () => void = () => {}

vi.mock('@nut-tree-fork/nut-js', () => {
  const Key = new Proxy({}, { get: (_target, name) => String(name) })
  return {
    Key,
    keyboard: {
      config: {},
      type: async (text: string) => {
        did.push(`type ${text}`)
        whileTyping()
      },
      pressKey: async (...keys: string[]) => void did.push(`press ${keys.join('+')}`),
      releaseKey: async () => undefined
    }
  }
})
vi.mock('electron', () => ({ clipboard: {}, shell: {} }))
vi.mock('../src/main/activeWindow', () => ({ activeWindowTitle: async () => title }))
vi.mock('../src/main/appIndex', () => ({ launchApp: vi.fn() }))
vi.mock('../src/main/settingsStore', () => ({ loadSettings: () => ({ cursorPace: 'instant' }) }))
vi.mock('../src/main/cursor', () => ({
  glideTo: async (at: { x: number; y: number }) => void did.push(`glide ${at.x},${at.y}`),
  clickHere: async () => void did.push('click'),
  markTyping: async () => undefined,
  scrollHere: async () => undefined
}))

const { executeAction } = await import('../src/main/inputSim')
const SCREEN = { width: 1920, height: 1080 }
const search = { type: 'typeInto', x: 500, y: 500, text: 'hello', submit: true } as const

beforeEach(() => {
  did = []
  title = 'New Tab - Google Chrome'
  whileTyping = () => {}
})

describe('executeAction', () => {
  it('clicks on the monitor the screenshot was taken of', async () => {
    const second = { ...SCREEN, origin: { x: 1920, y: 0 } }
    await executeAction({ type: 'click', x: 500, y: 500, button: 'left', double: false }, second)
    expect(did).toEqual(['glide 2880,540', 'click'])
  })

  it('drops the autocompletion of a browser before pressing Enter', async () => {
    await executeAction(search, SCREEN)
    expect(did.slice(-3)).toEqual(['type hello', 'press Delete', 'press Enter'])
  })

  it('never presses Delete anywhere else, where it deletes things', async () => {
    title = 'Documents - File Explorer'
    await executeAction(search, SCREEN)
    expect(did).not.toContain('press Delete')
    expect(did.at(-1)).toBe('press Enter')
  })

  it('does not submit what was being typed when Escape was pressed', async () => {
    const control = new AbortController()
    whileTyping = () => control.abort()
    expect(await executeAction(search, SCREEN, control.signal)).toBe('cancelled')
    expect(did.at(-1)).toBe('type hello')
  })

  it('stops waiting the moment it is told to', async () => {
    const control = new AbortController()
    const began = Date.now()
    const waiting = executeAction({ type: 'wait', seconds: 10 }, SCREEN, control.signal)
    control.abort()
    expect(await waiting).toBe('cancelled')
    expect(Date.now() - began).toBeLessThan(1000)
  })
})
