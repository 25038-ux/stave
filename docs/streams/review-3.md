# Stream review-3 — report (attempt 1, integration ownership)

Scope: integration ownership. Inspected attempt history first. `logs/review-3-1..3`
contain only gateway failures (`503 invalid_or_oversized_request`), no
`logs/review-3-*-verification.log`; there was therefore no earlier independent
check to resume and no working code was rewritten.

## Baseline measured on resume

- `npx vitest run` → **25 files / 238 tests pass**.
- `npm run build` → succeeds, 24 modules, 69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.
- Already-passing work (A1 unit, A3 module, A4–A8, A7 piecewise fallback, A10,
  A11, A13 reducer level, A15–A17, A19) was not repeated.

## Items picked (highest-priority unresolved items testable here)

A9/A12/A18/A20 need a real browser and NVDA/JAWS; not testable here. The two
reachable unresolved items were **A2** (literal 5-key bound) and **A14** (mirror
latency, previously unmeasured). Both were measured test-first.

### A2 — measured navigation cost, test-first

`tests/review-3-a2-nav.test.ts` (**11 tests**). An exhaustive breadth-first
search over the eight documented commands (`left/right/up/down/enter/escape/
tab/shiftTab`) computes the real minimum keystroke cost from the root for every
node of four fixtures (quadratic demo, kind showcase, chemistry reaction,
mechanics system).

Measured, not assumed:

- every node of all four fixtures is reachable; no move leaves the tree;
- cursor is consistent with the tree at every node (`isCursorConsistent`),
  and every node announces node, depth and path;
- demo fixture worst case is **6 keys**, reached by exactly one node, `num`
  (the fraction numerator). The literal "5 keys or fewer" holds for **12 of
  13** demo nodes and fails for that one; the test therefore asserts the honest
  bounds (all others ≤ 5, `num` ≤ 6) instead of the impossible literal claim;
- demo max depth is exactly `DEMO_MAX_DEPTH = 4` with no depth issue; a deeper
  document produces an accessible `depth-beyond-bound` warning (announced,
  never blocking);
- `focusNode` gives direct O(1) access to every node as the bounded path.

Verdict: A2 stays **PARTIAL** — the literal criterion is genuinely not met by
one node, and closing it would require changing cursor semantics owned by
stream A, which this stream does not do. The gap is now quantified.

### A14 — mirror latency, measured for the first time

`tests/review-3-a14-mirror.test.ts` (**5 tests**) uses the platform
`BroadcastChannel` the shipped windows use (Node 22 provides it), with two real
`MirrorBridge` instances and messages built from genuine `reduce()` transitions:

- publish → receive round trip measured at well under the 100 ms budget;
- five consecutive state changes each arrive, in order, and the final state is
  never coalesced away;
- the projected snapshot renders the post-action state, not a one-move-old one;
- the wire message is `type:"mirror"`, `version:1`, and carries no network
  primitive; an unavailable channel reports `supported === false` instead of
  throwing.

Caveat recorded: this is a **same-process** measurement of the real transport.
Cross-window browser delivery latency remains **NOTRUN**.

Verdict: A14 stays **PARTIAL** (module-measured, browser latency unmeasured).

## Test results actually run

- `npx vitest run tests/review-3-a2-nav.test.ts tests/review-3-a14-mirror.test.ts`
  → **16/16 pass** (both files green after fixing two of my own test bugs:
  `validateDepthBound` returns a report object, and `CursorState` is exported
  from `core/types`, not `core/cursor` — product code needed no change).
- `npx vitest run` → **27 files / 254 tests pass**.
- `npm run build` (`tsc -b && vite build`) → succeeds, 24 modules,
  69.94 kB JS / 22.83 kB gzip, 11.31 kB CSS.

## Remaining gaps / blockers (recorded, not worked around)

1. No browser or DOM library in this sandbox (Vitest Node runner), so A9
   (NVDA + JAWS in Firefox), A12 (400 % zoom), A18 (console errors) and A20
   (cold start) stay **NOTRUN**; screen-reader delivery, vibration hardware and
   all human-user testing stay **NOTRUN**.
2. A2's literal 5-key bound fails on one demo node (measured: 6 keys to `num`).
   Fixing it means new cursor semantics — a stream A / contract-level change,
   not this stream's call.
3. Fidelity observation, not changed: the mirror's "Haptic class" field shows
   the last cue that fired (`lastHaptic` in `src/main.ts`), not the focused
   node's class, so it can appear stale after moving to a plain term. Changing
   it is a design decision for stream C, so it is reported here instead of
   silently edited.
4. A3 rendering, A13 authoring and A14 latency are module-level only.

## Verdict

No source change was needed; two unresolved acceptance items now have real
measurements instead of prose. **Ready for human review** of the automated
criteria — not a claim of completion. No "first"/superiority claim is made,
nothing was purchased, submitted or sent over the network.
