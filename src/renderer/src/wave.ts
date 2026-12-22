/**
 * The voice, as it is heard: the newest sound on the right, sliding left.
 *
 * It is what tells someone the microphone is working before they have finished
 * a sentence. Drawn from loudness alone, which is all that reaches this far.
 */
const BAR = 3
const GAP = 3
/** How long each bar stands for. */
const STEP_MS = 46

export interface Wave {
  push(level: number, now: number): void
  clear(): void
}

export function createWave(canvas: HTMLCanvasElement): Wave {
  const context = canvas.getContext('2d')!
  let levels: number[] = []
  let loudest = 0
  let last = 0

  const draw = (part: number): void => {
    const scale = window.devicePixelRatio
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const wide = Math.round(width * scale)
    const tall = Math.round(height * scale)
    // Setting a size also wipes the canvas, so only when it is a new one.
    if (canvas.width !== wide || canvas.height !== tall) {
      canvas.width = wide
      canvas.height = tall
    }
    context.setTransform(scale, 0, 0, scale, 0, 0)
    context.clearRect(0, 0, width, height)
    context.fillStyle = getComputedStyle(canvas).color

    const count = Math.ceil(width / (BAR + GAP)) + 1
    for (let back = 0; back < count; back++) {
      const level = levels[levels.length - 1 - back] ?? 0
      const x = width - BAR - (back + part) * (BAR + GAP)
      const size = Math.max(BAR, Math.min(1, level * 1.15) * (height - 6))
      context.beginPath()
      context.roundRect(x, (height - size) / 2, BAR, size, BAR / 2)
      context.fill()
    }
  }

  return {
    push(level, now) {
      loudest = Math.max(loudest, level)
      if (now - last >= STEP_MS) {
        levels.push(loudest)
        if (levels.length > 240) levels = levels.slice(-200)
        loudest = 0
        last = now
      }
      draw(Math.min(1, (now - last) / STEP_MS))
    },
    clear() {
      levels = []
      loudest = 0
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
  }
}
