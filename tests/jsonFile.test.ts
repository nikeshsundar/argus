import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readJsonFile, writeJsonFile } from '../src/main/jsonFile'

let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'argus-test-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('saved files', () => {
  it('come back as they were written, with nothing left lying about', () => {
    const file = join(dir, 'deeper', 'settings.json')
    writeJsonFile(file, '{"a":1}')
    writeJsonFile(file, '{"a":2}')
    expect(readJsonFile(file)).toEqual({ a: 2 })
    expect(existsSync(`${file}.tmp`)).toBe(false)
  })

  it('are nothing when there is no file', () => {
    expect(readJsonFile(join(dir, 'none.json'))).toBeNull()
  })

  it('are kept aside when damaged, so the next save does not remove the only copy', () => {
    const file = join(dir, 'settings.json')
    writeFileSync(file, '{"geminiApiKey":"enc.v1:abc', 'utf8')
    expect(readJsonFile(file)).toBeNull()
    writeJsonFile(file, '{}')
    expect(readFileSync(`${file}.damaged`, 'utf8')).toContain('enc.v1:abc')
  })

  it('survive a byte-order mark from Notepad', () => {
    const file = join(dir, 'settings.json')
    writeFileSync(file, '\uFEFF{"a":1}', 'utf8')
    expect(readJsonFile(file)).toEqual({ a: 1 })
  })
})
