import { app } from 'electron'
import { join } from 'node:path'
import type { Thread, ThreadSummary, Turn } from '../shared/types'
import { readJsonFile, writeJsonFile } from './jsonFile'

/** Threads older than this many are dropped when a new one is saved. */
const MAX_THREADS = 50

let cache: Thread[] | null = null

function historyPath(): string {
  return join(app.getPath('userData'), 'history.json')
}

function load(): Thread[] {
  if (cache) return cache
  const stored = readJsonFile(historyPath())
  // Anything else in there would throw on the next question asked.
  cache = Array.isArray(stored) ? stored.filter(isThread) : []
  return cache
}

function isThread(value: unknown): value is Thread {
  const thread = value as Partial<Thread> | null
  return typeof thread?.id === 'string' && Array.isArray(thread.turns)
}

function persist(threads: Thread[]): void {
  cache = threads
  writeJsonFile(historyPath(), JSON.stringify(threads))
}

/** A thread's name is just its opening question, trimmed to fit a list row. */
function titleFor(turns: Turn[]): string {
  const first = turns.find((turn) => turn.role === 'user')?.text ?? 'Untitled'
  return first.length > 60 ? `${first.slice(0, 57)}…` : first
}

export function createThread(): Thread {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'New chat',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    turns: []
  }
}

/**
 * Writes a thread to disk, newest first.
 *
 * Only the text of a conversation is stored - never the screenshot it was
 * about. Resuming a thread pairs its text with whatever is on screen then.
 */
/**
 * Anything shaped like an API key, so it can be kept out of the saved history.
 *
 * A key pasted into the bar without "/key" used to be treated as a question,
 * which put it in the transcript and then on disk. That path is closed, but
 * history outlives the bug that wrote it, so it is scrubbed here too.
 */
const KEY_SHAPES = [
  /AIza[A-Za-z0-9_-]{30,}/g,
  /AQ\.[A-Za-z0-9_-]{30,}/g,
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /sk-proj-[A-Za-z0-9_-]{20,}/g
]

function redactKeys(text: string): string {
  return KEY_SHAPES.reduce((carry, shape) => carry.replace(shape, '[api key removed]'), text)
}

export function saveThread(thread: Thread): void {
  if (thread.turns.length === 0) return

  const updated: Thread = {
    ...thread,
    turns: thread.turns.map((turn) => ({ ...turn, text: redactKeys(turn.text) })),
    title: redactKeys(titleFor(thread.turns)),
    updatedAt: Date.now()
  }

  const others = load().filter((existing) => existing.id !== thread.id)
  persist([updated, ...others].slice(0, MAX_THREADS))
}

export function listThreads(limit = 20): ThreadSummary[] {
  return load()
    .slice(0, limit)
    .map(({ id, title, updatedAt, turns }) => ({
      id,
      title,
      updatedAt,
      questions: turns.filter((turn) => turn.role === 'user').length
    }))
}

export function getThread(id: string): Thread | null {
  return load().find((thread) => thread.id === id) ?? null
}

export function clearThreads(): void {
  persist([])
}
