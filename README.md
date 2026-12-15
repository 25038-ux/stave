# STAVE · Notation that plays back

A keyboard-accessible notation editor for algebra, chemistry and mechanics. Navigate a shared expression tree, listen to its structure, explore the graph with sound and exact coordinates, and export MathML, LaTeX or alternative text. The app runs in the browser and stores work locally.

## Run locally

Use Node.js 22.12+ and run `npm ci`, then `npm run dev`. Run `npm test` for the regression suite and `npm run build` for a static production build in `dist/`.

Start with the quadratic example. Follow the on-screen keyboard guide, or press **?** outside a text field. The instructor view uses another window on the same origin. Browser speech, audio and vibration depend on the device.

## Voice model (disconnected)

Settings → Reading and feedback → **Voice model** is a disconnected
placeholder. The API key field is disabled, masked (`type="password"`),
empty, and carries no value; the optional model-name field is likewise
disabled. The status reads “Not connected — no voice model is configured.”
Typed commands and the browser's own speech remain available exactly as
before. Nothing in the browser reads, stores, logs or transmits a key, and
the placeholder never reports a successful connection.

A future voice-model service, if one is ever added, must be configured
only on a server that this static app does not ship with. Its environment
placeholders are intentionally empty:

```
VOICE_MODEL_API_KEY=
VOICE_MODEL_ID=
```

Set them server-side only. Never paste a real key into the settings page,
this repository, client storage or logs, and never expose them to the
browser bundle.

## Evidence

See [the specification](docs/BUILD-SPEC-v1.md), [acceptance notes](docs/STATUS.md) and [the demo](docs/DEMO.md). Automated tests do not establish real screen-reader or user validation. This is an AI-assisted hackathon prototype.
