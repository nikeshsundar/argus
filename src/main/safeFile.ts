import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Reading and writing the files Argus keeps, without losing them.
 *
 * Writing straight over a file leaves half of it behind if the power goes. The
 * next start then found nothing it could read, began again from the defaults,
 * and saved those over what was left - API keys and safety settings included.
 */

export type Saved = { state: 'ok'; value: unknown } | { state: 'missing' } | { state: 'damaged' }

/** Where a file that could not be read is kept, for the user to rescue. */
export function damagedCopy(file: string): string {
  return `${file}.bad`
}

export function readSaved(file: string): Saved {
  try {
    return { state: 'ok', value: JSON.parse(readFileSync(file, 'utf8')) as unknown }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'missing' }
  }
  try {
    copyFileSync(file, damagedCopy(file))
  } catch {
    // Nothing more to be done for it, and it must not stop Argus starting.
  }
  return { state: 'damaged' }
}

/** Writes beside the file and swaps it in, so there is always a whole one. */
export function writeSaved(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const fresh = `${file}.new`
  writeFileSync(fresh, text, { encoding: 'utf8', flush: true })
  try {
    renameSync(fresh, file)
  } catch {
    // Windows refuses while something else, such as a virus scanner, has it open.
    writeFileSync(file, text, 'utf8')
    rmSync(fresh, { force: true })
  }
}

/** For when the user asks for the contents to be gone, not merely replaced. */
export function dropDamagedCopy(file: string): void {
  rmSync(damagedCopy(file), { force: true })
}
