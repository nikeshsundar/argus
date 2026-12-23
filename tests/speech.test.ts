import { describe, expect, it } from 'vitest'
import {
  missingVoiceHint, parseVoiceCommand, pickVoice, scriptLanguage, SentenceStream, shouldSpeak, toSpeech
} from '../src/shared/speech'

const heard = (...chunks: string[]): string[] => {
  const out: string[] = []
  const stream = new SentenceStream((sentence) => out.push(sentence))
  for (const chunk of chunks) stream.push(chunk)
  stream.end()
  return out
}

describe('parseVoiceCommand', () => {
  it('reads modes, speeds and the test', () => {
    expect(parseVoiceCommand('/voice')).toEqual({ kind: 'status' })
    expect(parseVoiceCommand('/voice ON')).toEqual({ kind: 'mode', mode: 'on' })
    expect(parseVoiceCommand('/voice fast')).toEqual({ kind: 'rate', rate: 1.25 })
    expect(parseVoiceCommand('/voice 1.5x')).toEqual({ kind: 'rate', rate: 1.5 })
    expect(parseVoiceCommand('/voice test')).toEqual({ kind: 'test' })
  })
  it('refuses speeds nobody could follow, and words it does not know', () => {
    expect(parseVoiceCommand('/voice 9').kind).toBe('bad')
    expect(parseVoiceCommand('/voice constructor').kind).toBe('bad')
  })
  it('leaves everything else alone', () => {
    expect(parseVoiceCommand('/voices').kind).toBe('none')
    expect(parseVoiceCommand('turn on voice typing').kind).toBe('none')
  })
})

describe('when it speaks', () => {
  it('answers aloud only if asked aloud, by default', () => {
    expect(shouldSpeak('auto', true)).toBe(true)
    expect(shouldSpeak('auto', false)).toBe(false)
    expect(shouldSpeak('on', false)).toBe(true)
    expect(shouldSpeak('off', true)).toBe(false)
  })
})

describe('toSpeech', () => {
  it('says the site, not the whole address', () => {
    expect(toSpeech('See https://www.github.com/a/b?c=1 now')).toBe('See github.com now')
  })
  it('drops formatting', () => {
    expect(toSpeech('**Bold** and `code`')).toBe('Bold and code')
    expect(toSpeech('First line\nSecond line')).toBe('First line. Second line')
  })
})

describe('SentenceStream', () => {
  it('speaks each sentence as soon as it is complete', () => {
    const out: string[] = []
    const stream = new SentenceStream((sentence) => out.push(sentence))
    stream.push('Click Save. Then')
    expect(out).toEqual(['Click Save.'])
    stream.push(' close it.')
    stream.end()
    expect(out).toEqual(['Click Save.', 'Then close it.'])
  })
  it('does not break inside addresses, decimals or abbreviations', () => {
    expect(heard('Open example.', 'com for 3.5 GB, e.g. the first file.')).toEqual([
      'Open example.com for 3.5 GB, e.g. the first file.'
    ])
  })
  it('speaks Japanese and Chinese as they arrive, though nothing is spaced', () => {
    const out: string[] = []
    const stream = new SentenceStream((sentence) => out.push(sentence))
    stream.push('設定を開きます。次に')
    expect(out).toEqual(['設定を開きます。'])
    stream.end()
    expect(heard('点击保存。然后关闭！')).toEqual(['点击保存。', '然后关闭！'])
  })
  it('keeps a list number with its item', () => {
    expect(heard('1. Open Settings.\n2. Click Display.')).toEqual(['1. Open Settings.', '2. Click Display.'])
  })
  it('ends Hindi sentences at a danda', () => {
    expect(heard('सेव पर क्लिक करें। फिर बंद करें।')).toHaveLength(2)
  })
  it('never says a line with no words in it', () => {
    expect(heard('---\n\n...')).toEqual([])
  })
})

describe('choosing a voice', () => {
  const voice = (name: string, lang: string, localService = true, isDefault = false) =>
    ({ name, lang, localService, default: isDefault })
  const voices = [voice('David', 'en-US', true, true), voice('Valluvar', 'ta-IN'), voice('Cloud', 'hi-IN', false)]

  it('recognises a language by its script, even with an English button name in it', () => {
    expect(scriptLanguage('Save பொத்தானை அழுத்தவும்')).toBe('ta')
    expect(scriptLanguage('Save पर क्लिक करें')).toBe('hi')
    expect(scriptLanguage('Click Save')).toBeNull()
  })
  it('matches the language, or the default when there is none to match', () => {
    expect(pickVoice(voices, 'ta')?.name).toBe('Valluvar')
    expect(pickVoice(voices, null)?.name).toBe('David')
  })
  it('never uses a voice that would send the words to a server', () => {
    expect(pickVoice(voices, 'hi')).toBeNull()
  })
  it('says how to get the missing one', () => {
    expect(missingVoiceHint('ta')).toContain('Tamil')
  })
})
