import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('electron', () => ({
  app: { getPath: () => dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

/** A fresh copy each time: settings are cached for as long as the app runs. */
async function restarted(): Promise<typeof import('../src/main/settingsStore')> {
  vi.resetModules()
  return await import('../src/main/settingsStore')
}

beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'argus-test-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the hotkey across a restart', () => {
  it('keeps one the user picked, even if it was once the default', async () => {
    const store = await restarted()
    store.updateSettings({ hotkey: 'Control+Shift+Space', hotkeyChosen: true })
    expect((await restarted()).loadSettings().hotkey).toBe('Control+Shift+Space')
  })

  it('still moves an old default on to the new one', async () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ hotkey: 'Super+`' }))
    expect((await restarted()).loadSettings().hotkey).toBe('Alt+`')
  })
})

describe('a settings file that is not what it should be', () => {
  it('starts with the defaults instead of not starting', async () => {
    for (const text of ['', 'null', '[]', '{"geminiApiKeys":7,"limits":"no"']) {
      writeFileSync(join(dir, 'settings.json'), text)
      expect((await restarted()).loadSettings().hotkey, text).toBe('Alt+`')
    }
  })
})
