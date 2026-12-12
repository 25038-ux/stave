---
name: stave-accessible-3d
description: Add progressive Three.js depth only when it clarifies STAVE structure, with accessible fallbacks and bounded performance.
---
# STAVE accessible 3D

Use only when depth materially explains nesting, force, or graph structure. Keep the 2D DOM/MathML/SVG presentation authoritative; Three.js is an enhancement, never the only channel. Provide a static 2D fallback, screen-reader description, keyboard controls, audio/haptic parity where appropriate, and a reduced-motion mode that removes camera/animation while preserving state.

Measure bundle cost, frame rate, memory, input latency, keyboard reachability, focus order, contrast, and behavior at 320px/400% zoom. Respect `prefers-reduced-motion`; pause or simplify rendering when hidden. Avoid unbounded meshes, per-frame allocations, and decorative animation.

Acceptance: all information and actions remain available without WebGL, pointer, motion, or audio; WCAG checks and Playwright keyboard tests pass; performance budgets are recorded; unsupported devices receive the static fallback; no claim of accessibility is made without the measured matrix.
