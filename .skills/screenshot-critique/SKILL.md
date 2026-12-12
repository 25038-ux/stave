---
name: stave-screenshot-critique
description: Critique STAVE screenshots and browser captures with measurable layout, accessibility, and interaction checks.
---
# STAVE screenshot critique

Use screenshots as evidence of visible state, not proof of behavior. Compare against the documented shell and demo flow: equation editing, graph playback, export, chemistry/mechanics pack switch, mirror, and reduced motion. Pair visual review with Playwright checks for page errors, failed requests, focus order, keyboard shortcuts, 320px reflow, 400% zoom, and mirror read-only behavior. Run axe or an equivalent accessibility audit when available and record tool/version.

Report each finding with screenshot/URL, viewport, observed behavior, severity, reproducible steps, and a proposed minimal fix. Re-test the same viewport and preserve before/after evidence. Acceptance requires zero unexplained console/page errors, no unintended network requests, visible focus, and a documented fallback for every failed check.
