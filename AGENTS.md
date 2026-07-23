# Agent Instructions

## Product constraints

- Keep the application useful without MIDI hardware.
- Keep keyboard input active while MIDI access is pending, denied, or absent.
- Never request System Exclusive access.
- Keep all visual color feedback on the full canvas and do not render a bounded
  pulse or circle.
- Safe mode is the default and keeps full-surface color changes at least 334 ms
  apart. `S` toggles unrestricted mode, where every accepted note may replace
  the canvas color without that time restriction.
- Keep the bottom-right command guide as one minimal vertical box. `S` toggles
  Safe mode, `H` toggles the UI, and `Digit1`–`Digit0` trigger scenes. Highlight
  the Safe Mode row only while Safe mode is active.
- Preserve reduced-motion and immediate Escape blackout; the next note must
  resume without a separate paused state.
- Do not claim a platform or device is supported without recorded evidence.

## Architecture boundaries

- `performance.ts` owns semantic input events.
- `midi.ts` translates and manages browser infrastructure; the core must not
  depend on Web MIDI types.
- `visualizer.ts` owns deterministic visual state and receives time explicitly.
- `browser-display.ts` owns DOM, Canvas, input controls, and render lifecycle.
- `main.ts` wires modules and page lifecycle; keep business behavior out of it.
- Prefer extending these cohesive modules over adding directories of shallow
  one-function files.

## Validation

Run the fast gate before handing off routine code:

```sh
npm run check
```

Keep implementation iterations fast by running only the smallest relevant
static or unit check while work is in progress. Do not start a preview server,
launch a browser, run Playwright, perform browser-based visual inspection, or
capture screenshots after routine changes. Treat all of those as browser
validation and batch them into an explicit pre-commit validation, review cycle,
release validation, or a direct user request.

Reserve `npm run test:e2e` and the full `npm run check:all` gate for those
browser-validation cycles. Run `npm ci` and `npm audit --audit-level=high` when
dependencies change and as part of full validation.

When browser dependencies are missing, run `npx playwright install chromium`.
Tests that need a local listening socket may require the environment's normal
approval mechanism.

New MIDI behavior needs decoder and lifecycle coverage. New visual behavior
needs deterministic time-bound tests, reduced-motion coverage, keyboard browser
coverage, and a photosensitivity review. Update README/PROJECT only with facts
verified by code, tests, repository state, or a dated manual result.

## Change discipline

- Preserve user changes and keep commits cohesive.
- Never create a commit without first asking the user and receiving explicit
  permission.
- Never expose Vite as the production server.
- Keep `private: true`; this is a public repository, not a published npm package.
- Do not publish secrets, machine-local paths, raw agent transcripts, or claims
  copied from transient plans.

## Lifecycle rules

- Number-row performance shortcuts use physical `Digit1`–`Digit0` codes and
  release held notes when the page loses focus.
- Coalesce MIDI access attempts. Keep a healthy connection active until a
  replacement has been acquired successfully.
- UI controls generated inside persistent HTML containers must be removed on
  disposal and rebuilt idempotently; BFCache restoration and HMR reuse the DOM.
- A MIDI input is connected only after `open()` resolves. Failed or stale opens
  must clear handlers, remain retryable, and close if they resolve after removal
  or disposal.
