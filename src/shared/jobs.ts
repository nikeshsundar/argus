/**
 * Background agents: work that does not need the screen.
 *
 * Agent Mode takes the mouse, so while it runs the machine is busy. Looking
 * something up and writing it down needs neither, and can happen while the
 * user gets on with something else. That is the whole distinction - a job
 * never touches the desktop, so there is nothing for it to approve or undo.
 */

export type JobState = 'running' | 'done' | 'failed' | 'stopped'

export interface Job {
  id: number
  /** Short name for lists and notifications: "Laptops Under 50000". */
  name: string
  task: string
  state: JobState
  /** The finished text, or why there is none. */
  result: string
  startedAt: number
  finishedAt: number | null
}

/** At once. Each is a model call, and the free tier is counted per minute too. */
export const MAX_RUNNING_JOBS = 3
/** Finished jobs kept for "/jobs". Older ones are still in "/history". */
export const MAX_KEPT_JOBS = 12

export type JobCommand =
  | { kind: 'none' }
  | { kind: 'start'; task: string }
  | { kind: 'list' }
  | { kind: 'show'; id: number }
  | { kind: 'stop'; id: number | null }
  | { kind: 'clear' }
  | { kind: 'usage' }

/**
 * Reads "/bg ...", "/jobs ..." and plain wording.
 *
 * Plain wording has to say "background" at one end of the sentence. In the
 * middle it is usually about something else - "remove the background from this
 * picture" is a job for the mouse.
 */
export function parseJobCommand(input: string): JobCommand {
  const text = input.trim()

  const start = /^\/(?:bg|background)(?:[\s=:]+([\s\S]+))?$/i.exec(text)
  if (start) return start[1]?.trim() ? { kind: 'start', task: start[1].trim() } : { kind: 'usage' }

  const jobs = /^\/jobs(?:\s+(.+))?$/i.exec(text)
  if (jobs) {
    const arg = (jobs[1] ?? '').trim().toLowerCase()
    if (!arg) return { kind: 'list' }
    if (arg === 'clear') return { kind: 'clear' }
    if (/^#?\d+$/.test(arg)) return { kind: 'show', id: Number(arg.replace('#', '')) }
    const stop = /^stop(?:\s+(?:#?(\d+)|all))?$/.exec(arg)
    if (stop) return { kind: 'stop', id: stop[1] ? Number(stop[1]) : null }
    return { kind: 'usage' }
  }

  const leading = /^in\s+the\s+background\b[,:]?\s+([\s\S]+)$/i.exec(text)
  if (leading) return { kind: 'start', task: leading[1]!.trim() }
  const trailing = /^([\s\S]+?)[,]?\s+in\s+the\s+background[.!]?$/i.exec(text)
  // "what is in the background?" is a question about a picture.
  if (trailing && !/^(?:what|who|which|is|are|was|were|where)\b/i.test(trailing[1]!)) {
    return { kind: 'start', task: trailing[1]!.trim() }
  }
  return { kind: 'none' }
}

const FILLER = new Set(
  (
    'a an the and or of for to in on with about from by at is are my me i please can you could would ' +
    'research find look up write make create get give tell list compare summarise summarize draft what how into some'
  ).split(' ')
)

/** A short name from the task's own words, so naming a job costs no request. */
export function jobName(task: string): string {
  const all = task.replace(/[^\p{L}\p{M}\p{N}\s'-]+/gu, ' ').split(/\s+/).filter(Boolean)
  const telling = all.filter((word) => !FILLER.has(word.toLowerCase()))
  const picked = (telling.length > 0 ? telling : all).slice(0, 4)
  const name = picked.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
  return name.length > 40 ? `${name.slice(0, 39)}…` : name || 'Background job'
}

function elapsed(job: Job, now: number): string {
  const seconds = Math.max(0, Math.round(((job.finishedAt ?? now) - job.startedAt) / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

const ICON: Record<JobState, string> = { running: '…', done: '✓', failed: '✗', stopped: '■' }

export function renderJobs(jobs: readonly Job[], now: number): string {
  if (jobs.length === 0) {
    return 'No background jobs yet. Try: /bg compare the 3 best free video editors for Windows'
  }
  return [
    ...jobs.map((job) => {
      const state = job.state === 'running' ? `working for ${elapsed(job, now)}` : `${job.state} in ${elapsed(job, now)}`
      return `${ICON[job.state]} ${job.id}. ${job.name} — ${state}`
    }),
    '',
    '/jobs <n> reads one · /jobs stop <n> · /jobs clear'
  ].join('\n')
}

/** Drops the oldest finished jobs. One still running is never dropped. */
export function trimJobs(jobs: readonly Job[]): Job[] {
  const extra = jobs.length - MAX_KEPT_JOBS
  if (extra <= 0) return [...jobs]
  let dropped = 0
  return jobs.filter((job) => {
    if (dropped >= extra || job.state === 'running') return true
    dropped++
    return false
  })
}
