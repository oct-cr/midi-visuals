import './style.css'
import { createBrowserDisplay, type DisplayAction } from './browser-display'
import { initMidi, type MidiConnection } from './midi'
import type { PerformanceEvent } from './performance'
import { createVisualizer, type VisualizerInput } from './visualizer'

function startApplication(): () => void {
  const visualizer = createVisualizer()
  let disposed = false
  let midiConnection: MidiConnection | undefined
  let midiGeneration = 0
  let activeMidiGeneration: number | undefined
  let midiAttempt: Promise<void> | undefined

  const presentVisual = (input: VisualizerInput) => {
    display.present({
      type: 'visual',
      update: visualizer.dispatch(input, performance.now()),
    })
  }

  const presentPerformanceEvent = (event: PerformanceEvent) => {
    presentVisual({ type: 'performance', event })
  }

  const runMidiConnection = async () => {
    const generation = ++midiGeneration
    display.present({ type: 'midi-pending', pending: true })
    display.present({
      type: 'session',
      message: 'Requesting MIDI access…',
    })

    const isCurrentAttempt = () => !disposed && generation === midiGeneration
    const canReceive = () =>
      !disposed &&
      (generation === midiGeneration || generation === activeMidiGeneration)
    const connection = await initMidi({
      onEvent: (event) => {
        if (canReceive()) presentPerformanceEvent(event)
      },
      onDevicesChanged: (names) => {
        if (canReceive()) display.present({ type: 'devices', names })
      },
      onError: (message) => {
        if (canReceive())
          display.present({
            type: 'error',
            message,
          })
      },
    })

    if (!isCurrentAttempt()) {
      connection.dispose()
      return
    }
    if (connection.accessGranted) {
      const previousConnection = midiConnection
      midiConnection = connection
      activeMidiGeneration = generation
      previousConnection?.dispose()
    } else {
      connection.dispose()
    }
  }

  const connectMidi = () => {
    if (midiAttempt) return midiAttempt
    const attempt = runMidiConnection().finally(() => {
      if (midiAttempt !== attempt) return
      midiAttempt = undefined
      if (!disposed) display.present({ type: 'midi-pending', pending: false })
    })
    midiAttempt = attempt
    return attempt
  }

  const handleAction = (action: DisplayAction) => {
    switch (action.type) {
      case 'connect-midi':
        void connectMidi()
        break
      case 'performance':
        presentPerformanceEvent(action.event)
        break
      case 'command':
        presentVisual({ type: 'command', command: action.command })
        break
    }
  }

  const display = createBrowserDisplay({ onAction: handleAction })
  const reducedMotionQuery = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  )
  const updateReducedMotion = () => {
    presentVisual({
      type: 'command',
      command: {
        type: 'set-reduced-motion',
        enabled: reducedMotionQuery.matches,
      },
    })
  }

  display.present({
    type: 'visual',
    update: { view: visualizer.snapshot(performance.now()) },
  })
  display.present({
    type: 'session',
    message: 'Starting MIDI…',
  })
  updateReducedMotion()
  reducedMotionQuery.addEventListener('change', updateReducedMotion)
  void connectMidi()

  return () => {
    if (disposed) return
    disposed = true
    midiGeneration++
    activeMidiGeneration = undefined
    reducedMotionQuery.removeEventListener('change', updateReducedMotion)
    midiConnection?.dispose()
    display.dispose()
  }
}

let disposeApplication: (() => void) | undefined = startApplication()

const handlePageHide = () => {
  disposeApplication?.()
  disposeApplication = undefined
}
const handlePageShow = (event: PageTransitionEvent) => {
  if (event.persisted && !disposeApplication)
    disposeApplication = startApplication()
}

window.addEventListener('pagehide', handlePageHide)
window.addEventListener('pageshow', handlePageShow)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposeApplication?.()
    window.removeEventListener('pagehide', handlePageHide)
    window.removeEventListener('pageshow', handlePageShow)
  })
}
