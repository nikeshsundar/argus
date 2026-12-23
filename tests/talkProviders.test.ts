import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({}))
vi.mock('../src/main/screenshot', () => ({ MODEL_IMAGE_MIME: 'image/jpeg' }))

const { createOllamaProvider } = await import('../src/main/providers/ollama')
const { createOpenAiProvider } = await import('../src/main/providers/openai')
const { createClaudeProvider } = await import('../src/main/providers/claude')

type Asked = { path: string; body: Record<string, any> }
let server: Server | null = null
let asked: Asked[] = []

/** A real server on this machine, so the streaming is real as well. */
async function serve(
  answer: (body: Record<string, any>, response: ServerResponse) => unknown
): Promise<string> {
  asked = []
  server = createServer(async (request: IncomingMessage, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, any>
    asked.push({ path: request.url ?? '', body })
    await answer(body, response)
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  server?.closeAllConnections()
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = null
})

const question = (onDelta: (text: string) => void = () => {}) => ({
  prompt: 'what is this?',
  image: Buffer.from('picture'),
  history: [],
  imageAnchor: 0,
  onDelta
})
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

describe('Ollama', () => {
  it('streams an answer, however the pieces are cut', async () => {
    const host = await serve(async (_body, response) => {
      const text = ['வணக்கம்', ' there']
        .map((content) => `${JSON.stringify({ message: { role: 'assistant', content }, done: false })}\n`)
        .join('')
      const bytes = Buffer.from(`${text}{"message":{"content":""},"done":true}`)
      // Seven at a time cuts through lines, and through the Tamil letters.
      for (let at = 0; at < bytes.length; at += 7) {
        response.write(bytes.subarray(at, at + 7))
        if (at % 35 === 0) await pause()
      }
      response.end()
    })
    const heard: string[] = []
    const answer = await createOllamaProvider({ host, model: 'llava' }).ask(question((text) => heard.push(text)))
    expect(answer).toBe('வணக்கம் there')
    expect(heard).toEqual(['வணக்கம்', ' there'])
  })

  it('sends the screenshot once, with the turn it belongs to', async () => {
    const host = await serve((_body, response) => response.end('{"message":{"content":"ok"},"done":true}\n'))
    await createOllamaProvider({ host: `${host.replace('http://', '')}/`, model: 'llava' }).ask({
      ...question(),
      history: [
        { role: 'user', text: 'who is this?' },
        { role: 'model', text: 'A singer.' }
      ]
    })
    expect(asked[0]!.path).toBe('/api/chat')
    expect(asked[0]!.body.messages.slice(1)).toEqual([
      { role: 'user', content: 'who is this?', images: [Buffer.from('picture').toString('base64')] },
      { role: 'assistant', content: 'A singer.' },
      { role: 'user', content: 'what is this?' }
    ])
  })

  it('says which command gets a model that is not there', async () => {
    const host = await serve((_body, response) => {
      response.statusCode = 404
      response.end('{"error":"model \\"llava\\" not found, try pulling it first"}')
    })
    await expect(createOllamaProvider({ host, model: 'llava' }).ask(question())).rejects.toThrow('ollama pull llava')
  })

  it('says so when it is not running, rather than "fetch failed"', async () => {
    const provider = createOllamaProvider({ host: 'http://127.0.0.1:1', model: 'llava' })
    await expect(provider.ask(question())).rejects.toThrow(/not answering.*\/aimodel gemini/)
  })

  it('does not pass off half an answer as a whole one', async () => {
    const host = await serve((_body, response) =>
      response.end('{"message":{"content":"It is"},"done":false}\n{"error":"out of memory"}\n')
    )
    await expect(createOllamaProvider({ host, model: 'llava' }).ask(question())).rejects.toThrow('out of memory')
  })
})

describe('OpenAI', () => {
  const reply = (...chunks: unknown[]): void => {
    const text = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      asked = [{ path: '', body: JSON.parse(init.body) as Record<string, any> }]
      return new Response(`${text}data: [DONE]\n\n`)
    })
  }

  it('leaves room to think as well as to answer', async () => {
    reply({ choices: [{ delta: { content: 'A cat.' } }] })
    expect(await createOpenAiProvider({ apiKey: 'k', model: 'gpt-5' }).ask(question())).toBe('A cat.')
    expect(asked[0]!.body.max_completion_tokens).toBeGreaterThanOrEqual(8192)
  })

  it('explains an answer that never came', async () => {
    reply({ choices: [{ delta: {}, finish_reason: 'length' }] })
    await expect(createOpenAiProvider({ apiKey: 'k', model: 'gpt-5' }).ask(question())).rejects.toThrow(/thinking/)
  })
})

describe('Claude', () => {
  const refuse = (response: ServerResponse, message: string): void => {
    response.statusCode = 400
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }))
  }
  const say = (response: ServerResponse, text: string): void => {
    response.setHeader('content-type', 'text/event-stream')
    const usage = { input_tokens: 1, output_tokens: 1 }
    const events: Record<string, unknown>[] = [
      {
        type: 'message_start',
        message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage }
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage },
      { type: 'message_stop' }
    ]
    response.end(events.map((event) => `event: ${String(event['type'])}\ndata: ${JSON.stringify(event)}\n\n`).join(''))
  }
  const ask = async (host: string, model: string): Promise<string> => {
    vi.stubEnv('ANTHROPIC_BASE_URL', host)
    return await createClaudeProvider({ apiKey: 'k', model }).ask(question())
  }

  it('answers on a model that takes none of the optional settings, and remembers', async () => {
    const host = await serve((body, response) => {
      if (body.fallbacks) return refuse(response, "'old' does not support the `fallbacks` parameter.")
      if (body.output_config) return refuse(response, 'This model does not support the effort parameter.')
      say(response, 'A cat.')
    })
    expect(await ask(host, 'old')).toBe('A cat.')
    expect(asked).toHaveLength(3)
    expect(await ask(host, 'old')).toBe('A cat.')
    expect(asked).toHaveLength(4)
  })

  it('gives up only the setting that was refused', async () => {
    const host = await serve((body, response) =>
      body.fallbacks ? refuse(response, 'no `fallbacks` here') : say(response, 'A dog.')
    )
    expect(await ask(host, 'middling')).toBe('A dog.')
    expect(asked[1]!.body.output_config).toEqual({ effort: 'low' })
  })

  it('does not ask again about anything else', async () => {
    const host = await serve((_body, response) => refuse(response, 'Your credit balance is too low'))
    await expect(ask(host, 'poor')).rejects.toThrow('credit balance')
    expect(asked).toHaveLength(1)
  })
})
