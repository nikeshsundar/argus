import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Reading and writing the files Argus keeps: settings, chats, workflows.
 *
 * They used to be written straight over themselves. A crash or a power cut
 * halfway left half a file, which reads as no file at all, and the next save
 * then wrote the defaults over what was left - API keys included.
 */

/** Replaces the file in one step, so there is never half of one on disk. */
export function writeJsonFile(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const fresh = `${file}.tmp`
  writeFileSync(fresh, text, 'utf8')
  try {
    renameSync(fresh, file)
  } catch {
    // Something has the old one open, a virus scanner more often than not.
    // Saved the old way is better than not saved.
    writeFileSync(file, text, 'utf8')
  }
}

/**
 * What the file holds, or null when there is none that can be read.
 *
 * One that is there but damaged is copied aside first: whoever asked is about
 * to start afresh, and the next save would otherwise remove the only copy.
 */
export function readJsonFile(file: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return null
  }
  try {
    // Notepad can save a byte-order mark, which JSON.parse refuses.
    return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown
  } catch {
    try {
      copyFileSync(file, `${file}.damaged`)
    } catch {
      // Nothing more to be done for it.
    }
    return null
  }
}
