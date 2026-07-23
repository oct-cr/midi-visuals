export type PerformanceEvent =
  | {
      kind: 'noteon'
      device: string
      channel: number
      note: number
      velocity: number
    }
  | {
      kind: 'noteoff'
      device: string
      channel: number
      note: number
      velocity: number
    }
  | {
      kind: 'cc'
      device: string
      channel: number
      controller: number
      value: number
    }
  | { kind: 'clock'; device: string }
  | { kind: 'transport'; device: string; action: 'start' | 'continue' | 'stop' }
  | { kind: 'other'; device: string; data: Uint8Array }

export function createDemoNoteEvent(
  active: boolean,
  note: number,
  velocity: number,
): PerformanceEvent {
  return {
    kind: active ? 'noteon' : 'noteoff',
    device: 'Keyboard',
    channel: 1,
    note,
    velocity,
  }
}

const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const

export function noteName(note: number): string {
  const pitchClass = NOTE_NAMES[note % NOTE_NAMES.length] ?? '?'
  return `${pitchClass}${Math.floor(note / NOTE_NAMES.length) - 2}`
}
