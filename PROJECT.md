# Architecture and Decisions

## Product intent

MIDI Visuals explores a self-contained performance appliance: a MIDI controller
sends USB MIDI to a low-power x86 media PC, which renders visuals to an HDMI
display.

## System shape

```text
MIDI controller ──USB MIDI──┐
                            ├─> semantic events ─> deterministic visual state ─> Canvas
Keyboard ───────────────────┘

Development: Node + Vite on localhost
Public demo: GitHub Pages over HTTPS
Future appliance: static dist/ on a trusted loopback or HTTPS kiosk host
```

The application core owns performance semantics. Web MIDI is an adapter rather
than the domain model, and the browser display is a replaceable presentation
boundary. Time enters the visualizer explicitly, which keeps rate limits and
blackout recovery deterministic under test.

## Decisions

### Vanilla TypeScript and Canvas

The UI and render loop are small enough that a framework would add more runtime
and lifecycle surface than it hides. Vite supplies the development and static
build pipeline; the shipped application has no runtime dependencies.

### Concurrent keyboard and MIDI startup

Keyboard input is always active while the app requests MIDI access.
Browsers that deny or defer the startup request retain the complete keyboard
path. Attempts are coalesced, and a healthy MIDI connection remains active
unless its replacement is acquired successfully. System Exclusive access is
never requested.

### Hardware-free input uses the production event path

Keyboard controls emit the same `PerformanceEvent` contract as the Web MIDI
adapter. Hardware-free input is not a separate renderer or a prerecorded mock;
it exercises the production visualizer and display boundaries.

### Safe-by-default visual response

Every accepted note colors the full canvas. Safe mode is the default and limits
whole-surface changes to less than three per second. Performers can press `S` to
toggle unrestricted note-rate changes when fast strobing is required.
Reduced-motion mode remains text-only and blackout remains immediate in either
mode.

### HTTPS public delivery; loopback offline delivery later

GitHub Pages provides the secure context required by Web MIDI and serves the
built artifact rather than Vite. LAN-bound Vite remains an explicit diagnostic
tool only. The offline media-PC target will use a local static server or trusted
HTTPS rather than an unsafe-origin browser exception.

### Curated agent provenance

Agent usage is demonstrated through repository instructions, tracked plans,
tests, reviews, and coherent commits. Raw session transcripts are intentionally
not the source of truth; they are noisy and may contain stale assumptions.

## Validation model

The release gate combines formatting, linting, strict TypeScript, unit coverage,
production build, Chromium behavior, and automated accessibility checks. Manual
hardware results are recorded separately because browser fakes cannot prove USB
enumeration, driver support, device latency, or long-session stability.
