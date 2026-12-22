import { describe, expect, it } from 'vitest'
import { createSteering, steerForModel } from '../src/shared/steer'

const never = new AbortController().signal

describe('steering', () => {
  it('has nobody to talk to until a run starts', () => {
    const steering = createSteering()
    expect(steering.say('hello')).toBe(false)
    const end = steering.begin()
    expect(steering.say('  make it   Tuesday ')).toBe(true)
    expect(steering.interrupted()).toBe(true)
    expect(steering.take()).toEqual(['make it Tuesday'])
    expect(steering.interrupted()).toBe(false)
    end()
    expect(steering.active()).toBe(false)
  })
  it('holds the run while the bar is open, and lets go when it closes', async () => {
    const steering = createSteering()
    steering.begin()
    steering.setOpen(true)
    let released = false
    const waiting = steering.settled(never).then(() => (released = true))
    await Promise.resolve()
    expect(released).toBe(false)
    steering.setOpen(false)
    await waiting
    expect(released).toBe(true)
  })
  it('lets go when the run is stopped', async () => {
    const steering = createSteering()
    const control = new AbortController()
    steering.begin()
    steering.setOpen(true)
    const waiting = steering.settled(control.signal)
    control.abort()
    await expect(waiting).resolves.toBeUndefined()
  })
  it('does not hand yesterday’s note to a new run', () => {
    const steering = createSteering()
    const end = steering.begin()
    steering.say('left over')
    end()
    steering.begin()
    expect(steering.take()).toEqual([])
  })
  it('counts nested runs, and ending one twice changes nothing', () => {
    const steering = createSteering()
    const first = steering.begin()
    const second = steering.begin()
    first()
    first()
    expect(steering.active()).toBe(true)
    second()
    expect(steering.active()).toBe(false)
  })
  it('tells the model plainly who is speaking', () => {
    const text = steerForModel(['use Edge'])
    expect(text).toContain('NEW INSTRUCTION FROM THE USER')
    expect(text).toContain('"use Edge"')
  })
})
