import { describe, expect, it } from 'vitest'
import { APP_CONFIG } from './config'
import type { PerformanceEvent } from './performance'
import { createVisualizer, type VisualizerConfig } from './visualizer'

const config: VisualizerConfig = {
  noteColors: ['#ff0000', '#00ff00', '#0000ff'],
  ambientUpdateIntervalMs: 334,
}

const noteOn = (note: number, velocity = 127): PerformanceEvent => ({
  kind: 'noteon',
  device: 'Test',
  channel: 1,
  note,
  velocity,
})

describe('createVisualizer', () => {
  it('colors the full surface without exceeding the safety rate', () => {
    expect(
      APP_CONFIG.visualizer.ambientUpdateIntervalMs,
    ).toBeGreaterThanOrEqual(334)

    const visualizer = createVisualizer(config)
    const first = visualizer.dispatch(
      { type: 'performance', event: noteOn(0) },
      0,
    ).view
    const fast = visualizer.dispatch(
      { type: 'performance', event: noteOn(1) },
      100,
    ).view
    const allowed = visualizer.dispatch(
      { type: 'performance', event: noteOn(1) },
      334,
    ).view

    expect(first.safeMode).toBe(true)
    expect(first.backgroundColor).toBe('#ff0000')
    expect(fast.backgroundColor).toBe('#ff0000')
    expect(allowed.backgroundColor).toBe('#00ff00')

    const unrestricted = visualizer.dispatch(
      { type: 'command', command: { type: 'toggle-safe-mode' } },
      335,
    ).view
    const immediateBlue = visualizer.dispatch(
      { type: 'performance', event: noteOn(2) },
      336,
    ).view
    const immediateRed = visualizer.dispatch(
      { type: 'performance', event: noteOn(0) },
      337,
    ).view

    expect(unrestricted.safeMode).toBe(false)
    expect(immediateBlue.backgroundColor).toBe('#0000ff')
    expect(immediateRed.backgroundColor).toBe('#ff0000')
  })

  it('makes reduced-motion mode text-only', () => {
    const visualizer = createVisualizer(config)
    visualizer.dispatch(
      { type: 'command', command: { type: 'toggle-safe-mode' } },
      0,
    )
    visualizer.dispatch(
      {
        type: 'command',
        command: { type: 'set-reduced-motion', enabled: true },
      },
      0,
    )
    const view = visualizer.dispatch(
      { type: 'performance', event: noteOn(64) },
      10,
    ).view

    expect(view.reducedMotion).toBe(true)
    expect(view.backgroundColor).toBe('#000000')
    expect(view.noteLabel).toContain('E3')
  })

  it('blacks out immediately and resumes on the next note', () => {
    const visualizer = createVisualizer(config)
    visualizer.dispatch({ type: 'performance', event: noteOn(0) }, 0)
    const blackout = visualizer.dispatch(
      { type: 'command', command: { type: 'blackout' } },
      1,
    ).view
    expect(blackout).toMatchObject({
      backgroundColor: '#000000',
      noteLabel: '',
    })

    const resumed = visualizer.dispatch(
      { type: 'performance', event: noteOn(1) },
      2,
    ).view
    expect(resumed.backgroundColor).toBe('#00ff00')
    expect(resumed.noteLabel).toContain('C#-2')
  })
})
