# Decision: STAVE's brain is `noesis-tutor`, not the development backbone

Date: 2026-12-16
Owner order: "Ember and NIM are for developing STAVE, not being its brain."

## What changed

- The gateway gained a dedicated learner alias, `noesis-tutor`:
  `['fast', 'research', 'ember', 'free', 'nim', 'code']` — Groq and Gemini
  lead, Ember/NIM/OpenRouter/Go are later hedges only.
- For small learner turns the tutor alias is ranked by live health instead of a
  pinned leader, so the fastest healthy provider answers.
- `server.py` allowlists `noesis-tutor`; the browser router calls it through the
  same-origin proxy.
- The development aliases (`noesis-code`, `noesis-primary`, ...) are unchanged
  and still lead with Ember for the agents' large payloads.

## Bounded latency (a slow provider is invisible)

- Every gateway request now has a hard wall-clock deadline: 12 s for small
  turns, 90 s for large agent payloads.
- The hedge is a staggered race: the next compatible route starts every hedge
  window (900 ms small, 8 s large) and the first usable answer wins. Nothing is
  awaited past the deadline.
- A full semaphore returns 503 in 1.5 s instead of queueing.
- The browser router waits up to 3.5 s for a real answer, then answers from the
  local teacher; its own timeout is 9 s.

## Future models

Flash models and voice models join `noesis-tutor` through
`/opt/noesis/providers.d/*.json` (routes + aliases) with no client change and
no gateway code change. The client allowlist in `server.py` already keeps the
other aliases available for that switch.
