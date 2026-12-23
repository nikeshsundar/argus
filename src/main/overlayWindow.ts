import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { release } from 'node:os'
import { join } from 'node:path'
import type { Rect } from '../shared/anchor'
import type { Aim } from '../shared/lesson'
import type { TeachStep } from '../shared/teach'
import type {
  AgentCursorEvent,
  AgentStepEvent,
  ApprovalDecision,
  ApprovalRequest,
  OverlayKind,
  PlacedMark,
  TeachButton,
  TeachNoteEvent,
  TeachStepEvent,
  TodoItem
} from '../shared/types'
import { physicalOrigin } from './controlReader'
import { setOverlayInteractiveState } from './overlayState'
import { agentIsActing } from './userPresence'

let win: BrowserWindow | null = null
let overlayReady = false
let overlayRequested = false
let overlayKind: OverlayKind = 'agent'

/**
 * Where the overlay currently sits, and at what DPI. Pointer coordinates arrive
 * from nut-js in physical pixels spanning the whole desktop; the overlay's own
 * CSS pixels are display-relative, so both offset and scale have to come off.
 */
let origin = { x: 0, y: 0 }
let scaleFactor = 1
/** The same corner in physical pixels. Not `origin * scaleFactor` once two displays differ in scale. */
let physical = { x: 0, y: 0 }

/**
 * A transparent, click-through frame drawn over the active display while the
 * agent has control. It exists so the machine never operates itself silently.
 */
function ensureOverlay(): BrowserWindow {
  if (win && !win.isDestroyed()) return win

  win = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  // Never intercept the user's clicks - they must stay in control of the
  // machine. `forward` still delivers mouse moves, which is how the to-do
  // pill and the approval card know the pointer has come onto them.
  win.setIgnoreMouseEvents(true, { forward: true })

  win.webContents.once('did-finish-load', () => {
    overlayReady = true
    win?.webContents.send('argus:overlay-kind', overlayKind, overlayRequested)
    if (overlayKind === 'draw') win?.webContents.send('argus:marks', marksShown)
    if (teachStepShown) win?.webContents.send('argus:teach-step', teachStepShown)
    if (overlayRequested && win && !win.isDestroyed()) win.showInactive()
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/overlay.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/overlay.html'))
  }

  return win
}

/**
 * Shows the overlay above everything, without taking focus.
 *
 * Showing alone is not enough: "always on top" is a band shared with every
 * other pinned window, and one pinned since would cover the drawing, the ghost
 * or - worst - an approval card the run is waiting on.
 */
function bringForward(overlay: BrowserWindow): void {
  overlay.showInactive()
  overlay.moveTop()
}

/**
 * `kind` decides how alarming the frame looks. Agent Mode is amber and says the
 * machine is being driven; Teach Mode is blue and says nothing will move on its
 * own - the difference matters, because only one of them takes the mouse.
 */
export function showOverlay(kind: OverlayKind = 'agent', displayId?: number): void {
  const overlay = ensureOverlay()
  overlayKind = kind
  overlayRequested = true
  // A lesson names its display: the one the picture was taken of, which is not
  // always where the pointer has got to since.
  const display =
    screen.getAllDisplays().find((one) => one.id === displayId) ??
    screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  origin = { x: display.bounds.x, y: display.bounds.y }
  physical = physicalOrigin(display.id)
  scaleFactor = display.scaleFactor
  overlay.setBounds(display.bounds)
  if (overlayReady) {
    // Between two parts of one task it goes for an instant. That is not an
    // arrival, and must not be announced as one.
    const fresh = !overlay.isVisible() && Date.now() - goneSince > STEPPED_OUT_MS
    overlay.webContents.send('argus:overlay-kind', kind, fresh)
    bringForward(overlay)
  }
}

let goneSince = 0
const STEPPED_OUT_MS = 1500

/** Windows 10 version 2004: the first that can leave a window out of a picture. */
const canCloak = process.platform === 'win32' && Number(release().split('.')[2]) >= 19041
/** One frame for Windows to act on it, and one to spare. */
const CLOAK_MS = 40
let looking = 0

/**
 * Takes a picture of the screen without the overlay in it.
 *
 * It used to be hidden and shown again round every screenshot, so the frame and
 * everything in it blinked at each step. This way it stays put for the person
 * watching. Only for that moment, though: left on, it would be missing from
 * their own screen recordings as well.
 */
export async function unseen<T>(look: () => Promise<T>): Promise<T> {
  const overlay = win
  if (!overlay || overlay.isDestroyed() || !overlay.isVisible()) return look()
  looking++
  try {
    if (canCloak) {
      overlay.setContentProtection(true)
      await new Promise((resolve) => setTimeout(resolve, CLOAK_MS))
    } else {
      overlay.hide()
    }
    return await look()
  } finally {
    looking--
    if (looking === 0 && !overlay.isDestroyed()) {
      if (canCloak) overlay.setContentProtection(false)
      else if (overlayRequested) bringForward(overlay)
    }
  }
}

const CHEER_MS = 2700

/** A lesson was finished. Over the bar, and gone by itself. */
export function cheer(): void {
  const overlay = ensureOverlay()
  if (!overlayReady || overlay.isVisible()) return
  overlayKind = 'cheer'
  overlayRequested = true
  overlay.setBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds)
  overlay.webContents.send('argus:overlay-kind', overlayKind, true)
  bringForward(overlay)
  setTimeout(() => {
    if (overlayKind === 'cheer') hideOverlay()
  }, CHEER_MS)
}

/** What is drawn now, kept for an overlay that is still loading its page. */
let marksShown: PlacedMark[] | null = null
let marksTimer: ReturnType<typeof setTimeout> | null = null
/** Long enough to read and act on; not so long it litters the next page. */
const MARKS_MS = 30_000

/**
 * Draws over one display. `marks` are in that display's physical pixels.
 *
 * The display is named rather than taken from the pointer: an answer takes a
 * moment, and by then the mouse may be on the other monitor.
 *
 * Returns where they are on the desktop, for the bar to keep off them.
 */
export function showMarks(marks: PlacedMark[], displayId: number): Rect[] {
  const overlay = ensureOverlay()
  const display = screen.getAllDisplays().find((one) => one.id === displayId) ?? screen.getPrimaryDisplay()
  overlayKind = 'draw'
  overlayRequested = true
  origin = { x: display.bounds.x, y: display.bounds.y }
  physical = physicalOrigin(display.id)
  scaleFactor = display.scaleFactor
  overlay.setBounds(display.bounds)
  marksShown = marks.map((mark) => ({
    ...mark,
    x: mark.x / scaleFactor,
    y: mark.y / scaleFactor,
    width: mark.width / scaleFactor,
    height: mark.height / scaleFactor
  }))
  if (overlayReady) {
    overlay.webContents.send('argus:overlay-kind', overlayKind)
    overlay.webContents.send('argus:marks', marksShown)
    bringForward(overlay)
  }
  if (marksTimer) clearTimeout(marksTimer)
  marksTimer = setTimeout(clearMarks, MARKS_MS)
  return marksShown.map(({ x, y, width, height }) => ({
    x: x + origin.x,
    y: y + origin.y,
    width,
    height
  }))
}

/** Rubs the drawing out. Leaves an agent or a lesson alone. */
export function clearMarks(): void {
  if (marksTimer) clearTimeout(marksTimer)
  marksTimer = null
  marksShown = null
  if (overlayKind === 'cheer') hideOverlay()
  if (overlayKind !== 'draw') return
  if (overlayReady && win && !win.isDestroyed()) win.webContents.send('argus:marks', null)
  hideOverlay()
}

/**
 * The step on screen now. The first lesson after Argus starts also creates the
 * overlay, and a quick answer can beat its page to it - which used to lose the
 * step and leave the learner waiting for a pointer that never came.
 */
let teachStepShown: TeachStepEvent | null = null

/** Puts a step on screen. `aim` is in the physical pixels of the overlay's display. */
export function updateTeachStep(step: TeachStep, aim: Aim, label: string): void {
  teachStepShown = { step, label, sure: aim.sure, ...onOverlay(aim) }
  if (overlayReady && win && !win.isDestroyed()) {
    win.webContents.send('argus:teach-step', teachStepShown)
  }
}

function onOverlay({ point, box }: Pick<Aim, 'point' | 'box'>): Pick<TeachStepEvent, 'point' | 'box'> {
  return {
    point: point && { x: point.x / scaleFactor, y: point.y / scaleFactor },
    box: box && {
      x: box.x / scaleFactor,
      y: box.y / scaleFactor,
      width: box.width / scaleFactor,
      height: box.height / scaleFactor
    }
  }
}

/** Keeps the light on something that has moved. Null when it cannot be seen. */
export function moveTeachStep(aim: Aim | null): void {
  if (!teachStepShown) return
  const at = onOverlay(aim ?? { point: null, box: null })
  teachStepShown = { ...teachStepShown, ...at }
  teachNote({ kind: 'moved', ...at })
}

/** Something about the step on screen: letters typed, a miss, a hit. */
export function teachNote(event: TeachNoteEvent): void {
  if (overlayReady && win && !win.isDestroyed()) win.webContents.send('argus:teach-note', event)
}

/** What the lesson is pointing at, on the desktop, for the bar to keep off it. */
export function teachTarget(): Rect | null {
  const at = teachStepShown
  if (!at) return null
  const box = at.box ?? (at.point && { x: at.point.x - 20, y: at.point.y - 20, width: 40, height: 40 })
  return box && { ...box, x: box.x + origin.x, y: box.y + origin.y }
}

/** Listens to the buttons on the lesson card. Returns the way to stop. */
export function onTeachButton(handler: (button: TeachButton) => void): () => void {
  const listener = (_event: unknown, button: TeachButton): void => handler(button)
  ipcMain.on('argus:teach-button', listener)
  return () => ipcMain.off('argus:teach-button', listener)
}

/** Takes the ghost cursor off screen - before a capture, and when the lesson ends. */
export function clearTeachStep(): void {
  teachStepShown = null
  if (!win || win.isDestroyed()) return
  win.webContents.send('argus:teach-step', null)
}

/** A passing note in the banner - "retrying" and the like - with no step count. */
export function noteOverlay(text: string): void {
  updateOverlay({ description: text, index: 0, max: 0 })
}

export function updateOverlay(event: AgentStepEvent): void {
  if (overlayReady && win && !win.isDestroyed()) win.webContents.send('argus:agent-step', event)
}

/**
 * Streams the pointer to the overlay so it can draw a halo around it.
 *
 * Skipped while the overlay is hidden - which is exactly when a screenshot is
 * being taken, keeping our own decoration out of what the model reads.
 */
export function reportCursor(x: number, y: number, phase: AgentCursorEvent['phase']): void {
  if (!overlayReady || !win || win.isDestroyed() || !win.isVisible()) return
  win.webContents.send('argus:agent-cursor', {
    x: (x - physical.x) / scaleFactor,
    y: (y - physical.y) / scaleFactor,
    phase
  } satisfies AgentCursorEvent)
}

/**
 * Switches the frame between "the machine is being driven" and "you have
 * control". Pass null to go back to driving.
 *
 * A different colour, not just different words: the frame is the one thing
 * telling someone whether their next click will collide with the agent's.
 */
export function setOverlayPaused(text: string | null): void {
  if (overlayReady && win && !win.isDestroyed()) win.webContents.send('argus:overlay-paused', text)
}

export function hideOverlay(): void {
  overlayRequested = false
  // A hidden overlay must come back click-through, whatever the pointer was
  // over when it went.
  setOverlayInteractiveState(false)
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true })
  if (win && !win.isDestroyed() && win.isVisible()) {
    win.hide()
    goneSince = Date.now()
  }
}

/** True while the frame is on screen - used to keep it out of screenshots. */
export function isOverlayVisible(): boolean {
  return Boolean(win && !win.isDestroyed() && win.isVisible())
}

/** The approval card on screen, if any, and how to settle it. */
let pendingApproval: { id: number; resolve: (decision: ApprovalDecision) => void } | null = null
let nextApprovalId = 1

ipcMain.on('argus:approval-answer', (_event, id: number, decision: ApprovalDecision) => {
  if (pendingApproval?.id !== id) return
  if (decision?.kind === 'allow') settleApproval({ kind: 'allow' })
  else if (decision?.kind === 'change' && typeof decision.note === 'string' && decision.note.trim()) {
    settleApproval({ kind: 'change', note: decision.note.trim().slice(0, 2000) })
  } else settleApproval({ kind: 'stop' })
})

// Only for typing a change request. Given back the moment the card closes, so
// the agent's next keystrokes reach the app, not this window.
ipcMain.on('argus:overlay-focus', (_event, focused: boolean) => {
  if (!win || win.isDestroyed()) return
  if (focused && pendingApproval) {
    win.setFocusable(true)
    win.setIgnoreMouseEvents(false)
    win.focus()
  } else {
    releaseFocus()
  }
})

function releaseFocus(): void {
  if (!win || win.isDestroyed() || !win.isFocusable()) return
  win.blur()
  win.setFocusable(false)
}

// Clicks pass through the overlay to the desktop everywhere except over the
// card. `forward` keeps mouse-move events arriving while clicks pass through,
// which is how the card knows the pointer has come onto it.
ipcMain.on('argus:overlay-interactive', (_event, interactive: boolean) => {
  if (!win || win.isDestroyed()) return
  // Never while the agent's own input is in flight: its pointer passing over
  // the to-do pill on the way to a click must not turn that click into a
  // click on the pill. An approval card is the exception - the agent is
  // waiting on it, so nothing of its own can be in flight.
  const allow = interactive && (pendingApproval !== null || !agentIsActing())
  setOverlayInteractiveState(allow)
  if (allow) win.setIgnoreMouseEvents(false)
  else win.setIgnoreMouseEvents(true, { forward: true })
})

/**
 * Shows the run's to-do list in the banner - or clears it with null.
 */
export function updateTodos(items: TodoItem[] | null): void {
  if (overlayReady && win && !win.isDestroyed()) win.webContents.send('argus:todos', items)
}

function settleApproval(decision: ApprovalDecision): void {
  const pending = pendingApproval
  if (!pending) return
  pendingApproval = null
  if (win && !win.isDestroyed()) {
    win.webContents.send('argus:approval', null)
    releaseFocus()
    setOverlayInteractiveState(false)
    win.setIgnoreMouseEvents(true, { forward: true })
  }
  pending.resolve(decision)
}

/** True while an approval card is waiting for an answer. */
export function isApprovalPending(): boolean {
  return pendingApproval !== null
}

/** True once the overlay can show an approval card. */
export function canAskInOverlay(): boolean {
  return overlayReady && Boolean(win && !win.isDestroyed())
}

/**
 * Shows an approval card under the banner and waits for an answer.
 *
 * The overlay is never focusable, so answering does not move keyboard focus
 * away from the app the agent is working in - a Ctrl+Enter approved in
 * Gmail still lands in Gmail. Resolves false if `signal` aborts, which is
 * what Escape does.
 */
export function requestApproval(
  request: Omit<ApprovalRequest, 'id'>,
  signal?: AbortSignal
): Promise<ApprovalDecision> {
  settleApproval({ kind: 'stop' })
  const overlay = ensureOverlay()
  showOverlay(overlayKind)

  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ kind: 'stop' })
    const id = nextApprovalId++
    const onAbort = (): void => settleApproval({ kind: 'stop' })
    signal?.addEventListener('abort', onAbort, { once: true })
    pendingApproval = {
      id,
      resolve: (decision) => {
        signal?.removeEventListener('abort', onAbort)
        resolve(decision)
      }
    }
    overlay.setIgnoreMouseEvents(true, { forward: true })
    overlay.webContents.send('argus:approval', { ...request, id } satisfies ApprovalRequest)
  })
}
