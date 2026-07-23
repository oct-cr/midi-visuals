import { APP_CONFIG } from './config'
import { createDemoNoteEvent, type PerformanceEvent } from './performance'
import type { VisualCommand, VisualUpdate, VisualView } from './visualizer'

export type DisplayAction =
  | { type: 'connect-midi' }
  | { type: 'performance'; event: PerformanceEvent }
  | { type: 'command'; command: VisualCommand }

export type DisplayMessage =
  | { type: 'visual'; update: VisualUpdate }
  | { type: 'session'; message: string }
  | { type: 'devices'; names: readonly string[] }
  | { type: 'midi-pending'; pending: boolean }
  | { type: 'error'; message: string }

export interface BrowserDisplay {
  present(message: DisplayMessage): void
  dispose(): void
}

export interface BrowserDisplayOptions {
  onAction: (action: DisplayAction) => void
}

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing required element: ${selector}`)
  return element
}

export function createBrowserDisplay(
  options: BrowserDisplayOptions,
): BrowserDisplay {
  const canvas = requiredElement<HTMLCanvasElement>('#stage')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D rendering is not available')

  const welcomeElement = requiredElement<HTMLElement>('#welcome')
  const commandGuideElement = requiredElement<HTMLElement>('#command-guide')
  const logElement = requiredElement<HTMLDivElement>('#log')
  const statusElement = requiredElement<HTMLDivElement>('#status')
  const fpsElement = requiredElement<HTMLDivElement>('#fps')
  const safeModeElement = requiredElement<HTMLElement>('#safe-mode-command')
  const welcomeMidiButton = requiredElement<HTMLButtonElement>('#connect-midi')

  const lifecycleController = new AbortController()
  const listenerOptions = { signal: lifecycleController.signal }
  const activeKeys = new Set<string>()
  let view: VisualView | undefined
  let disposed = false
  let frameId = 0
  let logicalWidth = window.innerWidth
  let logicalHeight = window.innerHeight
  let lastTime = performance.now()
  let fpsSmoothed = 60

  const resize = () => {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    logicalWidth = window.innerWidth
    logicalHeight = window.innerHeight
    canvas.width = Math.round(logicalWidth * pixelRatio)
    canvas.height = Math.round(logicalHeight * pixelRatio)
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  }

  const appendLog = (line: string) => {
    const element = document.createElement('div')
    element.textContent = line
    logElement.appendChild(element)
    while (logElement.childElementCount > APP_CONFIG.display.maxLogLines) {
      logElement.firstElementChild?.remove()
    }
    logElement.scrollTop = logElement.scrollHeight
  }

  const updateOverlayVisibility = (visible: boolean) => {
    statusElement.hidden = !visible
    fpsElement.hidden = !visible
    logElement.hidden = !visible
    commandGuideElement.hidden = !visible
  }

  const frame = (now: number) => {
    if (disposed) return

    const deltaSeconds = Math.min((now - lastTime) / 1000, 0.1)
    lastTime = now
    fpsSmoothed = fpsSmoothed * 0.95 + (1 / Math.max(deltaSeconds, 1e-4)) * 0.05

    const currentView = view
    if (currentView) {
      fpsElement.textContent = `${fpsSmoothed.toFixed(0)} fps · clock ticks ${currentView.clockTicks}`
      context.fillStyle = currentView.backgroundColor
      context.fillRect(0, 0, logicalWidth, logicalHeight)

      if (currentView.overlayVisible && currentView.noteLabel) {
        context.fillStyle = currentView.foregroundColor
        context.font = `700 ${Math.max(28, Math.round(logicalHeight / 11))}px system-ui, sans-serif`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(
          currentView.noteLabel,
          logicalWidth / 2,
          logicalHeight / 2 + 92,
        )
      }
    }

    frameId = requestAnimationFrame(frame)
  }

  const emitDemoNote = (active: boolean, note: number, velocity = 104) => {
    options.onAction({
      type: 'performance',
      event: createDemoNoteEvent(active, note, velocity),
    })
  }

  const showApplication = () => {
    welcomeElement.hidden = true
    commandGuideElement.hidden = false
  }

  const releaseActiveKeys = () => {
    for (const code of activeKeys) {
      const keyIndex = APP_CONFIG.demo.keyCodes.indexOf(code as never)
      if (keyIndex >= 0)
        emitDemoNote(false, APP_CONFIG.demo.firstNote + keyIndex, 0)
    }
    activeKeys.clear()
  }

  const connectMidi = () => {
    showApplication()
    options.onAction({ type: 'connect-midi' })
  }
  requiredElement<HTMLButtonElement>('#try-demo').addEventListener(
    'click',
    showApplication,
    listenerOptions,
  )
  welcomeMidiButton.addEventListener('click', connectMidi, listenerOptions)

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        options.onAction({ type: 'command', command: { type: 'blackout' } })
        return
      }
      if (
        event.key.toLowerCase() === 'h' &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        options.onAction({
          type: 'command',
          command: { type: 'toggle-overlay' },
        })
        return
      }
      if (
        event.key.toLowerCase() === 's' &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        options.onAction({
          type: 'command',
          command: { type: 'toggle-safe-mode' },
        })
        return
      }
      if (event.repeat) return

      const code = event.code
      const keyIndex = APP_CONFIG.demo.keyCodes.indexOf(code as never)
      if (keyIndex < 0 || activeKeys.has(code)) return
      activeKeys.add(code)
      emitDemoNote(true, APP_CONFIG.demo.firstNote + keyIndex)
    },
    listenerOptions,
  )

  document.addEventListener(
    'keyup',
    (event) => {
      const code = event.code
      if (!activeKeys.delete(code)) return
      const keyIndex = APP_CONFIG.demo.keyCodes.indexOf(code as never)
      if (keyIndex >= 0)
        emitDemoNote(false, APP_CONFIG.demo.firstNote + keyIndex, 0)
    },
    listenerOptions,
  )

  resize()
  if (APP_CONFIG.welcome.visible) {
    welcomeElement.hidden = false
    commandGuideElement.hidden = true
  } else {
    showApplication()
  }
  window.addEventListener('resize', resize, listenerOptions)
  window.addEventListener('blur', releaseActiveKeys, listenerOptions)
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) releaseActiveKeys()
    },
    listenerOptions,
  )
  frameId = requestAnimationFrame(frame)

  return {
    present(message) {
      if (disposed) return

      switch (message.type) {
        case 'visual':
          view = message.update.view
          safeModeElement.classList.toggle('active', view.safeMode)
          safeModeElement.setAttribute(
            'aria-label',
            `S Safe Mode ${view.safeMode ? 'active' : 'inactive'}`,
          )
          updateOverlayVisibility(view.overlayVisible)
          if (message.update.logLine) appendLog(message.update.logLine)
          break
        case 'session':
          statusElement.textContent = message.message
          statusElement.classList.add('ok')
          if (view) updateOverlayVisibility(view.overlayVisible)
          break
        case 'devices':
          statusElement.textContent = message.names.length
            ? `MIDI inputs: ${message.names.join(', ')}`
            : 'No MIDI inputs detected.'
          statusElement.classList.add('ok')
          appendLog(
            message.names.length
              ? `connected: ${message.names.join(', ')}`
              : 'waiting for MIDI device…',
          )
          break
        case 'midi-pending':
          welcomeMidiButton.disabled = message.pending
          break
        case 'error':
          statusElement.textContent = message.message
          statusElement.classList.remove('ok')
          appendLog(`ERROR: ${message.message}`)
          break
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      lifecycleController.abort()
      cancelAnimationFrame(frameId)
      releaseActiveKeys()
    },
  }
}
