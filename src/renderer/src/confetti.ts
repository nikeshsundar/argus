import { calm } from './motion'

/**
 * The end of a lesson. Two handfuls thrown up from the bottom corners, and a
 * moment later there is nothing on the screen but what they made.
 */
const COLOURS = ['#ff3b30', '#e4231c', '#ff8a80', '#ffffff', '#2f7df0', '#7cb2ff', '#ffc53d']
const PIECES = 180
const LAST_MS = 2600
/** Paper soon falls as fast as it is ever going to. How soon, and how fast. */
const DRAG = 1.6
const FALL = 560

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  colour: string
  round: boolean
  turn: number
  spin: number
  flutter: number
  delay: number
}

let playing: HTMLCanvasElement | null = null

export function throwConfetti(): void {
  stopConfetti()
  if (calm()) return
  const canvas = document.createElement('canvas')
  // One pixel each is plenty for paper that never holds still, and a quarter of
  // the work on a sharp screen.
  const width = (canvas.width = window.innerWidth)
  const height = (canvas.height = window.innerHeight)
  canvas.className = 'confetti'
  document.body.append(canvas)
  playing = canvas
  const context = canvas.getContext('2d')!

  const pieces: Piece[] = Array.from({ length: PIECES }, (_, index) => {
    const left = index % 2 === 0
    // Up and inwards, wide enough to cover the middle between them.
    const angle = (-Math.PI / 180) * (46 + Math.random() * 38)
    const speed = height * (1.1 + Math.random() * 1.4)
    return {
      x: left ? -10 : width + 10,
      y: height * 0.92,
      vx: Math.cos(angle) * speed * (left ? 1 : -1),
      vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 7,
      colour: COLOURS[Math.floor(Math.random() * COLOURS.length)]!,
      round: Math.random() < 0.25,
      turn: Math.random() * 6,
      spin: (Math.random() - 0.5) * 14,
      flutter: 6 + Math.random() * 8,
      delay: Math.random() * 0.22
    }
  })

  const started = performance.now()
  const frame = (now: number): void => {
    if (playing !== canvas) return
    const age = now - started
    if (age > LAST_MS) return stopConfetti()
    context.clearRect(0, 0, width, height)
    context.globalAlpha = Math.min(1, (LAST_MS - age) / 700)
    for (const piece of pieces) {
      const t = age / 1000 - piece.delay
      if (t <= 0) continue
      // Paper slows down in air, so it hangs at the top instead of arcing like
      // a stone.
      const drag = (1 - Math.exp(-DRAG * t)) / DRAG
      const x = piece.x + piece.vx * drag
      const y = piece.y + piece.vy * drag + FALL * (t - drag)
      if (y > height + 20) continue
      context.save()
      context.translate(x, y)
      context.rotate(piece.turn + piece.spin * t)
      // Seen edge-on now and then, which is what makes it look like paper.
      context.scale(1, Math.cos(piece.flutter * t))
      context.fillStyle = piece.colour
      if (piece.round) {
        context.beginPath()
        context.arc(0, 0, piece.size / 2, 0, Math.PI * 2)
        context.fill()
      } else {
        context.fillRect(-piece.size / 2, -piece.size / 3, piece.size, piece.size * 0.66)
      }
      context.restore()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

export function stopConfetti(): void {
  playing?.remove()
  playing = null
}
