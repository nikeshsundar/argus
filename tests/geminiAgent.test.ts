import { beforeEach, describe, expect, it, vi } from 'vitest'

const replies: unknown[][] = []
const asked: { contents: { role: string; parts: { text?: string }[] }[] }[] = []
vi.mock('../src/main/overlayWindow', () => ({ noteOverlay: vi.fn() }))
vi.mock('../src/main/screenshot', () => ({ MODEL_IMAGE_MIME: 'image/jpeg' }))
vi.mock('../src/main/providers/geminiClient', () => ({
  STEP_TIMEOUT_MS: 1,
  dropStaleImages: vi.fn(),
  requestStep: async ({ body }: { body: (typeof asked)[number] }) => {
    asked.push(structuredClone(body))
    return { candidates: [{ content: { parts: replies.shift() ?? [] } }] }
  }
}))

const { createGeminiAgentProvider } = await import('../src/main/providers/geminiAgent')
const start = () => createGeminiAgentProvider({ apiKey: 'k', model: 'm' }).startTask('open notepad')
const launch = { functionCall: { name: 'launch_app', args: { name: 'Notepad' } } }

beforeEach(() => {
  replies.length = 0
  asked.length = 0
})

describe('a turn with nothing in it', () => {
  it('is asked for again, and says why', async () => {
    replies.push([], [{ thought: true, text: 'hmm' }], [launch])
    expect(await start().next(Buffer.from(''))).toMatchObject([{ type: 'launch', name: 'Notepad' }])
    expect(asked).toHaveLength(3)
    expect(asked[1]!.contents.at(-1)!.parts.at(-1)!.text).toContain('no function call')
    // Once is enough.
    expect(asked[2]!.contents.at(-1)!.parts.filter((part) => part.text?.includes('no function call'))).toHaveLength(1)
  })

  it('is never passed off as a finished task', async () => {
    await expect(start().next(Buffer.from(''))).rejects.toThrow(/without choosing a step/)
  })

  it('is not what plain words are: those are still an answer', async () => {
    replies.push([{ text: 'It is already open.' }])
    expect(await start().next(Buffer.from(''))).toEqual([{ type: 'done', summary: 'It is already open.' }])
    expect(asked).toHaveLength(1)
  })
})
