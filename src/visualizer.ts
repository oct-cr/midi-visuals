import { APP_CONFIG } from './config'
import { noteName, type PerformanceEvent } from './performance'

export type VisualCommand =
  | { type: 'toggle-overlay' }
  | { type: 'toggle-safe-mode' }
  | { type: 'blackout' }
  | { type: 'set-reduced-motion'; enabled: boolean }

export type VisualizerInput =
  | { type: 'performance'; event: PerformanceEvent }
  | { type: 'command'; command: VisualCommand }

export interface VisualView {
  readonly backgroundColor: string
  readonly foregroundColor: string
  readonly noteLabel: string
  readonly clockTicks: number
  readonly overlayVisible: boolean
  readonly reducedMotion: boolean
  readonly safeMode: boolean
}

export interface VisualUpdate {
  readonly view: VisualView
  readonly logLine?: string
}

export interface Visualizer {
  snapshot(nowMs: number): VisualView
  dispatch(input: VisualizerInput, nowMs: number): VisualUpdate
}

export interface VisualizerConfig {
  readonly noteColors: readonly string[]
  readonly ambientUpdateIntervalMs: number
}

function colorAtVelocity(baseColor: string, velocity: number): string {
  const normalizedVelocity = Math.min(Math.max(velocity, 0), 127) / 127
  const intensity = 0.25 + normalizedVelocity * 0.75
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(baseColor.slice(offset, offset + 2), 16)
    return Math.round(channel * intensity)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}

function contrastingTextColor(background: string): string {
  const red = Number.parseInt(background.slice(1, 3), 16)
  const green = Number.parseInt(background.slice(3, 5), 16)
  const blue = Number.parseInt(background.slice(5, 7), 16)
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150
    ? '#050609'
    : '#ffffff'
}

function formatPerformanceEvent(event: PerformanceEvent): string | undefined {
  switch (event.kind) {
    case 'noteon':
      return `[${event.device}] note on  ch${event.channel} ${noteName(event.note)} (${event.note}) vel ${event.velocity}`
    case 'noteoff':
      return `[${event.device}] note off ch${event.channel} ${noteName(event.note)} (${event.note})`
    case 'cc':
      return `[${event.device}] cc ch${event.channel} #${event.controller} = ${event.value}`
    case 'clock':
      return undefined
    case 'transport':
      return `[${event.device}] transport: ${event.action}`
    case 'other':
      return `[${event.device}] raw: ${Array.from(event.data, (byte) => byte.toString(16).padStart(2, '0')).join(' ')}`
  }
}

export function createVisualizer(
  config: VisualizerConfig = APP_CONFIG.visualizer,
): Visualizer {
  let backgroundColor = '#000000'
  let noteLabel = ''
  let clockTicks = 0
  let overlayVisible = true
  let reducedMotion = false
  let safeMode = true
  let lastAmbientUpdateAtMs = Number.NEGATIVE_INFINITY

  const snapshot = (nowMs: number): VisualView => {
    void nowMs
    return {
      backgroundColor,
      foregroundColor: contrastingTextColor(backgroundColor),
      noteLabel,
      clockTicks,
      overlayVisible,
      reducedMotion,
      safeMode,
    }
  }

  const blackout = () => {
    backgroundColor = '#000000'
    noteLabel = ''
    lastAmbientUpdateAtMs = Number.NEGATIVE_INFINITY
  }

  return {
    snapshot,
    dispatch(input, nowMs) {
      if (input.type === 'command') {
        switch (input.command.type) {
          case 'toggle-overlay':
            overlayVisible = !overlayVisible
            break
          case 'toggle-safe-mode':
            safeMode = !safeMode
            lastAmbientUpdateAtMs = Number.NEGATIVE_INFINITY
            break
          case 'blackout':
            blackout()
            break
          case 'set-reduced-motion':
            reducedMotion = input.command.enabled
            if (reducedMotion) backgroundColor = '#000000'
            break
        }
        return { view: snapshot(nowMs) }
      }

      const { event } = input
      if (event.kind === 'clock') clockTicks++

      if (event.kind === 'noteon') {
        const colorIndex = event.note % config.noteColors.length
        const baseColor = config.noteColors[colorIndex] ?? '#ffffff'
        const color = colorAtVelocity(baseColor, event.velocity)
        noteLabel = `${noteName(event.note)}  vel ${event.velocity}`

        if (
          !reducedMotion &&
          (!safeMode ||
            nowMs - lastAmbientUpdateAtMs >= config.ambientUpdateIntervalMs)
        ) {
          backgroundColor = color
          lastAmbientUpdateAtMs = nowMs
        }
      }

      return {
        view: snapshot(nowMs),
        logLine: formatPerformanceEvent(event),
      }
    },
  }
}
