import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' }, safeStorage: {} }))
const { isTransient } = await import('../src/main/providers/geminiClient')

const parseError = (text: string): string => {
  try {
    JSON.parse(text)
    return ''
  } catch (error) {
    return (error as Error).message
  }
}

describe('isTransient', () => {
  it('tries again when an answer was cut off on its way here', () => {
    for (const cut of ['', '{"candidates":[{"content', '{"a":1', '<html>502</html>']) {
      expect(isTransient(parseError(cut)), parseError(cut)).toBe(true)
    }
  })

  it('does not resend what Google has refused to read', () => {
    expect(isTransient('Gemini API error 400: Invalid JSON payload received. Unknown name "x"')).toBe(false)
  })
})
