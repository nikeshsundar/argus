import { describe, expect, it } from 'vitest'
import {
  aimAgain,
  aimStep,
  changedShare,
  createStepWatcher,
  hitTarget,
  parseCombo,
  placeCard,
  sceneForModel,
  whereabouts,
  type Scene,
  type SceneControl,
  type StepVerdict,
  type StepWatcher
} from '../src/shared/lesson'
import type { TeachStep } from '../src/shared/teach'

const size = { width: 1920, height: 1200 }

const at = (
  name: string,
  kind: string,
  x: number,
  y: number,
  width: number,
  height: number,
  taskbar = false
): SceneControl => ({ name, kind, x, y, width, height, taskbar })

const step = (given: Partial<TeachStep>): TeachStep => ({ title: 'A step', detail: '', action: 'click', ...given })

/** Windows Terminal as Windows really describes it: the tab is a control, the prompt is not. */
const terminal: Scene = {
  title: 'Command Prompt',
  app: 'WindowsTerminal',
  controls: [
    at('Command Prompt', 'TabItem', 300, 110, 240, 40),
    at('New Tab', 'SplitButton', 545, 110, 80, 40),
    at('Minimize', 'Button', 1400, 110, 46, 40),
    at('Maximize', 'Button', 1446, 110, 46, 40),
    at('Close', 'Button', 1492, 110, 46, 40),
    at('Start', 'Button', 700, 1140, 44, 48, true)
  ],
  focus: { name: 'Command Prompt', kind: 'Text', x: 300, y: 150, width: 1240, height: 700 },
  caret: { x: 560, y: 260, width: 12, height: 23 }
}

const page: Scene = {
  title: 'Create a new repository',
  app: 'chrome',
  controls: [
    at('Create a new repository', 'Document', 0, 120, 1920, 1000),
    at('Create a new repository', 'TabItem', 100, 0, 240, 40),
    at('Repository name', 'Edit', 600, 300, 400, 40),
    at('Description', 'Edit', 600, 400, 600, 40),
    at('Public', 'RadioButton', 600, 500, 200, 30),
    at('Private', 'RadioButton', 600, 550, 200, 30),
    at('Create repository', 'Button', 1000, 800, 160, 40),
    at('Cancel', 'Button', 820, 800, 160, 40),
    at('Settings', 'Hyperlink', 1700, 130, 80, 30)
  ],
  focus: { name: 'Repository name', kind: 'Edit', x: 600, y: 300, width: 400, height: 40 },
  caret: { x: 612, y: 310, width: 2, height: 20 }
}

const aim = (scene: Scene, given: Partial<TeachStep>) =>
  aimStep(step(given), sceneForModel(scene, size).numbered, scene, size)

const numberOf = (scene: Scene, name: string, kind: string): number =>
  sceneForModel(scene, size).numbered.findIndex((one) => one.name === name && one.kind === kind) + 1

describe('sceneForModel', () => {
  it('numbers what is on screen, with the taskbar after the window', () => {
    const { text, numbered } = sceneForModel(terminal, size)
    expect(numbered[0]!.name).toBe('Command Prompt')
    expect(text).toContain('1. TabItem "Command Prompt" @')
    expect(text).toContain('Window in front: "Command Prompt" (WindowsTerminal)')
    expect(text).toContain('The keyboard goes to: Text "Command Prompt"')
    expect(text.indexOf('Taskbar:')).toBeGreaterThan(text.indexOf('"Close"'))
    expect(numbered[numbered.length - 1]!.name).toBe('Start')
  })

  it('leaves out what is off screen, and the same words in the same place twice', () => {
    const scene: Scene = {
      ...page,
      controls: [
        at('Row', 'ListItem', 100, 100, 200, 30),
        at('Row', 'Hyperlink', 102, 101, 80, 28),
        at('Below the fold', 'Button', 100, 1300, 80, 30)
      ]
    }
    expect(sceneForModel(scene, size).numbered.map((one) => one.name)).toEqual(['Row'])
  })

  it('says so when a window describes nothing, rather than showing an empty list', () => {
    expect(sceneForModel({ ...page, controls: [] }, size).text).toMatch(/reports no controls/)
  })

  it('keeps a page with a thousand links to a size worth sending', () => {
    const controls = Array.from({ length: 1000 }, (_, i) => at(`Link ${i}`, 'Hyperlink', (i % 40) * 45, Math.floor(i / 40) * 40, 40, 20))
    const { text, numbered } = sceneForModel({ ...page, controls }, size)
    expect(numbered.length).toBeLessThanOrEqual(164)
    expect(text.length).toBeLessThan(8000)
  })
})

describe('aimStep: typing', () => {
  // The screenshot that started this: "Type python --version" with the hand on
  // the tab called Command Prompt.
  it('points at the prompt in a terminal, not the tab with the same name', () => {
    const got = aim(terminal, {
      action: 'type',
      target: 'Command Prompt',
      text: 'python --version',
      submit: true,
      x: 220,
      y: 110
    })
    expect(got.sure).toBe(true)
    expect(got.point).toEqual({ x: 560, y: 272 })
    expect(got.box!.y).toBeGreaterThan(200)
    expect(got.box!.height).toBeLessThan(40)
  })

  it('still does when the model picks the tab by number', () => {
    const control = numberOf(terminal, 'Command Prompt', 'TabItem')
    const got = aim(terminal, { action: 'type', control, target: 'Command Prompt', text: 'dir', submit: true })
    expect(got.point).toEqual({ x: 560, y: 272 })
  })

  it('points at another box when the step is about another box', () => {
    const control = numberOf(page, 'Description', 'Edit')
    const got = aim(page, { action: 'type', control, target: 'Description', text: 'My project' })
    expect(got.control!.name).toBe('Description')
    expect(got.box).toEqual({ x: 600, y: 400, width: 600, height: 40 })
  })

  it('stays in the box that already has the keyboard', () => {
    const got = aim(page, { action: 'type', target: 'Repository name', text: 'demo' })
    expect(got.control!.name).toBe('Repository name')
    expect(got.point!.y).toBe(320)
  })

  it('admits it when nothing on screen takes typing', () => {
    const got = aim({ ...page, controls: [], focus: null, caret: null }, { action: 'type', text: 'x', x: 500, y: 500 })
    expect(got.sure).toBe(false)
    expect(got.box).toBeNull()
  })
})

describe('aimStep: clicking', () => {
  it('lands on the numbered control exactly, however rough the point was', () => {
    const control = numberOf(page, 'Create repository', 'Button')
    const got = aim(page, { control, target: 'Create repository', x: 480, y: 610 })
    expect(got).toMatchObject({ sure: true, box: { x: 1000, y: 800, width: 160, height: 40 } })
  })

  it('goes by the words when the number belongs to something else', () => {
    const control = numberOf(page, 'Cancel', 'Button')
    const got = aim(page, { control, target: 'Create repository', x: 565, y: 683 })
    expect(got.control!.name).toBe('Create repository')
  })

  it('never lights up the whole page because it shares the name', () => {
    const got = aim(page, { target: 'Create a new repository', x: 110, y: 15 })
    expect(got.control!.kind).toBe('TabItem')
  })

  it('refuses a button that does not exist, instead of pointing at the spot it imagined', () => {
    const got = aim(page, { target: 'Deploy to cloud', x: 900, y: 500 })
    expect(got.doubt).toMatch(/Deploy to cloud/)
    expect(got.sure).toBe(false)
  })

  it('believes the picture in an app that describes almost nothing', () => {
    const quiet: Scene = { ...page, controls: page.controls.slice(0, 2) }
    const got = aim(quiet, { target: 'Render', x: 900, y: 500 })
    expect(got.doubt).toBeUndefined()
    expect(got).toMatchObject({ sure: false, point: { x: 1728, y: 600 } })
  })

  it('finds the icon under the point when it has no words', () => {
    const got = aim(terminal, { x: (1515 / 1920) * 1000, y: (130 / 1200) * 1000 })
    expect(got.control!.name).toBe('Close')
  })

  it('points at nothing for a shortcut', () => {
    expect(aim(page, { action: 'keys', keys: ['Win+R'], x: 10, y: 10 }).point).toBeNull()
  })

  it('sends back a click with no place and no name', () => {
    expect(aim(page, {}).doubt).toBeTruthy()
  })
})

describe('aimAgain', () => {
  const create = aim(page, { target: 'Create repository', x: 565, y: 683 })

  it('follows a control that has moved', () => {
    const moved = { ...page, controls: page.controls.map((one) => ({ ...one, y: one.y + 60 })) }
    expect(aimAgain(create, step({}), moved, size)!.box!.y).toBe(860)
  })

  it('gives up when it has gone, so the next step is thought about again', () => {
    expect(aimAgain(create, step({}), terminal, size)).toBeNull()
  })

  it('keeps to the line being typed on, and does not light up the whole terminal', () => {
    const type = { action: 'type' as const, target: 'Command Prompt', text: 'dir', submit: true }
    const lower = { ...terminal, caret: { ...terminal.caret!, y: 320 } }
    const again = aimAgain(aim(terminal, type), step(type), lower, size)!
    expect(again.box!.y).toBe(315)
    expect(again.box!.height).toBeLessThan(40)
  })

  it('finds the second of two boxes, whatever has the keyboard by then', () => {
    const type = { action: 'type' as const, control: numberOf(page, 'Description', 'Edit'), text: 'My project' }
    expect(aimAgain(aim(page, type), step(type), page, size)!.control!.name).toBe('Description')
    const gone = { ...page, controls: page.controls.filter((one) => one.name !== 'Description') }
    expect(aimAgain(aim(page, type), step(type), gone, size)).toBeNull()
  })

  it('never carries over a place that was only a guess', () => {
    const rough = aim({ ...page, controls: [] }, { x: 500, y: 500 })
    expect(aimAgain(rough, step({}), page, size)).toBeNull()
  })
})

describe('hitTarget', () => {
  const create = aim(page, { target: 'Create repository', x: 565, y: 683 })

  it('takes anywhere on the control, edges included', () => {
    expect(hitTarget({ x: 1004, y: 838 }, create)).toBe(true)
  })

  it('does not take the button beside it', () => {
    expect(hitTarget({ x: 970, y: 820 }, create)).toBe(false)
  })

  it('is looser where the edges are not known', () => {
    const rough = aim({ ...page, controls: [] }, { x: 500, y: 500 })
    expect(hitTarget({ x: 1000, y: 620 }, rough)).toBe(true)
    expect(hitTarget({ x: 1100, y: 620 }, rough)).toBe(false)
  })
})

/** Types like a person: each key down and up, a moment apart. */
function typeKeys(watcher: StepWatcher, keys: string[], start = 0): StepVerdict | null {
  let now = start
  for (const key of keys) {
    const parts = key.split('+')
    let verdict: StepVerdict | null = null
    for (const part of parts) verdict = watcher.input({ type: 'keydown', key: part }, (now += 20)) ?? verdict
    for (const part of [...parts].reverse()) verdict = watcher.input({ type: 'keyup', key: part }, (now += 20)) ?? verdict
    if (verdict) return verdict
  }
  return null
}
const letters = (text: string): string[] =>
  [...text].map((one) => (one === ' ' ? 'Space' : one === '-' ? 'Minus' : one.toUpperCase()))
const clickAt = (watcher: StepWatcher, x: number, y: number, now = 0, button = 1, slip = 0): StepVerdict | null => {
  watcher.input({ type: 'mousedown', x, y, button }, now)
  return watcher.input({ type: 'mouseup', x: x + slip, y, button }, now + 60)
}

describe('createStepWatcher: typing', () => {
  const command = { action: 'type' as const, text: 'python --version', submit: true }

  it('does not move on at the space in the middle of a command', () => {
    const watcher = createStepWatcher(command)
    expect(typeKeys(watcher, letters('python --version'))).toBeNull()
    expect(watcher.quietAfter()).toBeNull()
    expect(watcher.progress()).toEqual({ typed: 16, needsEnter: true })
    expect(typeKeys(watcher, ['Enter'])).toEqual({ kind: 'done', how: 'typed' })
  })

  it('counts letters as they come, and takes them back with Backspace', () => {
    const watcher = createStepWatcher(command)
    typeKeys(watcher, [...letters('pyt'), 'Backspace'])
    expect(watcher.progress()).toEqual({ typed: 2, needsEnter: false })
  })

  it('counts a capital once', () => {
    const watcher = createStepWatcher({ action: 'type', text: 'Hi', submit: false })
    typeKeys(watcher, ['Shift+H', 'I'])
    expect(watcher.progress().typed).toBe(2)
  })

  it('settles by itself when there is no Enter to wait for', () => {
    const watcher = createStepWatcher({ action: 'type', text: 'demo', submit: false })
    typeKeys(watcher, letters('dem'))
    expect(watcher.quietAfter()).toBeNull()
    typeKeys(watcher, letters('o'))
    expect(watcher.quietAfter()).toBeGreaterThan(0)
    expect(watcher.quiet()).toEqual({ kind: 'done', how: 'typed' })
  })

  it('accepts a paste as the whole thing', () => {
    const watcher = createStepWatcher(command)
    typeKeys(watcher, ['Ctrl+V'])
    expect(watcher.progress()).toEqual({ typed: 16, needsEnter: true })
  })

  it('counts new lines, in code with more than one', () => {
    const watcher = createStepWatcher({ action: 'type', text: 'a = 1\nb = 2', submit: false })
    typeKeys(watcher, ['A', 'Space', 'Equal', 'Space', '1', 'Enter', 'B', 'Space', 'Equal', 'Space', '2'])
    expect(watcher.progress().typed).toBe(11)
    expect(watcher.quiet()).toEqual({ kind: 'done', how: 'typed' })
  })

  it('gives an editor that closes brackets itself the benefit of the doubt, slowly', () => {
    const all = createStepWatcher({ action: 'type', text: 'print("hi")', submit: false })
    const most = createStepWatcher({ action: 'type', text: 'print("hi")', submit: false })
    const some = createStepWatcher({ action: 'type', text: 'print("hi")', submit: false })
    typeKeys(all, letters('printxxhixx'))
    typeKeys(most, letters('printxxhi'))
    typeKeys(some, letters('print'))
    expect(most.quietAfter()!).toBeGreaterThan(all.quietAfter()!)
    expect(some.quietAfter()).toBeNull()
  })

  it('waits for a longer pause when the words are their own', () => {
    const known = createStepWatcher({ action: 'type', text: 'a', submit: false })
    const own = createStepWatcher({ action: 'type', submit: false })
    typeKeys(known, ['A'])
    typeKeys(own, ['A'])
    expect(own.quietAfter()!).toBeGreaterThan(known.quietAfter()!)
  })

  it('ignores clicks, so clicking into the box is not the step done', () => {
    expect(clickAt(createStepWatcher(command), 10, 10)).toBeNull()
  })
})

describe('createStepWatcher: clicking', () => {
  it('sees a click from a hand that moved a little', () => {
    expect(clickAt(createStepWatcher({ action: 'click' }), 100, 100, 0, 1, 5)).toMatchObject({ kind: 'clicked', x: 105 })
  })

  it('does not take a drag for a click', () => {
    expect(clickAt(createStepWatcher({ action: 'click' }), 100, 100, 0, 1, 80)).toBeNull()
  })

  it('wants the button that was asked for', () => {
    expect(clickAt(createStepWatcher({ action: 'right_click' }), 1, 1, 0, 1)).toBeNull()
    expect(clickAt(createStepWatcher({ action: 'right_click' }), 1, 1, 0, 2)).toMatchObject({ kind: 'clicked' })
    expect(clickAt(createStepWatcher({ action: 'click' }), 1, 1, 0, 2)).toBeNull()
  })

  it('wants both halves of a double-click', () => {
    const watcher = createStepWatcher({ action: 'double_click' })
    expect(clickAt(watcher, 1, 1, 1000)).toBeNull()
    expect(clickAt(watcher, 1, 1, 1200)).toMatchObject({ kind: 'clicked' })
    const slow = createStepWatcher({ action: 'double_click' })
    clickAt(slow, 1, 1, 1000)
    expect(clickAt(slow, 1, 1, 3000)).toBeNull()
  })

  it('does not move on for Space or Enter', () => {
    expect(typeKeys(createStepWatcher({ action: 'click' }), ['Space', 'Enter', 'A'])).toBeNull()
  })
})

describe('createStepWatcher: the rest', () => {
  it('moves on from any step at a tap of Ctrl, but not at a shortcut with it', () => {
    for (const action of ['click', 'type', 'keys', 'scroll', 'look'] as const) {
      expect(typeKeys(createStepWatcher({ action, keys: ['Win+R'] }), ['Ctrl']), action).toEqual({ kind: 'done', how: 'told' })
      expect(typeKeys(createStepWatcher({ action, keys: ['Win+R'] }), ['Ctrl+C']), action).toBeNull()
    }
  })

  it('does not take Ctrl held for a click as a tap', () => {
    const watcher = createStepWatcher({ action: 'type', text: 'x', submit: true })
    watcher.input({ type: 'keydown', key: 'Ctrl' }, 0)
    clickAt(watcher, 5, 5, 10)
    expect(watcher.input({ type: 'keyup', key: 'Ctrl' }, 100)).toBeNull()
  })

  it('waits for the shortcut itself, and nothing more or less', () => {
    const keys = ['Ctrl+Shift+S']
    expect(typeKeys(createStepWatcher({ action: 'keys', keys }), ['Ctrl+S'])).toBeNull()
    expect(typeKeys(createStepWatcher({ action: 'keys', keys }), ['Ctrl+Shift+S'])).toEqual({ kind: 'done', how: 'pressed' })
  })

  it('takes shortcuts one after another, in order', () => {
    const watcher = createStepWatcher({ action: 'keys', keys: ['Ctrl+K', 'Ctrl+S'] })
    expect(typeKeys(watcher, ['Ctrl+S', 'Ctrl+K'])).toBeNull()
    expect(typeKeys(watcher, ['Ctrl+S'], 500)).toEqual({ kind: 'done', how: 'pressed' })
  })

  it('knows the Windows key on its own from the Windows key held', () => {
    expect(typeKeys(createStepWatcher({ action: 'keys', keys: ['Win'] }), ['Win'])).toEqual({ kind: 'done', how: 'pressed' })
    expect(typeKeys(createStepWatcher({ action: 'keys', keys: ['Win'] }), ['Win+E'])).toBeNull()
  })

  it('waits for scrolling to stop', () => {
    const watcher = createStepWatcher({ action: 'scroll' })
    expect(watcher.quietAfter()).toBeNull()
    watcher.input({ type: 'wheel' }, 0)
    expect(watcher.quietAfter()).toBeGreaterThan(0)
    expect(watcher.quiet()).toEqual({ kind: 'done', how: 'scrolled' })
  })
})

describe('parseCombo', () => {
  it('reads shortcuts however they are written', () => {
    expect(parseCombo('Ctrl+Shift+S')).toEqual({ mods: new Set(['Ctrl', 'Shift']), key: 'S' })
    expect(parseCombo('windows + r')).toEqual({ mods: new Set(['Win']), key: 'R' })
    expect(parseCombo('F5')).toEqual({ mods: new Set(), key: 'F5' })
    expect(parseCombo('Alt+Left arrow')).toEqual({ mods: new Set(['Alt']), key: 'ArrowLeft' })
  })

  it('refuses what cannot be watched for, or already means something here', () => {
    for (const text of ['Escape', 'Ctrl', 'Fn+Brightness', 'A+B', '']) expect(parseCombo(text), text).toBeNull()
  })
})

describe('changedShare', () => {
  const picture = (fill: number): Uint8Array => new Uint8Array(400).fill(fill)

  it('is nothing for the same picture, and everything for another', () => {
    expect(changedShare(picture(20), picture(20))).toBe(0)
    expect(changedShare(picture(20), picture(24))).toBe(0)
    expect(changedShare(picture(20), picture(200))).toBe(1)
  })

  it('counts the part that moved', () => {
    const after = picture(20)
    after.fill(200, 0, 40)
    expect(changedShare(picture(20), after)).toBeCloseTo(0.1)
  })
})

describe('placeCard', () => {
  const card = { width: 380, height: 190 }
  const screen = { width: 1536, height: 960 }
  const covers = (a: { x: number; y: number }, box: { x: number; y: number; width: number; height: number }): boolean =>
    a.x < box.x + box.width && a.x + card.width > box.x && a.y < box.y + box.height && a.y + card.height > box.y

  it('never covers what it is talking about, wherever that is', () => {
    for (let x = 0; x <= 1436; x += 91) {
      for (let y = 0; y <= 920; y += 46) {
        const box = { x, y, width: 100, height: 40 }
        const spot = placeCard(card, box, screen)
        expect(covers(spot, box), `${x},${y}`).toBe(false)
        expect(spot.x).toBeGreaterThanOrEqual(0)
        expect(spot.y).toBeGreaterThanOrEqual(0)
        expect(spot.x + card.width).toBeLessThanOrEqual(screen.width)
        expect(spot.y + card.height).toBeLessThanOrEqual(screen.height)
      }
    }
  })

  it('leaves the line being typed on alone', () => {
    const line = { x: 450, y: 210, width: 900, height: 30 }
    expect(covers(placeCard(card, line, screen), line)).toBe(false)
  })

  it('sits at the foot of the screen when there is nothing to point at', () => {
    expect(placeCard(card, null, screen)).toMatchObject({ x: 578, side: 'foot' })
  })

  it('stays on screen beside something that fills it', () => {
    const spot = placeCard(card, { x: 0, y: 0, width: 1536, height: 960 }, screen)
    expect(spot.x + card.width).toBeLessThanOrEqual(1536)
    expect(spot.y + card.height).toBeLessThanOrEqual(960)
  })
})

describe('whereabouts', () => {
  it('says it the way a person would', () => {
    expect(whereabouts({ x: 1800, y: 50 }, size)).toBe('at the top right of the screen')
    expect(whereabouts({ x: 960, y: 1150 }, size)).toBe('at the bottom of the screen')
    expect(whereabouts({ x: 960, y: 600 }, size)).toBe('in the middle of the screen')
    expect(whereabouts({ x: 1800, y: 600 }, size)).toBe('on the right of the screen')
  })
})
