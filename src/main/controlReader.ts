import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import { app, screen } from 'electron'
import type { Control } from '../shared/controls'
import type { Capture } from './screenshot'

/**
 * Asks Windows which controls are on screen, through a small helper.
 *
 * Started once and kept: the first read costs a couple of seconds of start-up
 * and every one after it about 50ms, which disappears inside the 400ms a
 * screenshot already takes. Runs beside the screenshot, never in front of it,
 * and anything that goes wrong answers "nothing to add" - pointing falls back
 * to what the model saw, which is how all of this worked before.
 */

/** In desktop pixels, before the display it is on has been taken off. */
type RawControl = [name: string, kind: string, x: number, y: number, width: number, height: number]

/** Long enough for the helper to start; far longer than a read takes. */
const READ_TIMEOUT_MS = 4000
/** A read this slow means the helper is stuck on an app that is not answering. */
const STUCK_TIMEOUT_MS = 15_000
/** Given its memory back once nobody has pressed the hotkey for a while. */
const IDLE_MS = 10 * 60_000

let helper: ChildProcessWithoutNullStreams | null = null
let nextId = 1
let idleTimer: ReturnType<typeof setTimeout> | null = null
/** Set when the helper cannot run here at all, so it is not tried every time. */
let unavailable = false
const waiting = new Map<number, (controls: RawControl[]) => void>()

function scriptPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'controls.ps1')
    : join(app.getAppPath(), 'resources', 'controls.ps1')
}

function start(): ChildProcessWithoutNullStreams | null {
  if (helper) return helper
  if (unavailable || process.platform !== 'win32') return null

  const child = spawn(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath()],
    { windowsHide: true }
  )
  helper = child

  let ready = false
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const line = buffer.slice(0, at).trim()
      buffer = buffer.slice(at + 1)
      if (line === 'ready') ready = true
      else receive(line)
    }
  })

  const gone = (): void => {
    if (helper !== child) return
    helper = null
    // Never got going: blocked by policy, or PowerShell is missing. Trying
    // again on every hotkey press would only slow each one down.
    if (!ready) unavailable = true
    for (const answer of waiting.values()) answer([])
    waiting.clear()
  }
  child.on('error', gone)
  child.on('exit', gone)
  // Writing to a helper that has just died raises here, not at the call.
  child.stdin.on('error', gone)
  child.stderr.resume()
  return child
}

function receive(line: string): void {
  const tab = line.indexOf('\t')
  if (tab < 0) return
  const answer = waiting.get(Number(line.slice(0, tab)))
  if (!answer) return
  try {
    answer(JSON.parse(line.slice(tab + 1)) as RawControl[])
  } catch {
    answer([])
  }
}

/** Stops the helper. It starts again by itself when next needed. */
export function stopControlReader(): void {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = null
  const child = helper
  helper = null
  for (const answer of waiting.values()) answer([])
  waiting.clear()
  child?.kill()
}

/** Starts the helper early, so the first answer does not wait for it. */
export function warmControlReader(): void {
  start()
  rest()
}

function rest(): void {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(stopControlReader, IDLE_MS)
}

/** The controls in front of the user now, in desktop pixels. Never rejects. */
function readRaw(timeoutMs: number): Promise<RawControl[]> {
  const child = start()
  if (!child) return Promise.resolve([])
  rest()

  const id = nextId++
  return new Promise((resolve) => {
    const settle = (controls: RawControl[]): void => {
      clearTimeout(late)
      clearTimeout(stuck)
      waiting.delete(id)
      resolve(controls)
    }
    // Late is not stuck. The caller moves on, and the helper is only replaced
    // if it never comes back at all.
    const late = setTimeout(() => resolve([]), timeoutMs)
    const stuck = setTimeout(() => {
      settle([])
      if (helper === child) stopControlReader()
    }, STUCK_TIMEOUT_MS)
    waiting.set(id, settle)
    child.stdin.write(`${id} ${process.pid} 0\n`)
  })
}

/** The top-left of a display in the physical pixels UI Automation speaks. */
function physicalOrigin(displayId: number): { x: number; y: number } {
  const display = screen.getAllDisplays().find((one) => one.id === displayId) ?? screen.getPrimaryDisplay()
  return screen.dipToScreenPoint({ x: display.bounds.x, y: display.bounds.y })
}

function onDisplay(raw: RawControl[], displayId: number): Control[] {
  const origin = physicalOrigin(displayId)
  return raw.map(([name, kind, x, y, width, height]) => ({
    name,
    kind,
    x: x - origin.x,
    y: y - origin.y,
    width,
    height
  }))
}

/**
 * Starts reading now; call the result with the capture it belongs to.
 *
 * Split in two so the read can begin at the same instant as the screenshot
 * without knowing yet which display that turned out to be.
 */
export function readControls(timeoutMs = READ_TIMEOUT_MS): (capture: Capture) => Promise<Control[]> {
  const raw = readRaw(timeoutMs)
  return async (capture) => onDisplay(await raw, capture.info.displayId)
}

/** The same, for a replay, which takes no screenshot. */
export async function readControlsHere(timeoutMs = READ_TIMEOUT_MS): Promise<Control[]> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  return onDisplay(await readRaw(timeoutMs), display.id)
}
