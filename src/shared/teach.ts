/**
 * Teach Mode: the app points, the user does it.
 *
 * Agent Mode does the work and leaves the person no wiser. Teach Mode is the
 * opposite trade - slower, but they can do it again tomorrow without us. The
 * app never touches the mouse here; it draws a second, ghost cursor over the
 * real UI and waits.
 */

/** What the learner has to do at a step. It decides what counts as done. */
export type TeachAction =
  | 'click'
  | 'double_click'
  | 'right_click'
  | 'type'
  | 'keys'
  | 'scroll'
  | 'look'

export const TEACH_ACTIONS: readonly TeachAction[] = [
  'click',
  'double_click',
  'right_click',
  'type',
  'keys',
  'scroll',
  'look'
]

/** One step of a guided lesson, as the model gives it. */
export interface TeachStep {
  /** On the same 0-1000 grid as agent actions. Left out when nothing is pointed at. */
  x?: number
  y?: number
  /** Short imperative - "Click New repository". */
  title: string
  /** One or two sentences on what this does and why. */
  detail: string
  action: TeachAction
  /** Its number in the list of real controls the model was given. */
  control?: number
  /** The words on the control, so the ghost can land on the real one exactly. */
  target?: string
  /** Exactly what to type. Left out when it is the learner's own choice. */
  text?: string
  /** Whether typing it ends with Enter. */
  submit?: boolean
  /** Shortcuts to press, in order: ["Win+R"]. */
  keys?: string[]
  /** Which part of the lesson plan this belongs to, from 1. */
  stage?: number
}

/** How a lesson ended. */
export interface TeachResult {
  ok: boolean
  summary: string
  /** What they did, in order: the notes they can do it again from. */
  steps: string[]
  /** Ended on purpose. Nothing is owed to someone who has just said stop. */
  stopped: boolean
}

/**
 * Phrases that ask to be taught rather than served.
 *
 * Deliberately explicit. "how do i ..." is left out: it is far more often a
 * question wanting an answer than a request for a walkthrough, and guessing
 * wrong drops someone into a lesson they never asked for.
 */
const TEACH_TRIGGER =
  /^\s*(?:teach\s*me|show\s+me\s+how(?:\s+to)?|walk\s+me\s+through|guide\s+me\s+through)\b[,:]?\s*/i

/** Connective left behind once the trigger is removed: "teach me HOW TO open x". */
const LEADING_FILLER = /^(?:how\s+(?:to|do\s+i|i\s+can)|to|about|the\s+way\s+to)\b[,:]?\s*/i

/**
 * Splits "teach me how to create a repo" into the request and its topic.
 *
 * The topic is what reaches the model, so the trigger and its connective are
 * stripped - "create a repo" reads as a goal, "teach me how to create a repo"
 * reads as a meta-question about teaching.
 */
export function parseTeachRequest(text: string): { teach: boolean; topic: string } {
  const trigger = TEACH_TRIGGER.exec(text)
  if (!trigger) return { teach: false, topic: text.trim() }

  let topic = text.slice(trigger[0].length).trim()
  const filler = LEADING_FILLER.exec(topic)
  if (filler) topic = topic.slice(filler[0].length).trim()

  return { teach: true, topic }
}

/** The line on the card saying what Argus is waiting for. */
export function advanceHint(step: Pick<TeachStep, 'action' | 'submit' | 'text'>): string {
  switch (step.action) {
    case 'click':
      return 'Click it, I am watching'
    case 'double_click':
      return 'Double-click it, I am watching'
    case 'right_click':
      return 'Right-click it, I am watching'
    case 'type':
      if (step.submit) return 'Type it, then press Enter'
      return step.text ? 'Type it, I will notice' : 'Type it, then pause'
    case 'keys':
      return 'Press it, I am watching'
    case 'scroll':
      return 'Scroll, I am watching'
    case 'look':
      return 'Tap Ctrl when you have seen it'
  }
}
