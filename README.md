# STAVE · Notation that plays back

A keyboard-accessible notation editor for algebra, chemistry and mechanics. Navigate a shared expression tree, listen to its structure, explore the graph with sound and exact coordinates, and export MathML, LaTeX or alternative text. The app runs in the browser and stores work locally.

## Run locally

Use Node.js 22.12+ and run `npm ci`, then `npm run dev`. Run `npm test` for the regression suite and `npm run build` for a static production build in `dist/`.

Start with the quadratic example. Follow the on-screen keyboard guide, or press **?** outside a text field. The instructor view uses another window on the same origin. Browser speech, audio and vibration depend on the device.

## Evidence

See [the specification](docs/BUILD-SPEC-v1.md), [acceptance notes](docs/STATUS.md) and [the demo](docs/DEMO.md). Automated tests do not establish real screen-reader or user validation. This is an AI-assisted hackathon prototype.
