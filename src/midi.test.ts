import { describe, expect, it, vi } from 'vitest'
import {
  decodeMidiMessage,
  initMidi,
  type MidiCallbacks,
  type MidiAccessRequester,
} from './midi'

class FakeInput {
  readonly id: string
  readonly name: string | null
  onmidimessage: ((event: MIDIMessageEvent) => void) | null = null
  readonly open = vi.fn(async () => this as unknown as MIDIInput)
  readonly close = vi.fn(async () => this as unknown as MIDIInput)

  constructor(id: string, name: string | null = id) {
    this.id = id
    this.name = name
  }

  emit(data: number[]) {
    this.onmidimessage?.({ data: new Uint8Array(data) } as MIDIMessageEvent)
  }
}

function createAccess(inputs: FakeInput[]) {
  const inputMap = new Map(
    inputs.map((input) => [input.id, input as unknown as MIDIInput]),
  )
  const access = {
    inputs: inputMap,
    onstatechange: null,
  } as unknown as MIDIAccess
  return { access, inputMap }
}

function createCallbacks() {
  return {
    onEvent: vi.fn<MidiCallbacks['onEvent']>(),
    onDevicesChanged: vi.fn<MidiCallbacks['onDevicesChanged']>(),
    onError: vi.fn<MidiCallbacks['onError']>(),
  }
}

describe('decodeMidiMessage', () => {
  it('decodes the supported channel messages', () => {
    const cases = [
      [
        [0x90, 60, 127],
        { kind: 'noteon', channel: 1, note: 60, velocity: 127 },
      ],
      [[0x9f, 127, 1], { kind: 'noteon', channel: 16, note: 127, velocity: 1 }],
      [[0x90, 60, 0], { kind: 'noteoff', channel: 1, note: 60, velocity: 0 }],
      [[0x80, 60, 44], { kind: 'noteoff', channel: 1, note: 60, velocity: 44 }],
      [[0xbf, 7, 99], { kind: 'cc', channel: 16, controller: 7, value: 99 }],
    ] as const

    for (const [bytes, expected] of cases) {
      expect(decodeMidiMessage(new Uint8Array(bytes), 'Controller')).toEqual({
        ...expected,
        device: 'Controller',
      })
    }
  })

  it('decodes MIDI clock and transport messages', () => {
    const cases = [
      [0xf8, { kind: 'clock', device: 'Clock' }],
      [0xfa, { kind: 'transport', device: 'Clock', action: 'start' }],
      [0xfb, { kind: 'transport', device: 'Clock', action: 'continue' }],
      [0xfc, { kind: 'transport', device: 'Clock', action: 'stop' }],
    ] as const

    for (const [status, expected] of cases) {
      expect(decodeMidiMessage(new Uint8Array([status]), 'Clock')).toEqual(
        expected,
      )
    }
  })

  it('preserves malformed or unsupported bytes for diagnostics', () => {
    const cases = [
      [],
      [0x40],
      [0x90],
      [0x90, 60],
      [0x90, 200, 10],
      [0xe0, 1, 2],
    ]

    for (const bytes of cases) {
      const source = new Uint8Array(bytes)
      const result = decodeMidiMessage(source, 'Unknown')
      expect(result.kind).toBe('other')
      if (result.kind === 'other') {
        expect([...result.data]).toEqual(bytes)
        expect(result.data).not.toBe(source)
      }
    }
  })
})

describe('initMidi', () => {
  it('enumerates, decodes, hot-plugs, closes, and disposes inputs', async () => {
    const first = new FakeInput('first', 'Primary MIDI Controller')
    const fallbackName = new FakeInput('fallback-id', null)
    const { access, inputMap } = createAccess([first, fallbackName])
    const callbacks = createCallbacks()
    const requester: MidiAccessRequester = vi.fn(async () => access)

    const connection = await initMidi(callbacks, requester)
    expect(connection.accessGranted).toBe(true)
    expect(requester).toHaveBeenCalledWith({ sysex: false })
    expect(first.open).toHaveBeenCalledOnce()
    expect(callbacks.onDevicesChanged).toHaveBeenLastCalledWith([
      'Primary MIDI Controller',
      'fallback-id',
    ])

    first.emit([0x90, 60, 100])
    expect(callbacks.onEvent).toHaveBeenCalledWith({
      kind: 'noteon',
      device: 'Primary MIDI Controller',
      channel: 1,
      note: 60,
      velocity: 100,
    })

    inputMap.delete(first.id)
    access.onstatechange?.({} as MIDIConnectionEvent)
    await vi.waitFor(() => expect(first.close).toHaveBeenCalledOnce())
    expect(first.onmidimessage).toBeNull()

    const added = new FakeInput('added', 'Hot-plugged')
    inputMap.set(added.id, added as unknown as MIDIInput)
    access.onstatechange?.({} as MIDIConnectionEvent)
    await vi.waitFor(() =>
      expect(callbacks.onDevicesChanged).toHaveBeenLastCalledWith([
        'fallback-id',
        'Hot-plugged',
      ]),
    )

    connection.dispose()
    connection.dispose()
    expect(fallbackName.close).toHaveBeenCalledOnce()
    expect(added.close).toHaveBeenCalledOnce()
    fallbackName.emit([0x90, 64, 100])
    expect(callbacks.onEvent).toHaveBeenCalledOnce()
  })

  it('does not report failed opens and retries them on a later state change', async () => {
    const input = new FakeInput('broken')
    input.open.mockRejectedValueOnce(new Error('open failed'))
    const { access, inputMap } = createAccess([input])
    const callbacks = createCallbacks()
    const connection = await initMidi(callbacks, async () => access)
    expect(callbacks.onError).toHaveBeenCalledWith(
      expect.stringContaining('Could not open'),
    )
    expect(callbacks.onDevicesChanged).toHaveBeenLastCalledWith([])

    access.onstatechange?.({} as MIDIConnectionEvent)
    await vi.waitFor(() =>
      expect(callbacks.onDevicesChanged).toHaveBeenLastCalledWith(['broken']),
    )

    input.close.mockRejectedValueOnce(new Error('close failed'))
    inputMap.clear()
    access.onstatechange?.({} as MIDIConnectionEvent)
    await vi.waitFor(() =>
      expect(callbacks.onError).toHaveBeenCalledWith(
        expect.stringContaining('Could not close'),
      ),
    )
    connection.dispose()
  })

  it('closes an input whose open resolves after the device was removed', async () => {
    const input = new FakeInput('late')
    let resolveOpen: ((port: MIDIInput) => void) | undefined
    input.open.mockImplementationOnce(
      () =>
        new Promise<MIDIInput>((resolve) => {
          resolveOpen = resolve
        }),
    )
    const { access, inputMap } = createAccess([input])
    const callbacks = createCallbacks()
    const connectionPromise = initMidi(callbacks, async () => access)
    await vi.waitFor(() => expect(input.open).toHaveBeenCalledOnce())

    inputMap.clear()
    access.onstatechange?.({} as MIDIConnectionEvent)
    resolveOpen?.(input as unknown as MIDIInput)
    const connection = await connectionPromise

    expect(input.onmidimessage).toBeNull()
    expect(input.close).toHaveBeenCalled()
    expect(callbacks.onDevicesChanged).toHaveBeenLastCalledWith([])
    connection.dispose()
  })
})
