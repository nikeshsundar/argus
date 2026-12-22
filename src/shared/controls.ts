import type { AgentAction, ScreenSize } from './agent'

/**
 * Exact targeting, from what Windows knows rather than what a model can see.
 *
 * A model reading a screenshot is good at "the Settings button" and only fair
 * at where its middle is: it answers on a 1000-point grid from a shrunken
 * picture. Windows keeps a list of every control with its real name and exact
 * rectangle, for screen readers. So the model says WHICH control, and this
 * decides WHERE - matching the words it read against the names Windows has.
 *
 * It only ever refines. With no confident match the model's own point stands,
 * so an app that tells Windows nothing works exactly as it did before.
 */
export interface Control {
  name: string
  /** UI Automation's name for the kind of control: "Button", "Hyperlink"... */
  kind: string
  /** Physical pixels, relative to the display that was captured. */
  x: number
  y: number
  width: number
  height: number
}

export interface Found {
  control: Control
  /** Centre of the control, in physical pixels. */
  x: number
  y: number
}

export interface AimOptions {
  /**
   * Accept a control with exactly this name wherever it is, if it is the only
   * one. For replays: the point was recorded another day, and the window may
   * have moved since - which is the very thing this is there to survive.
   */
  anywhere?: boolean
}

/** Lowercase words only: "&Save As…  Ctrl+S" and "save as" are one control. */
export function normaliseLabel(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\b(?:ctrl|alt|shift|win)\s*\+\s*\S+/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

/** 0 to 1: how likely these two labels name the same control. */
export function labelMatch(wanted: string, name: string): number {
  const a = normaliseLabel(wanted)
  const b = normaliseLabel(name)
  if (!a || !b) return 0
  if (a === b) return 1

  const left = a.split(' ')
  const right = b.split(' ')
  // "Settings" for "Settings, opens in a new window": the name leads with it.
  if (b.startsWith(`${a} `) || a.startsWith(`${b} `)) {
    return 0.75 + 0.2 * (Math.min(left.length, right.length) / Math.max(left.length, right.length))
  }

  const shared = left.filter((word) => right.includes(word)).length
  return (0.9 * (2 * shared)) / (left.length + right.length)
}

/** Below this, two labels merely share a word. */
const MIN_MATCH = 0.7

/** How far the model's point may be from a control it named, as a share of the screen. */
const REACH_EXACT = 0.3
const REACH_CLOSE = 0.12

function distanceTo(control: Control, x: number, y: number): number {
  const dx = Math.max(control.x - x, 0, x - (control.x + control.width))
  const dy = Math.max(control.y - y, 0, y - (control.y + control.height))
  return Math.hypot(dx, dy)
}

/**
 * The control the model meant, or null to trust its point as it is.
 *
 * Distance matters as much as the words. A page can hold six "Edit" links, and
 * the model's aim, however rough, is what says which one - so a near match
 * beats a far one, and a perfect name on the other side of the screen is
 * treated as a different control that happens to share it.
 */
export function findControl(
  wanted: string | undefined,
  point: { x: number; y: number },
  controls: readonly Control[],
  screen: ScreenSize,
  options: AimOptions = {}
): Found | null {
  if (!wanted || !normaliseLabel(wanted)) return null

  if (options.anywhere) {
    const exact = controls.filter((control) => labelMatch(wanted, control.name) >= 0.95)
    // One and only one, or its place on screen still has to decide.
    if (exact.length === 1) return { control: exact[0]!, ...centreOf(exact[0]!, screen) }
  }

  const reach = Math.hypot(screen.width, screen.height)

  let best: Control | null = null
  let bestScore = -Infinity
  for (const control of controls) {
    const match = labelMatch(wanted, control.name)
    if (match < MIN_MATCH) continue
    const away = distanceTo(control, point.x, point.y) / reach
    if (away > (match >= 0.95 ? REACH_EXACT : REACH_CLOSE)) continue

    // Nested controls share a name (a list item and the link inside it). The
    // smaller one is the thing itself, so size settles what is otherwise a tie.
    const size = (control.width * control.height) / (screen.width * screen.height)
    const score = match - away * 2 - Math.min(size, 0.5) * 0.2
    if (score > bestScore) {
      best = control
      bestScore = score
    }
  }
  return best ? { control: best, ...centreOf(best, screen) } : null
}

/**
 * The visible middle of a control.
 *
 * Clipped to the screen first: a row half scrolled out of view has its true
 * centre off the edge, where a click lands on nothing or on the taskbar.
 */
function centreOf(control: Control, screen: ScreenSize): { x: number; y: number } {
  const left = Math.max(0, control.x)
  const top = Math.max(0, control.y)
  const right = Math.min(screen.width, control.x + control.width)
  const bottom = Math.min(screen.height, control.y + control.height)
  return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) }
}

/** The smallest control under a point: what a click there would actually hit. */
export function controlAt(
  point: { x: number; y: number },
  controls: readonly Control[]
): Control | null {
  let found: Control | null = null
  for (const control of controls) {
    if (distanceTo(control, point.x, point.y) > 0) continue
    if (!found || control.width * control.height < found.width * found.height) found = control
  }
  return found
}

/** Kinds that do something when clicked, whose name says what. */
const PRESSABLE = new Set(['Button', 'SplitButton', 'MenuItem', 'Hyperlink'])

/**
 * The name of the button a click will land on, if Windows can say.
 *
 * Read by the safety check. The model describes its own clicks, so one it
 * mislabels - or is talked into mislabelling by text on a page - used to pass
 * as harmless. The name on the button is not the model's word for anything.
 *
 * Long names are left out: "How to delete a file" is an article, not a button.
 */
export function pressedName(
  point: { x: number; y: number },
  controls: readonly Control[]
): string | null {
  const hit = controlAt(point, controls)
  if (!hit || !PRESSABLE.has(hit.kind)) return null
  const name = hit.name.trim()
  return name && normaliseLabel(name).split(' ').length <= 4 ? name : null
}

/** Pixels back onto the 0-1000 grid. Not rounded, so nothing is lost on the way. */
export function toGrid(point: { x: number; y: number }, screen: ScreenSize): { x: number; y: number } {
  return {
    x: (point.x / Math.max(1, screen.width - 1)) * 1000,
    y: (point.y / Math.max(1, screen.height - 1)) * 1000
  }
}

/** The pixel a grid coordinate means, without `toScreenPoint`'s clamping rules. */
function toPixels(x: number, y: number, screen: ScreenSize): { x: number; y: number } {
  return { x: (x / 1000) * (screen.width - 1), y: (y / 1000) * (screen.height - 1) }
}

/**
 * Moves an action onto the real control, and records what is really there.
 *
 * Returns the action unchanged when it does not point at anything, or when
 * Windows had nothing to add.
 */
export function aimAction(
  action: AgentAction,
  controls: readonly Control[],
  screen: ScreenSize,
  options: AimOptions = {}
): AgentAction {
  if (action.type !== 'click' && action.type !== 'typeInto') return action
  if (controls.length === 0) return action

  const point = toPixels(action.x, action.y, screen)
  const found = findControl(action.target, point, controls, screen, options)
  const aimed = found ? { ...action, ...toGrid(found, screen) } : action
  if (aimed.type !== 'click') return aimed

  const presses = pressedName(found ?? point, controls)
  return presses ? { ...aimed, presses } : aimed
}

/**
 * Looks for something among these controls, and once more on a fresh read.
 *
 * Chrome and everything built on it only start describing a page once somebody
 * has asked, so the first read of a browser finds the toolbar and nothing of
 * the page. By the time a model has answered, a second one finds it all.
 */
export async function lookTwice<T>(
  controls: Control[],
  readAgain: () => Promise<Control[]>,
  look: (controls: Control[]) => T | null
): Promise<T | null> {
  return look(controls) ?? look(await readAgain())
}
