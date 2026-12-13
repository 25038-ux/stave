# STAVE — submission notes

Honest packaging for Ryze Hacks. **Nothing has been submitted or published
from this workspace**; these are the instructions and disclosures the person
submitting must follow.

## What it is

A keyboard-first, screen-reader-oriented structural math editor. You author an
expression tree, hear every cursor move, play a graph as a serial tone sweep,
and export the same tree to MathML, LaTeX and alt text. A second window can
mirror the session read-only for an instructor. No backend, no accounts, no
network requests, no runtime model calls.

Run it:

```bash
npm install
npm run dev      # development
npm run build    # production build in dist/
npm test         # the regression suite (see docs/STATUS.md for the last measured run)
```

## Claims we may make

- “Completes the documented authoring tasks in our tests.” (The suite passes
  and `npm run build` succeeds; docs/STATUS.md records the last measured run,
  the build size and the browser gate result — those numbers move every pass,
  so they are not copied here.) Among them `tests/review-43-demo-path.test.ts`
  drives the three-minute demo script's key sequence through the real reducer:
  N ×3 to the numerator, ↑/↓, → to the denominator, 7 over 2 → coefficient
  -3.5, and the matching LaTeX / MathML / alt text.)
- “Designed so every structural move is announced and every state is reachable
  by keyboard.” (Keyboard and announcement logic are unit-tested.)
- “Exports the same tree as MathML, LaTeX and alt text.”

## Claims we must not make

- No “first”, “best”, “only”, “revolutionary”, or superiority over other tools.
- No claim of blind/low-vision user testing, SUS scores, or task timings — none
  were run.
- No claim that screen readers read the exported MathML correctly — A9 was not
  run (see `docs/STATUS.md`).
- No “teaches” or “mastery” language; at most “hypothesis”.

## Innovation framing (comparative, verifiable)

Instead of claiming novelty outright, describe the combination and let the
recording show it:

1. **One tree, three registers** — DOM rendering, speech and sonification are
   projections of the same structural model, so they cannot drift apart.
2. **Audible structure, not just labels** — cursor depth and path are spoken in
   a fixed grammar, and the graph is a serial 400–1400 Hz sweep with a scrub
   control that lands on the exact sampled values spoken by `S`.
3. **Exactness over rounding** — coordinate speech and the coordinate table use
   the same exact values; no “about 2.4” approximations.
4. **Instructor mirror without a backend** — a read-only `BroadcastChannel`
   snapshot, no server, no accounts.

Where other tools differ: mainstream equation editors are visually oriented and
their speech is an overlay; LaTeX-to-speech pipelines speak source, not
structure. STAVE inverts that by making the structure the thing you navigate.
That is a design position, not a measured advantage.

## AI assistance disclosure

- Built with an AI coding agent (OmegaRuntime) across four implementation
  streams plus an integration stream, under a written build spec.
- The agent wrote and ran the tests, the wiring and these docs; the human
  submitter should review the code and record the demo before submitting.
- No external services, fonts, model calls, purchases or network access were
  used; all logic runs locally.

## Video

- Hard limit: **3 minutes**. The script in `docs/DEMO.md` is timed to 2:52.
- Record one unbroken shot; do not claim audio/visual checks that were not
  performed. If audio cannot be captured, say so and narrate the visible status
  text.
- No cuts that hide a failure; if a step misbehaves, keep it and note it.

## Before submitting (checklist)

- [ ] `npm test` and `npm run build` both pass on a clean checkout.
- [ ] Recorded video is ≤ 3:00 and matches `docs/DEMO.md`.
- [ ] No secrets, tokens or personal data in the repo or video.
- [ ] `docs/STATUS.md` gaps (A2, A3, A7, A9, A12, A13, A14, A18, A20) are
      acknowledged, not papered over.
- [ ] Submit only if the deadline has not passed — the spec's target is 23:45
      PST. **Do not submit or publish on the agent's behalf.**
