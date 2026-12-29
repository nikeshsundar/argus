import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const at = vi.hoisted(() => ({ dir: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => at.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const file = (name: string): string => join(at.dir, name)

beforeEach(() => {
  vi.resetModules()
  at.dir = mkdtempSync(join(tmpdir(), 'argus-'))
})

describe('damaged settings', () => {
  const HALF = '{"approvalMode":"every","limits":{"apps":["gmail"]},"geminiApiKey":"EXAMPLE'

  it('keeps the old file, and asks before every step until told otherwise', async () => {
    writeFileSync(file('settings.json'), HALF)
    const store = await import('../src/main/settingsStore')

    expect(store.damagedSettings()).toBe(file('settings.json.bad'))
    expect(store.loadSettings().approvalMode).toBe('every')

    // What every start does, and what used to destroy the only copy.
    store.updateSettings({ hotkey: 'Alt+`' })
    expect(readFileSync(file('settings.json.bad'), 'utf8')).toBe(HALF)
    expect(JSON.parse(readFileSync(file('settings.json'), 'utf8')).approvalMode).toBe('every')
  })

  it('says nothing on a first run, or when the file is fine', async () => {
    const first = await import('../src/main/settingsStore')
    expect(first.damagedSettings()).toBeNull()
    expect(first.loadSettings().approvalMode).toBe('sensitive')
    first.updateSettings({ approvalMode: 'off' })
    expect(readdirSync(at.dir)).toEqual(['settings.json'])

    vi.resetModules()
    const second = await import('../src/main/settingsStore')
    expect(second.damagedSettings()).toBeNull()
    expect(second.loadSettings().approvalMode).toBe('off')
  })
})

describe('damaged history', () => {
  it('is kept when a new chat is saved, and gone after /forget', async () => {
    writeFileSync(file('history.json'), '[{"id":"old"')
    const history = await import('../src/main/history')
    history.saveThread({ ...history.createThread(), turns: [{ role: 'user', text: 'hello' }] })

    expect(history.listThreads()).toHaveLength(1)
    expect(readFileSync(file('history.json.bad'), 'utf8')).toBe('[{"id":"old"')

    history.clearThreads()
    expect(existsSync(file('history.json.bad'))).toBe(false)
  })
})
