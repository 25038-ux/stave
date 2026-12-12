# Stream C — authoring interface

## Status (attempt 3)

Owned surface is implemented and the quadratic demo is usable end to end:
structural keyboard editing, lexicon selector, speech modes/registers,
sonification controls with exact-coordinate fallback, exact coordinate table,
visible haptic feedback, persistence/reset, keyboard help, and a read-only local
instructor mirror over `BroadcastChannel`. No core contract types were changed
and no other stream's files were edited.

Attempt 3 resumed the attempt-2 work rather than rewriting it. Two changes were
needed, both driven by failing tests:

1. **`tests/C-surface.test.ts` was failing (3 tests) — harness bug, not product.**
   `import css from "../src/style.css?raw"` returns an empty string under
   Vitest 4, which stubs CSS modules even with `?raw`. The test now reads
   `src/style.css` with `node:fs` (same scoped `@ts-expect-error` pattern already
   used by `tests/A-packs.test.ts`, because `@types/node` is not installed and
   the manifest is out of scope). Assertions are unchanged; all 11 pass.
2. **Two documented behaviours were not wired** (found by the new wiring test):
   - Help says Escape stops sonification; the Escape shortcut never called
     `presenter.stop()`. It now stops playback on every Escape before leveling
     up.
   - Help says M shows *or hides* the mirror; M only re-opened it. It now hides
     an open preview (`mirror-panel` visible) and announces
     "Instructor mirror preview hidden."

## New this attempt

- `tests/C-wiring.test.ts` (10 tests): every `el()`/`getElementById` lookup in
  `src/main.ts` resolves to an id in `index.html`; no `fetch`/XHR/WebSocket/
  EventSource/`sendBeacon`/remote URL in main, CSS or markup (the SVG XML
  namespace is excluded as an identifier); the mirror boot path contains no
  storage write or publish; named single-key shortcuts never route from
  INPUT/TEXTAREA/SELECT/contenteditable; Escape remains the only key that
  escapes a text field; OS chords are ignored; every named shortcut is
  documented in `helpRows()`; Escape stops playback and M toggles the mirror.

## Modules

| File | Role |
|---|---|
| `src/ui/app.ts` | Pure reducer: move/select/insert/remove/set-value/pack/settings/replace-tree/reset. |
| `src/ui/view.ts` | Exact formatting, quadratic expression, coordinate rows, SVG projection/series/axes, graph model, haptic and mirror labels, option lists. |
| `src/ui/math.ts` | Native DOM math rendering (no MathJax/KaTeX), `textContent` only, read-only mirror variant. |
| `src/ui/lexicon.ts` | Palette mirrored from `src/packs/{algebra,chem,mech}.json` as data. |
| `src/ui/keys.ts` | Key→shortcut routing; named keys suppressed inside text entry, OS chords ignored. |
| `src/ui/present.ts` | Single-owner speech/haptics/sonification gateway; live regions off unless screen-reader mode. |
| `src/ui/audio.ts` | Injectable Web Audio tone player, silent no-op when audio is unavailable. |
| `src/ui/mirror.ts` | `BroadcastChannel`-only mirror bridge; validates inbound snapshots, tolerant of absence. |
| `src/ui/state.ts` | Guarded localStorage load/save/reset, validated settings, mirror message type. |
| `src/ui/describe.ts` | Cursor/node labels, validation summary, help rows. |
| `src/main.ts` | DOM shell: renders tree/graph/table/palette, binds controls, shortcut handler, mirror boot, persistence. |
| `index.html`, `src/style.css` | Dark/teal/lime spec palette, local system fonts, native SVG, single-column reflow. |

## Visual and accessibility controls

- Palette is fixed to `#08090B` canvas, `#F2F4F8` ink, `#22E0C8` structure,
  `#C6F24E` accent, 12% ink hairlines. No remote fonts, styles, scripts or
  images; no `@keyframes`/decorative animation.
- One speaking channel: `#announcer` is the only live region and is `polite`
  only in screen-reader mode; `#status`/`#validation` stay `aria-live="off"` and
  render visible text. Choosing instrument mode cancels live-region speech.
- Named shortcuts (S, P, R, M, T, ?) are ignored while focus is in a text field;
  Escape blurs it. Tab walks nodes only inside the equation surface and keeps
  normal focus movement elsewhere. The full key table is in the help dialog.
- Reduced motion honours both `prefers-reduced-motion: reduce` and the in-app
  switch (`html[data-reduced-motion="true"]`), removing all transitions without
  changing states.
- Layout collapses to one column at 62rem and 30rem with wrapping controls;
  the coordinate table scrolls inside `.table-scroll` while the page itself has
  no `overflow-x: hidden` escape hatch.
- Haptics fire through `navigator.vibrate` where present and always update the
  visible chip; the support line states when the chip is the fallback.
- The mirror is a second window (`?mirror=1`) driven only by BroadcastChannel
  snapshots; it has no editor controls, no storage writes and no network. A
  read-only inline preview is shown if the pop-up is blocked.

## Verification actually run (attempt 3)

```
npx vitest run tests/C-*.test.ts
→ 9 files, 64 tests passed

npx vitest run
→ 21 files, 194 tests passed (includes A/B/D and contract suites)

npm run build
→ tsc -b clean; vite build 22 modules, dist/index.html 11.66 kB,
  CSS 10.87 kB, JS 52.61 kB
```

Earlier attempts' `logs/C-2-verification.log` showed the 3 CSS-surface failures;
those are fixed and re-run green. No `logs/C-*-verification.log` for attempt 1
was available, and attempts 1/2 had no runnable `main.ts` (attempt 1) or an
unfixed CSS test harness (attempt 2).

## Gaps and unverified claims

- **No browser, screen-reader, hardware-haptic or user testing was run.** No
  jsdom/happy-dom is installed and manifests are out of scope, so `main.ts` is
  covered by static wiring tests, not DOM execution. NVDA/JAWS/VoiceOver
  behaviour, speech audibility, vibration, pop-up blocking and 400 % zoom
  rendering are unverified. No accessibility outcome claims are made.
- Mirror freshness: snapshots publish on every state change plus an 800 ms
  heartbeat while the student tab is visible, so a newly opened mirror may wait
  up to one tick. The 100 ms A14 target is exercised only by that immediate
  publish path, not measured in a browser.
- Exact coordinates use decimal/fraction formatting from `src/ui/view.ts`; they
  are unit tested, but no screen-reader verification of the table exists.
- Palette symbols are a curated subset of each pack, not every pack token.
- Chemistry and mechanics lexicons switch the palette but the demo tree remains
  the quadratic; those domains depend on the core/pack streams and are not
  presented as complete authoring flows here.
- `src/ui/graph.ts` remains the demo graph helper; `src/ui/view.ts` is the
  formatting/projection layer the page uses.
