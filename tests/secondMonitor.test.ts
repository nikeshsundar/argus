import { beforeEach, describe, expect, it, vi } from 'vitest'

const went = vi.hoisted(() => [] as { x: number; y: number }[])

vi.mock('electron', () => ({ clipboard: {}, shell: {} }))
vi.mock('@nut-tree-fork/nut-js', () => ({
  Key: {},
  keyboard: { config: {}, pressKey: async () => undefined, releaseKey: async () => undefined, type: async () => undefined }
}))
vi.mock('../src/main/cursor', () => ({
  glideTo: async (point: { x: number; y: number }) => void went.push(point),
  clickHere: async () => undefined,
  markTyping: async () => undefined
}))
vi.mock('../src/main/appIndex', () => ({}))
vi.mock('../src/main/activeWindow', () => ({ activeWindowTitle: async () => 'Notepad' }))
vi.mock('../src/main/settingsStore', () => ({ loadSettings: () => ({ cursorPace: 'natural' }) }))

import type { AgentAction } from '../src/shared/agent'
import { executeAction } from '../src/main/inputSim'

const RIGHT_HAND = { width: 1920, height: 1080, origin: { x: 1920, y: 0 } }
const at = { x: 500, y: 500 }

describe('acting on a second monitor', () => {
  beforeEach(() => void (went.length = 0))

  it.each<AgentAction>([
    { type: 'click', ...at, button: 'left', double: false },
    { type: 'move', ...at },
    { type: 'typeInto', ...at, text: 'hi', submit: false }
  ])('goes to that monitor for $type', async (action) => {
    await executeAction(action, RIGHT_HAND)
    expect(went).toEqual([{ x: 2880, y: 540 }])
  })
})
