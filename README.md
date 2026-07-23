# MIDI Visuals

A safe, hardware-optional MIDI visualizer built with Web MIDI, Canvas, and
strict TypeScript. It turns notes into full-surface color, with velocity
controlling intensity.

Live demo publishes after the first green `main` deployment ·
[Read the engineering decisions](PROJECT.md)

![MIDI Visuals keyboard demo](docs/assets/showcase.png)

## Why this exists

The original problem was physical: connect a MIDI controller to a low-power
media PC and drive responsive visuals on an HDMI display. The browser was
chosen as the first delivery platform because Web MIDI and Canvas provide a
small, portable runtime with a fast development loop.

The public version also works without specialist hardware. Keyboard input is
always active, so reviewers can play immediately while the browser negotiates
Web MIDI access.

## Try it locally

Requirements: Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. The number row keys `1 2 3 4 5 6 7 8 9 0`
trigger ten sequential notes; intentionally, this does not cover a complete
chromatic octave. `H` toggles the UI, and `Escape` blacks out the
canvas until the next note arrives. `S` toggles Safe mode.

All visual feedback uses the full canvas. Safe mode is enabled by default and
limits color changes to one every 334 ms. Unrestricted mode removes that limit
so every note can replace the canvas color at the browser's render rate.

The app requests MIDI access on startup in Chromium-based browsers over
localhost or HTTPS. Permission denial does not disable keyboard input. Web MIDI
support and permission behavior vary by browser.

## Architecture

```text
Keyboard ─────────┐
                  ├─> PerformanceEvent ─> Visualizer ─> BrowserDisplay
Web MIDI adapter ─┘         typed core       state          Canvas + DOM
```

- `performance.ts` owns the application event contract.
- `midi.ts` validates browser MIDI packets, handles hot-plugging, and owns port
  lifecycle.
- `visualizer.ts` is deterministic state: note mapping, velocity, full-surface
  rate limits, clock state, reduced motion, and blackout.
- `browser-display.ts` owns Canvas rendering, accessible controls, diagnostics,
  keyboard input, and animation-frame cleanup.
- `main.ts` is the composition root and handles restartable page lifecycle.

The application has no runtime dependencies. Tooling dependencies are used for
static analysis, unit coverage, browser tests, and accessibility checks.

## Safety and accessibility

This project deliberately does not reproduce unrestricted full-screen strobing:

- full-canvas ambient changes are limited to one every 334 ms;
- Safe mode is on by default; `S` deliberately enables unrestricted
  full-surface changes;
- `prefers-reduced-motion` produces a text-only visual response;
- global `Escape` blackout is always available and the next note resumes;
- status, controls, and the bounded event log have semantic HTML equivalents.

Unrestricted mode intentionally removes the full-surface rate protection and
can flash at the input and display rate. It is not covered by the Safe mode's
three-changes-per-second assurance.

These controls implement a conservative design response to the
[WCAG three-flashes guidance](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html).
They are not a claim that every future scene is automatically WCAG-conformant;
new visual behavior must be reviewed and tested.

## Quality gates

```sh
npm run check       # formatting, lint, coverage, strict types, production build
npm run test:e2e    # production-preview Chromium and axe checks
npm run check:all   # complete local/CI gate
```

Focused unit tests document MIDI decoding and port lifecycle plus the visual
safety, reduced-motion, and blackout contracts. Playwright covers the keyboard
fallback, MIDI replacement, page-lifecycle cleanup, and serious or critical axe
violations.

GitHub Actions runs the complete gate before deploying the static `dist/`
artifact to Pages. Relative asset paths keep the same build usable under a
repository subpath or a local kiosk host.

## Development and deployment commands

| Command                 | Purpose                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `npm run dev`           | Localhost-only Vite development server                      |
| `npm run dev:lan`       | Explicit LAN diagnostic server; not a production deployment |
| `npm run build`         | Strict TypeScript check and static production build         |
| `npm run preview`       | Serve the built artifact locally                            |
| `npm test`              | Unit and integration suite                                  |
| `npm run test:coverage` | Core coverage report                                        |
| `npm run test:e2e`      | Built-app Chromium and accessibility tests                  |
| `npm run check:all`     | Full release gate                                           |

Do not expose Vite as a production server or grant an HTTP LAN origin secure
context privileges. The public deployment uses GitHub Pages over HTTPS. A
future offline appliance should serve `dist/` from loopback or trusted HTTPS.

## Verified support

| Path                          | Status              | Evidence                     |
| ----------------------------- | ------------------- | ---------------------------- |
| Keyboard demo                 | Verified            | Automated Chromium tests     |
| Web MIDI permission denial    | Verified            | Unit and browser tests       |
| Web MIDI protocol/lifecycle   | Verified with fakes | Unit tests                   |
| MIDI hardware on macOS/Chrome | Not yet verified    | Manual verification pending  |
| Android-x86 media PC          | Not yet verified    | Retained as a roadmap target |

Claims move to “verified” only after the exact platform and result are recorded.

## Agent-assisted development

AI agents are an explicit part of this repository's engineering process—not a
hidden authorship detail. [`AGENTS.md`](AGENTS.md) gives future agents the
constraints and quality gates used for this release.

The durable artifacts are decisions, tests, plans, and review gates rather than
raw prompt transcripts. Product scope, architecture, risk acceptance, and
release ownership remain human responsibilities.

## License

[MIT](LICENSE) © 2026 Octavio Coria.
