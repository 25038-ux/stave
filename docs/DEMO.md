# STAVE demo script (≤ 3:00, one unbroken screen recording)

Setup before recording:

```bash
npm install        # already installed in this workspace
npm run dev        # open the printed localhost URL, Chrome or Firefox
```

Recording notes:
- One unbroken shot inside the app; no cuts. Zoom the browser to 100 %.
- Start from the fresh demo (`Reset` restores it; state is stored per browser).
- Say “estimate”, never “mastery”; say “consistent with”, never “proves”.
- Do not claim first/best/superior, and do not claim screen-reader or user
  testing — those were not run (see `docs/STATUS.md`).

| Time | Beat | What you press / say |
|------|------|----------------------|
| 0:00 | Cold open | “Chemistry and algebra are where blind students are most often told to give up. STAVE is a structural editor you can hear.” |
| 0:10 | Land on the demo | Show `x^2 - 5x + 6 = 0` with the cursor at the root. “The cursor starts at the root. Every move is announced: node, depth, path.” |
| 0:25 | Walk the structure | `↓` into the row, `→` along terms, `↓` into `x^2`, `↓` into the fraction `frac`, `↑`/`Esc` back out. Let the spoken path play between moves. |
| 0:55 | Edit in place | `E`, type `7`, `Enter` — the constant changes and the equation re-renders. `Ctrl+Z` restores it. |
| 1:10 | Play the parabola | `Space` plays the serial sweep (400–1400 Hz); `S` speaks the exact vertex, not a rounded one. Drag the scrub slider to land on a sampled point. |
| 1:35 | Export | Open the export panel: `Alt text`, `MathML`, `LaTeX`. Read the alt-text line aloud. “Same tree, three notations, read-only output.” |
| 2:00 | Switch domain | Change the pack to `chem`, insert `2H2 + O2 -> 2H2O`, note the subscript haptics chip. Then the `mech` pack: set mass to `0` and show the accessible, non-blocking warning. |
| 2:25 | Instructor mirror | Open the mirror view in a second window: read-only snapshot with speech line, cursor path and packing facts. “The instructor sees exactly what the student hears.” |
| 2:40 | Reduced motion | Toggle reduced motion; repeat one cursor move — same tree, same announcement, no transition. |
| 2:52 | Close | “Not a viewer. An instrument.” |

If audio output is unavailable during recording, narrate the on-screen
`status`/announcer text instead — the same strings are visible text, and say
plainly that the audio was not captured.

Timing check before publishing: the script is 2:52 by design, which stays
under the 3:00 limit.
