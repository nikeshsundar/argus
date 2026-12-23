import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentAction } from '../src/shared/agent'

let pressEscape: () => void = () => {}
let planning: () => Promise<string[] | null> = async () => null
let next: (signal: AbortSignal) => Promise<AgentAction[]> = async () => []
let verdict: () => Promise<{ complete: boolean; problem: string }> = async () => ({ complete: true, problem: '' })
const executed: { action: AgentAction; screen: unknown }[] = []
const hideOverlay = vi.fn()

vi.mock('electron', () => ({ app: {}, screen: {} }))
vi.mock('../src/main/hotkey', () => ({
  watchEscape: (handler: () => void) => {
    pressEscape = handler
    return () => (pressEscape = () => {})
  }
}))
vi.mock('../src/main/providers', () => ({
  createAgentProvider: () => ({
    startTask: (_task: string, signal: AbortSignal) => ({ next: () => next(signal) })
  })
}))
vi.mock('../src/main/providers/geminiPlan', () => ({ planTodos: () => planning() }))
vi.mock('../src/main/providers/geminiVerify', () => ({ verifyCompletion: () => verdict() }))
vi.mock('../src/main/providers/geminiResearch', () => ({ webSearch: vi.fn() }))
vi.mock('../src/main/geminiKeys', () => ({ configuredKeys: () => ['key'] }))
vi.mock('../src/main/appIndex', () => ({ loadAppIndex: async () => [] }))
vi.mock('../src/main/controlReader', () => ({
  readControls: () => async () => [],
  warmControlReader: vi.fn(),
  physicalOrigin: (id: number) => (id === 2 ? { x: 1920, y: 0 } : { x: 0, y: 0 })
}))
vi.mock('../src/main/screenshot', () => ({
  captureActiveDisplay: async () => ({
    model: { png: Buffer.from('') },
    info: { width: 1920, height: 1080, displayId: 2 }
  })
}))
vi.mock('../src/main/inputSim', () => ({
  executeAction: async (action: AgentAction, screen: unknown) => {
    executed.push({ action, screen })
    return 'ok'
  }
}))
vi.mock('../src/main/approval', () => ({ gateAction: async () => ({ kind: 'allow', title: '' }) }))
vi.mock('../src/main/activeWindow', () => ({ activeWindowTitle: async () => null }))
vi.mock('../src/main/settingsStore', () => ({
  loadSettings: () => ({
    limits: { apps: [], sites: [], never: [], maxSteps: null, maxMinutes: null },
    approvalMode: 'sensitive',
    agentModel: 'm'
  })
}))
vi.mock('../src/main/overlayWindow', () => ({
  hideOverlay,
  showOverlay: vi.fn(),
  noteOverlay: vi.fn(),
  updateOverlay: vi.fn(),
  updateTodos: vi.fn(),
  unseen: (look: () => unknown) => look()
}))
vi.mock('../src/main/userPresence', () => ({ asAgent: (fn: () => unknown) => fn(), watchUser: () => () => {} }))
vi.mock('../src/main/yield', () => ({
  createYielding: () => ({ wait: async () => ({ ok: true }), summary: () => '' })
}))
vi.mock('../src/main/cursor', () => ({ presentGhost: async () => undefined }))

const { runAgentTask } = await import('../src/main/agentLoop')
const { steering } = await import('../src/main/steering')
const run = () => runAgentTask({ task: 'do it', signal: new AbortController().signal })
const click: AgentAction = { type: 'click', x: 500, y: 500, button: 'left', double: false }
const done: AgentAction = { type: 'done', summary: 'Did it.' }

beforeEach(() => {
  executed.length = 0
  hideOverlay.mockClear()
  planning = async () => null
  verdict = async () => ({ complete: true, problem: '' })
})

describe('Escape', () => {
  it('stops a run that is waiting for the model, without waiting for the answer', async () => {
    next = (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')))
        setTimeout(() => pressEscape(), 5)
      })
    expect(await run()).toMatchObject({ ok: false, summary: 'Stopped after 0 steps.' })
    expect(hideOverlay).toHaveBeenCalled()
  })

  it('during the final check is a stop, not a pass', async () => {
    next = async () => [done]
    verdict = async () => {
      pressEscape()
      throw new Error('aborted')
    }
    expect(await run()).toMatchObject({ ok: false })
  })
})

describe('a run', () => {
  it('can be spoken to while it is still planning', async () => {
    // With no run to talk to, the hotkey opened a new bar and cancelled this one.
    let listening = false
    planning = async () => {
      listening = steering.active()
      return null
    }
    next = async () => [done]
    expect(await run()).toMatchObject({ ok: true, summary: 'Did it.' })
    expect(listening).toBe(true)
    expect(steering.active()).toBe(false)
  })

  it('is cleaned up after when it fails before the first step', async () => {
    planning = async () => {
      throw new Error('no plan')
    }
    await expect(run()).rejects.toThrow('no plan')
    expect(hideOverlay).toHaveBeenCalled()
    expect(steering.active()).toBe(false)
  })

  it('acts on the monitor it took a picture of', async () => {
    const turns = [[click], [done]]
    next = async () => turns.shift()!
    await run()
    expect(executed[0]!.screen).toEqual({ width: 1920, height: 1080, origin: { x: 1920, y: 0 } })
  })

  it('passes on a failure that nobody asked for', async () => {
    next = async () => {
      throw new Error('Every Gemini key is over quota')
    }
    await expect(run()).rejects.toThrow('over quota')
  })
})
