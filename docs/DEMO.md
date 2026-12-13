# STAVE · Notation that plays back

Plan for one continuous recording under three minutes. Rehearse with a timer. These are target times.

Use a fresh browser profile and the quadratic example. Keep the student and instructor windows on the same origin in the same profile. Reset clears local work, so never reset a student's existing document for a recording. Use `npm ci` and `npm run dev` for a local checkout. Check browser audio before recording and leave browser focus outside text fields for shortcuts.

| Time | Action | Suggested narration |
| --- | --- | --- |
| 0:00 | Show the equation and graph. | “Can you hear where this parabola dips below zero? I’ll use the keyboard to find out.” |
| 0:12 | Press **P** for the sweep. Let it finish, then press **T** to open the coordinate table. | “Pitch follows height. I hear the dip. The table gives me two roots, 2 and 3, and a minimum at 2.5, negative 0.25.” |
| 0:36 | From the table, press **J**, **2**, **Tab** to put focus on the scrubber without the mouse (Escape stays in the panel), move it, then press **S** outside the control: the spoken sentence also appears in the status line under the graph. | “Sound tells me the shape. When I need a number, I can ask for that point.” |
| 0:52 | From the root, press **H** to hear the size of the whole expression, then **N** three times, pausing for speech. Press **↑**, then **↓**. Leave the numerator selected. | “Twelve parts, four levels. Here is the numerator, five. Its parent is the fraction. Moving back down takes me to five again.” |
| 1:13 | With the numerator selected, change **Selected node value** to 7 and choose **Commit value**. Commit keeps focus in the value field, where arrows move the text caret, so press **Escape** to return to the equation — then **→** reaches the denominator (its sibling; **↓** stays on the numerator). Change it to 2 and commit. | “I’ve changed five over one to seven over two. Now the coefficient is negative 3.5. Watch the graph move.” |
| 1:42 | Show **MathML**, **LaTeX** and **Alt text**. Point out the same fraction in each. | “These three exports all come from the structure I edited.” |
| 2:03 | Open the instructor view. In the student window, select a term and use **N** or **Shift+N**. | “My instructor can follow the cursor in this read-only window. I keep control of the equation.” |
| 2:26 | Show the chemistry and mechanics palettes if time permits. Return to the editor and show the reduced-motion control. | “The same navigation model extends to other notation. The student chooses how to receive feedback.” |
| 2:47 | Return to the graph and finish. | “STAVE lets me write the structure, hear its shape and share exactly what I changed.” |

If audio fails to record, disclose that limitation. Distinguish automated browser checks from assistive-technology or user testing. Do not claim measured learning gains or independent validation. Verify the controls against the actual recording build before submitting.

