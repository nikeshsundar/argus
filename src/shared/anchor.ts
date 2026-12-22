/**
 * Where the bar opens.
 *
 * In the upper middle of the screen, every time, the way Spotlight does. A bar
 * that is always in the same place can be typed into without looking for it.
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** How far down the screen the bar sits, as a share of the usable height. */
const DROP = 0.19

/**
 * Centred across, a fifth of the way down.
 *
 * The bar grows downwards as answers arrive, so what matters is where its top
 * is: high enough to leave room below, low enough to be where the eyes are.
 */
export function restingSpot(panel: { width: number; height: number }, bounds: Rect): { x: number; y: number } {
  return {
    x: clamp(bounds.x + (bounds.width - panel.width) / 2, bounds.x, bounds.x + bounds.width - panel.width),
    y: clamp(bounds.y + bounds.height * DROP, bounds.y, bounds.y + bounds.height - panel.height)
  }
}

/**
 * Whether a remembered position still makes sense on this display.
 *
 * A panel dragged somewhere deliberately should stay there - that is the
 * user overriding the default, and overriding it back every time they open it
 * would be worse than never letting them move it.
 */
export function fitsOnDisplay(position: { x: number; y: number }, panel: { width: number; height: number }, bounds: Rect): boolean {
  return (
    position.x >= bounds.x &&
    position.y >= bounds.y &&
    position.x + panel.width <= bounds.x + bounds.width &&
    position.y + panel.height <= bounds.y + bounds.height
  )
}

/** Room left round a mark for the pen stroke and the note written next to it. */
const MARK_ROOM = { x: 24, y: 46 }

/**
 * Where the bar should be so that what Argus has just drawn can be seen.
 *
 * The bar always opens in the same place, so sooner or later the thing an
 * answer points at is underneath it. The nearest clear spot wins, because the
 * answer is being read while this happens. If nowhere is clear, the least
 * covered spot does.
 */
export function stepAside(panel: Rect, marks: Rect[], bounds: Rect): { x: number; y: number } {
  const keep = marks.map((mark) => ({
    x: mark.x - MARK_ROOM.x,
    y: mark.y - MARK_ROOM.y,
    width: mark.width + MARK_ROOM.x * 2,
    height: mark.height + MARK_ROOM.y * 2
  }))
  const covered = (at: { x: number; y: number }): number =>
    keep.reduce((sum, rect) => sum + overlap({ ...panel, ...at }, rect), 0)

  const here = { x: panel.x, y: panel.y }
  if (covered(here) === 0) return here

  // Any best spot touches the edge of a mark or of the screen on each axis, or
  // has not moved along it at all.
  const right = bounds.x + bounds.width - panel.width
  const bottom = bounds.y + bounds.height - panel.height
  const across = [here.x, bounds.x, right, ...keep.flatMap((r) => [r.x - panel.width, r.x + r.width])]
  const down = [here.y, bounds.y, bottom, ...keep.flatMap((r) => [r.y - panel.height, r.y + r.height])]

  let best = { at: here, covered: covered(here), far: 0 }
  for (const x of across) {
    for (const y of down) {
      const at = { x: clamp(x, bounds.x, right), y: clamp(y, bounds.y, bottom) }
      const next = { at, covered: covered(at), far: Math.hypot(at.x - here.x, at.y - here.y) }
      if (next.covered < best.covered || (next.covered === best.covered && next.far < best.far)) best = next
    }
  }
  return best.at
}

function overlap(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return Math.max(0, width) * Math.max(0, height)
}

function clamp(value: number, low: number, high: number): number {
  // `high` can fall below `low` on a display smaller than the panel; the low
  // edge wins there, so the top-left stays visible rather than the panel
  // being pushed off the opposite side.
  return Math.max(low, Math.min(value, Math.max(low, high)))
}
