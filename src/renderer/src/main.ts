import { hasWords, MIN_UTTERANCE_MS, SILENCE_PEAK } from '../../shared/audio'
import { isBareApiKey } from '../../shared/commands'
import { isRecallQuestion } from '../../shared/recall'
import { startRecording, type Recorder } from './voice'
import { parseTeachRequest } from '../../shared/teach'
import { parseMode, type Mode } from '../../shared/types'
import {
  TUTORIAL,
  clampPage,
  isLastPage,
  parseTutorialCommand,
  tutorialFooter
} from '../../shared/tutorial'
import { parseJobCommand } from '../../shared/jobs'
import { filterOptions, type Option } from './options'
import { speak, stopSpeaking } from './speaker'

const input = document.querySelector<HTMLInputElement>('#input')!
const chip = document.querySelector<HTMLButtonElement>('#chip')!
const status = document.querySelector<HTMLDivElement>('#status')!
const thread = document.querySelector<HTMLDivElement>('#thread')!
const optionList = document.querySelector<HTMLUListElement>('#options')!
const closeButton = document.querySelector<HTMLButtonElement>('#close')!
const mic = document.querySelector<HTMLButtonElement>('#mic')!
const micLevel = document.querySelector<HTMLSpanElement>('#mic-level')!
const bar = document.querySelector<HTMLElement>('#bar')!
const rec = document.querySelector<HTMLButtonElement>('#rec')!
const recLabel = document.querySelector<HTMLSpanElement>('#rec-label')!

type StatusState = 'idle' | 'busy' | 'done' | 'error'

/** True between hitting Enter and the answer resolving. */
let awaitingAnswer = false
/** Set once the first streamed chunk lands, so it replaces the busy message. */
let streaming = false
/** Options currently listed, and which one is highlighted (-1 = none). */
let visible: Option[] = []
let highlighted = -1
/** The answer element currently being streamed into. */
let activeAnswer: HTMLDivElement | null = null
/**
 * Set only when the chip was clicked. Null means follow the wording, which is
 * what most requests want; an explicit choice outranks the guess.
 */
let manualMode: Mode | null = null
/**
 * Which tutorial page is showing, or -1 when it is not running.
 *
 * The tutorial is renderer-only on purpose: it never calls a model, so it is
 * the one thing that still works on a fresh install with no API key - which is
 * exactly when someone needs to be told what this app is.
 */
let tutorialPage = -1
/** Live microphone, while the button is held. */
let recorder: Recorder | null = null
let recordingStartedAt = 0
/**
 * Invalidates a start that is still opening the microphone.
 *
 * getUserMedia takes a moment, so a quick tap can release before the recorder
 * exists. Without this the teardown finds nothing to stop, the stream opens
 * immediately afterwards, and the microphone stays live with no way to close
 * it.
 */
let listenToken = 0
/** Fires the automatic stop, so a forgotten recording cannot run forever. */
let autoStop = 0

/**
 * True while the bar is open over a running task. What is typed then joins
 * that task instead of starting something new.
 */
let steering = false
/** Set when the text in the box came from the microphone. */
let spoken = false

/** Longest a single recording may run before it stops itself. */
const MAX_RECORDING_MS = 60_000

function setStatus(text: string, state: StatusState = 'idle'): void {
  status.textContent = text
  status.dataset['state'] = state
  status.hidden = !text
  queueMicrotask(syncHeight)
}

/** What this request will do if sent right now. */
function currentMode(): Mode {
  return manualMode ?? parseMode(input.value).mode
}

function syncChip(): void {
  bar.dataset['steering'] = String(steering)
  if (steering) {
    chip.dataset['mode'] = 'steer'
    chip.textContent = 'Change'
    input.placeholder = 'e.g. make it Tuesday instead'
    return
  }

  // Said before Enter is pressed, like every other mode: this one will not
  // take the mouse.
  if (parseJobCommand(input.value).kind === 'start') {
    chip.dataset['mode'] = 'background'
    chip.textContent = 'Background'
    return
  }

  const mode = currentMode()
  const { teach } = parseTeachRequest(parseMode(input.value).prompt)

  // Teaching is a modifier rather than a third mode, but it changes the outcome
  // enough that the chip has to say so before Enter is pressed.
  chip.dataset['mode'] = teach ? 'teach' : mode
  chip.textContent = teach ? 'Teach' : mode === 'agent' ? 'Agent' : 'Talk'

  input.placeholder = teach
    ? mode === 'agent'
      ? "I'll point at each step — you do it"
      : "I'll write out the steps"
    : mode === 'agent'
      ? 'What do you want me to do?'
      : 'What do you want to know?'
}

/** Appends a question to the transcript and returns its (empty) answer node. */
function appendExchange(question: string): HTMLDivElement {
  const block = document.createElement('div')
  block.className = 'turn'

  const asked = document.createElement('div')
  asked.className = 'turn-q'
  asked.textContent = question

  const answer = document.createElement('div')
  answer.className = 'turn-a'

  block.append(asked, answer)
  thread.append(block)
  thread.scrollTop = thread.scrollHeight
  return answer
}

function clearThread(): void {
  thread.replaceChildren()
  activeAnswer = null
}

/**
 * Takes a failed exchange out of the transcript, question and all.
 *
 * Removing only the empty answer left the question stranded in the thread with
 * nothing under it, while the error appeared at the bottom - every failed
 * request added another orphan line.
 */
function dropExchange(answer: HTMLElement): void {
  const exchange = answer.closest('.turn') ?? answer
  exchange.remove()
}

/** Paints one tutorial page into the transcript and remembers where we are. */
function showTutorialPage(index: number): void {
  const page = clampPage(index)
  const content = TUTORIAL[page]!

  tutorialPage = page
  clearThread()

  const node = appendExchange(content.title)
  node.textContent = content.tip ? `${content.body}\n\n→ ${content.tip}` : content.body

  input.value = ''
  highlighted = -1
  syncChip()
  renderOptions()
  setStatus(tutorialFooter(page))
  input.focus()
}

/** Leaves the tutorial without dismissing the bar, so they can try something. */
function endTutorial(message: string): void {
  tutorialPage = -1
  clearThread()
  input.value = ''
  highlighted = -1
  syncChip()
  renderOptions()
  setStatus(message, 'done')
  input.focus()
}

function runTutorialCommand(command: Exclude<ReturnType<typeof parseTutorialCommand>, { kind: 'none' }>): void {
  switch (command.kind) {
    case 'start':
      showTutorialPage(0)
      return
    case 'jump':
      showTutorialPage(command.index)
      return
    case 'back':
      // Backing out of page one leaves the tutorial rather than sticking.
      if (tutorialPage <= 0) {
        endTutorial('Left the tutorial. "/tutorial" starts it again.')
        return
      }
      showTutorialPage(tutorialPage - 1)
      return
    case 'next':
      advanceTutorial()
      return
    case 'exit':
      endTutorial('Left the tutorial. "/tutorial" starts it again.')
  }
}

/** Enter on the last page finishes; anywhere else it turns the page. */
function advanceTutorial(): void {
  if (tutorialPage < 0) {
    showTutorialPage(0)
    return
  }
  if (isLastPage(tutorialPage)) {
    endTutorial('That is the tour. Ask about your screen, or say what you want done.')
    return
  }
  showTutorialPage(tutorialPage + 1)
}

/** Saved conversations, fetched on demand when the history list is asked for. */
let threadOptions: Option[] = []

function showingHistory(): boolean {
  return /^\/history\b/i.test(input.value.trim())
}

async function refreshThreads(): Promise<void> {
  const threads = await window.argus.threads()
  threadOptions = threads.map((thread) => ({
    id: `thread:${thread.id}`,
    label: thread.title,
    hint: `${thread.questions} question${thread.questions === 1 ? '' : 's'} · ${relativeTime(thread.updatedAt)}`,
    insert: ''
  }))

  if (threadOptions.length === 0) {
    threadOptions = [
      { id: 'thread:none', label: 'No saved chats yet', hint: '', insert: '' }
    ]
  }
  renderOptions()
}

function relativeTime(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function renderOptions(): void {
  if (!awaitingAnswer && showingHistory()) {
    visible = threadOptions
    paintOptions()
    return
  }

  visible = awaitingAnswer ? [] : filterOptions(input.value)
  paintOptions()
}

function paintOptions(): void {
  if (highlighted >= visible.length) highlighted = visible.length - 1
  queueMicrotask(syncHeight)

  optionList.replaceChildren(
    ...visible.map((option, index) => {
      const row = document.createElement('li')
      row.className = 'option'
      row.dataset['selected'] = String(index === highlighted)

      const label = document.createElement('span')
      label.className = 'option-label'
      label.textContent = option.label

      const hint = document.createElement('span')
      hint.className = 'option-hint'
      hint.textContent = option.hint

      row.append(label, hint)
      row.addEventListener('mousedown', (event) => {
        event.preventDefault() // keep focus in the input
        choose(option)
      })
      return row
    })
  )
}

function choose(option: Option): void {
  if (option.id.startsWith('thread:')) {
    void resumeThread(option.id.slice('thread:'.length))
    return
  }

  input.value = option.insert
  highlighted = -1
  syncChip()

  if (option.id === 'history') {
    setStatus('')
    void refreshThreads()
    input.focus()
    return
  }

  renderOptions()

  if (option.immediate) {
    submit(option.insert)
    return
  }
  input.focus()
}

/** Loads a saved conversation back into the bar and continues it. */
async function resumeThread(id: string): Promise<void> {
  if (id === 'none') return

  const turns = await window.argus.openThread(id)
  clearThread()

  for (let index = 0; index < turns.length; index += 2) {
    const question = turns[index]
    const answer = turns[index + 1]
    if (!question) continue
    const node = appendExchange(question.text)
    node.textContent = answer?.text ?? ''
  }

  input.value = ''
  highlighted = -1
  syncChip()
  renderOptions()
  setStatus('Picked up where you left off — ask anything about your current screen.')
  input.focus()
}

/** Passes a change to the running task. Nothing said just lets it carry on. */
function steer(text: string): void {
  if (recorder) cancelListening()
  if (!text) {
    window.argus.hide()
    return
  }
  void window.argus.steer(text).then((heard) => {
    steering = false
    if (heard) return
    input.value = text
    syncChip()
    setStatus('That task had just finished. Press Enter to send this as a new one.')
  })
}

function submit(text: string): void {
  const trimmed = text.trim()
  if (steering) {
    steer(trimmed)
    return
  }
  if (!trimmed || awaitingAnswer) return

  // Typing over a live recording means they have changed their mind about it.
  if (recorder) cancelListening()

  // The tutorial never leaves the renderer, so it works with no API key set.
  const tutorial = parseTutorialCommand(trimmed)
  if (tutorial.kind !== 'none') {
    runTutorialCommand(tutorial)
    return
  }

  // Anything else typed during the tutorial is a real request, so the lesson
  // gets out of the way rather than fighting the transcript for the thread.
  if (tutorialPage >= 0) {
    tutorialPage = -1
    clearThread()
    setStatus('')
  }

  // Thread management is a UI concern - it never reaches a model.
  if (/^\/history\b/i.test(trimmed)) {
    void refreshThreads()
    return
  }

  if (/^\/new\b/i.test(trimmed)) {
    void window.argus.newThread().then(() => {
      clearThread()
      input.value = ''
      renderOptions()
      setStatus('Started a new chat.')
      input.focus()
    })
    return
  }

  // A pasted key must never be shown in the transcript or sent as a question.
  // It reaches here whenever someone pastes one without typing "/key" first,
  // which is the obvious thing to do and used to mail the key to the model.
  const isBareKey = isBareApiKey(trimmed)
  // "/recall" is the exception: its reply is an answer, not a report, so it
  // streams into the transcript like any other question.
  const isCommand = (trimmed.startsWith('/') && !isRecallQuestion(trimmed)) || isBareKey
  awaitingAnswer = true
  streaming = false
  input.disabled = true
  highlighted = -1

  // Commands report through the status line; questions join the transcript.
  activeAnswer = isCommand ? null : appendExchange(trimmed)
  setStatus(
    isBareKey
      ? 'Saving your key…'
      : isCommand
        ? 'Working…'
        : currentMode() === 'agent'
          ? 'Taking control — hold Esc to stop'
          : 'Looking at your screen…',
    'busy'
  )
  renderOptions()

  const forced = manualMode ?? undefined
  const aloud = spoken
  spoken = false
  /**
   * A question that failed - over quota, Gemini busy, no capture - goes back
   * in the box so Enter retries it. Only a question still showing in the
   * transcript qualifies: agent runs reopen the bar fresh (which clears it),
   * and commands and pasted keys never create an exchange, so neither is ever
   * put back.
   */
  let retry = ''

  void window.argus
    .submit(isBareKey ? `/key ${trimmed}` : trimmed, forced, aloud)
    .then((result) => {
      if (activeAnswer && result.ok) {
        activeAnswer.textContent = result.message
        setStatus('')
      } else {
        if (activeAnswer && !result.ok) {
          dropExchange(activeAnswer)
          retry = trimmed
        }
        setStatus(result.message, result.ok ? 'done' : 'error')
      }
    })
    .catch((error: unknown) => {
      if (activeAnswer) {
        dropExchange(activeAnswer)
        retry = trimmed
      }
      setStatus(errorText(error, 'Something went wrong.'), 'error')
    })
    .finally(() => {
      awaitingAnswer = false
      streaming = false
      activeAnswer = null
      input.disabled = false
      input.value = retry
      // A retry keeps the mode it was asked in. Re-guessing it from the
      // wording could turn a question asked in Talk into an Agent run.
      manualMode = retry ? (forced ?? null) : null
      syncChip()
      input.focus()
      // Selected, so Enter retries it and typing replaces it.
      if (retry) input.select()
      renderOptions()
      thread.scrollTop = thread.scrollHeight
    })
}

rec.addEventListener('click', () => {
  // No confirmation. Being able to stop instantly is the entire reason the
  // pill is visible; a dialog between the user and that is the wrong trade,
  // and "/memory on" starts it again in one command.
  rec.disabled = true
  void window.argus
    .stopMemory()
    .then((forgotten) => {
      rec.hidden = true
      setStatus(
        forgotten === 0
          ? 'Screen memory off. Nothing was being kept.'
          : `Screen memory off — ${forgotten} remembered moment${forgotten === 1 ? '' : 's'} forgotten. "/memory on" starts it again.`,
        'done'
      )
    })
    .finally(() => {
      rec.disabled = false
    })
})

window.argus.onOpened(({ capture, error, notice, memory, steering: overRun }) => {
  cancelListening()
  steering = overRun === true
  spoken = false
  awaitingAnswer = false
  streaming = false
  highlighted = -1
  input.value = ''
  input.disabled = false
  manualMode = null
  tutorialPage = -1
  clearThread()
  syncChip()
  renderOptions()
  input.focus()

  // Shown on every open while recording, never suppressed by a notice or an
  // error. The pill is the app admitting what it is doing.
  rec.hidden = !memory?.recording
  if (memory?.recording) recLabel.textContent = memory.label

  if (error) {
    setStatus(error, 'error')
  } else if (notice) {
    setStatus(notice)
  } else if (capture) {
    setStatus(`Screen captured — ${capture.width}x${capture.height}`)
  } else {
    setStatus('')
  }
})

window.argus.onSpeak((text, rate) => {
  if (text === null) stopSpeaking()
  // Never over a live microphone: it would transcribe its own voice.
  else if (!recorder) speak(text, rate, (hint) => setStatus(hint))
})

window.argus.onDelta((delta) => {
  if (!awaitingAnswer) return
  if (!streaming) {
    streaming = true
    setStatus('')
  }
  if (activeAnswer) {
    activeAnswer.textContent += delta
    thread.scrollTop = thread.scrollHeight
  }
})

window.argus.onAgentStep((event) => {
  // Agent runs report their to-do list; replays count their fixed steps;
  // notes (planning, writers finishing) carry neither.
  const progress = event.todo
    ? ` · ${event.todo.done}/${event.todo.total} to-dos done`
    : event.max > 0
      ? ` (step ${event.index}/${event.max})`
      : ''
  setStatus(`${event.description}${progress}`, 'busy')
})

// The bar is one line, and a single-line input drops line breaks on paste -
// "1. Open Gmail\n2. Write" arrives as "1. Open Gmail2. Write". A pasted SOP
// keeps its steps apart instead.
input.addEventListener('paste', (event) => {
  const pasted = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(pasted)) return
  event.preventDefault()
  const flattened = pasted
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' / ')
  const start = input.selectionStart ?? input.value.length
  const end = input.selectionEnd ?? input.value.length
  input.setRangeText(flattened, start, end, 'end')
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

closeButton.addEventListener('click', () => {
  // visibilitychange would catch this a moment later, but the microphone
  // should stop on the click that dismissed it, not on a subsequent event.
  cancelListening()
  window.argus.hide()
})

// Clicking back onto the bar should let you type again without having to aim
// at the input itself - but never steal a text selection the user is making.
bar.addEventListener('mouseup', () => {
  if (awaitingAnswer) return
  if (window.getSelection()?.toString()) return
  input.focus()
})

input.addEventListener('input', () => {
  highlighted = -1
  syncChip()
  if (showingHistory() && threadOptions.length === 0) {
    void refreshThreads()
    return
  }
  renderOptions()
})

/**
 * The chip is the switch between asking and acting. Clicking it pins the mode
 * for this one request; it goes back to following the wording afterwards.
 */
/**
 * Click to start, click again to stop.
 *
 * A toggle is easier to use than hold-to-talk, and brings one hazard
 * hold-to-talk did not have: a microphone left recording because the second
 * click never came. Three things close that off - the bar is unmistakably red
 * while live, Escape cancels, and a recording stops itself at
 * MAX_RECORDING_MS whatever the user does.
 */
async function startListening(): Promise<void> {
  if (recorder || awaitingAnswer) return
  stopSpeaking()

  const token = ++listenToken
  // Opening the microphone is not instant, and people speak as soon as they
  // click. Saying so is the only honest fix - the alternative is holding the
  // stream open between utterances, which is the always-listening behaviour
  // this app promises not to have.
  mic.dataset['state'] = 'starting'
  setStatus('Opening the microphone…', 'busy')

  try {
    const active = await startRecording({
      onLevel: (level) => {
        micLevel.style.transform = `scale(${0.7 + level * 0.55})`
      }
    })

    // Stopped, or the bar was dismissed, while the microphone was opening.
    if (token !== listenToken) {
      active.cancel()
      resetMic()
      return
    }

    recorder = active
    recordingStartedAt = Date.now()
    mic.dataset['state'] = 'recording'
    bar.dataset['listening'] = 'true'
    setStatus('Recording — click the mic again to stop', 'busy')

    // A forgotten recording stops itself rather than holding the microphone
    // open indefinitely.
    autoStop = window.setTimeout(() => void stopListening(), MAX_RECORDING_MS)
  } catch (error) {
    if (token !== listenToken) return
    resetMic()
    setStatus(error instanceof Error ? error.message : 'Could not start recording.', 'error')
  }
}

/** Puts the mic and the bar back to their resting appearance. */
function resetMic(): void {
  window.clearTimeout(autoStop)
  mic.dataset['state'] = ''
  bar.dataset['listening'] = 'false'
  micLevel.style.transform = 'scale(0.7)'
}

/** Throws the recording away without transcribing it. */
function cancelListening(): void {
  listenToken++
  recorder?.cancel()
  recorder = null
  resetMic()
}

async function stopListening(): Promise<void> {
  listenToken++

  const active = recorder
  if (!active) return
  recorder = null

  const heldFor = Date.now() - recordingStartedAt
  window.clearTimeout(autoStop)
  mic.dataset['state'] = 'thinking'
  bar.dataset['listening'] = 'false'
  micLevel.style.transform = 'scale(0.7)'
  setStatus('Transcribing…', 'busy')

  const capture = await active.stop()

  // Two clicks in quick succession is a mis-click, not an utterance.
  if (!capture || heldFor < MIN_UTTERANCE_MS) {
    resetMic()
    setStatus('That was too short — click, speak, then click again.')
    return
  }

  // Asked to transcribe silence the model does not return nothing - it returns
  // whatever it thinks it can hear. Catching it here costs no request at all.
  if (capture.peak < SILENCE_PEAK) {
    resetMic()
    setStatus("Didn't hear anything. Check the right microphone is selected.", 'error')
    return
  }

  try {
    const text = await window.argus.transcribe(capture.wav.buffer as ArrayBuffer)
    resetMic()
    if (!hasWords(text)) {
      setStatus("Didn't catch any words — try again.")
      return
    }

    // To a running task it goes straight in: the agent is waiting on it, and
    // whatever it does next is still shown, and still asked about.
    if (steering) {
      steer(text)
      return
    }

    input.value = text
    spoken = true
    manualMode = manualMode ?? parseMode(text).mode
    syncChip()
    renderOptions()
    input.focus()

    // Talk Mode sends straight away; the worst case is a wasted question. Agent
    // and Teach wait for Enter, because there the text becomes mouse movement
    // and speech misheard by one word is not a wasted turn.
    if (currentMode() === 'talk') {
      setStatus('')
      submit(text)
    } else {
      setStatus('Check it, then press Enter to run it.')
    }
  } catch (error) {
    resetMic()
    setStatus(errorText(error, 'Could not transcribe that.'), 'error')
  }
}

/**
 * The bar can be dismissed from outside the renderer - the main process watches
 * Escape globally and hides the window without telling us. A recording must not
 * outlive the window it belongs to.
 */
document.addEventListener('visibilitychange', () => {
  if (document.hidden && recorder) cancelListening()
})

mic.addEventListener('click', () => {
  if (recorder) {
    void stopListening()
  } else {
    void startListening()
  }
})

chip.addEventListener('click', () => {
  if (steering) return
  manualMode = currentMode() === 'agent' ? 'talk' : 'agent'
  syncChip()
  input.focus()
})

input.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    // While recording, Escape means "throw this away", not "close the bar".
    if (recorder) {
      cancelListening()
      setStatus('Recording discarded.')
      return
    }
    window.argus.hide()
    return
  }

  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && visible.length > 0) {
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    highlighted = (highlighted + step + visible.length + 1) % (visible.length + 1) - 1
    renderOptions()
    return
  }

  if (event.key === 'Tab' && highlighted >= 0) {
    event.preventDefault()
    choose(visible[highlighted]!)
    return
  }

  if (event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()

  // A highlighted option wins; otherwise send whatever is typed.
  if (highlighted >= 0) {
    choose(visible[highlighted]!)
    return
  }

  // Enter on an empty bar turns the page. Only while the tutorial is up: it is
  // the one state where an empty bar means something other than "nothing yet".
  if (tutorialPage >= 0 && !input.value.trim()) {
    advanceTutorial()
    return
  }

  submit(input.value)
})

/**
 * Tells the main process how tall the bar needs to be.
 *
 * Called explicitly rather than left to the ResizeObserver alone: the window is
 * reset to its default height each time it opens, but the content re-renders to
 * the same size it was, so the observer sees no change and never fires - which
 * left the bar clipped on every open after the first.
 */
function syncHeight(): void {
  const style = getComputedStyle(bar)
  const margins = parseFloat(style.marginTop) + parseFloat(style.marginBottom)
  window.argus.resize(Math.ceil(bar.getBoundingClientRect().height + margins))
}

new ResizeObserver(syncHeight).observe(bar)

syncChip()
renderOptions()

/**
 * The message a failed IPC call carries, without Electron's wrapper.
 *
 * A rejection from the main process arrives as "Error invoking remote method
 * 'argus:transcribe': Error: <the actual message>", which buries the one line
 * the user needs behind plumbing they do not.
 */
function errorText(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  return error.message.replace(/^Error invoking remote method '[^']*':\s*(?:\w*Error:\s*)?/, '') || fallback
}
