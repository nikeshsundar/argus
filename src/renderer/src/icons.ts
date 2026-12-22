/** Line drawings for the rows under the bar, on a 24px square. */
const PATHS = {
  agent: 'M5 3.5l6.2 16 2.4-6.7 6.7-2.4Z',
  talk: 'M4.5 5h15a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-2A1.5 1.5 0 0 1 3 14.5v-8A1.5 1.5 0 0 1 4.5 5Z',
  teach: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M12 11.9v.2',
  background: 'M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z',
  tutorial: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Zm0 0v13',
  history: 'M12 7.5V12l3 2M4 12a8 8 0 1 0 2.6-5.9M4 4.5v4h4',
  new: 'M12 5v14M5 12h14',
  jobs: 'M4 7h10M4 12h16M4 17h7',
  voice: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  model: 'M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9ZM19 16.5v4M17 18.5h4',
  key: 'M14.5 4a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M10.6 13.4L4 20M6.5 17.5L9 20M15.5 8.5v.1',
  workflow: 'M5 4.5h5v5H5ZM14 14.5h5v5h-5ZM10 7h4.5A2.5 2.5 0 0 1 17 9.5v5',
  save: 'M7 4h10v16l-5-4-5 4Z',
  run: 'M8 5l11 7-11 7Z',
  memory: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  hotkey: 'M3.5 7h17v10h-17ZM7 10.5v.1M10.3 10.5v.1M13.7 10.5v.1M17 10.5v.1M8 13.7h8',
  help: 'M9.3 9.3a2.8 2.8 0 1 1 4 2.7c-.9.5-1.3 1-1.3 2M12 17v.1M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17'
} as const

export type IconName = keyof typeof PATHS

/** Which drawing goes with each command. */
const FOR_OPTION: Record<string, IconName> = {
  agent: 'agent',
  talk: 'talk',
  teach: 'teach',
  background: 'background',
  tutorial: 'tutorial',
  history: 'history',
  new: 'new',
  bg: 'background',
  jobs: 'jobs',
  voice: 'voice',
  aimodel: 'model',
  model: 'model',
  key: 'key',
  keys: 'key',
  workflows: 'workflow',
  save: 'save',
  run: 'run',
  recall: 'memory',
  memory: 'memory',
  hotkey: 'hotkey',
  cursor: 'agent',
  help: 'help'
}

export function iconFor(optionId: string): SVGSVGElement {
  const name = optionId.startsWith('thread:') ? 'talk' : (FOR_OPTION[optionId] ?? 'help')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}
