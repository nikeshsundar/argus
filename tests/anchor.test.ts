import { describe, expect, it } from 'vitest'
import { fitsOnDisplay, restingSpot, stepAside, type Rect } from '../src/shared/anchor'

const SCREEN: Rect = { x: 0, y: 0, width: 1920, height: 1080 }
const PANEL = { width: 780, height: 140 }

describe('restingSpot', () => {
  it('is centred across and in the upper part of the screen', () => {
    const at = restingSpot(PANEL, SCREEN)
    expect(at.x + PANEL.width / 2).toBe(SCREEN.width / 2)
    expect(at.y).toBeGreaterThan(SCREEN.height * 0.1)
    expect(at.y).toBeLessThan(SCREEN.height * 0.3)
  })

  it('does not move when the last answer left the bar taller', () => {
    expect(restingSpot({ ...PANEL, height: 520 }, SCREEN)).toEqual(restingSpot(PANEL, SCREEN))
  })

  it('works on a second monitor, where coordinates do not start at zero', () => {
    const left: Rect = { x: -1280, y: 200, width: 1280, height: 720 }
    const at = restingSpot(PANEL, left)
    expect(at.x).toBe(-1280 + (1280 - PANEL.width) / 2)
    expect(at.y).toBeGreaterThan(200)
  })

  it('moves up rather than hanging off the bottom of a short screen', () => {
    const at = restingSpot({ width: 780, height: 560 }, { ...SCREEN, height: 600 })
    expect(at.y + 560).toBeLessThanOrEqual(600)
  })

  it('keeps the top-left visible when the panel is bigger than the display', () => {
    expect(restingSpot(PANEL, { x: 0, y: 0, width: 400, height: 120 })).toEqual({ x: 0, y: 0 })
  })
})

describe('stepAside', () => {
  const bar: Rect = { x: 570, y: 200, width: 780, height: 300 }
  const mark = (x: number, y: number, width = 90, height = 34): Rect => ({ x, y, width, height })
  const covers = (at: { x: number; y: number }, m: Rect): boolean =>
    at.x < m.x + m.width && at.x + bar.width > m.x && at.y < m.y + m.height && at.y + bar.height > m.y

  it('stays put when it is not in the way', () => {
    expect(stepAside(bar, [mark(100, 900)], SCREEN)).toEqual({ x: bar.x, y: bar.y })
    expect(stepAside(bar, [], SCREEN)).toEqual({ x: bar.x, y: bar.y })
  })

  it('uncovers what was drawn, leaving room for the note', () => {
    for (const m of [mark(900, 220), mark(900, 460), mark(600, 340), mark(1300, 340)]) {
      const at = stepAside(bar, [m], SCREEN)
      expect(covers(at, { x: m.x - 20, y: m.y - 40, width: m.width + 40, height: m.height + 80 })).toBe(false)
    }
  })

  it('goes the short way', () => {
    // Drawn near its top edge: dropping below it is the smaller move.
    expect(stepAside(bar, [mark(900, 210)], SCREEN)).toMatchObject({ x: bar.x })
    expect(stepAside(bar, [mark(900, 210)], SCREEN).y).toBeGreaterThan(210)
    // Near its right edge: a step to the left will do.
    expect(stepAside(bar, [mark(1330, 340)], SCREEN)).toMatchObject({ y: bar.y })
  })

  it('clears several at once, and stays on the screen', () => {
    const marks = [mark(600, 220), mark(1200, 260), mark(900, 560)]
    const at = stepAside(bar, marks, SCREEN)
    for (const m of marks) expect(covers(at, m)).toBe(false)
    expect(at.y + bar.height).toBeLessThanOrEqual(SCREEN.height)
    expect(at.x).toBeGreaterThanOrEqual(0)
  })

  it('covers as little as it can when the whole screen is marked', () => {
    const at = stepAside(bar, [mark(0, 0, 1920, 1080)], SCREEN)
    expect(fitsOnDisplay(at, bar, SCREEN)).toBe(true)
  })

  it('works on a monitor to the left', () => {
    const left: Rect = { x: -1920, y: 0, width: 1920, height: 1080 }
    const m = mark(-1000, 220)
    const at = stepAside({ ...bar, x: -1350 }, [m], left)
    expect(covers(at, m)).toBe(false)
    expect(at.x).toBeGreaterThanOrEqual(-1920)
    expect(at.x + bar.width).toBeLessThanOrEqual(0)
  })
})

describe('fitsOnDisplay', () => {
  it('accepts a position wholly on the display', () => {
    expect(fitsOnDisplay({ x: 100, y: 100 }, PANEL, SCREEN)).toBe(true)
  })

  it('rejects one that hangs off any edge', () => {
    expect(fitsOnDisplay({ x: 1500, y: 100 }, PANEL, SCREEN)).toBe(false)
    expect(fitsOnDisplay({ x: 100, y: 1000 }, PANEL, SCREEN)).toBe(false)
    expect(fitsOnDisplay({ x: -10, y: 100 }, PANEL, SCREEN)).toBe(false)
  })

  it('judges a second monitor by its own bounds', () => {
    const right: Rect = { x: 1920, y: 0, width: 1920, height: 1080 }
    expect(fitsOnDisplay({ x: 2000, y: 100 }, PANEL, right)).toBe(true)
    expect(fitsOnDisplay({ x: 100, y: 100 }, PANEL, right)).toBe(false)
  })
})
