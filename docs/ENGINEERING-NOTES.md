# STAVE engineering notes (critical corrections)

Audit scope: the pasted STAVE v1.0 spec, checked 2026-12-11 against the official Web Speech API draft, WCAG 2.2 Recommendation, official Ryze rules, and the cited KIT and Walker/Mauney sonification papers. This is a targeted correction pass, not a broad literature review.

## Blocking corrections

1. **Speech pitch is not +/-8 Hz.** `SpeechSynthesisUtterance.pitch` is a dimensionless float from 0 to 2 inclusive: 1 is the voice default, 0 lowest, 2 highest. The spec's “pitch +8 Hz / -8 Hz” cannot be implemented through the Web Speech API. Keep an internal semantic event such as `containerEntry`, then map it to a tested per-utterance pitch multiplier/absolute value in [0,2], or omit pitch when the voice/browser does not honor it. Keep `rate` and `gapAfterMs` in the queue. Source: Web Speech API, `SpeechSynthesisUtterance.pitch` definition.

2. **Node-count contract is inconsistent.** The pasted grammar lists 16 names (`Row` through `State`) while acceptance A3 says 15. Use the authoritative 16-kind `NodeKind` union and `NODE_KINDS` array already in the scaffold. Test every kind. Do not add an invented seventeenth kind.

3. **“Any node in 5 keys or fewer from root” is impossible for unbounded depth.** A depth-first tree with arbitrary nesting cannot guarantee a constant five-key path to every node. Replace A2 with a bounded, testable guarantee: “For the MVP fixture depth (max depth 4), every node is reachable by the documented cursor commands without a trap; navigation cost is O(depth + sibling moves).” Add a separate max-depth validation or announce when the bound is exceeded.

4. **Avoid duplicate speech.** “Every move announces” plus a live region or screen-reader-visible text can cause Web Speech and the screen reader to speak the same content twice. Choose one owner per channel: (a) browser speech queue for the instrument, with the mirror marked `aria-hidden`, or (b) screen-reader live region, with browser speech disabled for that event. Add a user setting and an automated/manual test that NVDA/JAWS does not receive duplicate announcements. Coalesce rapid cursor moves; “every keystroke” is not a usable acceptance criterion if speech is still queued.

5. **Blindfold proxies are not blind-user evidence.** A blindfolded sighted participant is not evidence about blind users' interaction, screen-reader workflows, or sonification preferences. Keep a blindfold shot only as clearly labeled demo theater, never as validation. The evaluation fallback should be “no human accessibility evidence yet,” or test with actual blind/low-vision participants when reachable; report task observations without claiming generalization.

6. **Remove unsupported “first” and “nobody” competitor claims.** “First unified cross-domain notation engine,” “first where sound carries geometry,” and “nobody made it cross-domain” are unverified market claims. Replace with scoped language: “STAVE's proposed differentiator is one inspectable tree and shared interaction contract across algebra, chemistry, and mechanics.” Also remove “Every competitor serves P1 only” unless independently documented.

7. **Separate internal freeze from the official deadline.** Official Ryze rules state the submission deadline is Dec 17, 2026 at 11:45 PM PST / Dec 18 at 07:45 UTC, with a working demo or code link and up-to-3-minute video. The rules do not establish STAVE's internal freeze. Label the build freeze as a team-controlled earlier checkpoint (choose and record the actual time), and retain 07:45 UTC as the submission cutoff.

## Evidence-strength corrections

- The KIT report says sonification/haptics show promise but identifies missing standardization and mapping difficulties; it does not validate fixed universal constants of 400-1400 Hz or 50-70 ms for every user/task. Label those as initial engineering defaults to be tested, not “research constants.”
- Walker and Mauney report user-dependent mappings and similarities with notable differences between blind/visually impaired and sighted listeners. Use their work to justify calibration and user testing, not a universal pitch/pan mapping.
- WCAG 2.2 SC 1.4.10 requires reflow without loss of information/function and without two-dimensional scrolling at 320 CSS px width (and 256 CSS px height for horizontal scrolling content), with an exception for content whose two-dimensional layout is essential. “400% zoom, no horizontal scroll” is a useful product target, but not the complete WCAG test.
- Native MathML and screen-reader support must be verified on the exact browser/AT matrix used in the demo. A citation to a support page is not proof that STAVE's generated MathML is read correctly.

## Exact acceptance-test adjustments

- **A1:** “For each supported cursor action, produce exactly one user-configurable announcement (browser speech OR screen-reader live region); rapid moves may coalesce, and the final focused node must be announced.”
- **A2:** “For the published MVP fixture (max depth 4), keyboard navigation reaches every node without a trap; depth beyond the bound is rejected or announced.”
- **A3:** “All 16 `NODE_KINDS` in the authoritative union have terse/standard/verbose fixtures.”
- **A4:** “Prosody queue uses Web Speech pitch values in [0,2], with a browser/voice fallback; no Hz value is passed to `SpeechSynthesisUtterance.pitch`.”
- **A5:** “Initial sonification mappings stay within 400-1400 Hz, but calibration and fallback are available; no universal-efficacy claim.”
- **A9:** “Generated MathML is manually verified on the declared browser + NVDA/JAWS versions, with a recorded pass/fail fixture; otherwise mark unverified.”
- **A12:** “At 320 CSS px and at the chosen 400% zoom viewport, no two-dimensional scroll is required except essential 2-D content; verify with keyboard and screen reader.”
- **A20:** “Cold-start budget is measured on the declared demo machine/network state; report the observed percentile, not just a pass/fail promise.”

## Verified source links

- Web Speech API: https://webaudio.github.io/web-speech-api/ (pitch range 0-2; current draft status)
- WCAG 2.2: https://www.w3.org/TR/WCAG22/ (SC 1.4.10 reflow)
- Ryze Hacks rules: https://ryzehacks.devpost.com/rules (submission deadline, eligibility, required demo/video)
- KIT sonification/haptics report: https://publikationen.bibliothek.kit.edu/1000186056/168447553 (promising evidence plus standardization/mapping gaps)
- Walker & Mauney, *Universal Design of Auditory Graphs*: https://sonify.psych.gatech.edu/publications/pdfs/2010TACCESS-WalkerMauney.pdf (mapping differences and user-dependent scaling)



## Forced colours (pass 68)

`box-shadow` is suppressed in forced-colors mode and background tints collapse,
so structural cues must be carried by `outline`/`border` plus system colour
keywords. Measured before: selected node 14% white over white Canvas (~1.07:1),
curve teal on white (~1.9:1). After: `outline: 3px solid Highlight` (~6.2:1 in
the emulated palette), `#graph-path { stroke: CanvasText }`. Keep the normal-mode
ring: it is tighter than an outline and does not crowd nested fractions. Test:
`tests/review-68-forced-colors.test.ts`.

## Mirror cursor mark (pass 70)

The mirror rebuilds its tree only when `mirrorTreeKey(message.tree)` changes, so
cursor moves must be applied separately: `markSelection(surface, message.cursorId)`
after the gated rebuild. Keep it idempotent — repeating a snapshot on the 800 ms
heartbeat must not touch `aria-current`, or a screen reader re-reads the node.
Match nodes by `dataset.nodeId` rather than building a selector from the id.
Test: `tests/review-70-mirror-cursor.test.ts`.

## Container exit cue (pass 108)

Moving out of a container was silent about the container. Measured through the
real reducer on the shipped quadratic: numerator → Up → Up announced `term x.
depth 2, inside row. Path: row, term x.` Nothing names the fraction that was
just left; the listener has to diff that path against the previous one from
memory, and the fraction itself announces as "numerator" at depth 3. Entry is
covered ("inside fraction, as the numerator"); exit was not.

Change: `src/core/boundary.ts` (DOM-free) derives which structural containers
(`Frac`, `Group`, `Root`, `Sup`, `Sub`, `Func`, `Delim`, `Vector`) are on the old
path and not on the new one, and `app.ts` prefixes navigation announcements with
`Left <label>.` — at most two distinct names, deepest first, plus a count. Rows
and terms are not scopes and are never named; a container still on the
destination path is not "left", so sibling moves inside a fraction stay silent;
edge no-ops stay silent; `select` (a jump, not a walk) is unchanged. The clause
rides the normal announcement, so the mirror line and the live region carry it.

Why not the haptic version (F054-2, double pulse on paren entry/exit): the
evidence packet at `/evidence/packet-054.json` reports *no significant*
comprehension or transfer difference from adding haptics to a STEM game, and
`detectHapticSupport` cannot promise a pulse on a desktop browser, so the cue
would vanish on the demo machine. The lexical cue is the approach the abstract
at https://doi.org/10.1002/ets2.12119 (Frankel & Brownstein) describes as under
evaluation for math speech; the wording here is an engineering default with no
comprehension study behind it.

Tests: `tests/review-108-container-exit-cue.test.ts` (9 cases) pins the exact
quadratic line, the two-container Tab, silence on entry / sibling / edge /
same-id / unknown-id, mirror agreement, and the deepest/scan routes.
