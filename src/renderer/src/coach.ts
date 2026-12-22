import type { Rect } from '../../shared/anchor'
import { placeCard } from '../../shared/lesson'
import { advanceHint } from '../../shared/teach'
import type { TeachButton, TeachNoteEvent, TeachStepEvent } from '../../shared/types'
import { calm, SPRING } from './motion'

/**
 * A lesson's step on the screen: the light round the real control, the hand,
 * and the card that explains it.
 */
const spot = document.querySelector<HTMLDivElement>('#spot')!
const ghost = document.querySelector<HTMLDivElement>('#ghost')!
const coach = document.querySelector<HTMLDivElement>('#coach')!
const part = (name: string): HTMLElement => document.querySelector<HTMLElement>(`#coach-${name}`)!
const stepLabel = part('step')
const title = part('title')
const detail = part('detail')
const typeRow = part('type')
const text = part('text')
const enter = part('enter')
const keysRow = part('keys')
const hint = part('hint')

/** Room round a control, so the light frames it instead of touching it. */
const FRAME = 5
/** How big "about here" is, when that is all that is known. */
const ROUGH = 72

let shown: TeachStepEvent | null = null
/** Where the light and the hand were last, for the next step to set out from. */
let lastArea: Rect | null = null
let lastHand: { x: number; y: number } | null = null

/** What the learner should be looking at now, if anything. */
export function watched(): { x: number; y: number } | null {
  return shown?.point ?? null
}

export function showStep(event: TeachStepEvent | null): void {
  if (!event) return hideStep()

  const fresh = !shown || shown.label !== event.label || shown.step.title !== event.step.title
  shown = event
  const { step, point } = event

  stepLabel.textContent = event.label
  title.textContent = step.title
  detail.textContent = step.detail
  detail.hidden = !step.detail

  // One element per letter, so they can light up one by one. A whole paragraph
  // is not worth following letter by letter.
  const letters = step.action === 'type' ? [...(step.text ?? '')] : []
  text.replaceChildren(
    ...letters.map((letter) => {
      const one = document.createElement('span')
      one.textContent = letter
      return one
    })
  )
  text.hidden = letters.length === 0
  enter.hidden = !step.submit
  enter.classList.remove('now')
  typeRow.hidden = letters.length === 0 && !step.submit
  keysRow.hidden = step.action !== 'keys'
  keysRow.replaceChildren(...(step.keys ?? []).flatMap(keycaps))

  hint.textContent = event.sure || !point ? advanceHint(step) : `Around here. ${advanceHint(step)}`
  coach.classList.remove('warn', 'missed')

  light(event, true, fresh)
  place(areaOf(event))
  coach.classList.toggle('fresh', fresh)
}

/** What the step is about: the control itself, or a patch where it should be. */
function areaOf({ point, box }: TeachStepEvent): Rect | null {
  if (box) return box
  return point && { x: point.x - ROUGH / 2, y: point.y - ROUGH / 2, width: ROUGH, height: ROUGH }
}

function light(event: TeachStepEvent, dip = true, arrive = false): void {
  const { step, point, box } = event
  const area = box
    ? { x: box.x - FRAME, y: box.y - FRAME, width: box.width + FRAME * 2, height: box.height + FRAME * 2 }
    : areaOf(event)
  spot.hidden = true
  if (area) {
    // Kept inside the screen, or a maximised window's edges would be lit off it.
    const left = Math.max(2, area.x)
    const top = Math.max(2, area.y)
    const lit = {
      x: left,
      y: top,
      width: Math.min(window.innerWidth - 2, area.x + area.width) - left,
      height: Math.min(window.innerHeight - 2, area.y + area.height) - top
    }
    Object.assign(spot.style, edges(lit))
    spot.classList.toggle('rough', !box)
    if (dip) void spot.offsetWidth // so the screen dips again for a new step
    spot.hidden = false
    if (arrive && !calm()) {
      // From the last thing they clicked, so the way there is part of the
      // lesson. The first one closes in from all round.
      const from = lastArea ?? { x: lit.x - 90, y: lit.y - 70, width: lit.width + 180, height: lit.height + 140 }
      spot.animate([edges(from), edges(lit)], { duration: 620, easing: SPRING })
    }
    lastArea = lit
  }

  // No hand where they type: the text cursor is already there, and a hand would
  // sit on the words.
  ghost.hidden = !point || step.action === 'type'
  if (point) {
    // Low and to the right on a control, so its name can still be read.
    const x = box ? Math.min(box.x + box.width * 0.72, box.x + box.width - 6) : point.x
    const y = box ? Math.min(box.y + box.height * 0.72, box.y + box.height - 4) : point.y
    const to = { x: Math.round(x), y: Math.round(y) }
    ghost.dataset['does'] = step.action
    ghost.style.translate = `${to.x}px ${to.y}px`
    if (arrive && !ghost.hidden && !calm()) reach(lastHand ?? { x: window.innerWidth / 2, y: window.innerHeight + 40 }, to)
    lastHand = to
  }
}

const edges = ({ x, y, width, height }: Rect): Record<'left' | 'top' | 'width' | 'height', string> => ({
  left: `${x}px`,
  top: `${y}px`,
  width: `${width}px`,
  height: `${height}px`
})

/** A hand does not travel in a straight line. It swings over, and slows to land. */
function reach(from: { x: number; y: number }, to: { x: number; y: number }): void {
  const far = Math.hypot(to.x - from.x, to.y - from.y)
  const lift = Math.min(140, far * 0.22)
  const bend = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift }
  const path = Array.from({ length: 13 }, (_, index) => {
    const t = index / 12
    const at = (axis: 'x' | 'y'): string =>
      ((1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * bend[axis] + t * t * to[axis]).toFixed(1)
    return { translate: `${at('x')}px ${at('y')}px` }
  })
  ghost.animate(path, { duration: 380 + Math.min(320, far * 0.35), easing: 'cubic-bezier(0.35, 0, 0.15, 1)' })
}

function place(target: Rect | null): void {
  // It opens where it belongs. Gliding is for a card that is already there: a
  // new one would come flying out of the last place, or the corner.
  const appearing = coach.hidden
  coach.hidden = false
  const size = { width: coach.offsetWidth, height: coach.offsetHeight }
  const at = placeCard(size, target, { width: window.innerWidth, height: window.innerHeight })
  coach.dataset['side'] = at.side
  coach.style.transition = appearing ? 'none' : ''
  coach.style.translate = `${at.x}px ${at.y}px`
  if (appearing) void coach.offsetWidth
}

function keycaps(combo: string, index: number): HTMLElement[] {
  const joiner = (words: string): HTMLElement => {
    const one = document.createElement('i')
    one.textContent = words
    return one
  }
  const caps = combo.split('+').map((key) => {
    const cap = document.createElement('kbd')
    cap.textContent = /^(?:win|windows|super|meta)$/i.test(key.trim()) ? '⊞ Win' : key.trim()
    return cap
  })
  return [...(index > 0 ? [joiner('then')] : []), ...caps.flatMap((cap, at) => (at > 0 ? [joiner('+'), cap] : [cap]))]
}

function hideStep(): void {
  shown = null
  spot.hidden = true
  ghost.hidden = true
  if (coach.hidden) return
  coach.hidden = true
  // The pointer may have been on one of its buttons, which are not there to be
  // left any more. Clicks have to go through again.
  window.argus.setOverlayInteractive(false)
}

export function noteStep(event: TeachNoteEvent): void {
  if (!shown) return
  switch (event.kind) {
    case 'progress':
      Array.from(text.children).forEach((letter, index) => letter.classList.toggle('on', index < event.typed))
      enter.classList.toggle('now', event.needsEnter)
      if (event.needsEnter) hint.textContent = 'Now press Enter'
      return
    case 'nudge':
      hint.textContent = event.text
      coach.classList.remove('fresh', 'missed')
      void coach.offsetWidth // restart the shake
      coach.classList.add('warn', 'missed')
      place(areaOf(shown))
      return
    case 'moved':
      shown = { ...shown, point: event.point, box: event.box }
      light(shown, false)
      hint.textContent = event.point ? advanceHint(shown.step) : 'It is out of sight. Go back to where it was'
      if (event.point) place(areaOf(shown))
      return
    case 'right':
      tick(shown)
      hideStep()
  }
}

function tick({ point, box }: TeachStepEvent): void {
  const card = coach.getBoundingClientRect()
  const at = box
    ? { x: box.x + Math.min(box.width / 2, 120), y: box.y + box.height / 2 }
    : (point ?? { x: card.x + card.width / 2, y: card.y + card.height / 2 })
  const mark = document.createElement('div')
  mark.className = 'tick'
  mark.innerHTML = '<svg viewBox="0 0 44 44"><path pathLength="1" d="M13 23l6.5 6.5L31 16.5" /></svg>'
  for (let index = 0; index < 8; index++) {
    const spark = document.createElement('i')
    spark.style.setProperty('--turn', `${index * 45 + 22}deg`)
    mark.append(spark)
  }
  mark.style.left = `${at.x}px`
  mark.style.top = `${at.y}px`
  window.setTimeout(() => mark.remove(), 640)
  document.body.append(mark)
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-teach]')) {
  button.addEventListener('click', () => window.argus.teachButton(button.dataset['teach'] as TeachButton))
}

// Clicks go through the overlay to the app everywhere but on these buttons, so
// a card that happens to lie over something never blocks it.
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-teach]')) {
  button.addEventListener('mouseenter', () => window.argus.setOverlayInteractive(true))
  button.addEventListener('mouseleave', () => window.argus.setOverlayInteractive(false))
}
