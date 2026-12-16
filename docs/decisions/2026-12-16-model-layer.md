# Decision: STAVE is LLM-backed, so the model layer may use the network

Date: 2026-12-16
Owner order: "everything in stave done by its agent should be backed by an LLM",
"it should have good model routing and fast fallbacks".

## Old expectation, now replaced

Three security tests (`review-309`, `review-319`, `review-327`) asserted that
**no file under `src/` contains `fetch(`**:

```ts
expect(allSrcTs()).not.toMatch(/\bfetch\s*\(/);
```

That was correct while STAVE had no model: it guaranteed a voice key could never
leak through a network call. Keeping it would forbid the product the owner asked
for, so the assertion is replaced, not deleted.

## New expectation

1. `fetch` is allowed in exactly two files: `src/ui/model-router.ts` and
   `src/ui/model-setup.ts`.
2. Those files may call only a same-origin path (`/v1/chat/completions`,
   `/health`) or an HTTPS provider. `httpProvider` rejects plain HTTP to a public
   host and rejects secret-shaped headers (`Authorization`, `x-api-key`, ...).
3. Every other module under `src/` stays network-free.
4. No `VOICE_*`, provider key or `Authorization: Bearer` literal exists anywhere
   in client source. The credential lives only in `server.py`'s environment.
5. The proxy allowlists the model, caps body and output, rate-limits, and logs no
   prompt or answer content.

## Tests updated in the same commit

- `tests/review-309-voice-model.test.ts`
- `tests/review-319-voice-status-query.test.ts`
- `tests/review-327-voice-status-scroll.test.ts`

They now compute the offending file list and require it to be empty, so a new
module that adds `fetch` fails the suite unless it is added to the allowlist on
purpose.
