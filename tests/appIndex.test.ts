import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const openPath = vi.fn(async (_path: string) => '')
vi.mock('electron', () => ({ shell: { openPath, openExternal: vi.fn() } }))

let outcome: 'spawn' | NodeJS.ErrnoException = 'spawn'
vi.mock('node:child_process', () => ({
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
    // As Node does it: after spawn has returned. With nobody listening for
    // 'error' this throws out of the tick, which is the crash being tested for.
    process.nextTick(() => (outcome === 'spawn' ? child.emit('spawn') : child.emit('error', outcome)))
    return child
  }
}))
// No Start menu, so only the built-in programs are left to match.
vi.mock('node:fs/promises', () => ({ readdir: async () => [] }))

const present = vi.fn((_path: string) => true)
vi.mock('node:fs', () => ({ existsSync: (path: string) => present(path) }))

const { launchApp } = await import('../src/main/appIndex')
const failure = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`spawn ${code}`), { code })

beforeEach(() => {
  outcome = 'spawn'
  openPath.mockClear()
  present.mockReturnValue(true)
})

describe('launchApp', () => {
  it('starts a program that comes with Windows', async () => {
    expect(await launchApp('notepad')).toBe('Notepad')
    expect(openPath).not.toHaveBeenCalled()
  })

  it('lets Windows ask for administrator rights when a program needs them', async () => {
    outcome = failure('EACCES')
    expect(await launchApp('task manager')).toBe('Task Manager')
    expect(openPath.mock.calls[0]![0]).toMatch(/System32.taskmgr\.exe$/)
  })

  it('says so when the program is not on this PC, instead of crashing', async () => {
    outcome = failure('ENOENT')
    present.mockReturnValue(false)
    await expect(launchApp('windows terminal')).rejects.toThrow(/Could not start Windows Terminal/)
  })
})
