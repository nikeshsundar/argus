import { describe, expect, it } from 'vitest'
import { actionsFor } from '../src/shared/actions'
import { parseJobCommand } from '../src/shared/jobs'
import { parseTeachRequest } from '../src/shared/teach'
import { parseMode } from '../src/shared/types'

const kinds = (text: string, pinned: 'talk' | 'agent' | null = null): string[] =>
  actionsFor(text, pinned).map((action) => action.kind)

describe('actionsFor', () => {
  it('offers nothing for an empty bar, a command, or a pasted key', () => {
    expect(actionsFor('')).toEqual([])
    expect(actionsFor('   ')).toEqual([])
    expect(actionsFor('/voice on')).toEqual([])
    expect(actionsFor(`AIza${'x'.repeat(35)}`)).toEqual([])
  })

  it('puts what Enter would have done first, sending exactly what was typed', () => {
    for (const text of ['open notepad', 'what is this error?', 'teach me how to split a pdf', 'agent open mail', 'ask open mail']) {
      const [first] = actionsFor(text)
      const typed = parseMode(text)
      const expected = typed.mode === 'agent' && parseTeachRequest(typed.prompt).teach ? 'teach' : typed.mode
      expect(first).toMatchObject({ kind: expected, text })
      // No mode of its own, so the main process decides exactly as before.
      expect(first!.mode).toBeUndefined()
    }
  })

  it('offers the other ways of handling an instruction', () => {
    expect(kinds('change my wallpaper')).toEqual(['agent', 'talk', 'teach'])
    expect(kinds('what does this mean?')).toEqual(['talk', 'agent'])
  })

  it('follows the mode picked by hand', () => {
    expect(kinds('open notepad', 'talk')[0]).toBe('talk')
    expect(kinds('what is this?', 'agent')[0]).toBe('agent')
  })

  it('turns an instruction or a how-to question into a lesson that is understood as one', () => {
    for (const text of ['change my wallpaper', 'how do i change my wallpaper', 'how to change my wallpaper?']) {
      const lesson = actionsFor(text).find((action) => action.kind === 'teach')!
      expect(parseMode(lesson.text).mode).toBe('agent')
      expect(parseTeachRequest(lesson.text)).toMatchObject({ teach: true })
      expect(parseTeachRequest(lesson.text).topic).toMatch(/^change my wallpaper/)
    }
  })

  it('does not build a broken sentence out of a plain question', () => {
    expect(kinds('where is the export button?')).not.toContain('teach')
  })

  it('drops the lesson wording when asked to just do it', () => {
    const act = actionsFor('teach me how to split a pdf').find((action) => action.kind === 'agent')!
    expect(act).toMatchObject({ text: 'split a pdf', mode: 'agent' })
  })

  it('offers the background only for work that does not need the screen', () => {
    const job = actionsFor('compare the best free video editors').find((action) => action.kind === 'background')!
    expect(parseJobCommand(job.text)).toEqual({ kind: 'start', task: 'compare the best free video editors' })
    expect(kinds('compare these two pages')).not.toContain('background')
    expect(kinds('open notepad')).not.toContain('background')
  })

  it('shows one row once the background was asked for in words', () => {
    expect(kinds('research cheap laptops in the background')).toEqual(['background'])
  })

  it('has nothing else to offer before the request itself is typed', () => {
    expect(kinds('teach me')).toEqual(['teach'])
  })
})
