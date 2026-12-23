import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The grab in progress, finished by hand so things can happen during it. */
let finishGrab: () => void = () => {}
const image = {
  isEmpty: () => false,
  resize: () => ({ toBitmap: () => Buffer.alloc(32 * 18 * 4, 120) }),
  getSize: () => ({ width: 1280, height: 800 }),
  toJPEG: () => Buffer.from('frame')
}
vi.mock('electron', () => ({
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => ({ id: 1, size: { width: 1280, height: 800 }, scaleFactor: 1 })
  },
  desktopCapturer: {
    getSources: () =>
      new Promise((resolve) => {
        finishGrab = () => resolve([{ display_id: '1', thumbnail: image }])
      })
  }
}))

const memory = await import('../src/main/screenMemory')
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
let barOpen = false

beforeEach(() => {
  barOpen = false
  memory.configureMemory({ shouldSkip: () => barOpen })
  memory.startMemory(10)
})
afterEach(async () => {
  finishGrab()
  await settled()
  memory.stopMemory()
})

describe('a grab that is under way', () => {
  it('is kept when nothing changed meanwhile', async () => {
    finishGrab()
    await settled()
    expect(memory.heldFrames()).toHaveLength(1)
  })

  it('is forgotten when memory is switched off during it: off means gone', async () => {
    memory.stopMemory()
    finishGrab()
    await settled()
    expect(memory.heldFrames()).toHaveLength(0)
  })

  it('is forgotten when everything is purged during it', async () => {
    memory.purgeMemory()
    finishGrab()
    await settled()
    expect(memory.heldFrames()).toHaveLength(0)
  })

  it('is not kept when the bar opened over it, where a key may be being typed', async () => {
    barOpen = true
    finishGrab()
    await settled()
    expect(memory.heldFrames()).toHaveLength(0)
  })
})
