import type { PlacedMark } from '../../shared/types'

/**
 * Draws marks over the user's real screen, the way a person would with a pen:
 * one after another, slightly rough, with a word or two beside each.
 */

const SVG = 'http://www.w3.org/2000/svg'
/** Between one mark starting and the next, so the eye can follow the order. */
const STAGGER_MS = 420
const PAD = 9
const NOTE_GAP = 12

function element<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  return node
}

/** An ellipse that overshoots its own start, like one drawn by hand. */
function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  const points: string[] = []
  const turns = 1.08
  const steps = 44
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = -2.2 + t * turns * Math.PI * 2
    // Drifts outward a little on the way round, so the ends pass each other.
    const drift = 1 + 0.07 * t + 0.012 * Math.sin(angle * 3)
    points.push(`${(cx + rx * drift * Math.cos(angle)).toFixed(1)} ${(cy + ry * drift * Math.sin(angle)).toFixed(1)}`)
  }
  return `M ${points.join(' L ')}`
}

/** From open space towards the thing, stopping just short of it. */
function arrow(mark: PlacedMark): { shaft: string; head: string; tail: { x: number; y: number } } {
  const cx = mark.x + mark.width / 2
  const cy = mark.y + mark.height / 2
  // Come from the side with more room, so the arrow is never off the screen.
  const sx = cx < window.innerWidth / 2 ? 1 : -1
  const sy = cy < window.innerHeight / 2 ? 1 : -1
  const tip = { x: cx + sx * (mark.width / 2 + 6), y: cy + sy * (mark.height / 2 + 6) }
  const tail = { x: tip.x + sx * 92, y: tip.y + sy * 66 }
  const bend = { x: tip.x + sx * 30, y: tip.y + sy * 62 }

  const angle = Math.atan2(tip.y - bend.y, tip.x - bend.x)
  const wing = (turn: number): string =>
    `${(tip.x - 17 * Math.cos(angle + turn)).toFixed(1)} ${(tip.y - 17 * Math.sin(angle + turn)).toFixed(1)}`
  return {
    shaft: `M ${tail.x} ${tail.y} Q ${bend.x} ${bend.y} ${tip.x} ${tip.y}`,
    head: `M ${wing(0.5)} L ${tip.x} ${tip.y} L ${wing(-0.5)}`,
    tail
  }
}

function roundedBox(mark: PlacedMark): string {
  const r = 10
  const [x, y, w, h] = [mark.x - PAD, mark.y - PAD, mark.width + PAD * 2, mark.height + PAD * 2]
  return (
    `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} ` +
    `Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} ` +
    `V ${y + r} Q ${x} ${y} ${x + r} ${y}`
  )
}

function strokes(mark: PlacedMark): string[] {
  switch (mark.shape) {
    case 'circle':
      return [
        ellipse(
          mark.x + mark.width / 2,
          mark.y + mark.height / 2,
          // An ellipse has to be wider than a box to go round its corners.
          Math.max(mark.width * 0.62, 14) + PAD,
          Math.max(mark.height * 0.62, 14) + PAD
        )
      ]
    case 'box':
      return [roundedBox(mark)]
    case 'underline': {
      const y = mark.y + mark.height + 4
      const right = mark.x + mark.width
      return [`M ${mark.x} ${y} Q ${mark.x + mark.width / 2} ${y + 5} ${right} ${y - 1}`]
    }
    case 'arrow': {
      const { shaft, head } = arrow(mark)
      return [shaft, head]
    }
  }
}

/** Beside the mark, on whichever side has room for it. */
function placeNote(note: HTMLElement, mark: PlacedMark): void {
  const { width, height } = note.getBoundingClientRect()
  let x: number
  let y: number
  if (mark.shape === 'arrow') {
    const { tail } = arrow(mark)
    const onRight = tail.x > mark.x + mark.width / 2
    x = onRight ? tail.x + 6 : tail.x - width - 6
    y = tail.y - height / 2
  } else {
    const reach = mark.shape === 'circle' ? mark.width * 0.17 + PAD : PAD
    x = mark.x + mark.width + reach + NOTE_GAP
    if (x + width > window.innerWidth - 8) x = mark.x - reach - NOTE_GAP - width
    y = mark.y + mark.height / 2 - height / 2
    // A mark across the whole screen leaves no side. Underneath, then above.
    if (x < 8) {
      x = mark.x + mark.width / 2 - width / 2
      y = mark.y + mark.height + PAD + NOTE_GAP
      if (y + height > window.innerHeight - 8) y = mark.y - PAD - NOTE_GAP - height
    }
  }
  note.style.left = `${Math.round(Math.min(Math.max(8, x), window.innerWidth - width - 8))}px`
  note.style.top = `${Math.round(Math.min(Math.max(8, y), window.innerHeight - height - 8))}px`
}

export function drawMarks(layer: HTMLElement, marks: PlacedMark[] | null): void {
  layer.replaceChildren()
  if (!marks || marks.length === 0) return

  const canvas = element('svg', { class: 'ink', width: '100%', height: '100%' })
  layer.append(canvas)

  marks.forEach((mark, index) => {
    const delay = index * STAGGER_MS
    for (const [part, path] of strokes(mark).entries()) {
      const startsAt = delay + part * 300
      // Two passes: a pale one underneath keeps the red readable on any page.
      for (const layerName of ['halo', 'pen']) {
        const stroke = element('path', { d: path, class: layerName, pathLength: 1 })
        stroke.style.animationDelay = `${startsAt}ms`
        canvas.append(stroke)
      }
    }

    const label = [marks.length > 1 ? `${index + 1}.` : '', mark.note ?? ''].filter(Boolean).join(' ')
    if (!label) return
    const note = document.createElement('div')
    note.className = 'mark-note'
    note.textContent = label
    note.style.animationDelay = `${delay + 260}ms`
    layer.append(note)
    placeNote(note, mark)
  })
}
