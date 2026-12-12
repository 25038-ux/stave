# Stream review-5 — integration ownership, attempt 1

## What I inspected first
`docs/BUILD-SPEC-v1.md`, `docs/ENGINEERING-NOTES.md`, `src/core/CONTRACT.md`, `docs/STATUS.md`,
`src/main.ts` (boot, keydown, announce, apply), `src/ui/present.ts`, `src/core/speech.ts`,
`src/ui/app.ts` (move transition), `src/ui/describe.ts`, and the existing
`tests/review-4-a18-boot.test.ts` harness (reused pattern, not modified).

## Item taken: A1 at integration level (highest unresolved priority)
`docs/STATUS.md` credited A1 from core cursor data plus `routeAnnouncement` unit tests.
The integrated path — real `document` keydown -> `reduce` -> `Presenter.announce` ->
browser speech / live region — had never been executed, and ENGINEERING-NOTES item 4
requires one owning channel per announcement. A2 (cursor-effort bound) was deliberately
left alone: meeting the literal "5 key presses to any node" line needs cursor semantics
owned by the cursor stream, and the notes' bounded-guarantee reading is already
implemented and tested.

## Change (test-first)
New file `tests/review-5-a1-announce.test.ts` (no production code changed — nothing failed).
It boots the real `src/main.ts` against a stub document built from the shipped `index.html`
ids, stubs `speechSynthesis`/`SpeechSynthesisUtterance` to record utterances, and dispatches
genuine keydown events. Assertions:
1. One `ArrowDown` produces exactly one utterance, standard rate, pitch within [0,2], and the
   text equals `describeCursor` for the node the surface marks selected.
2. Six rapid moves: utterance count never exceeds move count (coalescing allowed, amplification
   not), and the last utterance is the final focused node's announcement (edge note permitted).
3. `screen-reader` mode: instrument voice goes silent, the announcer receives the text, and
   exactly one of `#announcer`/`#status`/`#validation`/`#export-status` is not `aria-live="off"`;
   `#status` stays `off`.
4. `off` mode: no speech and an empty live region (silence is the user's choice).
5. `R` re-announces the current node, never a stale one.
Also asserts zero console errors during the driven interactions.

## Verification actually run
- `npx vitest run tests/review-5-a1-announce.test.ts` -> 5/5 passed.
- `npx vitest run` -> 29 files, 264 tests, all passed.
- `npm run build` -> succeeded (dist/index.html 13.51 kB, JS 69.94 kB / 22.83 kB gzip).
Build output is generated, not source.

## Not run / remaining gaps (unchanged honesty)
- NOTRUN: NVDA/JAWS/VoiceOver delivery, real hardware vibration, real users, real browser
  paint/focus/dialog behaviour, cross-browser speech-synthesis quirks. The stub speech synth
  proves routing only, not audible output; it is not screen-reader evidence.
- A2 literal 5-press reach to `frac.num` is unmet (6 minimal); the notes' bounded alternative
  (valid `depth-beyond-bound` issue) is implemented. Any improvement needs cursor semantics.
- `Presenter.announce` writes the live region through a 20 ms timer; correctness under rapid
  screen-reader-mode moves is covered here only at the "final text wins" level.
- Nothing in this stream claims a "first" product or superiority; no network, backend, fonts or
  LLM calls were used, and no secrets or third-party services were touched.

## Next
If no higher-priority A-item is open, the automated surface is green: ready for human review,
pending the NOTRUN manual/browser/screen-reader checks.
