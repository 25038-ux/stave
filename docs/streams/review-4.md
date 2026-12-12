# Stream review-4 — report (attempt 1, integration ownership)

Scope: integration ownership. Inspected `docs/STATUS.md`, the existing reports and
the current code before changing anything. `logs/review-4-1..3` contain only
gateway failures (`503 invalid_or_oversized_request`); **no**
`logs/review-4-*-verification.log` exists, so there was no earlier independent
check to resume and nothing working was rewritten.

## Baseline measured on resume

- `npx vitest run` → **27 files / 254 tests pass**.
- `npm run build` → succeeds, 24 modules, 69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.
- Already-passing work (A1 unit, A2 measured, A3 module, A4–A8, A7 piecewise
  fallback, A10, A11, A13 reducer level, A14 same-process, A15–A17, A19) was
  **not** repeated.

## Item picked: A18 (zero console errors) — untested, and automatable here

`docs/STATUS.md` listed A18 as pure `NOTRUN` with the note “not observable from
the Node test runner”. That is true for a *real* browser console, but the
startup path itself was never executed by any test: every existing test imports
modules, and `tests/C-wiring.test.ts` only greps the source text. A boot-time
throw or a logged error would have shipped unnoticed.

New `tests/review-4-a18-boot.test.ts` (**5 tests**) boots the **real**
`src/main.ts` shell against a deliberately small stub document/window:

- the id table is parsed from the shipped `index.html`, so an `el()` lookup with
  no matching markup id fails the test (not papered over);
- `console.error`, `console.warn` and `console.log` are spied for the entire
  boot, unchanged for both window roles;
- `window.setInterval/setTimeout` are stubbed, so the 800 ms mirror heartbeat is
  captured and can be driven deterministically; a real `BroadcastChannel`
  listener asserts the heartbeat publishes a message carrying a non-empty tree.

What the 5 tests assert, all measured:

1. student boot does not throw and emits **no** console error/warning/log;
2. the integrated surface is actually wired: `#expression` gets `role="group"`
   and an arrow-key `aria-label` with rendered content, the palette renders, the
   kind select holds `INSERTABLE_KINDS.length` options, the help table's action
   cells equal `helpRows()`, the coordinate table has rows and the status line
   reads “Quadratic demo loaded…”;
3. exactly one announcement channel is live (`#announcer` `aria-live="off"` in
   the default instrument mode, `#status` `aria-live="off"`) and reduced motion
   starts off (`documentElement.dataset.reducedMotion === "false"`);
4. exactly one 800 ms heartbeat is registered and its message is schema-valid
   and carries no `url`;
5. the `?mirror=1` window boots into the read-only mirror (`#mirror-window`
   visible) without throwing or logging.

No product source file needed changing to pass — the shell booted cleanly on the
first honest run. Two failures encountered were in **my own test**, and are
recorded so they are not mistaken for product bugs: a read-only `id` field in my
stub, and a wrong element-count expectation for the help table (`tr/th/td` = 3
elements per row, not 2). `npm run build` then caught a third one in the test
only: a `.ts` extension on a dynamic `import()` is rejected under
`allowImportingTsExtensions: false`; fixed to `import("../src/main")`.

## Test results actually run

- `npx vitest run tests/review-4-a18-boot.test.ts` → 5/5 pass.
- `npx vitest run` → **28 files / 259 tests pass**.
- `npm run build` → `tsc -b && vite build` succeeds, 24 modules,
  69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.

## Status after this stream

- A18 is now **PARTIAL (module)**: the integrated boot path executes with zero
  console output under the stub surface. A real browser console, paint, layout,
  `<dialog>` behaviour, speech synthesis and cold start remain **NOTRUN**.
- Unchanged and not repeated: A1, A2 (measured), A3, A4, A5, A6, A7, A8, A10,
  A11, A13 (reducer level), A14 (same-process), A15, A16, A17, A19.
- Still **NOTRUN / blocked here**: A9 (NVDA + JAWS in Firefox reading exported
  MathML), A12 (400 % zoom / 320 CSS px reflow measurement), A18 (real browser
  console), A20 (cold start on a declared demo machine), cross-window mirror
  latency, screen-reader delivery, vibration hardware, and all human-user tests.

## Remaining blockers

1. No browser, no DOM library and no network in this sandbox (Vitest 4 Node
   runner, dependencies fixed). Everything the stub test proves is structural
   execution of the boot path, not a browser session.
2. A9 needs a declared browser + NVDA + JAWS pass/fail fixture; unavailable.
3. A12/A18/A20 need a real browser session and a declared demo machine.
4. A2's literal “5 keys or fewer” still fails on exactly one demo node (`num`,
   measured 6); closing it needs new cursor semantics in stream A, not an
   integration edit — out of this stream's ownership.

## Verdict

Automated criteria that can be executed here pass, with A18 moved from
untested to module-tested. No claim of completion, no screen-reader/hardware/
user test was run, no “first”/superiority claim is made, nothing was purchased
or sent over the network, and no contract type, other stream's module, or
package manifest was changed.
