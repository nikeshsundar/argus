import { Notification } from 'electron'
import { jobName, MAX_RUNNING_JOBS, trimJobs, type Job } from '../shared/jobs'
import { groundingSources } from '../shared/recipes'
import { configuredKeys } from './geminiKeys'
import { createThread, saveThread } from './history'
import { extractText, requestStep } from './providers/geminiClient'
import { sopModels } from './providers/geminiSop'
import { loadSettings } from './settingsStore'

const JOB_PROMPT = `You are a background agent for Argus. The user gave you this and carried on with something else; they will read your answer later, away from whatever prompted it.

- Do the whole job and give the finished result, not a plan and not an offer to continue.
- Search the web for anything factual: prices, dates, rankings, features, news. Use exact figures with their unit and date. If you cannot find something, say so in a few words - never estimate it.
- Open with the answer or recommendation in one or two sentences. Then the detail that supports it, short enough to read in a minute unless the job asks for something long.
- Plain text only: no markdown symbols, no tables. Put each item of a list on its own line, starting with "- ".
- You cannot see the screen, click, send or open anything. If the job needs that, do the part you can and say in one line what is left.
- Answer in the language the job was written in.`

let jobs: Job[] = []
let nextId = 1
const controls = new Map<number, AbortController>()

export function listJobs(): readonly Job[] {
  return jobs
}

export function findJob(id: number): Job | null {
  return jobs.find((job) => job.id === id) ?? null
}

function settle(id: number, state: Job['state'], result: string): Job | null {
  const job = findJob(id)
  // Stopped while the answer was on its way: stopping wins.
  if (!job || job.state !== 'running') return null
  job.state = state
  job.result = result
  job.finishedAt = Date.now()
  controls.delete(id)
  jobs = trimJobs(jobs)
  return job
}

/**
 * Starts a job and returns at once. Throws only when it cannot start.
 *
 * `onDone` is told about every job that finishes or fails, not one that was
 * stopped - the user already knows about that.
 */
export function startJob(task: string, onDone: (job: Job) => void): Job {
  const keys = configuredKeys()
  if (keys.length === 0) throw new Error('Background agents need a Gemini key — type "/key <your-key>".')
  const running = jobs.filter((job) => job.state === 'running').length
  if (running >= MAX_RUNNING_JOBS) {
    throw new Error(`${running} jobs are already running. Wait for one, or stop one with "/jobs stop <n>".`)
  }

  const job: Job = {
    id: nextId++,
    name: jobName(task),
    task,
    state: 'running',
    result: '',
    startedAt: Date.now(),
    finishedAt: null
  }
  jobs = [...jobs, job]
  const control = new AbortController()
  controls.set(job.id, control)

  // Spread over the keys there are, so three jobs do not queue on one quota.
  void work(task, keys[(job.id - 1) % keys.length]!, control.signal).then(
    (result) => {
      const finished = settle(job.id, 'done', result)
      if (!finished) return
      keep(finished)
      onDone(finished)
    },
    (error: unknown) => {
      const why = error instanceof Error ? error.message : String(error)
      const finished = settle(job.id, 'failed', why)
      if (finished) onDone(finished)
    }
  )
  return job
}

async function work(task: string, key: string, signal: AbortSignal): Promise<string> {
  const today = new Date().toISOString().slice(0, 10)
  const call = (web: boolean): ReturnType<typeof requestStep> =>
    requestStep({
      apiKey: key,
      preferKey: key,
      ...sopModels(loadSettings()),
      timeoutMs: 60_000,
      signal,
      body: {
        systemInstruction: { parts: [{ text: JOB_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: `Today is ${today}.\n\nJob: ${task}` }] }],
        ...(web ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192 }
      }
    })

  let payload
  let searched = true
  try {
    payload = await call(true)
  } catch (error) {
    // Search is not available on every key and model.
    const message = error instanceof Error ? error.message : String(error)
    if (signal.aborted || !/\b400\b|tool|search|ground/i.test(message)) throw error
    searched = false
    payload = await call(false)
  }

  const text = extractText(payload).trim()
  if (!text) throw new Error('It came back empty. Try again, or word it differently.')
  const sources = searched ? groundingSources(payload) : []
  return sources.length > 0
    ? `${text}\n\nSources: ${sources.join(', ')}`
    : `${text}\n\nNot checked against the web — no sources were used, so verify any facts.`
}

/** Filed with past chats, so it survives a restart and can be asked about. */
function keep(job: Job): void {
  const thread = createThread()
  thread.turns.push({ role: 'user', text: job.task }, { role: 'model', text: job.result })
  saveThread(thread)
}

/** Stops one job, or all of them. Returns how many were running. */
export function stopJobs(id: number | null): number {
  const targets = jobs.filter((job) => job.state === 'running' && (id === null || job.id === id))
  for (const job of targets) {
    controls.get(job.id)?.abort()
    settle(job.id, 'stopped', 'Stopped before it finished.')
  }
  return targets.length
}

/** Forgets finished jobs. Running ones stay, and stay running. */
export function clearJobs(): number {
  const before = jobs.length
  jobs = jobs.filter((job) => job.state === 'running')
  return before - jobs.length
}

export function notifyJob(job: Job, onClick: () => void): void {
  if (!Notification.isSupported()) return
  const note = new Notification({
    title: job.state === 'done' ? `${job.name} is ready` : `${job.name} did not finish`,
    body: job.result.replace(/\s+/g, ' ').slice(0, 180),
    silent: true
  })
  note.on('click', onClick)
  note.show()
}
