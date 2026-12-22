import { describe, expect, it } from 'vitest'
import { MarkFilter, parseMarks, splitAnswer } from '../src/shared/marks'

const BLOCK = '[[draw:[{"shape":"circle","x":512,"y":88,"w":90,"h":40,"text":"Settings","note":"Click this"}]]]'

const streamed = (text: string, size: number): string => {
  let out = ''
  const filter = new MarkFilter((part) => (out += part))
  for (let i = 0; i < text.length; i += size) filter.push(text.slice(i, i + size))
  filter.end()
  return out
}

describe('splitAnswer', () => {
  it('separates what is read from what is drawn', () => {
    const { text, marks } = splitAnswer(`It is in the top right.\n${BLOCK}`)
    expect(text).toBe('It is in the top right.')
    expect(marks).toEqual([
      { shape: 'circle', x: 512, y: 88, w: 90, h: 40, text: 'Settings', note: 'Click this' }
    ])
  })
  it('leaves an ordinary answer untouched', () => {
    expect(splitAnswer('Press Save.')).toEqual({ text: 'Press Save.', marks: [] })
  })
  it('keeps a note that was added after the block', () => {
    expect(splitAnswer(`Here.\n${BLOCK}\n\n— another model answered.`).text).toBe('Here.\n\n— another model answered.')
  })
  it('copes with brackets inside a label', () => {
    const { marks } = splitAnswer('Here. [[draw:[{"x":10,"y":20,"text":"Files [3]]"}]]]')
    expect(marks[0]?.text).toBe('Files [3]]')
  })
  it('accepts a block missing its last bracket', () => {
    expect(splitAnswer('Here. [[draw:[{"x":10,"y":20}]]').marks).toHaveLength(1)
  })
  it('shows nothing of a block that was cut off', () => {
    expect(splitAnswer('Here. [[draw:[{"x":10,"y"')).toEqual({ text: 'Here.', marks: [] })
  })
})

describe('parseMarks', () => {
  it('drops a mark with nowhere to go rather than putting it in the middle', () => {
    expect(parseMarks('[{"shape":"circle"},{"x":5000,"y":10},{"x":"40","y":50}]')).toHaveLength(1)
  })
  it('falls back to a circle, and stops at five', () => {
    expect(parseMarks('[{"shape":"spiral","x":1,"y":1}]')[0]?.shape).toBe('circle')
    expect(parseMarks(JSON.stringify(Array(9).fill({ x: 1, y: 1 })))).toHaveLength(5)
  })
  it('returns nothing for something that is not a list of marks', () => {
    expect(parseMarks('{"x":1}')).toEqual([])
    expect(parseMarks('nonsense')).toEqual([])
  })
})

describe('MarkFilter', () => {
  it('never lets any of the block through, however it is cut up', () => {
    const answer = `Click the gear.\n\n${BLOCK}`
    for (let size = 1; size <= 40; size++) expect(streamed(answer, size)).toBe('Click the gear.')
  })
  it('passes ordinary text through complete, brackets and all', () => {
    const answer = 'Use a[[0]] or [[drawer]], then\n\nsave it.'
    for (let size = 1; size <= 12; size++) expect(streamed(answer, size)).toBe(answer)
  })
})
