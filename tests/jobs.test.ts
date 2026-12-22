import { describe, expect, it } from 'vitest'
import { jobName, MAX_KEPT_JOBS, parseJobCommand, renderJobs, trimJobs, type Job } from '../src/shared/jobs'

const job = (id: number, state: Job['state'] = 'done'): Job =>
  ({ id, name: `Job ${id}`, task: 't', state, result: '', startedAt: 0, finishedAt: state === 'running' ? null : 65_000 })

describe('parseJobCommand', () => {
  it('starts from the command or from plain words', () => {
    const task = 'compare phones under 15000'
    for (const text of [`/bg ${task}`, `in the background, ${task}`, `${task} in the background`]) {
      expect(parseJobCommand(text)).toEqual({ kind: 'start', task })
    }
  })
  it('leaves pictures with backgrounds to the agent', () => {
    for (const text of ['remove the background from this photo', 'what is in the background?', 'who is that in the background']) {
      expect(parseJobCommand(text).kind).toBe('none')
    }
  })
  it('reads the list commands', () => {
    expect(parseJobCommand('/jobs')).toEqual({ kind: 'list' })
    expect(parseJobCommand('/jobs 2')).toEqual({ kind: 'show', id: 2 })
    expect(parseJobCommand('/jobs stop 3')).toEqual({ kind: 'stop', id: 3 })
    expect(parseJobCommand('/jobs stop')).toEqual({ kind: 'stop', id: null })
    expect(parseJobCommand('/bg').kind).toBe('usage')
  })
})

describe('jobs', () => {
  it('are named by the words that matter', () => {
    expect(jobName('research the best laptops under 50000 for students')).toBe('Best Laptops Under 50000')
    expect(jobName('to the of')).toBe('To The Of')
    expect(jobName('???')).toBe('Background job')
  })
  it('say how long they took', () => {
    expect(renderJobs([job(1)], 0)).toContain('done in 1m 5s')
    expect(renderJobs([job(2, 'running')], 9000)).toContain('working for 9s')
  })
  it('are dropped oldest first, but never while running', () => {
    const many = [job(1, 'running'), ...Array.from({ length: MAX_KEPT_JOBS + 2 }, (_, i) => job(i + 2))]
    const kept = trimJobs(many)
    expect(kept).toHaveLength(MAX_KEPT_JOBS)
    expect(kept[0]?.id).toBe(1)
  })
})
