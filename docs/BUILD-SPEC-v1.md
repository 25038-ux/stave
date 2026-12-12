# STAVE
## Notation that plays back
**Build specification · v1.0 · 11 Dec 2026**

| | |
|---|---|
| Event | Ryze Hacks 2026 (10-17 Dec) |
| Tracks | Accessible Education (opt-in) + AI in Education |
| Division | Undergraduate (19-22) |
| Freeze | 17 Dec 23:45 PST / 18 Dec 07:45 UTC |
| Video | 3:00 max, YouTube unlisted |
| Team | 3 humans + agent swarm |
| Rule basis | https://ryzehacks.devpost.com/rules |

> **Thesis.** The barrier was never their eyes. It was our notation.
>
> **Product.** A multimodal notation instrument: author math, chemistry and mechanics with sound, touch and a living visual layer; export standards-correct MathML, LaTeX and alt text.
>
> **One-line demo.** A blind student types a quadratic, hears its shape, feels its structure, and hands it to their sighted professor intact.

**Research findings that shape this spec (2026):** NVDA 2025.1+ and JAWS 2026 releases read math in Firefox, and MathML renders natively across major engines, so native MathML export is a working path this year, not a someday plan. Browser SSML is largely ignored, so prosody must be built from chunked utterances with per-utterance rate/pitch and timed silence.

Sources:
- https://www.washington.edu/accesstech/math/
- https://www.disabilityworld.org/articles/math-accessibility-mathml-mathjax/
- https://mathvoice.app/blog/accessible-math-blind-students-mathml-screen-readers
- https://www.testmuai.com/learning-hub/speech-synthesis-api-browser-support/
- https://webaudio.github.io/web-speech-api/

---

## 01 / Scoring map

Every design decision below traces to a rubric line. Nothing is here for taste alone.

| Criterion | Marks | How STAVE takes them |
|---|---|---|
| Impact & Relevance | 25 | Named population, named gatekeeper (chemistry/algebra), social-model framing, real task (authoring, not viewing) |
| Technical Execution | 25 | Parse tree + structural cursor, prosody compiler, sonification engine with research constants, haptic encoder, three exporters, unit tests |
| Innovation | 20 | First unified cross-domain notation engine; first where sound carries geometry; first with a sighted-instructor mirror |
| Design & UX | 15 | Meaning-bearing motion, no-template visual language, reduced-motion parity |
| Presentation | 15 | Blindfold shot, single unbroken gesture, teacher-mirror reveal |

**Positioning rule.** Never say "first accessible math editor." Desmos, Lambda, MathJax and Equatio exist. Say: "They made math readable. Nobody made it playable, and nobody made it cross-domain."

---

## 02 / Scope

**In:** algebra, chemical equations, mechanics notation. Authoring, playback, export, instructor mirror.

**Out:** geometry proofs, matrices beyond 2x2, calculus, braille hardware, real accounts, backend, LLM dependency at runtime.

**Non-goals:** replacing braille; teaching; diagnosing.

**Freeze order if behind:** chemistry, then mechanics, then export, then sonification, then visuals. Chemistry dies first.

---

## 03 / Personas

| ID | Who | Job |
|---|---|---|
| P1 | Blind undergraduate, screen reader, chemistry requirement | Author an equation and hand it in |
| P2 | Low-vision student, 400% zoom, high contrast | Same, with larger targets and no motion |
| P3 | Sighted instructor | See what a blind student is building, live |

P3 is the differentiator. Every competitor serves P1 only.

---

## 04 / Core loop

Choose lexicon -> place nodes (keys or dictation) -> hear structure on every move -> feel structural haptics -> check with S (exact values) -> export or mirror to instructor -> revise.

Every move announces. Nothing is silent. Silence is a bug.

---

## 05 / Notation grammar

```
Node := Row | Term | Op | Group | Frac | Sup | Sub | Root
      | Func | Delim | Unit | Vector | Greek | Charge | Arrow | State
```

Cursor: depth-first. Right/Left siblings; Up into container; Down out; Enter commit; Esc level-up; Tab next field. Every move emits `{nodeId, depth, path, announcement}`.

**Lexicon packs** are data, not code: `symbols[]`, `speechTemplates{}`, `hapticClass`, `sonifyRelevance`. Packs: `algebra`, `chem`, `mech`. Adding a pack adds no engine code. That is the cross-domain claim, proven structurally.

**Validation:** `mech` rejects `m <= 0`; `chem` warns on unbalanced charge; `Unit` warns on dimension mismatch. Warnings never block.

```ts
type Node = {
  id: string;
  kind: NodeKind;
  parent: string | null;
  children: string[];
  value?: string;
  pack: PackId;
  meta?: Record<string, unknown>;
};

type CursorState = { nodeId: string; depth: number; path: string[] };
```

---

## 06 / Speech engine

Three persistent registers, ClearSpeak-derived.
Sources: https://onlinelibrary.wiley.com/doi/full/10.1002/ets2.12132 and https://files.eric.ed.gov/fulltext/ED570857.pdf

| Node | Terse | Standard | Verbose |
|---|---|---|---|
| Frac enter | "frac" | "numerator" | "fraction begins, numerator" |
| Sup enter | "sup" | "exponent" | "superscript, exponent" |
| Group open | "paren" | "open paren" | "grouping begins, open parenthesis" |
| Root | "root" | "square root" | "radical, square root" |

Rules: rate 0.95 standard / 1.15 terse; pitch +8 Hz on container entry, -8 on exit; 90 ms silence after structural tokens; grouping announced before content, never after. Because SSML is unreliable, compile to an **utterance queue**: `[{text, rate, pitch, gapAfterMs}]`. Announce cursor position every 3 moves even when idle.

---

## 07 / Sonification engine

Constants from the SONAIRGRAPH/KIT report.
Sources: https://publikationen.bibliothek.kit.edu/1000186056/168447553 , https://www.mdpi.com/2076-3417/16/14/7137 , https://sonify.psych.gatech.edu/publications/pdfs/2010TACCESS-WalkerMauney.pdf

| Parameter | Value |
|---|---|
| Band | 400-1400 Hz, hard-limited |
| Point spacing | 50-70 ms |
| Mapping | pitch = y, pan = x, volume = abs(delta) |
| Earcons | rising = minimum, falling = maximum, pop = intersection |
| Presentation | serial, one sweep at a time |
| Auto-scale | normalise to viewport before mapping |
| Precision fallback | S speaks coordinates; table view one keystroke |

Piecewise and precise-coordinate functions are the known failure mode. The fallback is mandatory, not optional. Space plays, Left/Right scrub by point, Esc stops.

---

## 08 / Haptics

| Structure | Pattern |
|---|---|
| Frac bar | single 40 ms |
| Sup | rising double 20/20/20 |
| Group | triple 15 ms |
| Error | long 200 ms |
| Intersection | 10 ms tick |

`navigator.vibrate` where available; on-screen pulse glyph otherwise. Toggleable, persisted.

---

## 09 / Visual system

Motion is semantics. Nothing animates decoratively.

| Token | Value |
|---|---|
| Canvas | #08090B |
| Ink | #F2F4F8 |
| Structure | #22E0C8 |
| Accent | #C6F24E |
| Hairline | 1px at 12% |
| Type | variable serif; weight = structural depth |
| Motion | spring stiffness 260 damping 26, 220 ms commit, 90 ms cursor |
| Depth | glass only where nesting is real |

Force vectors scale with magnitude and snap on change. Waves undulate at frequency. Fraction bars draw at the moment "numerator" is spoken. Canvas dims to 30% during audio except the active node.

**Reduced motion:** springs to 0 ms, dimming instant, states identical.
**400% zoom:** single column, no horizontal scroll (WCAG 1.4.10).
Standard: https://www.w3.org/TR/WCAG22/

---

## 10 / Instructor mirror

Second viewport on the same state. Shows the student's live tree, the current speech line as text, and the haptic class. Read-only. Local only. This is the demo's emotional peak: a sighted teacher finally seeing inside the process.

---

## 11 / Export

| Target | Method |
|---|---|
| MathML | Native tree to MathML Core; screen-reader verified |
| LaTeX | Standard serialiser |
| Alt text | Generated from speech templates, standard register, linearised |

Alt text guidance: https://www.section508.gov/create/accessible-equations-formulas/
Never images-with-alt as primary. Harvard's 2026 guide explains why it fails on complex fractions: https://accessibility.huit.harvard.edu/news/2026/08/practical-guide-accessible-math

---

## 12 / Architecture

```
src/core/    tree, cursor, validate, speech, sonify, haptic, export   (pure, tested)
src/ui/      canvas, keys, mirror, tokens                             (no cognition)
src/packs/   algebra.json, chem.json, mech.json
tests/       unit + fixtures
docs/        a11y.md
```

No backend. localStorage only, synthetic ID, visible reset. No network at runtime. WCAG matrix in `docs/a11y.md` with one test per criterion.

---

## 13 / Acceptance tests

| ID | Pass condition |
|---|---|
| A1 | Every keystroke announces |
| A2 | Cursor reaches any node in 5 keys or fewer from root |
| A3 | All three registers render correctly for all 15 node types |
| A4 | SSML-free prosody queue produces audible structure |
| A5 | Sonification stays inside 400-1400 Hz |
| A6 | S speaks exact coordinates |
| A7 | Piecewise function usable via fallback |
| A8 | Haptic fires on all 5 classes |
| A9 | Exported MathML read correctly by NVDA + JAWS in Firefox |
| A10 | Alt text linearised and grammatical |
| A11 | Reduced motion preserves every state |
| A12 | 400% zoom, no horizontal scroll |
| A13 | Keyboard-only completes full authoring task |
| A14 | Mirror updates within 100 ms |
| A15 | mech rejects m <= 0 accessibly |
| A16 | Reset clears storage |
| A17 | No network request during a session |
| A18 | Zero console errors |
| A19 | Pack add requires no engine change |
| A20 | Cold start under 1.5 s |

---

## 14 / Evaluation and claims

Test with 3 blind or low-vision users if reachable; otherwise 3 blindfolded-with-screen-reader proxies. Record task time, completion, SUS.

| Claim | Allowed wording |
|---|---|
| Works | "Completes in our tests" |
| Helps | "Faster than LaTeX in our 3-person pilot" (only with data) |
| Teaches | "Hypothesis" |

Say "estimate," never "mastery." Say "consistent with," never "proves."

---

## 15 / Agent workstreams

Four streams, hard file ownership, no cross-edits. Merge only through the contract in section 05.

| Stream | Owns | Done when |
|---|---|---|
| A / Core | core/tree, core/cursor, core/validate | A2, A19 pass |
| B / Channels | core/speech, core/sonify, core/haptic | A1, A4-A8 pass |
| C / Surface | ui/, tokens, mirror | A11-A14 pass |
| D / Interop | core/export, docs/a11y.md | A9, A10 pass |

**Gate rules.** Every agent writes fixtures before features. Contract change requires a spec bump. Freeze at D5 18:00 UTC: bugfix only after.

---

## 16 / Day plan

| Day | Work | Gate |
|---|---|---|
| D0 (today) | Repo, CI, contracts, packs as data, Devpost project + Submission ID | Contracts merged |
| D1 | Tree, cursor, validation, speech queue | A1, A2 |
| D2 | Sonification, haptics | A5-A8 |
| D3 | Visual language, mirror | A14 |
| D4 | Export, a11y matrix, user test | A9-A13 |
| D5 | Polish, record, freeze | All A |
| D6 | Submit before 23:45 PST | Submitted |

---

## 17 / Demo (2:52)

| Time | Beat |
|---|---|
| 0:00 | "Chemistry is where blind students are told to give up." |
| 0:12 | Blindfold on. |
| 0:22 | Types x^2 - 5x + 6 = 0; speech and haptics fire. |
| 0:52 | Into the exponent, into the fraction; audible descent. |
| 1:20 | Space: the parabola plays. S speaks the vertex. |
| 1:50 | Switch to chemistry: 2H2 + O2 -> 2H2O, subscript haptics. |
| 2:10 | Mirror view: the instructor's screen. |
| 2:25 | Force vector; pitch climbs with magnitude. |
| 2:38 | Reduced motion, same states. |
| 2:45 | "Not a viewer. An instrument." |

One unbroken shot inside the gesture. No cuts.

---

## 18 / Devpost fields

**Tagline:** Notation that plays back.
**Tracks:** Accessible Education, AI in Education.
**Built with:** TypeScript, Web Audio, Web Speech, MathML, Canvas, Vite.
**AI disclosure:** "Agent swarm for implementation under human-specified contracts; no runtime model calls."
**Submission ID:** pasted before anything else.

---

## 19 / Risks

| Risk | Mitigation |
|---|---|
| Three domains too much | Chemistry dies first |
| SSML ignored | Utterance queue |
| MathML misread | Test on NVDA + JAWS D4, not D6 |
| Sonification too abstract | Video shows the mapping on screen while it plays |
| Overclaiming | Evidence ledger, section 14 wording |
| Agent drift | File ownership, contracts, fixtures-first |

---

## 20 / Evidence ledger

| Claim | Status | Source |
|---|---|---|
| Speech styles measurably differ in comprehension | Evidence | ClearSpeak / ETS |
| Sonification conveys trend, not precision | Evidence | KIT; Salamonczyk 2020 |
| 400-1400 Hz, 50-70 ms work | Evidence | KIT synthesis |
| Touchscreen haptics convey graphs | Evidence | ACM TACCESS review |
| MathML now read by NVDA/JAWS | Evidence (2026) | UW; disabilityworld |
| Cross-domain unification improves outcomes | Hypothesis | none yet |
| STAVE is faster than LaTeX | Hypothesis until pilot | none yet |

---

## 21 / End state

A student who has been told chemistry isn't for them types an equation with their ears and their hands, and the professor sees it arrive. No heroics, no cure narrative. Just the notation finally doing its job.

---

## 22 / References

1. WCAG 2.2 — https://www.w3.org/TR/WCAG22/
2. Web Speech API — https://webaudio.github.io/web-speech-api/
3. MathML accessibility gap analysis — https://w3c.github.io/mathml-docs/gap-analysis/
4. ClearSpeak (ETS) — https://onlinelibrary.wiley.com/doi/full/10.1002/ets2.12132
5. ClearSpeak (ERIC full text) — https://files.eric.ed.gov/fulltext/ED570857.pdf
6. Sonification and haptic feedback for graph accessibility (KIT, 2025) — https://publikationen.bibliothek.kit.edu/1000186056/168447553
7. Adaptive sonification of mathematical function graphs — https://www.mdpi.com/2076-3417/16/14/7137
8. Universal design of auditory graphs — https://sonify.psych.gatech.edu/publications/pdfs/2010TACCESS-WalkerMauney.pdf
9. Haptic feedback for blind and low vision: systematic review — https://dl.acm.org/doi/abs/10.1145/3711931
10. Grating haptic perception through touchscreen — https://arxiv.org/html/2511.10026
11. Accessible equations and formulas (Section508) — https://www.section508.gov/create/accessible-equations-formulas/
12. A practical guide to accessible math (Harvard, 2026) — https://accessibility.huit.harvard.edu/news/2026/08/practical-guide-accessible-math
13. MathML support in NVDA/JAWS (UW) — https://www.washington.edu/accesstech/math/
14. Math accessibility: MathML, MathJax and the long road — https://www.disabilityworld.org/articles/math-accessibility-mathml-mathjax/
15. Accessible math for blind students: MathML vs screen readers (2026) — https://mathvoice.app/blog/accessible-math-blind-students-mathml-screen-readers
16. Ryze Hacks 2026 rules — https://ryzehacks.devpost.com/rules
