import type { ScreenSize } from './agent'
import type { Rect } from './anchor'
import { controlAt, findControl, labelMatch, type Control } from './controls'
import type { TeachStep } from './teach'

/**
 * The parts of a lesson that need no model.
 *
 * A lesson goes wrong in two ways: it points at something that is not there, or
 * it moves on before the learner has. Both are questions with real answers.
 * Windows knows which controls exist and where the text cursor is, and the
 * keyboard hook knows whether the command has been typed yet. So the model says
 * what to do, and everything here decides where that is and when it is done.
 */

/** What Windows says is on the screen. */
export interface Scene {
  title: string
  app: string
  controls: SceneControl[]
  /** What the keyboard is going to, if anything. */
  focus: Control | null
  /** Where the next typed letter will appear. */
  caret: Rect | null
}

export interface SceneControl extends Control {
  taskbar: boolean
}

export const EMPTY_SCENE: Scene = { title: '', app: '', controls: [], focus: null, caret: null }

// ---- Telling the model what is really there --------------------------------

const MAX_LISTED = 140
const MAX_LISTED_TASKBAR = 24
/** Marks the text, so an old list can be told from the current one and dropped. */
export const SCENE_HEADING = 'ON SCREEN NOW, reported by Windows'

/**
 * The scene as text, with each control numbered.
 *
 * Choosing from a list is a different task from describing a picture. A model
 * asked where a button is will always produce a place; one asked which of these
 * it means can only name something that exists.
 */
export function sceneForModel(scene: Scene, size: ScreenSize): { text: string; numbered: SceneControl[] } {
  const seen = new Set<string>()
  const visible = scene.controls.filter((control) => {
    const { x, y, width, height } = control
    if (x + width <= 0 || y + height <= 0 || x >= size.width || y >= size.height) return false
    // A list row and the link in it are often the same words in the same place.
    const key = `${control.name}|${Math.round(x / 8)}|${Math.round(y / 8)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const numbered = [
    ...visible.filter((one) => !one.taskbar).slice(0, MAX_LISTED),
    ...visible.filter((one) => one.taskbar).slice(0, MAX_LISTED_TASKBAR)
  ]

  const grid = (value: number, of: number): number => Math.round(Math.min(1, Math.max(0, value / of)) * 1000)
  const line = (control: Control): string => {
    const name = control.name.replace(/\s+/g, ' ').trim().slice(0, 70)
    const at = `${grid(control.x + control.width / 2, size.width)},${grid(control.y + control.height / 2, size.height)}`
    return `${control.kind} ${name ? `"${name}"` : '(no name)'} @${at}`
  }

  const lines = [`${SCENE_HEADING}:`]
  if (scene.title || scene.app) lines.push(`Window in front: "${scene.title}" (${scene.app || 'unknown program'})`)
  if (scene.focus) lines.push(`The keyboard goes to: ${line(scene.focus)}`)
  if (numbered.length === 0) {
    lines.push('This window reports no controls. Go by the screenshot, and prefer keyboard steps.')
  } else {
    lines.push('Controls (number. kind "name" @x,y):')
    let taskbar = false
    numbered.forEach((control, index) => {
      if (control.taskbar && !taskbar) lines.push('Taskbar:')
      taskbar = control.taskbar
      lines.push(`${index + 1}. ${line(control)}`)
    })
  }
  return { text: lines.join('\n'), numbered }
}

// ---- Where to point --------------------------------------------------------

export interface Aim {
  /** Where the hand goes, in the display's physical pixels. Null points at nothing. */
  point: { x: number; y: number } | null
  /** What to light up: the control itself, or the line being typed on. */
  box: Rect | null
  /** False when this is only the model's reading of the picture. */
  sure: boolean
  control: Control | null
  /** Why this step should not be shown at all: it names something that is not there. */
  doubt?: string
}

const NOWHERE: Aim = { point: null, box: null, sure: true, control: null }
const TYPED_INTO = new Set(['Edit', 'ComboBox', 'Document', 'Spinner'])
/** Enough reported controls that a missing one means missing, not unreported. */
const REPORTS_ITSELF = 8

export const isClickStep = (step: Pick<TeachStep, 'action'>): boolean =>
  step.action === 'click' || step.action === 'double_click' || step.action === 'right_click'

export function aimStep(
  step: TeachStep,
  numbered: readonly SceneControl[],
  scene: Scene,
  size: ScreenSize
): Aim {
  if (step.action === 'keys' || step.action === 'scroll') return NOWHERE

  const seen =
    typeof step.x === 'number' && typeof step.y === 'number'
      ? { x: (step.x / 1000) * size.width, y: (step.y / 1000) * size.height }
      : null
  const chosen = step.control ? (numbered[step.control - 1] ?? null) : null
  return step.action === 'type'
    ? aimTyping(step, chosen, seen, scene, size)
    : aimAtControl(step, chosen, seen, scene, size)
}

/**
 * Typing goes where the text cursor is, whatever the step calls the place.
 *
 * "Type it in the Command Prompt" used to be matched by name like a click, and
 * the thing on screen called Command Prompt is the tab at the top of the window.
 * So only something that can be typed into counts here.
 */
function aimTyping(
  step: TeachStep,
  chosen: SceneControl | null,
  seen: { x: number; y: number } | null,
  scene: Scene,
  size: ScreenSize
): Aim {
  const { focus, caret } = scene
  const box = chosen && TYPED_INTO.has(chosen.kind) ? chosen : null
  const named = box ?? editableNamed(step.target, seen, scene, size)
  // Another box than the one with the keyboard: they have to click into it.
  if (named && !(focus && sameRect(named, focus))) {
    if (!(caret && inside(centre(caret), named, 0))) return onControl(named, size)
  }

  const typable = focus && (caret || TYPED_INTO.has(focus.kind)) ? focus : null
  if (typable && (named || !seen || inside(seen, typable, size.width * 0.04) || !box)) {
    if (!caret) return onControl(typable, size)
    // One line of it, starting at the cursor. All of a terminal is not a target.
    const letter = Math.max(8, caret.width)
    const wanted = Math.max(220, ((step.text?.length ?? 0) + 2) * letter)
    const right = Math.min(size.width, typable.x + typable.width)
    return {
      point: { x: Math.round(caret.x), y: Math.round(caret.y + caret.height / 2) },
      box: {
        x: caret.x - 6,
        y: caret.y - 5,
        width: Math.max(24, Math.min(wanted, right - caret.x + 6)),
        height: caret.height + 10
      },
      sure: true,
      control: typable
    }
  }
  if (named) return onControl(named, size)
  return { point: seen && round(seen), box: null, sure: false, control: null }
}

function aimAtControl(
  step: TeachStep,
  chosen: SceneControl | null,
  seen: { x: number; y: number } | null,
  scene: Scene,
  size: ScreenSize
): Aim {
  // A number is only as good as the words given with it: one that says
  // "Create" beside the number of "Cancel" has lost its place in the list.
  if (chosen && chosen.kind !== 'Document') {
    const agrees =
      !step.target ||
      labelMatch(step.target, chosen.name) >= 0.5 ||
      (seen !== null && inside(seen, chosen, size.width * 0.02))
    if (agrees) return onControl(chosen, size)
  }

  const middle = { x: size.width / 2, y: size.height / 2 }
  // Not the page as a whole, which shares its name with the tab it is in.
  const parts = scene.controls.filter((one) => one.kind !== 'Document')
  const found = step.target ? findControl(step.target, seen ?? middle, parts, size, { anywhere: true }) : null
  if (found) return onControl(found.control, size)

  if (!seen) {
    if (step.action === 'look') return NOWHERE
    return { ...NOWHERE, sure: false, doubt: 'You named no control from the list and gave no position.' }
  }

  // An icon the model could not name. Windows may know what is there anyway.
  const under = controlAt(seen, parts)
  if (!step.target && under && under.width * under.height < size.width * size.height * 0.04) {
    return onControl(under, size)
  }

  const doubt =
    step.action !== 'look' && step.target && scene.controls.length >= REPORTS_ITSELF
      ? `Nothing on this screen is called "${step.target}".`
      : undefined
  return { point: round(seen), box: null, sure: false, control: null, ...(doubt ? { doubt } : {}) }
}

/**
 * The same step on a later screen, or null if what it needs has gone.
 *
 * Several steps can be given from one screenshot. Each one after the first is
 * shown only once its control has been found again, by name, where it is now.
 * The one on screen is looked for again too, so the light stays on a button
 * that has been scrolled.
 */
export function aimAgain(before: Aim, step: TeachStep, scene: Scene, size: ScreenSize): Aim | null {
  if (step.action === 'keys') return NOWHERE
  const was = before.control
  if (!was || step.action === 'look' || step.action === 'scroll') return null
  if (!was.name.trim()) {
    const same = scene.controls.find((one) => one.kind === was.kind && sameRect(one, was))
    return same ? onControl(same, size) : null
  }
  if (step.action === 'type') {
    const again = aimTyping({ ...step, target: was.name }, null, null, scene, size)
    return again.control && labelMatch(was.name, again.control.name) >= 0.95 ? again : null
  }
  const now = scene.controls.filter((one) => one.kind === was.kind && labelMatch(was.name, one.name) >= 0.95)
  const nearest = now.sort((a, b) => apart(a, was) - apart(b, was))[0]
  return nearest ? onControl(nearest, size) : null
}

/** Close enough that moving the light would only make it twitch. */
export function sameAim(a: Aim, b: Aim): boolean {
  if (!a.box || !b.box) return a.box === b.box
  return Math.abs(a.box.x - b.box.x) + Math.abs(a.box.y - b.box.y) <= 4 && sameRect(a.box, b.box)
}

/** Whether a click landed on what was pointed at. */
export function hitTarget(click: { x: number; y: number }, aim: Aim): boolean {
  if (!aim.point) return true
  // Next to the right button is the wrong button, once its edges are known.
  if (aim.control) return inside(click, aim.control, 8)
  return Math.hypot(click.x - aim.point.x, click.y - aim.point.y) <= 60
}

function onControl(control: Control, size: ScreenSize): Aim {
  const left = Math.max(0, control.x)
  const top = Math.max(0, control.y)
  const right = Math.min(size.width, control.x + control.width)
  const bottom = Math.min(size.height, control.y + control.height)
  return {
    point: { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) },
    box: { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) },
    sure: true,
    control
  }
}

function editableNamed(
  target: string | undefined,
  seen: { x: number; y: number } | null,
  scene: Scene,
  size: ScreenSize
): Control | null {
  const boxes = scene.controls.filter((one) => TYPED_INTO.has(one.kind))
  const middle = { x: size.width / 2, y: size.height / 2 }
  const byName = target ? findControl(target, seen ?? middle, boxes, size, { anywhere: true }) : null
  if (byName) return byName.control
  // A page is one big Document, and pointing into it says nothing.
  return seen ? controlAt(seen, boxes.filter((one) => one.kind !== 'Document')) : null
}

const centre = (r: Rect): { x: number; y: number } => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
const round = (p: { x: number; y: number }): { x: number; y: number } => ({ x: Math.round(p.x), y: Math.round(p.y) })
const inside = (p: { x: number; y: number }, r: Rect, slack: number): boolean =>
  p.x >= r.x - slack && p.x <= r.x + r.width + slack && p.y >= r.y - slack && p.y <= r.y + r.height + slack
const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) <= 12 && Math.abs(a.y - b.y) <= 12 && Math.abs(a.width - b.width) <= 24 && Math.abs(a.height - b.height) <= 24
const apart = (a: Rect, b: Rect): number => Math.hypot(centre(a).x - centre(b).x, centre(a).y - centre(b).y)

/** "at the top right of the screen", for someone who is looking in the wrong place. */
export function whereabouts(point: { x: number; y: number }, size: ScreenSize): string {
  const row = point.y < size.height / 3 ? 'top' : point.y > (size.height * 2) / 3 ? 'bottom' : ''
  const column = point.x < size.width / 3 ? 'left' : point.x > (size.width * 2) / 3 ? 'right' : ''
  if (!row && !column) return 'in the middle of the screen'
  return `${row ? 'at' : 'on'} the ${[row, column].filter(Boolean).join(' ')} of the screen`
}

// ---- When a step is done ---------------------------------------------------

/** Input as the watcher sees it. Letters arrive as key names and are only counted. */
export type StepInput =
  | { type: 'keydown' | 'keyup'; key: string }
  | { type: 'mousedown' | 'mouseup'; x: number; y: number; button: number }
  | { type: 'wheel' }

export type StepVerdict =
  /** Where decides whether it was the right thing, and that is not known here. */
  | { kind: 'clicked'; x: number; y: number }
  | { kind: 'done'; how: 'typed' | 'pressed' | 'scrolled' | 'told' }

export interface StepWatcher {
  input(event: StepInput, now: number): StepVerdict | null
  /** How long a silence would settle it, or null while silence means nothing. */
  quietAfter(): number | null
  /** That silence has passed. */
  quiet(): StepVerdict | null
  /** Letters typed so far, and whether only Enter is missing. */
  progress(): { typed: number; needsEnter: boolean }
  /** Forgets keys held down, for when the keyboard went somewhere else. */
  letGo(): void
}

const MODIFIERS = new Set(['Ctrl', 'Shift', 'Alt', 'Win'])
/** A hand resting on a mouse moves it a little as it clicks. */
const CLICK_SLIP_PX = 14
const DOUBLE_CLICK_MS = 600
const TAP_MS = 600
/** Typed all of it and stopped. */
const TYPED_QUIET_MS = 900
/** Typed something, and there is no telling how much was meant. */
const PAUSED_QUIET_MS = 2600
/**
 * Typed most of it and stopped. An editor closes brackets and quotes and
 * indents by itself, so the last few letters may never be typed at all.
 */
const NEARLY_QUIET_MS = 4000
const NEARLY = 0.8
const SCROLLED_QUIET_MS = 800

/**
 * Watches for one step being done, and nothing else.
 *
 * Space used to mean "next" on every step, including the ones that ask for a
 * command with a space in it - so half of `python --version` moved the lesson
 * on. Now each kind of step waits for its own kind of input. Tapping Ctrl alone
 * moves on from any of them, because it does nothing anywhere else.
 */
export function createStepWatcher(step: Pick<TeachStep, 'action' | 'text' | 'submit' | 'keys'>): StepWatcher {
  const held = new Set<string>()
  const combos = (step.keys ?? []).map(parseCombo).filter((one) => one !== null)
  let next = 0
  let typed = 0
  let pasted = false
  let scrolled = false
  let ctrlDownAt = 0
  let ctrlAlone = false
  let winAlone = false
  let pressed: { x: number; y: number; button: number } | null = null
  let lastClickAt = 0

  const wanted = step.text?.length ?? 0
  const complete = (): boolean => pasted || (wanted > 0 && typed >= wanted)

  const pressCombo = (key: string | null): StepVerdict | null => {
    const combo = combos[next]
    if (!combo || combo.key !== key) return null
    if (combo.mods.size !== held.size || [...combo.mods].some((mod) => !held.has(mod))) return null
    next++
    return next === combos.length ? { kind: 'done', how: 'pressed' } : null
  }

  const keydown = (key: string, now: number): StepVerdict | null => {
    if (MODIFIERS.has(key)) {
      // Held keys repeat. Only the first press is one.
      if (held.has(key)) return null
      ctrlAlone = key === 'Ctrl' && held.size === 0
      winAlone = key === 'Win' && held.size === 0
      ctrlDownAt = now
      held.add(key)
      return null
    }
    ctrlAlone = false
    winAlone = false
    if (step.action === 'keys') return pressCombo(key)
    if (step.action !== 'type') return null

    const shortcut = held.has('Ctrl') || held.has('Win') || held.has('Alt')
    if (shortcut) {
      // AltGr types letters, and arrives as Ctrl and Alt together.
      if (held.has('Ctrl') && held.has('Alt') && isLetter(key)) typed++
      else if (held.has('Ctrl') && key === 'V') pasted = true
      return null
    }
    if (key === 'Enter') {
      if (step.submit !== false) return { kind: 'done', how: 'typed' }
      // A new line, in something with more than one.
      typed++
      return null
    }
    if (key === 'Backspace') typed = Math.max(0, typed - 1)
    else if (isLetter(key)) typed++
    return null
  }

  const keyup = (key: string, now: number): StepVerdict | null => {
    if (!MODIFIERS.has(key)) return null
    const tapped = ctrlAlone && key === 'Ctrl' && now - ctrlDownAt < TAP_MS
    const win = winAlone && key === 'Win'
    held.delete(key)
    ctrlAlone = false
    winAlone = false
    if (tapped) return { kind: 'done', how: 'told' }
    if (win && step.action === 'keys') {
      const combo = combos[next]
      if (combo && combo.key === null && combo.mods.size === 1 && combo.mods.has('Win')) {
        next++
        if (next === combos.length) return { kind: 'done', how: 'pressed' }
      }
    }
    return null
  }

  return {
    input(event, now) {
      switch (event.type) {
        case 'keydown':
          return keydown(event.key, now)
        case 'keyup':
          return keyup(event.key, now)
        case 'wheel':
          ctrlAlone = false
          if (step.action === 'scroll') scrolled = true
          return null
        case 'mousedown':
          ctrlAlone = false
          pressed = { x: event.x, y: event.y, button: event.button }
          return null
        case 'mouseup': {
          const from = pressed
          pressed = null
          if (!from || from.button !== event.button) return null
          if (Math.hypot(event.x - from.x, event.y - from.y) > CLICK_SLIP_PX) return null
          if (step.action === 'look') return { kind: 'done', how: 'told' }
          if (!isClickStep(step)) return null
          if (event.button !== (step.action === 'right_click' ? 2 : 1)) return null
          if (step.action === 'double_click' && now - lastClickAt > DOUBLE_CLICK_MS) {
            lastClickAt = now
            return null
          }
          return { kind: 'clicked', x: event.x, y: event.y }
        }
      }
    },

    quietAfter() {
      if (step.action === 'scroll') return scrolled ? SCROLLED_QUIET_MS : null
      if (step.action !== 'type' || step.submit) return null
      if (complete()) return TYPED_QUIET_MS
      if (wanted === 0) return typed > 0 ? PAUSED_QUIET_MS : null
      // Part of a known text is not a pause worth reading into. They are thinking.
      return typed >= wanted * NEARLY ? NEARLY_QUIET_MS : null
    },

    quiet() {
      if (this.quietAfter() === null) return null
      return { kind: 'done', how: step.action === 'scroll' ? 'scrolled' : 'typed' }
    },

    progress: () => ({ typed: pasted && wanted ? wanted : typed, needsEnter: Boolean(step.submit) && complete() }),

    letGo() {
      held.clear()
      ctrlAlone = false
      winAlone = false
      pressed = null
    }
  }
}

const PUNCTUATION = new Set([
  'Space', 'Semicolon', 'Equal', 'Comma', 'Minus', 'Period', 'Slash', 'Backquote',
  'BracketLeft', 'Backslash', 'BracketRight', 'Quote'
])

/** A key that puts one character on the screen. */
function isLetter(key: string): boolean {
  return key.length === 1 || PUNCTUATION.has(key) || /^Numpad(?:\d|Add|Subtract|Multiply|Divide|Decimal)$/.test(key)
}

const KEY_NAMES: Record<string, string> = {
  control: 'Ctrl', ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', option: 'Alt',
  win: 'Win', windows: 'Win', super: 'Win', meta: 'Win', cmd: 'Win',
  return: 'Enter', enter: 'Enter', del: 'Delete', delete: 'Delete', ins: 'Insert', insert: 'Insert',
  esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'Space', spacebar: 'Space', backspace: 'Backspace',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
  pageup: 'PageUp', pgup: 'PageUp', pagedown: 'PageDown', pgdn: 'PageDown', home: 'Home', end: 'End',
  printscreen: 'PrintScreen', prtsc: 'PrintScreen', prtscn: 'PrintScreen',
  ',': 'Comma', '.': 'Period', '/': 'Slash', ';': 'Semicolon', "'": 'Quote', '`': 'Backquote',
  '-': 'Minus', '=': 'Equal', plus: 'Equal', '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash'
}

/** "Ctrl+Shift+S" as the keys that have to be down. Null if it is not one Argus can watch for. */
export function parseCombo(text: string): { mods: Set<string>; key: string | null } | null {
  const parts = text.trim().split(/\s*\+\s*/).filter(Boolean)
  if (parts.length === 0) return null
  const mods = new Set<string>()
  let key: string | null = null
  for (const part of parts) {
    const name = KEY_NAMES[part.toLowerCase().replace(/\s+(?:key|arrow)$/, '')] ??
      (/^(?:f\d{1,2}|[a-z0-9])$/i.test(part) ? part.toUpperCase() : null)
    if (!name) return null
    if (MODIFIERS.has(name)) mods.add(name)
    else if (key) return null
    else key = name
  }
  // Ctrl by itself already means "next", and Escape already means "stop".
  if (key === 'Escape' || (key === null && !(mods.size === 1 && mods.has('Win')))) return null
  return { mods, key }
}

// ---- Whether anything happened ---------------------------------------------

/** How much of the picture is different, from 0 to 1. Both are BGRA, the same size. */
export function changedShare(before: Uint8Array, after: Uint8Array): number {
  if (before.length !== after.length || before.length === 0) return 1
  let changed = 0
  for (let i = 0; i < before.length; i += 4) {
    const difference =
      Math.abs(before[i]! - after[i]!) * 0.11 +
      Math.abs(before[i + 1]! - after[i + 1]!) * 0.59 +
      Math.abs(before[i + 2]! - after[i + 2]!) * 0.3
    if (difference > 10) changed++
  }
  return changed / (before.length / 4)
}

// ---- Where the card goes ---------------------------------------------------

/**
 * A spot for the card that hides neither the target nor what is being typed.
 *
 * It used to hang below and to the right of the pointer, always, which in a
 * terminal is on top of the very line it was talking about.
 */
export function placeCard(
  card: { width: number; height: number },
  box: Rect | null,
  screen: { width: number; height: number }
): { x: number; y: number; side: 'below' | 'above' | 'right' | 'left' | 'foot' } {
  const EDGE = 16
  const GAP = 22
  /** The banner's strip, kept clear when there is anywhere else to be. */
  const TOP = 74
  const maxX = Math.max(EDGE, screen.width - card.width - EDGE)
  const maxY = Math.max(EDGE, screen.height - card.height - EDGE)
  if (!box) {
    return { x: Math.round((screen.width - card.width) / 2), y: Math.max(EDGE, screen.height - card.height - 96), side: 'foot' }
  }

  const fit = (value: number, low: number, high: number): number => Math.round(Math.max(low, Math.min(value, Math.max(low, high))))
  const along = fit(box.x + Math.min(0, box.width / 2 - card.width / 2) + (box.width > card.width ? 0 : box.width / 2 - 40), EDGE, maxX)
  const level = fit(box.y + box.height / 2 - card.height / 2, TOP, maxY)
  const spots = [
    { side: 'below' as const, x: along, y: box.y + box.height + GAP, fits: box.y + box.height + GAP <= maxY },
    { side: 'above' as const, x: along, y: box.y - GAP - card.height, fits: box.y - GAP - card.height >= TOP },
    { side: 'right' as const, x: box.x + box.width + GAP, y: level, fits: box.x + box.width + GAP <= maxX },
    { side: 'left' as const, x: box.x - GAP - card.width, y: level, fits: box.x - GAP - card.width >= EDGE }
  ]
  const good = spots.find((spot) => spot.fits)
  if (good) return { x: Math.round(good.x), y: Math.round(good.y), side: good.side }
  // The target fills the screen. In its bottom corner, the least is hidden.
  return { x: maxX, y: maxY, side: 'foot' }
}
