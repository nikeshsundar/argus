import { contextBridge, ipcRenderer } from 'electron'
import type {
  AgentCursorEvent,
  ApprovalDecision,
  ApprovalRequest,
  AgentStepEvent,
  Mode,
  OverlayKind,
  OpenedEvent,
  PlacedMark,
  SubmitResult,
  TeachButton,
  TeachNoteEvent,
  TeachStepEvent,
  ThreadSummary,
  TodoItem,
  Turn
} from '../shared/types'

const api = {
  /**
   * Sends the typed request to the main process and resolves with the result.
   * `mode` is set only when the user picked one with the chip, which then wins
   * over whatever the wording would have implied.
   */
  submit: (text: string, mode?: Mode, aloud = false): Promise<SubmitResult> =>
    ipcRenderer.invoke('argus:submit', text, mode, aloud),

  /** Adds an instruction to the task that is running. False if it has ended. */
  steer: (text: string): Promise<boolean> => ipcRenderer.invoke('argus:steer', text),

  /** Fires with a sentence to say, or null to stop talking. */
  onSpeak: (callback: (text: string | null, rate: number) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, text: string | null, rate: number): void =>
      callback(text, rate)
    ipcRenderer.on('argus:speak', listener)
    return () => ipcRenderer.off('argus:speak', listener)
  },

  /** Fires with marks to draw over the screen, or null to rub them out. */
  onMarks: (callback: (marks: PlacedMark[] | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, marks: PlacedMark[] | null): void =>
      callback(marks)
    ipcRenderer.on('argus:marks', listener)
    return () => ipcRenderer.off('argus:marks', listener)
  },

  /** Sends recorded speech for transcription and resolves with the text. */
  transcribe: (wav: ArrayBuffer): Promise<string> => ipcRenderer.invoke('argus:transcribe', wav),

  /** Tells the main process the bar has drawn itself afresh and can be seen. */
  painted: (): void => ipcRenderer.send('argus:painted'),

  /** Fires as the bar is dragged, with its window's new top-left. */
  onMoved: (callback: (at: { x: number; y: number }) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, at: { x: number; y: number }): void =>
      callback(at)
    ipcRenderer.on('argus:moved', listener)
    return () => ipcRenderer.off('argus:moved', listener)
  },

  /** Dismisses the bar. */
  hide: (): void => ipcRenderer.send('argus:hide'),

  /** Asks the main process to fit the window to this content height. */
  resize: (height: number): void => ipcRenderer.send('argus:resize', height),

  /**
   * Stops screen memory and forgets what it held. Resolves with how many
   * moments were dropped, so the bar can say what just happened.
   */
  stopMemory: (): Promise<number> => ipcRenderer.invoke('argus:stop-memory'),

  /** Past conversations, newest first. */
  threads: (): Promise<ThreadSummary[]> => ipcRenderer.invoke('argus:threads'),

  /** Resumes a saved conversation and returns its turns for display. */
  openThread: (id: string): Promise<Turn[]> => ipcRenderer.invoke('argus:open-thread', id),

  /** Files the current conversation away and starts an empty one. */
  newThread: (): Promise<void> => ipcRenderer.invoke('argus:new-thread'),

  /** Fires each time the bar is opened by the hotkey, with capture metadata. */
  onOpened: (callback: (event: OpenedEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: OpenedEvent): void =>
      callback(payload)
    ipcRenderer.on('argus:opened', listener)
    return () => ipcRenderer.off('argus:opened', listener)
  },

  /** Fires for each chunk of a streaming answer. */
  onDelta: (callback: (text: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, delta: string): void => callback(delta)
    ipcRenderer.on('argus:delta', listener)
    return () => ipcRenderer.off('argus:delta', listener)
  },

  /** Fires on every Agent Mode action - drives the bar and the overlay banner. */
  onAgentStep: (callback: (event: AgentStepEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AgentStepEvent): void =>
      callback(payload)
    ipcRenderer.on('argus:agent-step', listener)
    return () => ipcRenderer.off('argus:agent-step', listener)
  },

  /** Fires on every frame of an agent pointer glide - drives the overlay halo. */
  onAgentCursor: (callback: (event: AgentCursorEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AgentCursorEvent): void =>
      callback(payload)
    ipcRenderer.on('argus:agent-cursor', listener)
    return () => ipcRenderer.off('argus:agent-cursor', listener)
  },

  /** Fires when the bar has been dismissed, a moment before it is gone. */
  onLeaving: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('argus:leaving', listener)
    return () => ipcRenderer.off('argus:leaving', listener)
  },

  /**
   * Fires when the overlay switches between driving and teaching. `fresh` when
   * it was not on screen before, and so has an entrance to make.
   */
  onOverlayKind: (callback: (kind: OverlayKind, fresh: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, kind: OverlayKind, fresh = false): void =>
      callback(kind, fresh)
    ipcRenderer.on('argus:overlay-kind', listener)
    return () => ipcRenderer.off('argus:overlay-kind', listener)
  },

  /** Fires when the agent stands aside for the user, and again when it resumes. */
  onOverlayPaused: (callback: (text: string | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, text: string | null): void =>
      callback(text)
    ipcRenderer.on('argus:overlay-paused', listener)
    return () => ipcRenderer.off('argus:overlay-paused', listener)
  },

  /** Fires with the run's to-do list as it progresses, or null to clear it. */
  onTodos: (callback: (items: TodoItem[] | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, items: TodoItem[] | null): void =>
      callback(items)
    ipcRenderer.on('argus:todos', listener)
    return () => ipcRenderer.off('argus:todos', listener)
  },

  /** Fires when a step needs the user's OK, and with null once it is answered. */
  onApproval: (callback: (request: ApprovalRequest | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ApprovalRequest | null): void =>
      callback(payload)
    ipcRenderer.on('argus:approval', listener)
    return () => ipcRenderer.off('argus:approval', listener)
  },

  /** The user's answer to an approval card. */
  answerApproval: (id: number, decision: ApprovalDecision): void =>
    ipcRenderer.send('argus:approval-answer', id, decision),

  /**
   * The overlay is never focusable, so it cannot steal the keyboard from the
   * app being worked in. The one exception is typing a change request.
   */
  setOverlayFocus: (focused: boolean): void => ipcRenderer.send('argus:overlay-focus', focused),

  /**
   * The overlay lets clicks through to the desktop everywhere except the
   * approval card. The card reports the pointer entering and leaving it.
   */
  setOverlayInteractive: (interactive: boolean): void =>
    ipcRenderer.send('argus:overlay-interactive', interactive),

  /** Fires while a step is on screen: letters typed, a wrong click, a right one. */
  onTeachNote: (callback: (event: TeachNoteEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: TeachNoteEvent): void => callback(payload)
    ipcRenderer.on('argus:teach-note', listener)
    return () => ipcRenderer.off('argus:teach-note', listener)
  },

  /** A button on the lesson card was pressed. */
  teachButton: (button: TeachButton): void => ipcRenderer.send('argus:teach-button', button),

  /** Fires with each Teach Mode step, or null to take it off the screen. */
  onTeachStep: (callback: (event: TeachStepEvent | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: TeachStepEvent | null): void =>
      callback(payload)
    ipcRenderer.on('argus:teach-step', listener)
    return () => ipcRenderer.off('argus:teach-step', listener)
  }
}

contextBridge.exposeInMainWorld('argus', api)

export type ArgusApi = typeof api
