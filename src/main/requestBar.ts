import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import { fitsOnDisplay, restingSpot, stepAside, type Rect } from '../shared/anchor'
import type { MemoryIndicator, OpenedEvent } from '../shared/types'
import { rememberWindow, returnToWindow } from './activeWindow'
import { isRecording, retentionMinutes } from './screenMemory'

/** The pill plus the room its shadow and glow need around it. */
const WIDTH = 780
const HEIGHT = 134
/** That room: the margin of `.bar` in styles.css. */
const MARGIN = { x: 30, top: 26, bottom: 44 }

/** Longest to wait for the bar to redraw before showing it regardless. */
const PAINT_MS = 160

let win: BrowserWindow | null = null

export function createRequestBar(): BrowserWindow {
  win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    // Draggable, so it can be parked anywhere rather than always sitting in
    // the middle of whatever the user is reading.
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // 'screen-saver' keeps the bar above fullscreen apps and other always-on-top windows.
  win.setAlwaysOnTop(true, 'screen-saver')

  // Deliberately no hide-on-blur. Answers are meant to be read while working in
  // another window, so the bar closes only on an explicit dismiss: the × button,
  // Escape twice, or the hotkey.

  win.on('moved', () => {
    if (!win || win.isDestroyed()) return
    const { x, y } = win.getBounds()
    lastPosition = { x, y }
  })

  // The picture behind the glass belongs to the screen, not to the bar, so it
  // has to slide the other way as the bar is dragged.
  win.on('move', () => {
    if (!win || win.isDestroyed()) return
    const { x, y } = win.getBounds()
    win.webContents.send('argus:moved', { x, y })
  })

  ipcMain.on('argus:painted', reveal)

  // The dev-server URL is honoured only in development. A packaged build always
  // loads its own bundled file, so a stray ELECTRON_RENDERER_URL in the
  // environment cannot point the renderer at a remote page.
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

/** Where the user last dragged the bar, so it reopens where they left it. */
let lastPosition: { x: number; y: number } | null = null

/**
 * The size last asked for, which is not always the size read back: on a display
 * scaled to 125% Windows rounds up. Setting a size that was read back would
 * make the bar a little wider every time its answer grew.
 */
let size = { width: WIDTH, height: HEIGHT }

/** The window as asked for, at the place it is now. */
function place(bar: BrowserWindow): Rect {
  const { x, y } = bar.getBounds()
  return { x, y, ...size }
}

/** What Argus has drawn on the screen, which the bar must not sit on top of. */
let drawn: Rect[] = []

/** Moves the bar onto the display the cursor is on, then shows and focuses it. */
export function showRequestBar(payload: OpenedEvent): void {
  if (!win || win.isDestroyed()) return

  const cursor = screen.getCursorScreenPoint()
  const { workArea } = screen.getDisplayNearestPoint(cursor)
  const width = Math.min(WIDTH, workArea.width)
  // Always opened at its smallest: the page asks for the height it needs before
  // it says it can be seen. A tall answer last time must not decide where the
  // bar goes this time.
  const panel = { width, height: HEIGHT }

  // A position the user chose by dragging outranks anything computed. Opening
  // somewhere else every time would be overriding them, which is worse than
  // never having anchored to the pointer in the first place.
  const parked = lastPosition !== null && fitsOnDisplay(lastPosition, panel, workArea)

  // Otherwise the same place every time, so it can be typed into without being
  // looked for.
  const position = parked ? lastPosition! : restingSpot(panel, workArea)

  stay()
  drawn = []
  clearInterval(gliding)
  size = panel
  win.setBounds({ x: Math.round(position.x), y: Math.round(position.y), ...size })

  // A window comes back showing the last thing it drew, which here is the last
  // answer. It stays see-through until the page says it has drawn the new one.
  win.setOpacity(0)
  clearTimeout(revealTimer)
  revealTimer = setTimeout(reveal, PAINT_MS)

  // Not when it is one of ours: that is not where they were working.
  if (!win.isVisible() && !BrowserWindow.getFocusedWindow()) rememberWindow()
  win.showInactive()
  // Above any other pinned window, which "always on top" does not promise.
  win.moveTop()
  win.focus()
  // The recording indicator is attached here rather than by each caller, so
  // there is no way to open the bar without it: a screen recorder that is only
  // sometimes advertised is worse than one that never is.
  const at = win.getBounds()
  win.webContents.send('argus:opened', {
    ...payload,
    at: { x: at.x, y: at.y },
    memory: memoryIndicator()
  })
}

let revealTimer: NodeJS.Timeout | undefined

function reveal(): void {
  clearTimeout(revealTimer)
  if (win && !win.isDestroyed()) win.setOpacity(1)
}

/**
 * Grows or shrinks the bar to fit its content, so a one-line answer doesn't sit
 * in a tall empty panel and a longer one isn't clipped.
 */
export function resizeRequestBar(contentHeight: number): void {
  if (!win || win.isDestroyed()) return

  const current = place(win)
  const { workArea } = screen.getDisplayMatching(current)
  const maxHeight = Math.round(workArea.height * 0.85)
  const height = Math.min(Math.max(Math.round(contentHeight), HEIGHT), maxHeight)
  if (current.height === height) return

  // Dragged low, an answer would grow off the bottom of the screen. Lift the
  // bar just enough to keep it on.
  const lowest = workArea.y + workArea.height - height
  const next = { ...current, y: Math.max(workArea.y, Math.min(current.y, lowest)), height }
  size = { width: current.width, height }
  clearInterval(gliding)
  win.setBounds({ ...next, ...clearSpot(next) })
}

/**
 * Moves the bar off anything Argus has drawn, and keeps it off as the answer
 * grows. An empty list lets it be anywhere again; it does not move it back.
 */
export function keepBarClearOf(marks: Rect[]): void {
  drawn = marks
  if (!win || win.isDestroyed() || !win.isVisible()) return
  const from = place(win)
  const to = clearSpot(from)
  if (to.x === from.x && to.y === from.y) return

  // Slid rather than jumped: it is being read, and has to be followed.
  const began = Date.now()
  clearInterval(gliding)
  gliding = setInterval(() => {
    const part = Math.min(1, (Date.now() - began) / SLIDE_MS)
    if (part === 1 || !win || win.isDestroyed()) clearInterval(gliding)
    if (!win || win.isDestroyed()) return
    const eased = 1 - (1 - part) ** 3
    win.setBounds({
      ...from,
      x: Math.round(from.x + (to.x - from.x) * eased),
      y: Math.round(from.y + (to.y - from.y) * eased)
    })
  }, 12)
}

const SLIDE_MS = 260
let gliding: NodeJS.Timeout | undefined

/** Measured from the bar that can be seen, not from the window's blank margins. */
function clearSpot(bounds: Rect): { x: number; y: number } {
  if (drawn.length === 0) return { x: bounds.x, y: bounds.y }
  const { workArea } = screen.getDisplayMatching(bounds)
  const at = stepAside(
    {
      x: bounds.x + MARGIN.x,
      y: bounds.y + MARGIN.top,
      width: bounds.width - MARGIN.x * 2,
      height: bounds.height - MARGIN.top - MARGIN.bottom
    },
    drawn,
    workArea
  )
  return { x: Math.round(at.x - MARGIN.x), y: Math.round(at.y - MARGIN.top) }
}

/** Long enough to see where it went, and over before it is in the way. */
const LEAVE_MS = 150
let leaving: NodeJS.Timeout | undefined

/**
 * Closes the bar for someone who asked for it to go: it folds away.
 *
 * It counts as gone from the first moment. The keyboard is back where it was
 * and clicks go through, so nothing has to wait for the end of an animation.
 */
export function dismissRequestBar(): void {
  if (!win || win.isDestroyed() || !win.isVisible() || leaving) return
  const hadKeyboard = win.isFocused()
  win.setIgnoreMouseEvents(true)
  win.webContents.send('argus:leaving')
  leaving = setTimeout(hideRequestBar, LEAVE_MS)
  if (hadKeyboard) void returnToWindow()
}

/** Closes the bar this instant, for when the next thing is a picture of the screen. */
export function hideRequestBar(): void {
  if (!win || win.isDestroyed()) return
  stay()
  if (!win.isVisible()) return
  // Someone who clicked into another window has already chosen where to be.
  const hadKeyboard = win.isFocused()
  win.hide()
  if (hadKeyboard) void returnToWindow()
}

export function isRequestBarVisible(): boolean {
  return Boolean(win && !win.isDestroyed() && win.isVisible() && !leaving)
}

/** Takes back a goodbye that is still being said. */
function stay(): void {
  if (!leaving) return
  clearTimeout(leaving)
  leaving = undefined
  win?.setIgnoreMouseEvents(false)
}

export function getRequestBar(): BrowserWindow | null {
  return win
}

/** What the bar's recording pill shows. */
function memoryIndicator(): MemoryIndicator {
  const recording = isRecording()
  return { recording, label: recording ? `${retentionMinutes()}m` : '' }
}
