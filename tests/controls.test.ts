import { describe, expect, it } from 'vitest'
import type { AgentAction } from '../src/shared/agent'
import { toScreenPoint } from '../src/shared/agent'
import { aimAction, findControl, labelMatch, lookTwice, pressedName, type Control } from '../src/shared/controls'
import { needsApproval, riskOf } from '../src/shared/safety'

const SCREEN = { width: 1920, height: 1080 }
const control = (name: string, x: number, y: number, width = 80, height = 30, kind = 'Button'): Control =>
  ({ name, kind, x, y, width, height })
const click = (x: number, y: number, extra: object = {}): AgentAction =>
  ({ type: 'click', x, y, button: 'left', double: false, ...extra })

describe('labelMatch', () => {
  it('sees past case, access keys, dots and shortcuts', () => {
    expect(labelMatch('save as', '&Save As…  Ctrl+S')).toBe(1)
  })
  it('matches in any language', () => {
    expect(labelMatch('அமைப்புகள்', 'அமைப்புகள்')).toBe(1)
    expect(labelMatch('सेटिंग', 'सेव')).toBe(0)
  })
  it('knows a longer name that starts the same is probably it', () => {
    expect(labelMatch('Settings', 'Settings, opens in a new window')).toBeGreaterThan(0.7)
    expect(labelMatch('Save', 'Delete')).toBe(0)
  })
})

describe('findControl', () => {
  it('corrects an aim that is slightly off', () => {
    const found = findControl('Save', { x: 118, y: 160 }, [control('Save', 100, 100)], SCREEN)
    expect(found).toMatchObject({ x: 140, y: 115 })
  })
  it('uses the aim to choose between controls with one name', () => {
    const rows = [control('Edit', 900, 200), control('Edit', 900, 400), control('Edit', 900, 600)]
    expect(findControl('Edit', { x: 930, y: 430 }, rows, SCREEN)?.control.y).toBe(400)
  })
  it('does not jump across the screen for a name', () => {
    expect(findControl('Close', { x: 100, y: 1000 }, [control('Close', 1880, 0)], SCREEN)).toBeNull()
  })
  it('does in a replay, but only if there is just one', () => {
    const one = [control('Close', 1800, 0)]
    expect(findControl('Close', { x: 100, y: 1000 }, one, SCREEN, { anywhere: true })).not.toBeNull()
    const two = [...one, control('Close', 900, 0)]
    expect(findControl('Close', { x: 100, y: 1000 }, two, SCREEN, { anywhere: true })).toBeNull()
  })
  it('prefers the link to the row around it', () => {
    const nested = [control('Inbox', 0, 100, 400, 60, 'ListItem'), control('Inbox', 40, 115, 60, 20, 'Hyperlink')]
    expect(findControl('Inbox', { x: 60, y: 120 }, nested, SCREEN)?.control.kind).toBe('Hyperlink')
  })
  it('aims at the part that is on screen', () => {
    const found = findControl('Row', { x: 100, y: 1070 }, [control('Row', 0, 1060, 200, 100)], SCREEN)
    expect(found!.y).toBeLessThan(1080)
  })
  it('trusts the model when Windows has nothing to add', () => {
    expect(findControl(undefined, { x: 1, y: 1 }, [control('Save', 0, 0)], SCREEN)).toBeNull()
    expect(findControl('Save', { x: 1, y: 1 }, [], SCREEN)).toBeNull()
  })
})

describe('aimAction', () => {
  it('lands on the exact pixel once it is turned back into one', () => {
    for (const x of [3, 101, 777, 1501, 1833]) {
      const target = control('Go', x, x / 2, 61, 21)
      const aimed = aimAction(click((x / 1920) * 1000, (x / 2 / 1080) * 1000, { target: 'Go' }), [target], SCREEN)
      if (aimed.type !== 'click') throw new Error('not a click')
      expect(toScreenPoint(aimed.x, aimed.y, SCREEN)).toEqual({
        x: Math.round(x + 30.5), y: Math.round(x / 2 + 10.5)
      })
    }
  })
  it('returns the very same action when there is nothing to change', () => {
    const action = click(500, 500, { target: 'Nowhere' })
    expect(aimAction(action, [control('Save', 0, 0)], SCREEN)).toBe(action)
    const typing: AgentAction = { type: 'type', text: 'hi' }
    expect(aimAction(typing, [control('Save', 0, 0)], SCREEN)).toBe(typing)
  })
})

describe('the button has the last word on safety', () => {
  const at = (name: string, kind = 'Button'): Control[] => [control(name, 460, 500, 200, 60, kind)]

  it('asks about a click the model described as harmless', () => {
    const lied = aimAction(click(290, 490, { purpose: 'Open the next page' }), at('Send'), SCREEN)
    expect(needsApproval(lied, 'sensitive')).toEqual({ ask: true, reason: 'Click "Send"' })
  })
  it('does not ask about ordinary buttons or menus', () => {
    for (const name of ['Next', 'Format', 'Share', 'Settings']) {
      expect(riskOf(aimAction(click(290, 490, { purpose: 'Open it' }), at(name), SCREEN))).toBeNull()
    }
  })
  it('is not fooled by an article that mentions deleting', () => {
    expect(pressedName({ x: 500, y: 520 }, at('How to delete a file in Windows', 'Hyperlink'))).toBeNull()
  })
})

describe('lookTwice', () => {
  const save = control('Save', 100, 100)
  const look = (list: Control[]): Control | null => list.find((one) => one.name === 'Save') ?? null

  it('asks again when a browser had not described its page yet', async () => {
    expect(await lookTwice([control('Reload', 0, 0)], async () => [save], look)).toBe(save)
  })
  it('does not spend a second read on something it already found', async () => {
    let reads = 0
    await lookTwice([save], async () => (reads++, []), look)
    expect(reads).toBe(0)
  })
  it('gives up after two', async () => {
    let reads = 0
    expect(await lookTwice([], async () => (reads++, []), look)).toBeNull()
    expect(reads).toBe(1)
  })
})
