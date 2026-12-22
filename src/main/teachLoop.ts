import type { ScreenSize } from '../shared/agent'
import { controlAt } from '../shared/controls'
import {
  aimAgain,
  aimStep,
  changedShare,
  hitTarget,
  isClickStep,
  sameAim,
  sceneForModel,
  whereabouts,
  type Aim,
  type Scene
} from '../shared/lesson'
import type { TeachResult, TeachStep } from '../shared/teach'
import { physicalOrigin, readScene } from './controlReader'
import { claimEscape } from './hotkey'
import {
  clearTeachStep,
  hideOverlay,
  moveTeachStep,
  noteOverlay,
  onTeachButton,
  showOverlay,
  teachNote,
  unseen,
  updateTeachStep,
  updateTodos
} from './overlayWindow'
import { createTeachProvider } from './providers'
import { lookUpLesson } from './providers/geminiTeach'
import { captureActiveDisplay, glance, type Capture } from './screenshot'
import { steering } from './steering'
import { waitForStep, type UserAction } from './userAction'

/**
 * Generous compared with Agent Mode's 14. A lesson is bounded by the learner's
 * patience, not by an API bill, and a walkthrough legitimately runs long.
 */
const MAX_STEPS = 40

/** After this many wrong clicks in a row, the explanation is what is wrong. */
const MAX_MISSES = 3

/** Less of the screen than this changing is a caret blinking or a clock ticking. */
const SAME_SCREEN = 0.004

/** Less than this and not even a line of text is new. */
const NOTHING_NEW = 0.0005

/** How long something that was clicked gets to react at all, and then to finish. */
const REACT_MS = 1200
const SETTLE_MAX_MS = 6000

/** How long a window takes to notice it has the keyboard again. */
const HAND_BACK_MS = 150

/** How often to check that the light is still on the button. */
const FOLLOW_MS = 900

/** How often the model may say a page is still loading before it has to go on. */
const MAX_WAITS = 3
const LOADING_MS = 1500

export interface TeachRunOptions {
  topic: string
  signal: AbortSignal
  /** Reports each step to the bar, so the transcript keeps a written copy. */
  onStep?: (step: TeachStep, index: number) => void
  /** Something short to say about the step they are on. */
  onNudge?: (text: string) => void
  /** Escape or End was pressed. Called at once, before anything has wound down. */
  onStop?: () => void
  /** The Ask button. */
  onAsk?: () => void
}

/** The screen at one moment: the picture, and what Windows says is in it. */
interface View {
  capture: Capture
  scene: Scene
  size: ScreenSize
}

interface Planned {
  step: TeachStep
  aim: Aim
}

class Stopped extends Error {}

/**
 * Runs one guided lesson.
 *
 * The inverse of `runAgentTask`: the machine is never driven. Each turn points
 * at one thing and then blocks until the learner has done it, so the pace is
 * entirely theirs.
 *
 * The model only ever decides what comes next. Where that is comes from
 * Windows, whether it was done comes from the mouse and keyboard, and whether
 * anything came of it comes from comparing the screen before and after. A step
 * naming something that is not there is sent back rather than shown.
 */
export async function runTeachLesson({
  topic,
  signal,
  onStep,
  onNudge,
  onStop,
  onAsk
}: TeachRunOptions): Promise<TeachResult> {
  const provider = createTeachProvider()
  const control = new AbortController()
  const session = provider.startLesson(topic, control.signal)

  let stopped = false
  const abort = (): void => control.abort()
  signal.addEventListener('abort', abort, { once: true })

  // Everything disappears now, not when the request in flight gets round to
  // noticing. An Escape that seems to do nothing gets pressed again, and the
  // second one lands in whatever they were working in.
  const stop = (): void => {
    if (stopped) return
    stopped = true
    control.abort()
    clearTeachStep()
    hideOverlay()
    onStop?.()
  }
  const releaseEscape = claimEscape(stop)
  const endSteering = steering.begin()

  let pressNext: (() => void) | null = null
  const offButtons = onTeachButton((button) => {
    if (button === 'end') stop()
    else if (button === 'ask') onAsk?.()
    else pressNext?.()
  })

  const ensure = (): void => {
    if (control.signal.aborted) throw new Stopped()
  }

  let lastApp: string | null = null
  const look = async (): Promise<View> => {
    // Not while a question is being typed: the bar would be in the picture.
    await steering.settled(control.signal)
    ensure()
    // Our own card would otherwise be in the screenshot, and the model would
    // start explaining its own explanation.
    clearTeachStep()
    const reading = readScene()
    const capture = await unseen(() => captureActiveDisplay())
    ensure()
    const { width, height, displayId } = capture.info
    showOverlay('teach', displayId)
    noteOverlay('Looking at your screen…')
    let scene = await reading(displayId)
    if (scene.app !== lastApp) {
      // Browsers only start describing a page once somebody has asked, so the
      // first answer from a new window can be its toolbar and nothing else.
      lastApp = scene.app
      await pause(450, control.signal)
      const second = await readScene()(displayId)
      if (second.controls.length >= scene.controls.length) scene = second
    }
    ensure()
    return { capture, scene, size: { width, height } }
  }

  let webNotes: string | null = null
  /**
   * Programs that draw their own buttons and do not tell Windows about them.
   * Found out by the model standing by its answer; asking it to think again at
   * every step from then on would only spend the day's requests twice as fast.
   */
  const undescribed = new Set<string>()

  /** Asks for the next steps, and sends back any that point at nothing. */
  const think = async (
    view: View,
    reports: string[]
  ): Promise<{ done: string } | { steps: Planned[]; plan: string[] | null; view: View }> => {
    let doubted = false
    let waits = 0
    /** Given once, and still good when the step that came with it was not. */
    let plan: string[] | null = null
    for (;;) {
      noteOverlay('Working out the next step…')
      const { text, numbered } = sceneForModel(view.scene, view.size)
      const extra = webNotes ?? undefined
      webNotes = null
      const turn = await session.next({
        screenshot: view.capture.model.png,
        scene: text,
        reports,
        ...(extra ? { extra } : {})
      })
      ensure()
      if (turn.kind === 'done') return { done: turn.summary }
      if (turn.kind === 'steps') plan = turn.plan ?? plan
      if (turn.kind === 'loading') {
        const last = ++waits >= MAX_WAITS
        await pause(LOADING_MS, control.signal)
        view = await look()
        reports = [last ? 'This is as loaded as it gets. Give a step for what is there.' : 'Here is the screen now.']
        continue
      }

      const steps = turn.steps.map((step) => ({ step, aim: aimStep(step, numbered, view.scene, view.size) }))
      const wrong = undescribed.has(view.scene.app) ? undefined : steps[0]!.aim.doubt
      if (wrong && doubted) undescribed.add(view.scene.app)
      if (wrong && !doubted) {
        doubted = true
        reports = [
          `NOT SHOWN to them. ${wrong} Choose again from the numbered list, or give x and y of something you can really see in the screenshot. If it is not on this screen, the step is how to get to it.`
        ]
        continue
      }
      // Later steps get no second chance: they were only ever a head start.
      const firstDoubt = steps.findIndex((one, at) => at > 0 && one.aim.doubt)
      return { steps: firstDoubt > 0 ? steps.slice(0, firstDoubt) : steps, plan, view }
    }
  }

  const done: string[] = []
  const finish = (ok: boolean, summary: string): TeachResult => ({ ok, summary, steps: done, stopped })

  try {
    // The bar has only just let go of the keyboard, and what has it now is part
    // of what there is to see.
    await pause(HAND_BACK_MS, control.signal)
    let view = await look()
    void lookUpLesson(topic, view.scene.app, control.signal).then((notes) => (webNotes = notes))

    let plan: string[] | null = null
    let ahead: Planned[] = []
    let reports: string[] = []
    let index = 0
    let lastTitle = ''
    let repeats = 0

    for (let shown = 0; shown < MAX_STEPS; shown++) {
      // A step given along with the last one, if what it needs is still there.
      const waiting = ahead.shift()
      const aimed = waiting ? aimAgain(waiting.aim, waiting.step, view.scene, view.size) : null
      let now: Planned
      if (waiting && aimed) {
        now = { step: waiting.step, aim: aimed }
      } else {
        const turn = await think(view, reports)
        if ('done' in turn) {
          if (plan) updateTodos(plan.map((text) => ({ text, state: 'done' })))
          return finish(true, turn.done)
        }
        view = turn.view
        plan = turn.plan ?? plan
        reports = []
        now = turn.steps[0]!
        ahead = turn.steps.slice(1)
      }

      // Asked while this was being worked out, so it was worked out without it.
      await steering.settled(control.signal)
      ensure()
      const asked = steering.take()
      if (asked.length > 0) {
        ahead = []
        reports.push(describeQuestion(asked))
        view = await look()
        continue
      }

      const { step } = now
      let { aim } = now
      repeats = step.title === lastTitle ? repeats + 1 : 0
      lastTitle = step.title
      if (repeats === 0) index++

      const stage = plan && step.stage ? Math.min(step.stage, plan.length) : 0
      if (plan) {
        updateTodos(
          plan.map((text, at) => ({
            text,
            state: at + 1 < stage ? 'done' : at + 1 === stage ? 'active' : 'pending'
          }))
        )
      }
      const label = `Step ${index}${plan && stage ? ` · ${plan[stage - 1]}` : ''}`
      updateTeachStep(step, aim, label)
      onStep?.(step, index)

      const strays: string[] = []
      for (;;) {
        // The page can be scrolled or the window moved while they read. The
        // light goes with the button, or a click on the right one would be
        // called a wrong one.
        let lost = false
        const following = new AbortController()
        const follow = async (): Promise<void> => {
          let missing = 0
          for (;;) {
            await pause(FOLLOW_MS, following.signal)
            if (following.signal.aborted) return
            if (steering.isOpen()) continue
            const scene = await readScene()(view.capture.info.displayId)
            if (following.signal.aborted) return
            // Nothing at all is a window that was too busy to answer.
            if (scene.controls.length === 0) continue
            const found = aimAgain(aim, step, scene, view.size)
            missing = found ? 0 : missing + 1
            if (found && (lost || !sameAim(found, aim))) moveTeachStep(found)
            else if (missing === 2) moveTeachStep(null)
            if (found) aim = found
            lost = missing >= 2
          }
        }
        if (isClickStep(step) && aim.control) void follow()

        const action = await waitForStep(step, control.signal, {
          paused: () => steering.isOpen(),
          takeNotes: () => steering.take(),
          onProgress: (progress) => teachNote({ kind: 'progress', ...progress }),
          onNext: (next) => (pressNext = next)
        }).finally(() => following.abort())
        pressNext = null
        ensure()

        const origin = physicalOrigin(view.capture.info.displayId)
        const click = action.kind === 'clicked' ? { x: action.x - origin.x, y: action.y - origin.y } : null
        const right = action.kind !== 'asked' && (!click || (!lost && hitTarget(click, aim)))
        if (right) teachNote({ kind: 'right' })
        else clearTeachStep()

        const before = view
        // The bar closing after a question needs a moment too.
        await settle(view.capture.info.displayId, reacts(step, action), control.signal)
        ensure()
        view = await look()
        const difference = changedShare(before.capture.tiny, view.capture.tiny)
        const changed = difference >= SAME_SCREEN

        // A wrong click that changed nothing that matters needs no thinking
        // about. The button is still there and still the step, so it stays, and
        // says where to look. Going by the button, not the picture, or a video
        // playing in the corner would make every slip look like a disaster.
        const still = aim.control ? aimAgain(aim, step, view.scene, view.size) : changed ? null : aim
        if (click && !right) strays.push(controlAt(click, before.scene.controls)?.name || 'an empty spot')
        if (click && !right && still && strays.length < MAX_MISSES) {
          aim = still
          updateTeachStep(step, aim, label)
          const text = `Not that one. ${aim.box ? 'It is the glowing box' : 'It should be near the hand'} ${whereabouts(aim.point!, view.size)}.`
          teachNote({ kind: 'nudge', text })
          onNudge?.(text)
          continue
        }

        const report = describe({ action, step, aim, right, visible: difference >= NOTHING_NEW, strays, click })
        reports.push(repeats >= 2 ? `${report} This is the third time for this same step. It is not working: go another way.` : report)
        if (right) {
          if (done[done.length - 1] !== step.title) done.push(step.title)
        } else {
          ahead = []
        }
        break
      }
    }

    return finish(false, `That is ${MAX_STEPS} steps. Ask again to carry on from here.`)
  } catch (error) {
    if (error instanceof Stopped || control.signal.aborted) {
      stopped = true
      return finish(false, 'Lesson ended.')
    }
    throw error
  } finally {
    control.abort()
    releaseEscape()
    offButtons()
    endSteering()
    signal.removeEventListener('abort', abort)
    updateTodos(null)
    clearTeachStep()
    hideOverlay()
  }
}

/** Whether something should visibly happen because of this. */
function reacts(step: TeachStep, action: UserAction): boolean {
  if (action.kind === 'clicked') return true
  if (action.kind !== 'done') return false
  return action.how === 'pressed' || (action.how === 'typed' && step.submit === true)
}

/**
 * Waits until the screen has stopped changing.
 *
 * It used to be looked at again after a fixed 0.7 seconds. On a page that took
 * two, the model was shown the old one and taught the next step from that -
 * confidently, about buttons that were gone by the time it had finished.
 */
async function settle(displayId: number, expectChange: boolean, signal: AbortSignal): Promise<void> {
  await pause(expectChange ? 120 : 300, signal)
  const started = Date.now()
  let last = await glance(displayId)
  let moved = !expectChange
  while (last && !signal.aborted && Date.now() - started < SETTLE_MAX_MS) {
    await pause(120, signal)
    const now = await glance(displayId)
    if (!now) return
    const still = changedShare(last, now) < SAME_SCREEN
    if (!still) moved = true
    else if (moved || Date.now() - started > REACT_MS) return
    last = now
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const done = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}

function describeQuestion(notes: readonly string[]): string {
  return `They have not done this step yet. They asked: "${notes.join(' ')}". Answer that in detail, and give the step they need now.`
}

/** Turns what the learner did into something the model can reason about. */
function describe(what: {
  action: UserAction
  step: TeachStep
  aim: Aim
  right: boolean
  /** Whether anything on the screen is different, however small. */
  visible: boolean
  /** What was clicked by mistake on the way, in order. */
  strays: string[]
  click: { x: number; y: number } | null
}): string {
  const { action, step, aim, right, visible, strays, click } = what
  const effect = visible ? '' : ' The screen looks much the same as before, so check whether it worked.'
  if (action.kind === 'asked') return describeQuestion(action.notes)
  if (click) {
    if (right) {
      const first = strays.length ? ` Before that they clicked ${strays.join(', then ')} by mistake.` : ''
      return `They clicked ${aim.control?.name ? `"${aim.control.name}"` : 'where you pointed'}, as asked.${first}${effect}`
    }
    if (strays.length >= MAX_MISSES) {
      return `They have clicked in the wrong place ${strays.length} times: ${strays.join(', then ')}. Explain it differently, or take another way.`
    }
    return `They clicked ${strays[strays.length - 1]} instead of what you pointed at, and the screen changed. Look at where they are now.`
  }
  if (action.kind === 'done') {
    switch (action.how) {
      case 'typed':
        return `They typed${step.text ? ' it' : ' something'}${step.submit ? ' and pressed Enter' : ''}. Check in the screenshot that it is right.${effect}`
      case 'pressed':
        return `They pressed ${(step.keys ?? []).join(', then ')}.${effect}`
      case 'scrolled':
        return 'They scrolled.'
      case 'told':
        return `They said they are done with this step. Check in the screenshot whether it really happened.${effect}`
    }
  }
  return 'They moved on.'
}
