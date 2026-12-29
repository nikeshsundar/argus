import { screen, type Display } from 'electron'
import { describeAction, type AgentAction, type ScreenSize } from '../shared/agent'
import type { AgentStepEvent } from '../shared/types'
import { REPLAY_SETTLE_MS, type Workflow } from '../shared/workflow'
import { aimAction, lookTwice } from '../shared/controls'
import { physicalOrigin, readControlsOn, warmControlReader } from './controlReader'
import { watchEscape } from './hotkey'
import { executeAction } from './inputSim'
import { gateAction } from './approval'
import { checkLimits } from '../shared/limits'
import { activeWindowTitle } from './activeWindow'
import { loadSettings } from './settingsStore'
import { hideOverlay, showOverlay, updateOverlay } from './overlayWindow'
import { asAgent, watchUser } from './userPresence'
import { createYielding } from './yield'
import { presentGhost } from './cursor'

export interface ReplayResult {
  ok: boolean
  summary: string
}

export interface ReplayOptions {
  workflow: Workflow
  signal: AbortSignal
  onStep?: (event: AgentStepEvent) => void
}

/**
 * The size of the display the pointer is on, in physical pixels.
 *
 * The same number `captureActiveDisplay` reports, arrived at without taking a
 * screenshot - a replay has no use for the pixels, only for the geometry that
 * turns a normalised coordinate into a place on the glass.
 */
export function activeScreenSize(): ScreenSize {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  return sizeOf(display)
}

function sizeOf(display: Display): ScreenSize {
  return {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor)
  }
}

/**
 * Replays a saved run: no screenshots, no model, no deliberation.
 *
 * The difference from `runAgentTask` is that nothing here decides anything. It
 * is the same overlay and the same Escape handling, driving a list that was
 * settled the first time round. That is what makes it free and quick, and also
 * what makes it blind - see `screenDrifted` for the one case worth refusing.
 */
/**
 * How long a browser gets to describe its page after first being asked.
 * Measured at just under 0.4s; a live run spends longer than that on the model.
 */
const WAKE_MS = 450

/** The same step, moved onto the control it was recorded for if that is found. */
async function aimAgain(
  recorded: AgentAction,
  size: ScreenSize,
  displayId: number
): Promise<AgentAction> {
  const aimed = await lookTwice(
    await readControlsOn(displayId),
    async () => {
      await new Promise((resolve) => setTimeout(resolve, WAKE_MS))
      return readControlsOn(displayId)
    },
    (controls) => {
      const found = aimAction(recorded, controls, size, { anywhere: true })
      return found === recorded ? null : found
    }
  )
  return aimed ?? recorded
}

export async function replayWorkflow({
  workflow,
  signal,
  onStep
}: ReplayOptions): Promise<ReplayResult> {
  // One display for the whole run, wherever the user's pointer goes meanwhile.
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const size = sizeOf(display)
  const area = { ...size, origin: physicalOrigin(display.id) }
  const total = workflow.actions.length

  let stoppedByUser = false
  // Escape has to reach into the action already running, not merely be noticed
  // before the next one: a glide at demo pace is over a second long.
  const control = new AbortController()
  const abort = (): void => control.abort()
  signal.addEventListener('abort', abort, { once: true })
  const unwatch = watchEscape(() => {
    stoppedByUser = true
    control.abort()
  })

  showOverlay()
  void presentGhost()
  warmControlReader()

  // A replay drives the pointer exactly as the agent does, so it owes the user
  // the same courtesy: stand aside the moment they touch anything.
  const unwatchUser = watchUser()
  const yielding = createYielding(control.signal)

  try {
    const limits = loadSettings().limits
    for (const [index, recorded] of workflow.actions.entries()) {
      if (stoppedByUser || signal.aborted) {
        return { ok: false, summary: `Stopped after ${index} of ${total} steps.` }
      }

      const clear = await yielding.wait()
      if (!clear.ok) return { ok: false, summary: clear.reason }
      if (stoppedByUser || signal.aborted) {
        return { ok: false, summary: `Stopped after ${index} of ${total} steps.` }
      }

      // A step that remembers which control it was for looks for it again, so a
      // window that has moved since is followed instead of clicked where it was.
      const action =
        'target' in recorded && recorded.target
          ? await aimAgain(recorded, size, display.id)
          : recorded

      const event: AgentStepEvent = {
        description: describeAction(action),
        index: index + 1,
        max: total
      }
      updateOverlay(event)
      onStep?.(event)

      // A saved run obeys today's limits, not the ones it was recorded under.
      const outside = checkLimits(action, limits, { windowTitle: await activeWindowTitle() })
      if (outside) {
        return {
          ok: false,
          summary: `Stopped at step ${index + 1} of ${total} — blocked by your limits: ${outside}. Nothing after it was run.`
        }
      }

      // No "Change" here: a replay has no model to carry a correction out.
      const decision = await gateAction(action, workflow.task, control.signal, false)
      if (decision.kind !== 'allow') {
        return {
          ok: false,
          summary: `Stopped at step ${index + 1} of ${total} — you did not approve "${decision.title}". Nothing after it was run.`
        }
      }

      try {
        await asAgent(() => executeAction(action, area, control.signal))
      } catch (error) {
        // A live agent would be told what went wrong and try something else.
        // A replay has nobody to tell, so carrying on would mean typing the
        // rest of the sequence into whatever is on screen instead.
        const why = error instanceof Error ? error.message : String(error)
        return {
          ok: false,
          summary: `Stopped at step ${index + 1} (${describeAction(action)}): ${why}`
        }
      }

      await new Promise((resolve) => setTimeout(resolve, REPLAY_SETTLE_MS))
    }

    if (stoppedByUser || signal.aborted) {
      return { ok: false, summary: `Stopped after ${total} of ${total} steps.` }
    }

    const stoodAside = yielding.summary()
    const done = `Replayed "${workflow.name}" — ${total} steps, no model needed.`
    return { ok: true, summary: stoodAside ? `${done}

${stoodAside}` : done }
  } finally {
    unwatch()
    unwatchUser()
    signal.removeEventListener('abort', abort)
    hideOverlay()
  }
}
