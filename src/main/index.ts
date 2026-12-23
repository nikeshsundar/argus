import { app, ipcMain, session } from 'electron'

/**
 * Stop a dead stdout from crashing the app.
 *
 * Argus is normally started from a terminal. Close that terminal - or kill the
 * npm process that owns it - and the pipe our stdout points at is gone, while
 * this process carries on running. The next console write then fails with
 * EPIPE, and because nothing is listening for an error on that stream, Node
 * reports it as an uncaught exception and Electron puts up "A JavaScript error
 * occurred in the main process" over whatever the user was doing.
 *
 * Which is absurd: the failure is that nobody is reading our logs. That is not
 * an application error and must not look like one. Attaching a listener is
 * what makes the stream deliver the error here instead of throwing it.
 *
 * Deliberately narrow. Any other stream error is left alone, and uncaught
 * exceptions in general still reach Electron's reporting - a real bug should
 * still be loud.
 */
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE' || error.code === 'ERR_STREAM_DESTROYED') return
    // Anything else is worth knowing about, but the stream that just failed is
    // not the place to say it.
  })
}
import { runAgentTask } from './agentLoop'
import { readControls, stopControlReader, warmControlReader } from './controlReader'
import { clearJobs, findJob, listJobs, notifyJob, startJob, stopJobs } from './jobs'
import { steering } from './steering'
import { hush, noteAskedAloud, say, sayAnyway, speakAsItComes } from './voice'
import { findControl, type Control } from '../shared/controls'
import { parseJobCommand, renderJobs, type Job } from '../shared/jobs'
import { MarkFilter, splitAnswer, type Mark } from '../shared/marks'
import { describeVoice, parseVoiceCommand } from '../shared/speech'
import { runSop } from './sopRunner'
import { parseSopCommand } from '../shared/sop'
import { runRecipe } from './recipes'
import { parseRecipe, recipeMenu, RECIPE_USAGE, type RecipeCommand } from '../shared/recipes'
import type { AgentAction, ScreenSize } from '../shared/agent'
import { rememberRun, type AgentRunRecord } from '../shared/agentHistory'
import { parseKeyCommand } from '../shared/commands'
import { describeSafety, parseSafetyCommand } from '../shared/safety'
import { describeLimits, limitsLine, parseLimitsCommand } from '../shared/limits'
import {
  keySource,
  needsKey,
  parseAiModelCommand,
  providerDefault,
  renderCatalogue,
  resolveChoice,
  suggestModels
} from '../shared/models'
import { activeScreenSize, replayWorkflow } from './replay'
import { clearWorkflows, deleteWorkflow, listWorkflows, noteRun, saveWorkflow } from './workflowStore'
import {
  describeWorkflow,
  estimateMs,
  findWorkflow,
  formatDuration,
  nameProblem,
  normaliseName,
  parseWorkflowCommand,
  previewLines,
  recordable,
  screenDrifted,
  suggestNames,
  type Workflow
} from '../shared/workflow'
import { inferProviderFromKey } from '../shared/keys'
import { configuredKeys, forgetCooldowns, poolRows, poolStatus } from './geminiKeys'
import type { SubmitResult, Thread, ThreadSummary, Turn } from '../shared/types'
import { clearThreads, createThread, getThread, listThreads, saveThread } from './history'
import { parseMode, type Mode } from '../shared/types'
import { parseTeachRequest, type TeachResult } from '../shared/teach'
import { runTeachLesson } from './teachLoop'
import { transcribe } from './transcribe'
import { disposeHotkeys, hotkeyStrategy, registerHotkey, watchEscape } from './hotkey'
import { createRecallProvider, createTalkProvider } from './providers'
import { ProviderUnavailableError } from './providers/types'
import {
  createRequestBar,
  dismissRequestBar,
  getRequestBar,
  hideRequestBar,
  isRequestBarVisible,
  keepBarClearOf,
  resizeRequestBar,
  showRequestBar
} from './requestBar'
import { captureActiveDisplay, type Capture } from './screenshot'
import {
  cheer,
  clearMarks,
  isApprovalPending,
  isOverlayVisible,
  noteOverlay,
  showMarks,
  teachTarget
} from './overlayWindow'
import { agentIsActing, forgetUserInput } from './userPresence'
import {
  configureMemory,
  heldFrames,
  isRecording,
  memoryStatus,
  purgeMemory,
  retentionMinutes,
  setRetention,
  startMemory,
  stopMemory
} from './screenMemory'
import {
  clampWindow,
  describeMemory,
  DEFAULT_MINUTES,
  formatAge,
  frameLabel,
  lookbackMs,
  looksLikeRecall,
  MAX_MINUTES,
  MIN_MINUTES,
  parseMemoryCommand,
  selectFrames
} from '../shared/recall'
import { isProviderConfigured, loadSettings, updateSettings, type ProviderName } from './settingsStore'
import { hardenWindows } from './harden'
import { createTray, refreshTrayMenu } from './tray'

/**
 * Tried in order when the configured hotkey can't be registered - usually
 * because another app (or Windows itself) already owns that combination.
 */
const HOTKEY_FALLBACKS = ['Super+`', 'Control+Shift+Space', 'Control+Alt+Space', 'F9']

/**
 * The screenshot taken when the bar was last opened. Held in memory only, and
 * cleared as soon as the request finishes or the bar is dismissed.
 */
let pendingCapture: Capture | null = null

/** The controls that were on that same screen, for drawing on them exactly. */
let pendingControls: Promise<Control[]> = Promise.resolve([])

/**
 * The conversation being added to. A fresh one starts with each capture; an
 * older one can be resumed from history, in which case the screenshot attaches
 * to the next question rather than to turn zero.
 */
let thread: Thread = createThread()
let imageAnchor = 0

/** In-flight model request, so a dismiss or a new question cancels the old one. */
let inFlight: AbortController | null = null

/**
 * The last Agent run that worked, held until the next one replaces it.
 *
 * Saving is offered after the fact rather than asked about beforehand, because
 * nobody knows a task is worth keeping until they have watched it succeed. In
 * memory only: an unsaved run is not worth surviving a restart, and the user
 * has not yet said they want it kept anywhere.
 */
let lastRun: { task: string; actions: AgentAction[]; screen: ScreenSize } | null = null

/**
 * The last few Agent tasks and how each one turned out.
 *
 * Agent Mode used to start every run from nothing, so a follow-up like "open
 * it in Edge instead" arrived with no idea what "it" referred to - the agent
 * did the literal thing and correctly reported it as finished. This is what a
 * new task gets to read. In memory, and cleared by "/new" along with the chat.
 */
let agentRuns: AgentRunRecord[] = []

function clearPendingCapture(): void {
  pendingCapture = null
  pendingControls = Promise.resolve([])
}

/**
 * Files the current conversation away and starts an empty one.
 *
 * Called whenever the bar opens on a new capture, so what the model remembers
 * always matches the transcript the user can see.
 */
function startNewThread(): void {
  saveThread(thread)
  thread = createThread()
  imageAnchor = 0
}

function abortInFlight(): void {
  inFlight?.abort()
  inFlight = null
}

/**
 * Escape closes the bar even when it doesn't have focus.
 *
 * Without this the bar can strand itself: it stays on top, no longer hides on
 * blur, and its own Escape handler only fires while the input is focused - so
 * after clicking into another window there was no way to dismiss it.
 */
let stopEscapeWatch: (() => void) | null = null

function watchForDismiss(): void {
  stopEscapeWatch?.()
  stopEscapeWatch = watchEscape(() => {
    if (!isRequestBarVisible()) return
    abortInFlight()
    clearPendingCapture()
    hush()
    clearMarks()
    dismissRequestBar()
  })
}

function stopWatchingForDismiss(): void {
  stopEscapeWatch?.()
  stopEscapeWatch = null
}

/**
 * Hotkey handler: capture the screen *before* showing our own UI, so the bar
 * never appears in the image the model sees.
 */
async function openRequestBar(notice?: string): Promise<void> {
  // Pressing the hotkey is asking for attention, so whatever was being said or
  // pointed at is over. Rubbed out before the capture, or it would be in it.
  hush()
  clearMarks()

  if (isRequestBarVisible()) {
    stopWatchingForDismiss()
    // Closed again without a word: the task carries straight on, and the first
    // thing it does is look at the screen. So this instant, not in a moment.
    if (steering.isOpen()) {
      hideRequestBar()
      forgetUserInput()
    } else {
      dismissRequestBar()
    }
    steering.setOpen(false)
    return
  }

  if (steering.active()) {
    await openOverRun()
    return
  }

  abortInFlight()
  // Still folding away from a moment ago, and about to be in the picture.
  hideRequestBar()

  try {
    const reading = readControls()
    const capture = await captureActiveDisplay(true)
    pendingCapture = capture
    pendingControls = reading(capture)
    startNewThread()
    showRequestBar({ capture: pendingCapture.info, glass: capture.glass, notice })
  } catch (error) {
    clearPendingCapture()
    showRequestBar({
      capture: null,
      error: error instanceof Error ? error.message : 'Screen capture failed'
    })
  }

  watchForDismiss()
}

/** A lesson is running, so the bar opens over it to be asked about it. */
let teaching = false

/** Longest to wait for the agent to finish the click or keystroke it is on. */
const LET_GO_MS = 4000

/**
 * Opens the bar over a running task, to change it rather than replace it.
 *
 * The agent is told to hold first and the bar shown only once its hands are
 * off: opening mid-keystroke would put the rest of what it was typing into our
 * own input box.
 */
async function openOverRun(): Promise<void> {
  // The approval card already has a box for changes, and is waiting on it.
  if (isApprovalPending() || steering.isOpen()) return
  steering.setOpen(true)
  for (const start = Date.now(); agentIsActing() && Date.now() - start < LET_GO_MS; ) {
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  // It may have finished, or been stopped, while we waited.
  if (!steering.active() || isApprovalPending()) {
    steering.setOpen(false)
    return
  }
  showRequestBar({
    capture: null,
    steering: true,
    lesson: teaching,
    notice: teaching
      ? 'Stuck? Ask anything about this step. Esc ends the lesson.'
      : 'Paused — say what to change and it carries on from here. Esc stops the task.'
  })
  // What they are asking about should not be underneath the question.
  const target = teaching ? teachTarget() : null
  if (target) keepBarClearOf([target])
}

/**
 * Registers the configured hotkey, falling back through known-good
 * combinations so the app is never left with no way to open it.
 */
function setupHotkey(): string | null {
  const { hotkey: configured, hotkeyChosen } = loadSettings()
  for (const candidate of [configured, ...HOTKEY_FALLBACKS]) {
    if (!registerHotkey(candidate, () => void openRequestBar())) continue
    // Always write it back, so settings.json reflects the hotkey actually in
    // force rather than a superseded default that was migrated in memory.
    // A stand-in is not something the user picked, whatever it replaces was.
    updateSettings({ hotkey: candidate, hotkeyChosen: hotkeyChosen && candidate === configured })
    return candidate
  }
  return null
}

/** True once this provider has the credentials it needs to answer. */
function providerHasKey(provider: ProviderName, settings = loadSettings()): boolean {
  switch (provider) {
    case 'gemini':
      return configuredKeys().length > 0
    case 'claude':
      return Boolean(settings.claudeApiKey || process.env['ANTHROPIC_API_KEY'])
    case 'openai':
      return Boolean(settings.openaiApiKey || process.env['OPENAI_API_KEY'])
    case 'ollama':
      // Runs on this machine. Whether it is actually running is a different
      // question, and one the first request answers better than a guess here.
      return true
  }
}

/** The model Talk Mode would use right now. Each provider keeps its own. */
function activeModelId(settings = loadSettings()): string {
  switch (settings.talkProvider) {
    case 'claude':
      return settings.claudeModel
    case 'openai':
      return settings.openaiModel
    case 'ollama':
      return settings.ollamaModel
    default:
      return settings.geminiModel
  }
}

/**
 * "/aimodel" - the menu of models, and switching between them.
 *
 * Argus is bring-your-own-key, so this is the command that decides who answers
 * and who gets billed. Two rules follow from that. The menu says up front which
 * rows can actually answer, because discovering a missing key costs a request
 * and produces an error that names the wrong problem. And an ambiguous name is
 * refused rather than guessed: "claude" meaning Opus when the user pictured
 * Sonnet is somebody else's money.
 */
function handleAiModelCommand(text: string): SubmitResult | null {
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  const command = parseAiModelCommand(text)
  if (command.kind === 'none') return null

  const settings = loadSettings()

  if (command.kind === 'list') {
    return ok(
      renderCatalogue({
        activeId: activeModelId(settings),
        hasKey: (provider) => providerHasKey(provider, settings)
      })
    )
  }

  const choice = resolveChoice(command.query)
  if (!choice) {
    const near = suggestModels(command.query).slice(0, 4)
    return fail(
      near.length > 0
        ? `"${command.query}" matches ${near.length === 1 ? 'nothing exactly' : 'more than one'}. Did you mean: ${near.join(', ')}?`
        : `No model called "${command.query}". Type "/aimodel" to see them.`
    )
  }

  switch (choice.provider) {
    case 'gemini':
      updateSettings({ talkProvider: 'gemini', geminiModel: choice.id })
      break
    case 'claude':
      updateSettings({ talkProvider: 'claude', claudeModel: choice.id })
      break
    case 'openai':
      updateSettings({ talkProvider: 'openai', openaiModel: choice.id })
      break
    case 'ollama':
      updateSettings({ talkProvider: 'ollama', ollamaModel: choice.id })
      break
  }

  if (needsKey(choice.provider) && !providerHasKey(choice.provider, loadSettings())) {
    return ok(
      [
        `Talk Mode is set to ${choice.label} (${choice.id}).`,
        `It needs a ${choice.provider} key before it can answer — add one with "/key <your-key>".`,
        `Get one at ${keySource(choice.provider)}.`,
        '',
        'Nothing is lost in the meantime: "/aimodel gemini" goes back to the free one.'
      ].join('\n')
    )
  }

  return ok(
    `Talk Mode now uses ${choice.label} (${choice.id}). ${choice.note}` +
      (choice.provider === 'gemini' ? '' : '\n\nAgent and Teach Mode still run on Gemini.')
  )
}

/**
 * Slash commands keep setup inside the bar itself, so there's no settings
 * window to build before the app is usable.
 */
function handleSlashCommand(text: string): SubmitResult | null {
  const settings = loadSettings()
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  /** Files a key under the provider its own format identifies. */
  const saveKey = (value: string, target: ProviderName): void => {
    switch (target) {
      case 'gemini': {
        // A new key goes to the FRONT of the queue. People add one because the
        // last one ran out, so putting it behind the exhausted key means every
        // request is spent rediscovering that - and the new key never gets a
        // turn until the old one has failed again.
        const settings = loadSettings()
        const rest = [settings.geminiApiKey, ...settings.geminiApiKeys].filter(
          (key) => key && key !== value
        )
        updateSettings({
          geminiApiKey: value,
          geminiApiKeys: rest,
          talkProvider: 'gemini'
        })
        break
      }
      case 'openai':
        updateSettings({ openaiApiKey: value, talkProvider: 'openai' })
        break
      default:
        updateSettings({ claudeApiKey: value, talkProvider: 'claude' })
    }
  }

  // "/key" and "/keys" are different commands and are parsed together, so the
  // singular can never shadow the plural and a near miss on either cannot fall
  // through to the model carrying a key with it.
  const keyCommand = parseKeyCommand(text)

  if (keyCommand.kind === 'add') {
    const value = keyCommand.key
    // Route by key format so pasting a Gemini key while Claude is selected
    // doesn't quietly store it in the wrong slot.
    const target = inferProviderFromKey(value) ?? settings.talkProvider
    if (target === 'ollama') {
      return fail('That does not look like a Gemini, Claude or OpenAI key, and Ollama does not need one.')
    }
    saveKey(value, target)
    if (target === 'gemini') {
      const count = configuredKeys().length
      return ok(
        count > 1
          ? `Key saved — ${count} Gemini keys in rotation. If one runs out of quota the next takes over.`
          : 'Gemini API key saved. Ask away.'
      )
    }
    const model = providerDefault(target)
    return ok(
      target === settings.talkProvider
        ? `${target} API key saved. Ask away.`
        : `Recognised a ${target} key — saved it and switched Talk Mode to ` +
          `${model?.label ?? target}. Change it with "/aimodel".`
    )
  }

  if (keyCommand.kind === 'load') {
    if (keyCommand.keys.length === 0) {
      return fail(`None of those look like API keys (Gemini's start with "AIza" or "AQ.").`)
    }
    updateSettings({
      geminiApiKey: keyCommand.keys[0]!,
      geminiApiKeys: keyCommand.keys.slice(1),
      geminiKeyCooldowns: {},
      talkProvider: 'gemini'
    })
    forgetCooldowns()
    return ok(
      `Loaded ${keyCommand.keys.length} key${keyCommand.keys.length === 1 ? '' : 's'}.` +
        (keyCommand.ignored ? ` Ignored ${keyCommand.ignored} that weren't keys.` : '') +
        ' They are tried in the order given, and one over quota hands off to the next.'
    )
  }

  if (keyCommand.kind === 'reset') {
    forgetCooldowns()
    return ok('Cooldowns cleared — every key will be tried again.')
  }

  if (keyCommand.kind === 'list') {
    const keys = configuredKeys()
    if (keys.length === 0) return fail('No Gemini keys yet. Add one with "/key <your-key>".')
    return ok(
      [
        `${poolStatus()} — tried in this order:`,
        ...poolRows().map(
          (row, index) =>
            `  ${index + 1}. ${row.key.slice(0, 8)}…${row.key.slice(-4)}  — ${row.status}`
        ),
        '',
        'Quota is per Google Cloud project, so extra keys only add headroom',
        'if they come from different projects.',
        '',
        '/keys <k1> <k2> ...   load several at once',
        '/keys reset           clear cooldowns and retry every key',
        '/keys clear           remove them all'
      ].join('\n')
    )
  }

  if (keyCommand.kind === 'clear') {
    updateSettings({ geminiApiKey: '', geminiApiKeys: [], geminiKeyCooldowns: {} })
    return ok('All Gemini keys removed. Add one with "/key <your-key>".')
  }

  const limitsCommand = parseLimitsCommand(text, settings.limits)
  if (limitsCommand.kind === 'show') return ok(describeLimits(settings.limits))
  if (limitsCommand.kind === 'bad') return fail(limitsCommand.message)
  if (limitsCommand.kind === 'set') {
    updateSettings({ limits: limitsCommand.limits })
    return ok(`${limitsCommand.message}\n${limitsLine(limitsCommand.limits)}`)
  }

  const safety = parseSafetyCommand(text)
  if (safety.kind === 'status') {
    return ok(
      [
        describeSafety(settings.approvalMode),
        '',
        '/safety on      ask before sending, paying, deleting, installing (default)',
        '/safety strict  ask before every action',
        '/safety off     never ask'
      ].join('\n')
    )
  }
  if (safety.kind === 'set') {
    updateSettings({ approvalMode: safety.mode })
    return ok(describeSafety(safety.mode))
  }
  if (safety.kind === 'bad') {
    return fail(`"/safety ${safety.raw}" isn't a setting. Try "/safety on", "/safety strict" or "/safety off".`)
  }

  const aiModel = handleAiModelCommand(text)
  if (aiModel) return aiModel

  const provider = /^\/provider\s+(\w+)$/i.exec(text)
  if (provider) {
    // Kept as an alias for "/aimodel <provider>", which is where the menu and
    // the key hints live. One code path decides what switching means.
    const name = provider[1]!.toLowerCase()
    const picked = handleAiModelCommand(`/aimodel ${name}`)
    return picked ?? fail(`No provider called "${name}". Type "/aimodel" to see them.`)
  }

  // Agent Mode has a model of its own, separate from Talk's: it is tuned for
  // speed over depth, and the wrong one there costs seconds on every step.
  // Teach Mode uses Talk's, and falls back to this one.
  const agentModel = /^\/model\s+agent\s+(\S+)$/i.exec(text)
  if (agentModel) {
    const id = agentModel[1]!
    if (inferProviderFromKey(id)) return fail("That's an API key, not a model. Use \"/key\".")
    updateSettings({ agentModel: id })
    return ok(`Agent Mode now uses ${id}.`)
  }

  const model = /^\/model\s+(\S+)$/i.exec(text)
  if (model) {
    const id = model[1]!
    // An API key stored as a model name is only discovered later, as a 400 from
    // the provider that names neither command. Catch it here instead.
    const looksLikeKey = inferProviderFromKey(id)
    if (looksLikeKey) {
      saveKey(id, looksLikeKey)
      return ok(`That's a ${looksLikeKey} API key, not a model — saved it as your key instead.`)
    }
    updateSettings(
      settings.talkProvider === 'claude'
        ? { claudeModel: id }
        : settings.talkProvider === 'openai'
          ? { openaiModel: id }
          : settings.talkProvider === 'ollama'
            ? { ollamaModel: id }
            : { geminiModel: id }
    )
    return ok(`${settings.talkProvider} model set to ${id}.`)
  }

  const hotkey = /^\/hotkey\s+(\S+)$/i.exec(text)
  if (hotkey) {
    const accelerator = hotkey[1]!
    if (!registerHotkey(accelerator, () => void openRequestBar())) {
      setupHotkey()
      return fail(`Windows wouldn't give up "${accelerator}". Still using ${loadSettings().hotkey}.`)
    }
    updateSettings({ hotkey: accelerator, hotkeyChosen: true })
    refreshTray()
    return ok(`Hotkey is now ${accelerator}.`)
  }

  const cursor = /^\/cursor\s+(\w+)$/i.exec(text)
  if (cursor) {
    const pace = cursor[1]!.toLowerCase()
    if (pace !== 'instant' && pace !== 'natural' && pace !== 'demo') {
      return fail(`Unknown pace "${pace}". Try instant, natural or demo.`)
    }
    updateSettings({ cursorPace: pace })
    return ok(
      pace === 'instant'
        ? 'Pointer will jump straight to each target.'
        : `Pointer now moves at ${pace} pace, so you can watch it work.`
    )
  }

  if (/^\/forget$/i.test(text)) {
    clearThreads()
    return ok('Chat history deleted.')
  }

  if (/^\/help$/i.test(text)) {
    return ok(
      [
        '/tutorial             the guided tour — no key needed',
        '/aimodel              pick the model that answers (Gemini is free)',
        `/key <api-key>        add a key for ${settings.talkProvider}`,
        '/keys                 list keys and rotation status',
        '/keys <k1> <k2> ...   load several keys at once',
        '/model <model-id>     Talk and Teach model',
        '/model agent <id>     Agent Mode model (fast one)',
        '/hotkey <combo>       e.g. Alt+`',
        '/cursor <pace>        instant, natural or demo',
        '/history              past chats',
        '/new                  start a fresh chat',
        '/forget               delete all saved chats',
        'agent <task>          take control of the machine',
        '/bg <task>           research or write in the background while you work',
        '/jobs                 background jobs, running and finished',
        '/voice [auto|on|off]  answers out loud (also: slow, fast, test)',
        '/sop <long procedure> many writers in parallel (one per key) + the agent',
        '/wow                  five one-line workflows: /brief /sheet /mail /meet /launch',
        '/safety [on|strict|off]  when the agent asks before acting',
        '/limits               apps, sites and actions the agent may never cross',
        '/save <name>          keep the last Agent run',
        '/workflows            saved runs you can replay for free',
        '/run <name>           replay one, no model call',
        '/memory on            remember the last few minutes of screen',
        '/recall <question>    ask about something already gone',
        '/memory off           stop, and forget it all'
      ].join('\n')
    )
  }

  // Anything else beginning with "/" is a mistyped command, not a question. It
  // must not reach the model: a slip like "/ke <key>" would otherwise send the
  // key itself as a prompt, and put it in the saved transcript on the way.
  if (text.startsWith('/')) {
    const attempted = /^\/(\S*)/.exec(text)?.[1] ?? ''
    return fail(`Unknown command "/${attempted}". Type "/help" to see them all.`)
  }

  return null
}

/**
 * Everything to do with saved workflows.
 *
 * Handled before `handleSlashCommand` and separately from it, because "/run"
 * has to await a replay and that one is synchronous. Splitting it also keeps
 * the unknown-command guard honest: this function claims every "/save",
 * "/workflows" and "/run" - including malformed ones, which get a real
 * explanation rather than "unknown command".
 */
async function handleWorkflowCommand(text: string): Promise<SubmitResult | null> {
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  const command = parseWorkflowCommand(text)
  if (command.kind === 'none') return null

  const saved = listWorkflows()

  /** An unknown name is usually a near miss, so say what does exist. */
  const unknown = (name: string): SubmitResult => {
    const near = suggestNames(name, saved)
    if (saved.length === 0) {
      return fail('Nothing saved yet. Run an Agent task, then "/save <name>".')
    }
    return fail(
      near.length > 0
        ? `No workflow called "${name}". Did you mean: ${near.join(', ')}?`
        : `No workflow called "${name}". Type "/workflows" to see them.`
    )
  }

  switch (command.kind) {
    case 'save': {
      if (!lastRun) {
        return fail('Nothing to save yet. Run an Agent task first, then "/save <name>".')
      }
      const problem = nameProblem(command.name)
      if (problem) return fail(problem)

      const actions = recordable(lastRun.actions)
      if (actions.length === 0) {
        return fail('That run finished without doing anything worth replaying.')
      }

      const name = command.name.trim()
      const replaced = saved.some((flow) => normaliseName(flow.name) === normaliseName(name))
      saveWorkflow({
        name,
        task: lastRun.task,
        actions,
        createdAt: Date.now(),
        runs: 0,
        screen: lastRun.screen
      })

      const eta = formatDuration(estimateMs(actions, loadSettings().cursorPace, lastRun.screen))
      return ok(
        `${replaced ? 'Replaced' : 'Saved'} "${name}" — ${actions.length} steps, ${eta} to replay with no model calls.\nType "${name}" in Agent Mode, or "/run ${name}".`
      )
    }

    case 'list': {
      if (saved.length === 0) {
        return ok(
          'No saved workflows yet.\nRun an Agent task, then "/save <name>" to keep it — replaying costs nothing.'
        )
      }
      return ok(
        [
          `${saved.length} saved:`,
          ...saved.map((flow) => `  ${describeWorkflow(flow)}`),
          '',
          '/run <name>              replay one',
          '/workflows <name>        show its steps first',
          '/workflows delete <name> remove one'
        ].join('\n')
      )
    }

    case 'show': {
      const flow = findWorkflow(command.name, saved)
      if (!flow) return unknown(command.name)
      const eta = formatDuration(estimateMs(flow.actions, loadSettings().cursorPace, flow.screen))
      return ok(
        [
          `${flow.name} — "${flow.task}"`,
          ...previewLines(flow),
          '',
          `${eta}, no model calls. Run it with "/run ${flow.name}".`
        ].join('\n')
      )
    }

    case 'delete': {
      const flow = findWorkflow(command.name, saved)
      if (!flow) return unknown(command.name)
      deleteWorkflow(flow.name)
      return ok(`Deleted "${flow.name}".`)
    }

    case 'clear': {
      const count = clearWorkflows()
      return ok(count === 0 ? 'There were none to remove.' : `Removed all ${count} workflows.`)
    }

    case 'run': {
      if (!command.name) return fail('Which one? "/run <name>" — type "/workflows" to see them.')
      const flow = findWorkflow(command.name, saved)
      if (!flow) return unknown(command.name)
      return await runReplay(flow)
    }
  }
}

/**
 * Everything to do with screen memory.
 *
 * Async and separate from `handleSlashCommand` for the same reason the
 * workflow commands are: "/recall" has to await a model call, and the
 * unknown-command guard at the end of that function is synchronous. Every
 * "/memory" and "/recall" is claimed here, malformed ones included, so a typo
 * gets an explanation instead of "unknown command".
 */
async function handleMemoryCommand(text: string): Promise<SubmitResult | null> {
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  const command = parseMemoryCommand(text)
  if (command.kind === 'none') return null

  switch (command.kind) {
    case 'status':
      return ok(describeMemory(memoryStatus(), Date.now()))

    case 'on': {
      if (command.raw && command.minutes === null) {
        return fail(
          `"${command.raw}" isn't a length. Try "/memory on 10" — anything from ${MIN_MINUTES} to ${MAX_MINUTES} minutes.`
        )
      }

      const minutes = command.minutes ?? loadSettings().memoryMinutes ?? DEFAULT_MINUTES
      updateSettings({ memoryEnabled: true, memoryMinutes: minutes })
      setRetention(minutes)
      startMemory(minutes)
      refreshTray()

      return ok(
        [
          `Screen memory on — keeping the last ${minutes} minutes.`,
          '',
          'Frames live in RAM and are never written to disk. Argus stops recording',
          'while this bar is open or the agent is running, and forgets everything the',
          'moment you type "/memory off".',
          '',
          'Ask about something already gone: /recall what was that error'
        ].join('\n')
      )
    }

    case 'off': {
      const forgotten = stopMemory()
      updateSettings({ memoryEnabled: false })
      refreshTray()
      return ok(
        forgotten === 0
          ? 'Screen memory off. Nothing was being kept.'
          : `Screen memory off — ${forgotten} remembered moment${forgotten === 1 ? '' : 's'} forgotten.`
      )
    }

    case 'purge': {
      const forgotten = purgeMemory()
      return ok(
        forgotten === 0
          ? 'There was nothing to forget.'
          : `Forgot ${forgotten} remembered moment${forgotten === 1 ? '' : 's'}.` +
              (isRecording() ? ' Still recording from here on — "/memory off" to stop.' : '')
      )
    }

    case 'ask': {
      if (!command.question) {
        return fail('Ask it something: "/recall what was that error code".')
      }
      return await runRecall(command.question)
    }

    default:
      return fail(
        `I don't know "/memory ${command.raw}". Try "/memory on", "/memory off", "/memory purge", or "/memory" on its own.`
      )
  }
}

/**
 * Answers a question about the recent past.
 *
 * The live screen goes on the end of the timeline whenever there is one, so
 * "what changed since I opened this" and "is that error still up" have a now to
 * compare against. Nothing is sent until this point: recording alone never
 * leaves the machine.
 */
async function runRecall(question: string): Promise<SubmitResult> {
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  if (!isRecording() && heldFrames().length === 0) {
    return fail(
      [
        'Screen memory is off, so there is nothing to look back through.',
        'Turn it on with "/memory on" and Argus will keep the last',
        `${loadSettings().memoryMinutes} minutes of your screen in RAM.`
      ].join(' ')
    )
  }

  const now = Date.now()
  const retentionMs = retentionMinutes() * 60_000
  const windowMs = clampWindow(lookbackMs(question), retentionMs)
  const chosen = selectFrames(heldFrames(), { now, windowMs })

  if (chosen.length === 0) {
    const status = memoryStatus()
    return fail(
      status.frames === 0
        ? 'Nothing has been recorded yet — give it a few seconds of screen time and ask again.'
        : `Nothing that far back. The oldest thing I have is from ${formatAge(now - status.oldestAt!)}.`
    )
  }

  let provider: ReturnType<typeof createRecallProvider>
  try {
    provider = createRecallProvider()
  } catch (error) {
    // No key yet. Thrown here it escaped the IPC handler as a raw
    // "Error invoking remote method" instead of the message it carries.
    return fail(error instanceof Error ? error.message : 'Screen memory is unavailable.')
  }
  const bar = getRequestBar()

  abortInFlight()
  const controller = new AbortController()
  inFlight = controller

  const frames = chosen.map((frame) => ({
    jpeg: frame.jpeg,
    label: frameLabel(frame, now)
  }))

  // The screen as it is right now, captured before the bar opened.
  if (pendingCapture) {
    frames.push({ jpeg: pendingCapture.model.png, label: '[the screen right now]' })
  }

  try {
    const answer = await provider.ask({
      question,
      frames,
      signal: controller.signal,
      onDelta: (delta) => {
        if (!controller.signal.aborted) bar?.webContents.send('argus:delta', delta)
      }
    })

    // Recorded in the transcript like any other exchange, so a follow-up can
    // refer back to it - and so the user can see later what they asked.
    thread.turns.push({ role: 'user', text: question }, { role: 'model', text: answer })
    saveThread(thread)

    const searched = `\n\n— from ${chosen.length} frame${chosen.length === 1 ? '' : 's'} of the last ${Math.round(windowMs / 60_000) || 1} min`
    return { ok: true, mode: 'talk', message: (answer || '(empty response)') + searched }
  } catch (error) {
    if (error instanceof ProviderUnavailableError) return fail(error.message)
    return fail(error instanceof Error ? error.message : 'Could not search screen memory.')
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/** Turns a "teach me" request into a prompt that produces followable steps. */
function asLessonPrompt(topic: string): string {
  return [
    `Walk me through how to ${topic}, using what is on my screen right now.`,
    'Number each step. Name the exact button, menu or field I should use and where it is,',
    'and say in one line what each step does, so I could do it again without you.',
    'If I need to get somewhere else first, start there.'
  ].join(' ')
}

/**
 * Draws the marks that came with an answer, on the real controls where Windows
 * can name them and where the model saw them otherwise.
 */
async function drawOnScreen(marks: Mark[], capture: Capture, controls: Control[]): Promise<void> {
  const { width, height, displayId } = capture.info
  const locate = (mark: Mark, list: Control[]): Control | null =>
    findControl(mark.text, { x: (mark.x / 1000) * width, y: (mark.y / 1000) * height }, list, {
      width,
      height
    })?.control ?? null
  // One more read for all of them, if any went unfound - see `lookTwice`.
  const again = marks.some((mark) => mark.text && !locate(mark, controls))
    ? await readControls()(capture)
    : []

  // Dismissed while the answer was finishing: nothing left to illustrate.
  if (!isRequestBarVisible()) return
  const drawn = showMarks(
    marks.map((mark) => {
      const seen = { x: (mark.x / 1000) * width, y: (mark.y / 1000) * height }
      const place = locate(mark, controls) ?? locate(mark, again) ?? {
        x: seen.x - (mark.w / 2000) * width,
        y: seen.y - (mark.h / 2000) * height,
        width: (mark.w / 1000) * width,
        height: (mark.h / 1000) * height
      }
      return {
        shape: mark.shape,
        x: place.x,
        y: place.y,
        width: place.width,
        height: place.height,
        ...(mark.note ? { note: mark.note } : {})
      }
    }),
    displayId
  )
  keepBarClearOf(drawn)
  // The answer stays readable where the two meet.
  getRequestBar()?.moveTop()
}

async function runTalkMode(prompt: string, capture: Capture): Promise<SubmitResult> {
  const provider = createTalkProvider()
  const bar = getRequestBar()
  const controls = pendingControls

  abortInFlight()
  clearMarks()
  keepBarClearOf([])
  const controller = new AbortController()
  inFlight = controller

  // What the user reads and hears is the answer without its drawing notes.
  const speech = speakAsItComes()
  const reading = new MarkFilter((text) => {
    if (controller.signal.aborted) return
    bar?.webContents.send('argus:delta', text)
    speech?.push(text)
  })

  try {
    const reply = await provider.ask({
      prompt,
      image: capture.model.png,
      history: thread.turns,
      imageAnchor,
      signal: controller.signal,
      onDelta: (delta) => reading.push(delta)
    })
    reading.end()
    if (!controller.signal.aborted) speech?.end()

    const { text, marks } = splitAnswer(reply)
    const answer = text || (marks.length > 0 ? 'Here — marked on your screen.' : '')
    if (marks.length > 0 && !controller.signal.aborted) {
      await drawOnScreen(marks, capture, await controls)
    }
    thread.turns.push({ role: 'user', text: prompt }, { role: 'model', text: answer })
    saveThread(thread)
    return { ok: true, mode: 'talk', message: answer || '(empty response)' }
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/**
 * Agent Mode: hand the machine over. The bar gets out of the way while the
 * agent works, then comes back with what happened.
 */
/**
 * Runs a guided lesson: the bar gets out of the way, the ghost cursor points at
 * the real UI, and the learner does the clicking.
 */
/**
 * Reopens the bar after an Agent or Teach run with a usable screenshot.
 *
 * Those runs clear the pending capture and the screen has moved on anyway, so
 * showing the bar without one left the next Talk question with nothing to look
 * at - "No screen capture available for this request". The bar is still hidden
 * at this point, which is the only moment a capture can be taken without our
 * own window being in it.
 */
async function reopenAfterRun(notice: string, failed: boolean): Promise<void> {
  say(notice.split('\n\n')[0]!)
  try {
    const reading = readControls()
    const capture = await captureActiveDisplay(true)
    pendingCapture = capture
    pendingControls = reading(capture)
    showRequestBar({
      capture: pendingCapture.info,
      glass: capture.glass,
      ...(failed ? { error: notice } : { notice })
    })
  } catch {
    clearPendingCapture()
    showRequestBar({ capture: null, ...(failed ? { error: notice } : { notice }) })
  }
}

/** The end of a lesson, with what they did written down to do again alone. */
function lessonNotes({ summary, steps }: TeachResult): string {
  if (steps.length < 2) return summary
  return `${summary}\n\nWhat you did:\n${steps.map((title, index) => `${index + 1}. ${title}`).join('\n')}`
}

async function runTeach(topic: string): Promise<SubmitResult> {
  const bar = getRequestBar()
  clearPendingCapture()
  abortInFlight()

  const controller = new AbortController()
  inFlight = controller
  hideRequestBar()
  teaching = true

  try {
    const result = await runTeachLesson({
      topic,
      signal: controller.signal,
      onStep: (step, index) => {
        // The last step is behind them; finishing its sentence would only talk
        // over the one they need now.
        hush()
        say(`${step.title}. ${step.detail}`)
        const target = steering.isOpen() ? teachTarget() : null
        if (target) keepBarClearOf([target])
        bar?.webContents.send('argus:agent-step', {
          description: `${index}. ${step.title}`,
          index,
          max: index
        })
      },
      onNudge: (text) => {
        hush()
        say(text)
      },
      onStop: () => {
        hush()
        dismissRequestBar()
      },
      onAsk: () => void openOverRun()
    })
    teaching = false
    hush()
    // Ended on purpose: out of the way at once, with nothing left to close.
    if (result.stopped) return { ok: false, mode: 'agent', message: result.summary }
    // Both show in the same place, so both have to say the same.
    const message = lessonNotes(result)
    await reopenAfterRun(message, !result.ok)
    if (result.ok) cheer()
    return { ok: result.ok, mode: 'agent', message }
  } catch (error) {
    const message =
      error instanceof ProviderUnavailableError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'The lesson could not start.'
    teaching = false
    await reopenAfterRun(message, true)
    return { ok: false, mode: 'agent', message }
  } finally {
    teaching = false
    if (inFlight === controller) inFlight = null
  }
}

/**
 * Replays a saved workflow. Same overlay and same Escape as Agent Mode, with
 * nothing to think about - so it costs no quota and finishes in seconds.
 */
async function runReplay(flow: Workflow): Promise<SubmitResult> {
  const current = activeScreenSize()
  if (screenDrifted(flow.screen, current)) {
    return {
      ok: false,
      mode: 'agent',
      message:
        `"${flow.name}" was recorded on a ${flow.screen.width}×${flow.screen.height} screen and this one is ` +
        `${current.width}×${current.height}. A replay clicks fixed positions with nothing watching, so on a ` +
        `differently shaped screen it would land in the wrong places. Run the task in Agent Mode and save it again.`
    }
  }

  const bar = getRequestBar()
  clearPendingCapture()
  abortInFlight()

  const controller = new AbortController()
  inFlight = controller
  hideRequestBar()

  try {
    const result = await replayWorkflow({
      workflow: flow,
      signal: controller.signal,
      onStep: (event) => bar?.webContents.send('argus:agent-step', event)
    })
    if (result.ok) noteRun(flow.name)
    await reopenAfterRun(result.summary, !result.ok)
    return { ok: result.ok, mode: 'agent', message: result.summary }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The replay could not start.'
    await reopenAfterRun(message, true)
    return { ok: false, mode: 'agent', message }
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/**
 * "/sop": a long procedure split between parallel writers (one per key) and
 * the on-screen agent. Same lifecycle as an Agent run - the bar steps aside
 * and comes back with the merged report.
 */
async function runSopFromBar(sop: string): Promise<SubmitResult> {
  const bar = getRequestBar()
  clearPendingCapture()
  abortInFlight()

  const controller = new AbortController()
  inFlight = controller
  hideRequestBar()

  try {
    const result = await runSop({
      sop,
      signal: controller.signal,
      onStep: (event) => bar?.webContents.send('argus:agent-step', event)
    })
    agentRuns = rememberRun(agentRuns, {
      task: `SOP: ${sop.slice(0, 120)}`,
      summary: result.summary.slice(0, 600),
      ok: result.ok,
      at: Date.now()
    })
    await reopenAfterRun(result.summary, !result.ok)
    return { ok: result.ok, mode: 'agent', message: result.summary }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The SOP could not start.'
    await reopenAfterRun(message, true)
    return { ok: false, mode: 'agent', message }
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/**
 * One of the five built-in workflows. The screen as it was when the bar
 * opened is handed over first - /sheet reads its table from it.
 */
async function runRecipeFromBar(recipe: RecipeCommand): Promise<SubmitResult> {
  const bar = getRequestBar()
  const screenshot = pendingCapture?.model.png ?? null
  clearPendingCapture()
  abortInFlight()

  const controller = new AbortController()
  inFlight = controller
  hideRequestBar()

  try {
    const result = await runRecipe(recipe, {
      signal: controller.signal,
      screenshot,
      onStep: (event) => bar?.webContents.send('argus:agent-step', event)
    })
    agentRuns = rememberRun(agentRuns, {
      task: `/${recipe.kind} ${recipe.arg}`.trim(),
      summary: result.summary.slice(0, 600),
      ok: result.ok,
      at: Date.now()
    })
    await reopenAfterRun(result.summary, !result.ok)
    return { ok: result.ok, mode: 'agent', message: result.summary }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'That workflow could not start.'
    await reopenAfterRun(message, true)
    return { ok: false, mode: 'agent', message }
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/** "/voice": when Argus answers out loud, and how fast. */
function handleVoiceCommand(text: string): SubmitResult | null {
  const command = parseVoiceCommand(text)
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const current = (): string => {
    const { voiceMode, voiceRate } = loadSettings()
    return describeVoice(voiceMode, voiceRate)
  }
  switch (command.kind) {
    case 'none':
      return null
    case 'status':
      return ok(`${current()}\n\n/voice auto · on · off · slow · normal · fast · test`)
    case 'mode':
      updateSettings({ voiceMode: command.mode })
      if (command.mode === 'on') sayAnyway('Voice on.')
      return ok(current())
    case 'rate':
      updateSettings({ voiceRate: command.rate })
      sayAnyway('This is how fast I talk now.')
      return ok(current())
    case 'test':
      sayAnyway('Hello, this is Argus. If you can hear me, voice is working.')
      return ok('Speaking now. Silent? Check the volume, and that Windows has a voice under Settings → Time & language → Speech.')
    case 'bad':
      return {
        ok: false,
        mode: 'talk',
        message: `"${command.raw}" is not a voice setting. Try: auto, on, off, slow, normal, fast, test, or a speed from 0.5 to 2.`
      }
  }
}

/** Shows a finished job in the bar, from its notification. */
function openJob(job: Job): void {
  if (steering.active() || isRequestBarVisible()) return
  void openRequestBar(`${job.name}\n\n${job.result}`)
}

/** "/bg", "/jobs" and "... in the background". Never touches the screen. */
function handleJobCommand(text: string): SubmitResult | null {
  const command = parseJobCommand(text)
  const ok = (message: string): SubmitResult => ({ ok: true, mode: 'talk', message })
  const fail = (message: string): SubmitResult => ({ ok: false, mode: 'talk', message })

  switch (command.kind) {
    case 'none':
      return null
    case 'usage':
      return fail('Try: /bg compare the 3 best free video editors for Windows — then /jobs to see how it is going.')
    case 'start':
      try {
        const job = startJob(command.task, (finished) => {
          notifyJob(finished, () => openJob(finished))
          say(finished.state === 'done' ? `${finished.name} is ready.` : `${finished.name} did not finish.`)
        })
        return ok(
          `Started "${job.name}" in the background. Carry on — you will get a notification when it is ready, and "/jobs ${job.id}" reads it.`
        )
      } catch (error) {
        return fail(error instanceof Error ? error.message : 'That job could not start.')
      }
    case 'list':
      return ok(renderJobs(listJobs(), Date.now()))
    case 'show': {
      const job = findJob(command.id)
      if (!job) return fail(`There is no job ${command.id}. "/jobs" lists them.`)
      if (job.state === 'running') return ok(renderJobs([job], Date.now()))
      return job.state === 'done' ? ok(`${job.name}\n\n${job.result}`) : fail(`${job.name}: ${job.result}`)
    }
    case 'stop': {
      const stopped = stopJobs(command.id)
      return stopped > 0
        ? ok(`Stopped ${stopped} job${stopped === 1 ? '' : 's'}.`)
        : fail(command.id === null ? 'Nothing is running.' : `Job ${command.id} is not running.`)
    }
    case 'clear': {
      const cleared = clearJobs()
      return ok(`Cleared ${cleared} finished job${cleared === 1 ? '' : 's'}. Their results are still in "/history".`)
    }
  }
}

async function runAgent(task: string): Promise<SubmitResult> {
  const bar = getRequestBar()
  // Taken before the bar is hidden and before anything moves, so a saved
  // workflow records the screen the coordinates actually refer to.
  const screen = activeScreenSize()
  clearPendingCapture()
  abortInFlight()

  const controller = new AbortController()
  inFlight = controller
  hideRequestBar()

  try {
    const result = await runAgentTask({
      task,
      signal: controller.signal,
      onStep: (event) => bar?.webContents.send('argus:agent-step', event),
      history: agentRuns
    })

    // Recorded whether or not it worked. "Opened Gmail but you are not signed
    // in" is precisely the context the next task needs.
    agentRuns = rememberRun(agentRuns, {
      task,
      summary: result.summary,
      ok: result.ok,
      at: Date.now()
    })

    const worthKeeping = result.ok && recordable(result.actions).length > 0
    lastRun = worthKeeping ? { task, actions: result.actions, screen } : null
    const notice = worthKeeping
      ? `${result.summary}\n\nSave it with "/save <name>" and it replays instantly next time, without a model call.`
      : result.summary
    await reopenAfterRun(notice, !result.ok)
    return { ok: result.ok, mode: 'agent', message: notice }
  } catch (error) {
    const message =
      error instanceof ProviderUnavailableError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Agent Mode failed.'
    await reopenAfterRun(message, true)
    return { ok: false, mode: 'agent', message }
  } finally {
    if (inFlight === controller) inFlight = null
  }
}

/**
 * Electron refuses getUserMedia unless the session allows it, and refuses it
 * silently - the renderer sees the same failure as a machine with no
 * microphone. Only the microphone is granted, and only to our own pages.
 */
function allowMicrophone(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    // "media" is the camera as well, which nothing here has a use for.
    const camera = 'mediaTypes' in details && details.mediaTypes?.includes('video')
    callback(permission === 'media' && !camera)
  })

  // Consulted synchronously, and separately from the request handler above.
  // Left unset it denies, and getUserMedia then fails before the request
  // handler is ever reached - looking exactly like a machine with no mic.
  session.defaultSession.setPermissionCheckHandler((_contents, permission, _origin, details) => {
    return permission === 'media' && details.mediaType !== 'video'
  })
}

function registerIpc(): void {
  ipcMain.handle('argus:transcribe', async (_event, wav: ArrayBuffer): Promise<string> => {
    return await transcribe(Buffer.from(wav))
  })

  // Something said to a task that is already running.
  ipcMain.handle('argus:steer', (_event, text: string): boolean => {
    const heard = steering.say(String(text))
    // The task ended first. The bar keeps the words, to send as a new request.
    if (!heard) return false
    hideRequestBar()
    // Typing here was talking to the agent, not taking the machine back.
    forgetUserInput()
    noteOverlay(teaching ? 'Good question, one second…' : 'Got it — changing course')
    steering.setOpen(false)
    return true
  })

  ipcMain.handle('argus:submit', async (_event, text: string, forced?: Mode, aloud = false) => {
    hush()
    clearMarks()
    noteAskedAloud(aloud === true)

    const voiceCommand = handleVoiceCommand(text)
    if (voiceCommand) return voiceCommand

    const jobCommand = handleJobCommand(text)
    if (jobCommand) return jobCommand

    // "/sop" before everything else: like "/run" it has to await a whole run,
    // and the unknown-command guard in handleSlashCommand would reject it.
    const sopCommand = parseSopCommand(text)
    if (sopCommand) {
      if (!sopCommand.sop) {
        return {
          ok: false,
          mode: 'agent' as const,
          message:
            'Paste the whole SOP after "/sop". Writing steps run in parallel, one per API key; screen steps run in order. e.g. /sop write and send 3 emails: ...'
        }
      }
      return await runSopFromBar(sopCommand.sop)
    }

    // The five built-in workflows, and "/wow" to list them.
    const recipe = parseRecipe(text)
    if (recipe) {
      if (recipe.kind === 'menu') return { ok: true, mode: 'talk' as const, message: recipeMenu() }
      if (!recipe.arg && recipe.kind !== 'sheet') {
        return { ok: false, mode: 'agent' as const, message: `Try: ${RECIPE_USAGE[recipe.kind]}` }
      }
      return await runRecipeFromBar(recipe)
    }

    // Workflows are handled first: "/run" has to await a replay, and the
    // unknown-command guard at the end of handleSlashCommand would otherwise
    // reject every one of these before they were understood.
    const flowCommand = await handleWorkflowCommand(text.trim())
    if (flowCommand) return flowCommand

    const memoryCommand = await handleMemoryCommand(text.trim())
    if (memoryCommand) return memoryCommand

    const command = handleSlashCommand(text.trim())
    if (command) return command

    // A mode chosen with the chip beats what the wording looks like.
    const inferred = parseMode(text)
    const mode = forced ?? inferred.mode
    const prompt = forced ? text.trim() : inferred.prompt
    if (!prompt) {
      return { ok: false, mode, message: 'Say what you want me to look at.' }
    }

    // "teach me ..." is a modifier, not a mode: the chip still decides whether
    // that means written steps or a walkthrough pointed out on the real screen.
    const lesson = parseTeachRequest(prompt)
    if (lesson.teach && mode === 'agent') return await runTeach(lesson.topic)

    // In Talk Mode the same request becomes written steps. Spelling out the
    // shape here beats hoping "teach me" alone produces something followable.
    const asked = lesson.teach ? asLessonPrompt(lesson.topic) : prompt

    if (mode === 'agent') {
      // The name of a saved workflow, typed on its own, replays it. Only an
      // exact match counts: a prefix would mean "gi" quietly carrying out
      // whichever of "git push" and "gimp export" happened to be found first.
      const named = listWorkflows().find(
        (flow) => normaliseName(flow.name) === normaliseName(prompt)
      )
      if (named) return await runReplay(named)
      return await runAgent(prompt)
    }

    // The capture is deliberately kept after answering: follow-up questions ask
    // about the same screen, and re-capturing would show our own bar instead.
    // A question about something already gone is answered from the timeline
    // instead of from the one screen in front of us. Only while recording, and
    // only for wordings that cannot be about the live screen - see
    // `looksLikeRecall`, which errs towards leaving questions alone.
    if (isRecording() && looksLikeRecall(asked)) return await runRecall(asked)

    const capture = pendingCapture
    if (!capture) {
      return { ok: false, mode, message: 'No screen capture available for this request.' }
    }

    try {
      return await runTalkMode(asked, capture)
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        return { ok: false, mode, message: error.message }
      }
      return {
        ok: false,
        mode,
        message: error instanceof Error ? error.message : 'Something went wrong.'
      }
    }
  })

  ipcMain.on('argus:hide', () => {
    hush()
    clearMarks()
    // Closing the bar over a run only closes the bar. The run carries on, and
    // Escape - which reaches here too - has already stopped it separately.
    if (steering.active()) {
      hideRequestBar()
      forgetUserInput()
      steering.setOpen(false)
      return
    }
    stopWatchingForDismiss()
    abortInFlight()
    clearPendingCapture()
    saveThread(thread)
    dismissRequestBar()
  })

  ipcMain.on('argus:resize', (_event, height: number) => resizeRequestBar(height))

  // The recording pill in the bar is a button. A visible indicator you cannot
  // act on just sends you looking for the command that turns it off.
  ipcMain.handle('argus:stop-memory', (): number => {
    const forgotten = stopMemory()
    updateSettings({ memoryEnabled: false })
    refreshTray()
    return forgotten
  })

  ipcMain.handle('argus:threads', (): ThreadSummary[] => listThreads())

  ipcMain.handle('argus:open-thread', (_event, id: string): Turn[] => {
    const saved = getThread(id)
    if (!saved) return []

    saveThread(thread) // don't lose whatever was in progress
    thread = saved
    // Stored turns carry no screenshot, so the live one goes on the next question.
    imageAnchor = saved.turns.length
    return saved.turns
  })

  ipcMain.handle('argus:new-thread', (): void => {
    saveThread(thread)
    thread = createThread()
    imageAnchor = 0
    // "A new chat" has to mean the agent forgets too, or the next task quietly
    // continues one the user believes they have cleared away.
    agentRuns = []
  })
}

/** Rebuilds the tray menu, which shows the recorder's state and switches it. */
function refreshTray(): void {
  refreshTrayMenu({
    onOpen: () => void openRequestBar(),
    onToggleMemory: () => void toggleMemory(),
    onPurgeMemory: () => {
      purgeMemory()
      refreshTray()
    }
  })
}

/** The tray's switch. Same effect as "/memory on" and "/memory off". */
function toggleMemory(): void {
  if (isRecording()) {
    stopMemory()
    updateSettings({ memoryEnabled: false })
  } else {
    const minutes = loadSettings().memoryMinutes || DEFAULT_MINUTES
    setRetention(minutes)
    startMemory(minutes)
    updateSettings({ memoryEnabled: true, memoryMinutes: minutes })
  }
  refreshTray()
}

// A second instance would fight over the global hotkey, so hand off to the first.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => void openRequestBar())

  void app.whenReady().then(() => {
    // Without this Windows drops notifications, or files them under Electron.
    app.setAppUserModelId('com.argus.desktop')
    // Registered before any window exists, so it governs all of them.
    hardenWindows()
    createRequestBar()
    warmControlReader()
    allowMicrophone()
    registerIpc()

    // The recorder keeps its eyes shut while any of our own windows are up. A
    // buffer full of Argus's UI answers nothing, and the bar is where the user
    // types - including, sometimes, an API key.
    configureMemory({
      shouldSkip: () => isRequestBarVisible() || isOverlayVisible() || inFlight !== null
    })

    createTray({
      onOpen: () => void openRequestBar(),
      onToggleMemory: () => void toggleMemory(),
      onPurgeMemory: () => {
        purgeMemory()
        refreshTray()
      }
    })

    const hotkey = setupHotkey()

    // Recording survives a restart because the flag does, not because any
    // frame does: the buffer always starts empty.
    const settings = loadSettings()
    if (settings.memoryEnabled) startMemory(settings.memoryMinutes || DEFAULT_MINUTES)

    refreshTray()
    console.log(
      hotkey
        ? `Argus ready - press ${hotkey} (via ${hotkeyStrategy()})`
        : 'Argus ready - no hotkey available'
    )

    // Show the bar once on first run, otherwise a tray-only app looks like it
    // never started. Also the only place the active hotkey gets announced.
    if (!isProviderConfigured()) {
      void openRequestBar(
        // "/tutorial" comes first deliberately: it is the one thing that works
        // before a key exists, so it is the only useful answer to "what is
        // this?" at the exact moment someone is asking it.
        hotkey
          ? `Argus is running. Press ${hotkey} anywhere to open this.\nNew here? Type /tutorial for the two-minute tour.\nAdd a key to start: /key <your-key>`
          : 'Argus is running, but no hotkey could be registered. Open it from the tray icon, or set one with "/hotkey <combo>".\nNew here? Type /tutorial for the two-minute tour.'
      )
    }
  })

  // Tray app: closing the request bar must not quit the process.
  app.on('window-all-closed', () => {})
  app.on('will-quit', () => {
    // Whatever was remembered dies with the process. Nothing to flush.
    stopMemory()
    saveThread(thread)
    disposeHotkeys()
    abortInFlight()
    stopJobs(null)
    stopControlReader()
    clearPendingCapture()
  })
}
