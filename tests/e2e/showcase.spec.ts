import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, '__midiRequests', {
      value: 0,
      writable: true,
    })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: () => {
        ;(window as unknown as { __midiRequests: number }).__midiRequests++
        return Promise.reject(
          new DOMException('Test denial', 'NotAllowedError'),
        )
      },
    })
  })
})

test('keeps the keyboard fallback safe when MIDI access is denied', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Make notes visible.' }),
  ).toBeHidden()
  await expect(page.locator('#pads')).toHaveCount(0)
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __midiRequests: number }).__midiRequests,
      ),
    )
    .toBe(1)
  await expect(page.getByRole('status')).toContainText('MIDI access denied')

  await page.keyboard.press('1')
  await expect(page.getByRole('log')).toContainText('[Keyboard] note on')
  await expect(page.getByRole('log')).toContainText('C2 (48)')

  await page.keyboard.down('2')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.keyboard.up('2')
  await expect(
    page.locator('#log div').filter({ hasText: 'note off' }),
  ).toHaveCount(2)

  await page.keyboard.press('Escape')
  await page.keyboard.press('3')
  await expect(page.getByRole('log')).toContainText('D2 (50)')
  await expect(page.getByRole('button', { name: 'Pause visuals' })).toHaveCount(
    0,
  )

  const accessibility = await new AxeBuilder({ page }).analyze()
  expect(
    accessibility.violations.filter(
      ({ impact }) => impact === 'serious' || impact === 'critical',
    ),
  ).toEqual([])
  expect(errors).toEqual([])
})

test('atomically replaces a healthy MIDI connection', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as {
      __midiRequests: number
      __midiCloseCounts: number[]
      __resolveMidiAccess: (index: number) => void
      __rejectMidiAccess: (index: number) => void
      __emitMidi: (index: number, data: number[]) => void
    }
    state.__midiRequests = 0
    state.__midiCloseCounts = []
    const resolvers: Array<() => void> = []
    const rejecters: Array<() => void> = []
    const inputs: Array<{
      onmidimessage: ((event: { data: Uint8Array }) => void) | null
    }> = []
    state.__resolveMidiAccess = (index) => resolvers[index]?.()
    state.__rejectMidiAccess = (index) => rejecters[index]?.()
    state.__emitMidi = (index, data) =>
      inputs[index]?.onmidimessage?.({ data: new Uint8Array(data) })

    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: () => {
        const index = state.__midiRequests++
        state.__midiCloseCounts[index] = 0
        const input = {
          id: `input-${index}`,
          name: `Input ${index}`,
          onmidimessage: null as ((event: { data: Uint8Array }) => void) | null,
          open: async () => input,
          close: async () => {
            state.__midiCloseCounts[index]++
            return input
          },
        }
        inputs[index] = input
        const access = {
          inputs: new Map([[input.id, input]]),
          onstatechange: null,
        }
        return new Promise((resolve, reject) => {
          resolvers[index] = () => resolve(access)
          rejecters[index] = () =>
            reject(new DOMException('Test denial', 'NotAllowedError'))
        })
      },
    })
  })

  await page.goto('/')
  await page.evaluate(() => {
    ;(
      window as unknown as { __resolveMidiAccess: (index: number) => void }
    ).__resolveMidiAccess(0)
  })
  await expect(page.getByRole('status')).toContainText('Input 0')

  const connectButton = page.locator('#connect-midi')
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('#connect-midi')?.click()
  })
  await expect(connectButton).toBeDisabled()
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __midiRequests: number }).__midiRequests,
      ),
    )
    .toBe(2)

  await page.keyboard.press('0')
  await expect(page.getByRole('log')).toContainText('[Keyboard] note on')

  await page.evaluate(() => {
    ;(
      window as unknown as {
        __emitMidi: (index: number, data: number[]) => void
      }
    ).__emitMidi(0, [0x90, 60, 100])
  })
  await expect(page.getByRole('log')).toContainText('[Input 0] note on')
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __midiCloseCounts: number[] })
          .__midiCloseCounts[0],
    ),
  ).toBe(0)

  await page.evaluate(() => {
    ;(
      window as unknown as { __resolveMidiAccess: (index: number) => void }
    ).__resolveMidiAccess(1)
  })
  await expect(page.getByRole('status')).toContainText('Input 1')
  await expect(connectButton).toBeEnabled()
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __midiCloseCounts: number[] })
            .__midiCloseCounts[0],
      ),
    )
    .toBe(1)

  await page.evaluate(() => {
    const state = window as unknown as {
      __emitMidi: (index: number, data: number[]) => void
    }
    state.__emitMidi(0, [0x90, 61, 100])
    state.__emitMidi(1, [0x90, 62, 100])
  })
  await expect(
    page.locator('#log div').filter({ hasText: '[Input 0] note on' }),
  ).toHaveCount(1)
  await expect(page.getByRole('log')).toContainText('[Input 1] note on')

  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('#connect-midi')?.click()
  })
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __midiRequests: number }).__midiRequests,
      ),
    )
    .toBe(3)
  await page.evaluate(() => {
    ;(
      window as unknown as { __rejectMidiAccess: (index: number) => void }
    ).__rejectMidiAccess(2)
  })
  await expect(page.getByRole('status')).toContainText('MIDI access denied')
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __midiCloseCounts: number[] })
          .__midiCloseCounts[1],
    ),
  ).toBe(0)
  await page.evaluate(() => {
    ;(
      window as unknown as {
        __emitMidi: (index: number, data: number[]) => void
      }
    ).__emitMidi(1, [0x90, 63, 100])
  })
  await expect(
    page.locator('#log div').filter({ hasText: '[Input 1] note on' }),
  ).toHaveCount(2)
})

test('closes stale MIDI access after a BFCache-style restart', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = window as unknown as {
      __midiRequests: number
      __midiCloseCounts: number[]
      __resolveMidiAccess: (index: number) => void
    }
    state.__midiRequests = 0
    state.__midiCloseCounts = []
    const resolvers: Array<() => void> = []
    state.__resolveMidiAccess = (index) => resolvers[index]?.()

    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: () => {
        const index = state.__midiRequests++
        state.__midiCloseCounts[index] = 0
        const input = {
          id: `input-${index}`,
          name: `Input ${index}`,
          onmidimessage: null,
          open: async () => input,
          close: async () => {
            state.__midiCloseCounts[index]++
            return input
          },
        }
        const access = {
          inputs: new Map([[input.id, input]]),
          onstatechange: null,
        }
        return new Promise((resolve) => {
          resolvers[index] = () => resolve(access)
        })
      },
    })
  })

  await page.goto('/')
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    )
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    )
  })
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __midiRequests: number }).__midiRequests,
      ),
    )
    .toBe(2)

  await page.evaluate(() => {
    ;(
      window as unknown as { __resolveMidiAccess: (index: number) => void }
    ).__resolveMidiAccess(0)
  })
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __midiCloseCounts: number[] })
            .__midiCloseCounts[0],
      ),
    )
    .toBe(1)

  await page.evaluate(() => {
    ;(
      window as unknown as { __resolveMidiAccess: (index: number) => void }
    ).__resolveMidiAccess(1)
  })
  await expect(page.getByRole('status')).toContainText('Input 1')
})
