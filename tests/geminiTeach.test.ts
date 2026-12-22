import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({}))
vi.mock('../src/main/overlayWindow', () => ({ noteOverlay: () => undefined }))
vi.mock('../src/main/screenshot', () => ({ MODEL_IMAGE_MIME: 'image/jpeg' }))
vi.mock('../src/main/settingsStore', () => ({ loadSettings: () => ({}) }))
vi.mock('../src/main/geminiKeys', () => ({
  configuredKeys: () => ['test'],
  takeKey: () => 'test',
  hasReadyKey: () => true,
  isKeyReady: () => true,
  poolSize: () => 1,
  restAfterRefusal: () => undefined,
  secondsUntilReady: () => 0
}))

const { createGeminiTeachProvider, toPlan, toStep } = await import('../src/main/providers/geminiTeach')

describe('toStep', () => {
  it('keeps what is to be typed exactly as it was given', () => {
    expect(toStep({ action: 'type', title: 'Type it', detail: 'd', text: '  a  b ', submit: true })).toMatchObject({
      text: '  a  b ',
      submit: true
    })
  })

  it('takes no position from missing coordinates, rather than the top left corner', () => {
    const step = toStep({ action: 'click', title: 't', detail: 'd', target: 'Save' })
    expect(step).not.toHaveProperty('x')
    expect(step.target).toBe('Save')
  })

  it('makes something that can be finished of a shortcut with no keys', () => {
    expect(toStep({ action: 'keys', title: 't', detail: 'd' }).action).toBe('look')
  })

  it('survives nonsense', () => {
    expect(toStep({ action: 'dance', control: 'two', x: null, y: 4 })).toEqual({ action: 'click', title: 'Next step', detail: '' })
  })
})

describe('toPlan', () => {
  it('drops the numbers the model puts in front', () => {
    expect(toPlan(['1. Open it', '2) Save it'])).toEqual(['Open it', 'Save it'])
  })

  it('is no plan at all with one part or none', () => {
    expect(toPlan(['Do it'])).toBeNull()
    expect(toPlan('Do it')).toBeNull()
  })
})

describe('a lesson turn', () => {
  afterEach(() => vi.unstubAllGlobals())

  const answers = (...turns: { name: string; args: Record<string, unknown> }[][]) => {
    const sent: { contents: { role: string; parts: Record<string, unknown>[] }[] }[] = []
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body))
      const parts = turns[sent.length - 1]!.map((functionCall) => ({ functionCall }))
      return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts } }] })}\r\n\r\n`, { status: 200 })
    })
    return sent
  }
  const click = (title: string) => ({ name: 'point_at', args: { action: 'click', title, detail: 'd', stage: 1 } })
  const look = (n: number, reports: string[] = []) => ({
    screenshot: Buffer.from(`picture ${n}`),
    scene: `ON SCREEN NOW, reported by Windows:\nscreen ${n}`,
    reports
  })
  const lesson = () => createGeminiTeachProvider({ apiKey: 'test', model: 'gemini-2.5-flash' }).startLesson('save a file')

  it('answers every call of a turn, or Gemini refuses the next one', async () => {
    const sent = answers([click('One'), click('Two'), click('Three')], [click('Four')])
    const session = lesson()
    const first = await session.next(look(1))
    expect(first).toMatchObject({ kind: 'steps' })
    await session.next(look(2, ['did one', 'did two']))

    const last = sent[1]!.contents.at(-1)!
    const replies = last.parts.filter((part) => part['functionResponse'])
    expect(replies).toHaveLength(3)
    expect(JSON.stringify(replies[2])).toMatch(/not shown/i)
  })

  it('sends only the newest picture and the newest list', async () => {
    const sent = answers([click('One')], [click('Two')], [click('Three')])
    const session = lesson()
    for (const n of [1, 2, 3]) await session.next(look(n, ['ok']))
    const body = JSON.stringify(sent[2])
    expect(body.match(/inline_data/g)).toHaveLength(1)
    expect(body).toContain('screen 3')
    expect(body).not.toContain('screen 2')
  })

  it('asks again when an answer comes back empty, instead of calling that finished', async () => {
    const sent = answers([], [click('One')])
    expect(await lesson().next(look(1))).toMatchObject({ kind: 'steps' })
    expect(sent).toHaveLength(2)
  })

  it('ends with what was achieved, and can ask for a moment instead', async () => {
    answers([{ name: 'still_loading', args: {} }], [{ name: 'lesson_done', args: { summary: 'Saved.', proof: 'p' } }])
    const session = lesson()
    expect(await session.next(look(1))).toEqual({ kind: 'loading' })
    expect(await session.next(look(2, ['now']))).toEqual({ kind: 'done', summary: 'Saved.' })
  })
})
