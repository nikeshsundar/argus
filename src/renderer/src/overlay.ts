import type { ApprovalDecision } from '../../shared/types'
import { noteStep, showStep, watched } from './coach'
import { stopConfetti, throwConfetti } from './confetti'
import { drawMarks } from './drawing'
import { calm, morphText, SPRING } from './motion'

const action = document.querySelector<HTMLSpanElement>('#action')!
const step = document.querySelector<HTMLSpanElement>('#step')!
const pointer = document.querySelector<HTMLDivElement>('#pointer')!
const cursorState = document.querySelector<HTMLSpanElement>('#cursor-state')!
/** Clears the "typing" / "scrolling" note once the agent moves on. */
let stateTimer: number | undefined
let pressTimer: number | undefined
/** How long the pointing hand stays up after a click. */
const HAND_HOLD_MS = 450
let handUntil = 0

/**
 * Space the "Argus · typing…" tag needs below-right of the pointer.
 *
 * Without a flip the tag ran straight off screen at the right and bottom
 * edges - exactly where chat boxes, Send buttons and the system tray live, so
 * the label vanished just when it mattered most.
 */
const TAG_MARGIN = { x: 170, y: 56 }

const marksLayer = document.querySelector<HTMLDivElement>('#marks')!

window.argus.onMarks((marks) => drawMarks(marksLayer, marks))

/** What the banner says. New words come up into place, and the pill makes room. */
function say(words: string): void {
  if (action.textContent === words) return
  morphText(action, words)
  if (calm() || action.offsetWidth === 0) return
  action.animate(
    [{ opacity: 0, transform: 'translateY(11px)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, easing: SPRING }
  )
}

/** Turns the banner's eye to a place on the screen, or back to reading it. */
const banner = document.querySelector<HTMLDivElement>('.banner')!
let watching: number | undefined
function lookAt(x: number, y: number): void {
  const dx = x - window.innerWidth / 2
  const dy = y - 40
  const far = Math.hypot(dx, dy) || 1
  const reach = Math.min(1, far / 240)
  banner.style.setProperty('--look-x', `${((dx / far) * reach * 9).toFixed(1)}px`)
  banner.style.setProperty('--look-y', `${((dy / far) * reach * 6).toFixed(1)}px`)
  document.body.dataset['watching'] = 'true'
  window.clearTimeout(watching)
}

function lookAway(after = 0): void {
  window.clearTimeout(watching)
  watching = window.setTimeout(() => {
    document.body.dataset['watching'] = 'false'
    banner.style.removeProperty('--look-x')
    banner.style.removeProperty('--look-y')
  }, after)
}

/** As long as the longest part of the entrance in overlay.html. */
const ENTRANCE_MS = 1000
let entrance: number | undefined

window.argus.onOverlayKind((kind, fresh) => {
  document.body.dataset['kind'] = kind
  if (kind === 'cheer') throwConfetti()
  else stopConfetti()
  if (fresh) {
    lastMove = null
    lookAway()
    delete document.body.dataset['fresh']
    void document.body.offsetWidth // from the start, whatever was going on
    document.body.dataset['fresh'] = 'true'
    window.clearTimeout(entrance)
    entrance = window.setTimeout(() => delete document.body.dataset['fresh'], ENTRANCE_MS)
  }
  // A drawing belongs to the answer it came with, not to the run after it.
  if (kind !== 'draw') drawMarks(marksLayer, null)
  const teaching = kind === 'teach'
  document.querySelector<HTMLElement>('#esc-hold')!.hidden = teaching
  document.querySelector<HTMLElement>('#esc-ends')!.hidden = !teaching
  document.querySelector('#todo-name')!.textContent = teaching ? 'Lesson plan' : 'To-do'
  if (teaching) {
    say('Argus is showing you how. You do the clicking')
    step.textContent = ''
  }
})

/** What the banner said before it was interrupted, to put back on resume. */
let drivingText = 'Argus is controlling your PC'

window.argus.onOverlayPaused((text) => {
  document.body.dataset['paused'] = text === null ? 'false' : 'true'
  if (text !== null) {
    say(text)
    step.textContent = ''
    // The pointer marker follows a cursor the agent is no longer moving.
    pointer.hidden = true
  } else {
    say(drivingText)
  }
})

window.argus.onAgentStep(({ description, index, max }) => {
  drivingText = description
  // In a lesson this is only ever said while the next step is being worked out.
  document.body.dataset['thinking'] = 'true'
  if (document.body.dataset['paused'] === 'true') return
  say(description)
  step.textContent = max > 0 ? `(step ${index}/${max})` : ''
})

/** Where the agent's pointer was a moment ago, and when. */
let lastMove: { x: number; y: number; at: number } | null = null
/** Shorter than this and the strokes would be dots. */
const STROKE_PX = 9
/** Longer than this between moves and it stopped on the way, or jumped. */
const STROKE_MS = 130

function streak(x: number, y: number): void {
  const now = performance.now()
  const from = lastMove
  const length = from ? Math.hypot(x - from.x, y - from.y) : 0
  if (from && now - from.at < STROKE_MS && length < STROKE_PX) return
  lastMove = { x, y, at: now }
  if (!from || now - from.at >= STROKE_MS || calm()) return
  const stroke = document.createElement('div')
  stroke.className = 'streak'
  stroke.style.width = `${(length + 4).toFixed(1)}px`
  // Not as a transform: the stroke thins out as it fades, and that would be
  // applied to where it is as well.
  stroke.style.translate = `${from.x}px ${from.y}px`
  stroke.style.rotate = `${Math.atan2(y - from.y, x - from.x)}rad`
  stroke.addEventListener('animationend', () => stroke.remove(), { once: true })
  document.body.append(stroke)
}

window.argus.onAgentCursor(({ x, y, phase }) => {
  pointer.hidden = false
  if (phase === 'move') streak(x, y)
  lookAt(x, y)
  lookAway(1100)
  pointer.style.transform = `translate3d(${x}px, ${y}px, 0)`
  // Swap to whichever side has room.
  pointer.dataset['flipX'] = String(x + TAG_MARGIN.x > window.innerWidth)
  pointer.dataset['flipY'] = String(y + TAG_MARGIN.y > window.innerHeight)

  if (phase === 'click') {
    ripple(x, y)
    // The arrow becomes the pointing hand as it clicks, the way macOS turns
    // it into a hand over anything clickable, and dips as it presses.
    pointer.classList.add('press', 'hand')
    handUntil = Date.now() + HAND_HOLD_MS
    window.clearTimeout(pressTimer)
    pressTimer = window.setTimeout(() => pointer.classList.remove('press'), 160)
  } else if (phase === 'move' && Date.now() > handUntil) {
    // Back to the arrow once it moves on - but only after the hand has been
    // seen, so a click followed at once by a glide still shows it.
    pointer.classList.remove('hand')
  }

  if (phase === 'type' || phase === 'scroll') {
    cursorState.textContent = phase === 'type' ? 'typing…' : 'scrolling'
    pointer.classList.toggle('typing', phase === 'type')
    window.clearTimeout(stateTimer)
    stateTimer = window.setTimeout(() => {
      cursorState.textContent = ''
      pointer.classList.remove('typing')
    }, 1400)
  } else if (phase === 'move') {
    // Moving on to something new: whatever it was doing is over.
    window.clearTimeout(stateTimer)
    cursorState.textContent = ''
    pointer.classList.remove('typing')
  }
})

window.argus.onTeachStep((event) => {
  showStep(event)
  const target = watched()
  if (target) lookAt(target.x, target.y)
  else lookAway()
  if (!event) return
  document.body.dataset['thinking'] = 'false'
  say('Your turn')
  step.textContent = ''
})
window.argus.onTeachNote((event) => {
  noteStep(event)
  const target = watched()
  if (target) lookAt(target.x, target.y)
  else lookAway()
})

/** A splash at the click point, removed once it has played. */
function ripple(x: number, y: number): void {
  const splash = document.createElement('div')
  splash.className = 'ripple'
  splash.style.transform = `translate3d(${x}px, ${y}px, 0)`
  window.setTimeout(() => splash.remove(), 640)
  document.body.append(splash)
}

// ---- To-do list ------------------------------------------------------------

const todoPill = document.querySelector<HTMLButtonElement>('#todo-pill')!
const todoCount = document.querySelector<HTMLSpanElement>('#todo-count')!
const todoCard = document.querySelector<HTMLDivElement>('#todo-card')!
const todoList = document.querySelector<HTMLOListElement>('#todo-list')!
const todoSummary = document.querySelector<HTMLSpanElement>('#todo-summary')!
const todoBarFill = document.querySelector<HTMLDivElement>('#todo-bar-fill')!
/** Stays as the user left it, run to run: open means they want to watch it. */
let todoOpen = false
/** Each item's state last time, so a fresh tick can be animated. */
let lastStates: string[] = []

window.argus.onTodos((items) => {
  if (!items || items.length === 0) {
    todoPill.hidden = true
    todoCard.hidden = true
    lastStates = []
    return
  }

  const done = items.filter((item) => item.state === 'done').length
  const doneBefore = lastStates.filter((state) => state === 'done').length
  todoCount.textContent = `${done}/${items.length}`
  todoPill.classList.toggle('all-done', done === items.length)
  todoPill.hidden = false
  if (lastStates.length > 0 && done > doneBefore) {
    todoPill.classList.remove('bump')
    void todoPill.offsetWidth // restart the animation
    todoPill.classList.add('bump')
  }

  todoSummary.textContent = done === items.length ? 'All done' : `${done} of ${items.length} done`
  todoBarFill.style.width = `${(done / items.length) * 100}%`
  todoList.replaceChildren(
    ...items.map((item, index) => {
      const row = document.createElement('li')
      row.className = `todo ${item.state}`
      if (item.state === 'done' && lastStates[index] && lastStates[index] !== 'done') {
        row.classList.add('just-done')
      }
      const box = document.createElement('span')
      box.className = 'todo-box'
      const text = document.createElement('span')
      text.className = 'todo-text'
      text.textContent = item.text
      row.append(box, text)
      return row
    })
  )
  lastStates = items.map((item) => item.state)
  todoCard.hidden = !todoOpen
})

todoPill.addEventListener('click', () => {
  todoOpen = !todoOpen
  todoCard.hidden = !todoOpen
  todoPill.classList.toggle('open', todoOpen)
  todoPill.setAttribute('aria-expanded', String(todoOpen))
})

// Clicks pass through the overlay everywhere except these two, so the pill
// and the list take the pointer only while it is actually on them.
for (const control of [todoPill, todoCard]) {
  control.addEventListener('mouseenter', () => window.argus.setOverlayInteractive(true))
  control.addEventListener('mouseleave', () => window.argus.setOverlayInteractive(false))
}

// ---- Approval card ---------------------------------------------------------

const approval = document.querySelector<HTMLDivElement>('#approval')!
const approvalTitle = document.querySelector<HTMLDivElement>('#approval-title')!
const approvalTask = document.querySelector<HTMLDivElement>('#approval-task')!
const approvalText = document.querySelector<HTMLDivElement>('#approval-text')!
const approvalNote = document.querySelector<HTMLInputElement>('#approval-note')!
const approvalChange = document.querySelector<HTMLButtonElement>('#approval-change')!
let approvalId: number | null = null
let bannerBeforeApproval = ''

window.argus.onApproval((request) => {
  if (!request) {
    approval.hidden = true
    approvalId = null
    document.body.dataset['approval'] = 'false'
    if (bannerBeforeApproval) say(bannerBeforeApproval)
    window.argus.setOverlayInteractive(false)
    return
  }

  approvalId = request.id
  approvalTitle.textContent = `${request.title}?`
  approvalTask.textContent = `Task: ${request.task}`
  approvalText.textContent = request.text ?? ''
  approvalText.hidden = !request.text
  approvalNote.value = ''
  approvalNote.hidden = !request.canChange
  approvalChange.hidden = !request.canChange
  approvalChange.disabled = true
  approval.hidden = false
  document.body.dataset['approval'] = 'true'
  bannerBeforeApproval = action.textContent ?? ''
  say('Argus is waiting for your OK')
  // Straight at the question, and at whoever has to answer it.
  lookAt(window.innerWidth / 2, window.innerHeight)
  step.textContent = ''
})

function answer(decision: ApprovalDecision): void {
  if (approvalId === null) return
  window.argus.answerApproval(approvalId, decision)
}

function requestChange(): void {
  const note = approvalNote.value.trim()
  if (note) answer({ kind: 'change', note })
}

document.querySelector('#approval-allow')!.addEventListener('click', () => answer({ kind: 'allow' }))
document.querySelector('#approval-stop')!.addEventListener('click', () => answer({ kind: 'stop' }))
approvalChange.addEventListener('click', requestChange)

approvalNote.addEventListener('input', () => {
  approvalChange.disabled = !approvalNote.value.trim()
})
approvalNote.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    requestChange()
  }
})

// Typing needs the keyboard, which the overlay otherwise never takes. Borrowed
// only while this box has focus, and handed back when the card closes.
approvalNote.addEventListener('focus', () => window.argus.setOverlayFocus(true))
approvalNote.addEventListener('pointerdown', () => {
  window.argus.setOverlayFocus(true)
  // The window only becomes focusable in response to this, so the click that
  // asked for focus can land before it is possible. Put the caret in after.
  window.setTimeout(() => approvalNote.focus(), 60)
})

// The overlay lets clicks through everywhere else, so the user can still
// scroll and read the email they are being asked about.
approval.addEventListener('mouseenter', () => window.argus.setOverlayInteractive(true))
approval.addEventListener('mouseleave', () => {
  // Mid-sentence, the box must keep taking keystrokes wherever the pointer is.
  if (document.activeElement !== approvalNote) window.argus.setOverlayInteractive(false)
})
