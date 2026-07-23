import type { PerformanceEvent } from './performance'

export interface MidiCallbacks {
  onEvent: (event: PerformanceEvent) => void
  /** Called whenever the set of connected inputs changes, including initially. */
  onDevicesChanged: (deviceNames: string[]) => void
  onError: (message: string) => void
}

export interface MidiConnection {
  readonly accessGranted: boolean
  dispose(): void
}

export type MidiAccessRequester = (options: MIDIOptions) => Promise<MIDIAccess>

const NOOP_CONNECTION: MidiConnection = {
  accessGranted: false,
  dispose() {},
}

function asOther(data: Uint8Array, device: string): PerformanceEvent {
  return { kind: 'other', device, data: new Uint8Array(data) }
}

export function decodeMidiMessage(
  data: Uint8Array,
  device: string,
): PerformanceEvent {
  const status = data[0]
  if (status === undefined || status < 0x80) return asOther(data, device)

  if (status === 0xf8) return { kind: 'clock', device }
  if (status === 0xfa) return { kind: 'transport', device, action: 'start' }
  if (status === 0xfb) return { kind: 'transport', device, action: 'continue' }
  if (status === 0xfc) return { kind: 'transport', device, action: 'stop' }

  const type = status & 0xf0
  const channel = (status & 0x0f) + 1
  const firstDataByte = data[1]
  const secondDataByte = data[2]

  const hasValidPair =
    firstDataByte !== undefined &&
    secondDataByte !== undefined &&
    firstDataByte <= 0x7f &&
    secondDataByte <= 0x7f

  if (!hasValidPair) return asOther(data, device)

  if (type === 0x90 && secondDataByte > 0) {
    return {
      kind: 'noteon',
      device,
      channel,
      note: firstDataByte,
      velocity: secondDataByte,
    }
  }
  if (type === 0x80 || (type === 0x90 && secondDataByte === 0)) {
    return {
      kind: 'noteoff',
      device,
      channel,
      note: firstDataByte,
      velocity: secondDataByte,
    }
  }
  if (type === 0xb0) {
    return {
      kind: 'cc',
      device,
      channel,
      controller: firstDataByte,
      value: secondDataByte,
    }
  }
  return asOther(data, device)
}

export async function initMidi(
  callbacks: MidiCallbacks,
  requestAccess?: MidiAccessRequester,
): Promise<MidiConnection> {
  const nativeRequester = navigator.requestMIDIAccess?.bind(navigator)
  const requester = requestAccess ?? nativeRequester

  if (!requester) {
    callbacks.onError('Web MIDI is unavailable in this browser.')
    return NOOP_CONNECTION
  }

  let access: MIDIAccess
  try {
    access = await requester({ sysex: false })
  } catch (error) {
    callbacks.onError(`MIDI access denied: ${String(error)}`)
    return NOOP_CONNECTION
  }

  let disposed = false
  const attachedInputs = new Set<MIDIInput>()
  const openingInputs = new Set<MIDIInput>()

  const closeInput = (input: MIDIInput) => {
    input.onmidimessage = null
    void input.close().catch((error: unknown) => {
      if (!disposed)
        callbacks.onError(`Could not close MIDI input: ${String(error)}`)
    })
  }

  const publishDevices = () => {
    callbacks.onDevicesChanged(
      [...attachedInputs].map((input) => input.name ?? input.id),
    )
  }

  const syncInputs = async () => {
    if (disposed) return

    const currentInputs = new Set(access.inputs.values())
    for (const input of attachedInputs) {
      if (!currentInputs.has(input)) {
        attachedInputs.delete(input)
        closeInput(input)
      }
    }
    for (const input of openingInputs) {
      if (!currentInputs.has(input)) {
        openingInputs.delete(input)
        closeInput(input)
      }
    }

    const openTasks: Promise<void>[] = []
    for (const input of currentInputs) {
      if (attachedInputs.has(input) || openingInputs.has(input)) continue

      openingInputs.add(input)
      input.onmidimessage = (message) => {
        if (!disposed && message.data) {
          callbacks.onEvent(
            decodeMidiMessage(message.data, input.name ?? input.id),
          )
        }
      }
      openTasks.push(
        input.open().then(
          () => {
            const wasOpening = openingInputs.delete(input)
            const stillPresent = [...access.inputs.values()].includes(input)
            if (!wasOpening || disposed || !stillPresent) {
              closeInput(input)
              return
            }
            attachedInputs.add(input)
          },
          (error: unknown) => {
            if (!openingInputs.delete(input)) return
            input.onmidimessage = null
            if (!disposed)
              callbacks.onError(`Could not open MIDI input: ${String(error)}`)
          },
        ),
      )
    }

    await Promise.all(openTasks)
    if (!disposed) publishDevices()
  }

  access.onstatechange = () => void syncInputs()
  await syncInputs()

  return {
    accessGranted: true,
    dispose() {
      if (disposed) return
      disposed = true
      access.onstatechange = null
      for (const input of attachedInputs) closeInput(input)
      for (const input of openingInputs) closeInput(input)
      attachedInputs.clear()
      openingInputs.clear()
    },
  }
}
