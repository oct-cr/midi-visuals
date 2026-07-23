import { describe, expect, it } from 'vitest'
import { createDemoNoteEvent, noteName } from './performance'

describe('performance event helpers', () => {
  it('creates note-on and note-off demo events through the shared contract', () => {
    expect(createDemoNoteEvent(true, 48, 104)).toEqual({
      kind: 'noteon',
      device: 'Keyboard',
      channel: 1,
      note: 48,
      velocity: 104,
    })
    expect(createDemoNoteEvent(false, 48, 0)).toEqual({
      kind: 'noteoff',
      device: 'Keyboard',
      channel: 1,
      note: 48,
      velocity: 0,
    })
  })

  it('labels supported notes and degrades safely for invalid input', () => {
    expect(noteName(48)).toBe('C2')
    expect(noteName(60)).toBe('C3')
    expect(noteName(-1)).toBe('?-3')
  })
})
