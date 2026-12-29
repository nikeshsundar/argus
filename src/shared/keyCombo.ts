/** Names the agent may use for a key that already has another one here. */
const SAME_KEY: Record<string, string> = {
  ctrl: 'control',
  return: 'enter'
}

/**
 * One spelling for a key combination, whatever order or names it came in.
 *
 * Shared by the approval check and the limits so the two cannot disagree. A
 * second name that `inputSim` presses but this does not know is a way past
 * both: "control+return" sent mail that "control+enter" had to ask about.
 */
export function keySet(keys: string[]): string {
  return keys
    .map((key) => {
      const name = key.trim().toLowerCase()
      return SAME_KEY[name] ?? name
    })
    .sort()
    .join('+')
}
