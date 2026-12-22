/**
 * How things move, in one place. The same two springs are in styles.css.
 *
 * Real things do not stop dead, and do not ease in and out on a schedule. These
 * are the step responses of two damped springs, written out as points: one that
 * settles with barely an overshoot, for panels, and a livelier one for small
 * things that should feel pressed.
 */
export const SPRING =
  'linear(0, 0.046, 0.154, 0.29, 0.432, 0.564, 0.68, 0.777, 0.853, 0.911, 0.953, 0.982, 1.001, 1.012, 1.018, 1.02, 1.019, 1.017, 1.015, 1.012, 1.009, 1.007, 1.005, 1.003, 1.002, 1.001, 1)'

export const POP =
  'linear(0, 0.097, 0.32, 0.58, 0.816, 0.996, 1.107, 1.157, 1.159, 1.132, 1.092, 1.05, 1.015, 0.991, 0.978, 0.973, 0.976, 0.981, 0.988, 0.995, 1, 1.003, 1.004, 1)'

const still = window.matchMedia('(prefers-reduced-motion: reduce)')

/** Someone who has asked Windows for less movement gets the result, not the trip. */
export const calm = (): boolean => still.matches

/** Changes the words in a pill, which then grows or shrinks to fit them. */
export function morphText(element: HTMLElement, text: string): void {
  if (element.textContent?.trim() === text) return
  const from = element.offsetWidth
  element.textContent = text
  if (calm() || from === 0) return
  const to = element.offsetWidth
  element.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: 380, easing: SPRING })
}
