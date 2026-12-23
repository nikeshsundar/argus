import { TALK_SYSTEM_PROMPT } from './prompt'
import type { VisionProvider, VisionRequest } from './types'

/**
 * Talk Mode on a model running on this PC.
 *
 * The one provider where the screenshot goes nowhere: no key, no quota, no
 * internet. The price is speed. A first question can take a minute while the
 * model is read from disk, so nothing here gives up on a slow answer - Escape
 * does that.
 */
export function createOllamaProvider(options: { host: string; model: string }): VisionProvider {
  const { model } = options
  const host = baseUrl(options.host)

  return {
    name: 'ollama',

    async ask({ prompt, image, history, imageAnchor, onDelta, signal }: VisionRequest): Promise<string> {
      // The screenshot rides on one turn only. Local vision models take one
      // image a conversation, and reading it again is the slow part.
      const picture = { images: [image.toString('base64')] }
      const messages = [
        { role: 'system', content: TALK_SYSTEM_PROMPT },
        ...history.map((turn, index) => ({
          role: turn.role === 'model' ? 'assistant' : 'user',
          content: turn.text,
          ...(index === imageAnchor ? picture : {})
        })),
        { role: 'user', content: prompt, ...(history.length === imageAnchor ? picture : {}) }
      ]

      let response: Response
      try {
        response = await fetch(`${host}/api/chat`, {
          method: 'POST',
          signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model, messages, stream: true, options: { temperature: 0.2 } })
        })
      } catch (error) {
        if (signal?.aborted) throw error
        throw new Error(
          `Ollama is not answering at ${host}. Start it (ollama.com if you don't have it yet), or switch back with "/aimodel gemini".`
        )
      }

      if (!response.ok || !response.body) throw new Error(await describeFailure(response, model))
      return await consumeLines(response.body, onDelta)
    }
  }
}

/** The host as people write it: with or without "http://", or a slash at the end. */
function baseUrl(host: string): string {
  const trimmed = host.trim().replace(/\/+$/, '') || '127.0.0.1:11434'
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
}

interface ChatLine {
  message?: { content?: string }
  error?: string
}

/** One JSON object a line, which can arrive cut anywhere - inside a letter included. */
async function consumeLines(
  body: ReadableStream<Uint8Array>,
  onDelta: (text: string) => void
): Promise<string> {
  const decoder = new TextDecoder()
  let buffer = ''
  let answer = ''

  const read = (line: string): void => {
    if (!line.trim()) return
    const chunk = JSON.parse(line) as ChatLine
    // Running out of memory partway arrives here, with a 200 already sent.
    if (chunk.error) throw new Error(`Ollama: ${chunk.error}`)
    const delta = chunk.message?.content
    if (!delta) return
    answer += delta
    onDelta(delta)
  }

  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    lines.forEach(read)
  }
  read(buffer + decoder.decode())

  return answer.trim()
}

/** Turns a status code into something that names the command that fixes it. */
async function describeFailure(response: Response, model: string): Promise<string> {
  let detail = ''
  try {
    detail = ((await response.json()) as ChatLine).error ?? ''
  } catch {
    // Non-JSON body - the status will have to carry it.
  }
  if (response.status === 404) {
    return `Ollama does not have "${model}" yet. Run "ollama pull ${model}" in a terminal, then ask again.`
  }
  return `Ollama error ${response.status}${detail ? `: ${detail}` : ''}`
}
