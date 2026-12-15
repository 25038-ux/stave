import type { Node, StaveTree } from "../core/types";
import type { CursorState } from "../core/types";
import type { Register } from "../core/speech";
import { REGISTER_LABEL, compileNode } from "../core/speech";
import type { ValidationReport } from "../core/validate";
import { findNode } from "../core/tree";

/** Plain-language descriptions shared by the UI, the mirror and help text. */

// The kind-label table now lives in `core/labels.ts` so the validator can name
// a node without importing from `ui/` (Pass 103). Re-exported here to keep the
// existing call sites unchanged.
import { LABEL_WORDS, kindLabel, nodeLabel } from "../core/labels";

export { kindLabel, nodeLabel };

/**
 * Kinds whose children are positional: a child's meaning comes from its index,
 * not from its own kind. A Frac's first child is the numerator and its second is
 * the denominator, so "inside fraction" leaves two different operands sounding
 * identical (measured, Pass 36: both announced "depth 4, inside fraction").
 * The alt-text exporter already said "fraction numerator 5 over denominator 1",
 * so speech and export disagreed about the same node. One table now feeds the
 * removal refusal (app.ts), the live announcement and the breadcrumb.
 */
export const OPERAND_SLOTS: Partial<Record<Node["kind"], readonly string[]>> = {
  Frac: ["numerator", "denominator"],
};

export type OperandSlot = { parentLabel: string; slot: string };

/** Named slot of a positional operand, or null when the parent has none. */
export function operandSlot(tree: StaveTree, nodeId: string): OperandSlot | null {
  const node = findNode(tree, nodeId);
  if (!node?.parent) return null;
  const parent = findNode(tree, node.parent);
  if (!parent) return null;
  const slots = OPERAND_SLOTS[parent.kind];
  if (!slots) return null;
  // Only trust positional names when the parent has its documented arity. A
  // partially repaired fraction no longer records which slot survived, so say
  // "operand" rather than misname it.
  if (parent.children.length !== slots.length) {
    return { parentLabel: nodeLabel(parent), slot: "operand" };
  }
  const index = parent.children.indexOf(node.id);
  if (index < 0) return null;
  return { parentLabel: nodeLabel(parent), slot: slots[index] };
}

/**
 * The route out of a required-operand refusal, at the two moments it is needed.
 *
 * Measured in Chromium before pass 223: click the quadratic's numerator, press
 * F, clear the value field and press Enter. The refusal ended "press Escape to
 * select the whole fraction and remove that", but focus stays in the value
 * field. The first Escape only leaves the field (the active descendant was
 * still `expr-n7`, the numerator); the fraction is selected only by a second
 * Escape. That first Escape also replaced the status with the generic "Left the
 * value field and returned to the equation." line, so the recovery route
 * disappeared at exactly the step where it was needed.
 *
 * `refusal` therefore names returning to the equation as its own step, and
 * `left-field` can be appended after that first Escape so the second press is
 * still prompted. Both refusals and the post-Escape status read from this one
 * function, so the route cannot drift between them.
 */
export function requiredSlotRecovery(
  slot: OperandSlot,
  stage: "refusal" | "left-field",
): string {
  const whole = `the whole ${slot.parentLabel}`;
  return stage === "left-field"
    ? `Press Escape again to select ${whole}, then remove that.`
    : `To remove ${whole} instead, return to the equation and press Escape to select ${whole}, then remove that.`;
}

/**
 * Structural containers that draw their own glyph: a group draws the pair of
 * brackets around its children and a root draws the radical sign in front of
 * its radicand. Their `value` is therefore *not* content.
 *
 * Measured (Pass 156, undone against the reducers, exports read directly):
 * selecting a root that holds `x` and committing the value `3` stored
 * `Root { value: "3" }` and announced "root 3. Value set to 3. Validation
 * changed: 1 new warning" -- while `toMathML` still emitted `<msqrt>x</msqrt>`,
 * `toLaTeX` still emitted `\sqrt{x}` and the alt text still said "square root
 * of x". The typed value reached none of them; on the rendered surface it is
 * drawn in place of the radical sign (`value || "√"`), so the one place it did
 * appear was the place where it is a lie. A group is the same story with
 * brackets: committing `[` rendered `[x)` and exported `(x)`.
 *
 * The table feeds one guard in the `set-value` reducer, so every route that
 * commits a value -- the value field, the `=` / `-` steppers and anything
 * added later -- refuses in the same words instead of writing a decoration the
 * exporters cannot see.
 *
 * Pass 175 added the fraction, which is the worst case of the three. Measured
 * on the shipped quadratic: `F` on the fraction, commit `9`, and the status
 * line said "fraction 9. Value set to 9. 1 edit to undo. U takes back: changed
 * fraction to 9" -- while the rendered expression, `\frac{5}{1}`, the alt text
 * ("fraction numerator 5 over denominator 1") and the graph were unchanged.
 * A root's stray value is at least drawn; a fraction's is not drawn anywhere,
 * so the edit was invisible and still cost an undo step. The `fate` sentence
 * says which of the two happened, because "would replace the bar" would be a
 * false description of a value that is dropped outright.
 */
export const GLYPH_CONTAINERS: Partial<
  Record<Node["kind"], { glyph: string; content: string; replaces: string; fate?: string }>
> = {
  Group: { glyph: "brackets", content: "contents", replaces: "the opening bracket" },
  Root: { glyph: "radical sign", content: "radicand", replaces: "the sign itself" },
  Frac: {
    glyph: "fraction bar",
    content: "numerator and denominator",
    replaces: "the bar",
    fate: "so a value here would be stored but never drawn, spoken or exported, because only the parts inside the fraction are read",
  },
};

/**
 * Node name as it should be read *where it stands*: positional operands get
 * their slot name ("numerator term 5"), everything else keeps `nodeLabel`.
 * Used by the rendered surface's aria-label so browse-mode reading and the
 * live announcement agree with the alt-text export.
 */
export function nodeLabelInPlace(tree: StaveTree, node: Node): string {
  const slot = operandSlot(tree, node.id);
  return slot ? `${slot.slot} ${nodeLabel(node)}` : nodeLabel(node);
}

/** Root-to-node breadcrumb, e.g. "row, term x, exponent 2". */
export function pathLabel(tree: StaveTree, cursor: CursorState): string {
  const labels: string[] = [];
  for (const id of cursor.path) {
    const node = findNode(tree, id);
    if (!node) continue;
    const slot = OPERAND_SLOTS[node.kind] ? null : operandSlot(tree, node.id);
    // Name the slot the author is actually standing on, not just its kind.
    const label = slot ? `${slot.slot} ${nodeLabel(node)}` : nodeLabel(node);
    // Structural rows can nest; do not say "row, row".
    if (labels[labels.length - 1] !== label) labels.push(label);
  }
  return labels.join(", ");
}

/**
 * One announcement for the focused node. The register comes from the core
 * speech contract; position text is appended so the tree shape is audible.
 */
export function describeCursor(tree: StaveTree, cursor: CursorState, register: Register): string {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return "Cursor lost. Press Home or Tab to return to the document.";
  const speech = compileNode({ kind: node.kind, value: node.value }, register).text;
  const parent = node.parent ? findNode(tree, node.parent) : undefined;
  const slot = operandSlot(tree, node.id);
  const position =
    cursor.depth === 0
      ? "at the root"
      : `depth ${cursor.depth}, inside ${parent ? nodeLabel(parent) : "unknown"}${
          slot ? `, as the ${slot.slot}` : ""
        }`;
  return `${speech}. ${position}. Path: ${pathLabel(tree, cursor)}.`;
}

/**
 * One line for the V key: which register is now active, then the current node
 * re-read in it. Cycling registers is only useful if the listener hears the new
 * vocabulary on the same node, so the name and the sample travel together; the
 * mirrors and the visible status line get the same sentence.
 */
export function registerCycleAnnouncement(
  tree: StaveTree,
  cursor: CursorState,
  register: Register,
): string {
  return `${REGISTER_LABEL[register]} register. ${describeCursor(tree, cursor, register)}`;
}

/**
 * Where the cursor stands among its siblings at every level, e.g. "child 2 of
 * 4 in row". The live announcement already says the node kind, depth, parent
 * and path, but not the two numbers that separate two same-kind operands: the
 * index and the total. An author could walk Left/Right to count, at the cost of
 * losing their place. Key I reports the chain instead, on demand, so the
 * ordinary announcement stays short.
 */
const POSITION_SEGMENT_LIMIT = 6;

function childCountLabel(node: Node): string {
  const count = node.children.length;
  if (count === 0) return "no children";
  return `${count} child${count === 1 ? "" : "ren"}`;
}

export function positionChain(tree: StaveTree, cursor: CursorState): string {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return "Cursor lost. Press Home or Tab to return to the document.";

  // Follow parent links, not cursor.path, so a repaired tree with a stale path
  // still gets an honest answer. The visited set stops a corrupt cycle instead
  // of hanging the announcement.
  const chain: Node[] = [node];
  const seen = new Set<string>([node.id]);
  let current = node;
  while (current.parent && !seen.has(current.parent)) {
    const parent = findNode(tree, current.parent);
    if (!parent) break;
    chain.push(parent);
    seen.add(parent.id);
    current = parent;
  }

  const root = chain[chain.length - 1];
  // Say "the root" rather than repeating the root's label after a child
  // segment that already named it ("row is child 1 of 3 in row").
  const rootClause = `the root is a ${LABEL_WORDS[root.kind]} with ${childCountLabel(root)}.`;
  if (chain.length === 1) {
    return `Position: ${rootClause.charAt(0).toUpperCase()}${rootClause.slice(1)}`;
  }

  const segments: string[] = [];
  for (let i = 0; i < chain.length - 1; i += 1) {
    const child = chain[i];
    const parent = chain[i + 1];
    const index = parent.children.indexOf(child.id);
    const total = parent.children.length;
    if (index < 0) continue;
    segments.push(
      `${nodeLabelInPlace(tree, child)} is child ${index + 1} of ${total} in ${nodeLabel(parent)}`,
    );
  }
  const shown = segments.slice(0, POSITION_SEGMENT_LIMIT);
  const hidden = segments.length - shown.length;
  const head = shown.length > 0 ? `${shown.join("; ")}; ` : "";
  const bridge = hidden > 0 ? `${hidden} more level${hidden === 1 ? "" : "s"} above; ` : "";
  return `Position: ${head}${bridge}${rootClause}`;
}

export type Surroundings = { status: string; speech: string };

export function describeSurroundings(tree: StaveTree, cursor: CursorState): Surroundings {
  const node = findNode(tree, cursor.nodeId);
  if (!node) {
    return {
      status: "No part selected",
      speech:
        "No part is selected, so there is nothing around it. Press Home or Tab to return to the document.",
    };
  }
  const label = nodeLabelInPlace(tree, node);
  const firstChild = node.children.length > 0 ? findNode(tree, node.children[0]) : null;
  const inside =
    node.children.length === 0
      ? "It has nothing inside."
      : `${node.children.length} part${node.children.length === 1 ? "" : "s"} inside; Down enters ${
          firstChild ? nodeLabelInPlace(tree, firstChild) : "the first part"
        }.`;

  const parent = node.parent ? findNode(tree, node.parent) : null;
  if (!parent) {
    return {
      status: `around ${label}: root, no parent or siblings`,
      speech: `Around the whole equation: ${label} is the root, so it has no parent and no siblings. ${inside} Cursor stayed on ${label}.`,
    };
  }

  const index = parent.children.indexOf(node.id);
  const total = parent.children.length;
  if (index < 0) {
    // A stale parent link: name the parent and admit the position is unknown
    // rather than inventing a sibling index that the tree does not have.
    return {
      status: `around ${label}: place unknown in ${nodeLabel(parent)}`,
      speech: `Around ${label}: its parent is ${nodeLabel(parent)}, but its place among that parent's parts is unknown. Cursor stayed on ${label}.`,
    };
  }
  const previous = index > 0 ? findNode(tree, parent.children[index - 1]) : null;
  const next = index < total - 1 ? findNode(tree, parent.children[index + 1]) : null;
  const before = previous ? nodeLabelInPlace(tree, previous) : null;
  const after = next ? nodeLabelInPlace(tree, next) : null;
  const place = `part ${index + 1} of ${total} in ${nodeLabel(parent)}`;
  const beforeSpeech = before ? `Before it, ${before}.` : "Nothing before it: it is the first part there.";
  const afterSpeech = after ? `After it, ${after}.` : "Nothing after it: it is the last part there.";
  return {
    status: `around ${label}: ${place} · before ${before ?? "nothing"} · after ${after ?? "nothing"}`,
    speech: `Around ${label}: ${place}. ${beforeSpeech} ${afterSpeech} Parent ${nodeLabel(parent)}. ${inside} Cursor stayed on ${label}.`,
  };
}

export function severityCounts(report: ValidationReport): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const issue of report.issues) {
    if (issue.severity === "error") errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}

/**
 * Design cue for the validation line. Errors outrank warnings, and a clean
 * report stays neutral so repair is not shouted at. The rendered text still
 * names the severity ("1 structural error", "3 warnings"), so this state only
 * reinforces meaning with colour and weight; it is never the sole signal.
 */
export type ValidationState = "ok" | "warning" | "error";

export function validationState(report: ValidationReport): ValidationState {
  const { errors, warnings } = severityCounts(report);
  if (errors > 0) return "error";
  if (warnings > 0) return "warning";
  return "ok";
}

/** Short status line; warnings never block authoring. */
export function validationSummary(report: ValidationReport): string {
  const { errors, warnings } = severityCounts(report);
  const errorPart =
    errors === 0 ? "No structural errors." : `${errors} structural error${errors === 1 ? "" : "s"}.`;
  if (warnings === 0) return `${errorPart} No warnings.`;
  const detail = report.issues
    .filter((issue) => issue.severity === "warning")
    .map((issue) => issue.accessibleMessage)
    .join(" ");
  return `${errorPart} ${warnings} warning${warnings === 1 ? "" : "s"}: ${detail}`;
}

export type HelpRow = { keys: string; action: string };

/** Kept beside the key handler so help cannot drift from the real shortcuts. */
/**
 * The line spoken when F moves focus into the value editor.
 *
 * The editor is the only surface that can change a value, and it sits after the
 * whole expression in the tab order, so a listener who arrives there by walking
 * off the end of the document has no confirmation of which part is about to be
 * edited or what the box already holds. This sentence supplies both facts and
 * the two keys that leave the field, so the move is self-explaining.
 */
export function valueEditorPrompt(tree: StaveTree, cursor: CursorState): string {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return "Value editor. No part is selected.";
  const current = node.value?.trim();
  const held = current ? `Current value ${current}.` : "This part has no value yet.";
  return `${nodeLabelInPlace(tree, node)}. ${held} Type a value and press Enter to commit, or Escape to return to the equation.`;
}

export function helpRows(): HelpRow[] {
  return [
    { keys: "Left / Right", action: "Previous or next sibling" },
    { keys: "Up / Down", action: "Parent or first child" },
    { keys: "Enter", action: "Descend into the first child; commit a value edit" },
    { keys: "Shift+Enter", action: "Jump to the innermost point of this part: the deepest operand, first in reading order when two are tied, announced with its full path; the fraction numerator inside term x is one press from the root instead of six arrow presses, and on a leaf it says already at the innermost point" },
    { keys: "Escape", action: "Level up; stop sonification; in the value field it returns to the equation and discards text you typed but did not commit" },
    { keys: "Home", action: "Jump to the whole equation from any depth; announces the root and leaves focus on the equation surface. A focused form control (export scope, pack select, scrub slider) keeps its own Home; Escape returns to the equation from there" },
    { keys: "Tab / Shift+Tab (equation surface)", action: "Next or previous node in document order; at the last or first node it leaves the editor for the next or previous control, so the editor is never a keyboard trap; elsewhere Tab moves focus normally" },
    { keys: "N / Shift+N", action: "Next or previous operand (leaf token), e.g. a fraction numerator; jumps past container levels and announces the full path" },
    { keys: "[ / ]", action: "Previous or next exact named point on the graph: roots, vertex, y intercept. Speaks the exact x and y without rounding, then names the landmark: on the x-axis or y-axis with the intersection tick, or a minimum or maximum with the rising or falling earcon" },
    { keys: "S", action: "Speak the exact coordinates of the selected graph point" },
    { keys: "Shift+S", action: "Name the pitch of the selected graph point on the Play sweep's pitch map: its exact frequency in hertz, how far it sits from the bottom to the top of the map, and the y values at both ends, then sound that single pitch so the number can be checked by ear" },
    { keys: "G", action: "Describe the whole graph shape: opens up or down, turning point, roots, where the curve is positive or negative, and which side of the turning point it increases and decreases on, plus the x and y window the picture is drawn in and which side of it an axis off screen lies" },
    { keys: "B", action: "Hear a reaction's atom counts: for each element, one low pulse per reactant atom then one high pulse per product atom, closed by a high note when the counts match or two low notes when they differ; the exact left and right numbers are also spoken and shown. Only a one-arrow reaction can be read; other documents refuse and say why" },
    { keys: "D", action: "Describe what changed: compares the graph with the curve you last heard about and names the points that moved, appeared or are gone (for example both roots disappearing); the first press after a fresh, empty or piecewise graph explains it and starts watching from the current curve" },
    { keys: "P", action: "Play the graph shape as a serial sonification sweep" },
    { keys: "Shift+P", action: "Play the pitch scale Play sweep uses: one reference tone for the curve's lowest sample and one for its highest, with a y equals zero tone between them when the curve crosses the axis, each named with its exact value. The sweep itself is unchanged; the references just give a pitch you hear later a value to compare against" },
    { keys: "Z", action: "Play the zero-line sweep: a reference tone at y = 0, then one tone per sample; lower pitches are below the x-axis and higher pitches are above it" },
    { keys: "R", action: "Repeat the current node announcement" },
    { keys: "V", action: "Cycle the speech register: terse, standard, verbose, then terse again. Each press names the active register and re-reads the current node in it, so the three wordings can be compared on the same node without leaving the equation; the Register radio group in settings shows the same value" },
    { keys: "W", action: "Read the whole equation once in reading order, exactly as the alt-text export reads it, then say which node has focus and its depth" },
    { keys: "L", action: "Read just the selected part once, as the alt-text export words that subtree, with explicit boundaries (for example fraction numerator ... over denominator ... end fraction), then name its depth and, for a fraction operand, whether it is the numerator or denominator: one key isolates a nested denominator without replaying the whole document" },
    { keys: "H", action: "Summarise the complexity (size and shape) of the selected part without moving the cursor: how many parts sit below it, how many levels deep it nests, which structural kinds those parts contain (fractions, roots, exponents, subscripts, groups, functions, delimiters, vectors) and how many operators, then its document depth. Use it to gauge a dense expression without reading the whole outline; for example the demo root reports 12 parts below it, 4 levels deep and the fraction at the cursor reports 2 parts below it, 1 level deep" },
    { keys: "I", action: "Say where the selected node sits: its child number and how many siblings share that parent, repeated at every level up to the root, so two same-kind operands (for example two terms) can be told apart without walking the tree" },
    { keys: "A", action: "Say what surrounds the selected part without moving the cursor: its place among its siblings, the part before it and the part after it, its parent, and what Down would enter (for example \"Around numerator term 5: part 1 of 2 in fraction. Nothing before it: it is the first part there. After it, denominator term 6. Parent fraction.\")" },
    { keys: "E", action: "Go to the next validation issue: move the cursor to that node and hear the problem and its path; after the last one it wraps to the first" },
    { keys: "F", action: "Move focus into the Selected node value field for the part under the cursor, with whatever it holds preselected, and hear which part and which value you are about to edit. One press from any depth: the field sits after the whole expression, so walking there itself cost 6 presses from the demo numerator and 13 from the root; Enter commits, Escape returns to the equation" },
    { keys: "Q", action: "Find x at a height: move focus into the \"Value at y\" field beside Value at x, type the y you were asked about and press Enter to hear every x where this curve reaches that height, left to right. One height answers with two crossings, one (the turning point), or none with the lowest or highest point that explains why; each x uses the same three-decimal \"about\" rule as the rest of the graph, so 1.414 is not read out as fifteen digits. It reads the plotted curve only and never edits the equation; Escape returns to the equation surface" },
    { keys: "U", action: "Undo the last edit that changed the document (remove, insert, value, reset) and return the cursor to where it was; says so plainly when no earlier edit is left. Y redoes the edit U just took back" },
    { keys: "Y", action: "Redo the edit U just undid, restoring the document, cursor position and its exact exports; a new edit clears what is left to redo, and inserting, removing or changing a value with nothing undone is harmless" },
    { keys: "Delete / Backspace", action: "Remove the selected part and move the cursor to its parent, announcing what was removed, how many nested nodes went with it and that U undoes it; the document root and a required operand refuse and say why. Acts only while focus is on the equation surface, so the key cannot remove anything from the graph, export or settings controls; in the value field Backspace stays a text edit" },
    { keys: ", / .", action: "Move the selected part one place earlier or later among its siblings: press , for before and . for after, so x squared minus 5x plus 6 becomes x squared plus 6 minus 5x without removing and retyping a term. Names both parts, keeps focus on the one you moved, and U undoes it. A superscript, subscript or charge stays attached to its base and refuses with the reason; the first and last part only say they are already at the edge. Acts only while focus is on the equation surface, so a comma or period in the value field stays text" },
    { keys: "= / - (also + and _)", action: "Step the selected number by one: = adds one, - subtracts one, on a whole number, a decimal, or a negative value with a unit (2x becomes 1x, 5.5 becomes 6.5, -3 stays signed), and speaks the new value through the same path as a typed edit so U undoes it. A part that holds no single number (a variable, a fraction, two numbers) or one too large or too fine to step exactly refuses and gives the reason, so F is still the way into a real edit. Acts only while focus is on the equation surface, so - and = in the value field stay text" },
    { keys: "C", action: "Clear the document to one empty row in the current lexicon, ready for a new equation (the button says New empty equation); U undoes it" },
    { keys: "1-9 then 0", action: "Insert the palette symbol in that position: the first ten buttons print their digit and name it in their accessible label, 0 is the tenth, and the digits follow the current lexicon; symbols past the tenth are reached with Tab. The insert announcement names the symbol; U undoes it" },
    { keys: "M", action: "Show or hide the local instructor mirror" },
    { keys: "T", action: "Jump to the exact coordinate table" },
    { keys: "J", action: "Open the panel list, then press the number printed beside a panel to go there: 1 equation surface, 2 graph and playback, 3 export, 4 exact coordinates, 5 reading and feedback, 6 instructor mirror. Any panel is two keys from the equation surface (the graph's Play button measured 38 Tab presses); Escape closes the list and returns focus where it was" },
    { keys: "K", action: "Find a part: type part of a value or a part name such as fraction, numerator, exponent or term. Every word must match and capitalisation is ignored. Enter jumps the structural cursor to the first match and announces it with its full path, so a part in a long document is one query away instead of a walk from the cursor; the result rows follow reading order, and Escape closes the list and returns focus. The search covers what is spoken (value, part name and kind), not internal ids" },
    { keys: "O", action: "Outline: list the parts of the document in reading order, numbered, each with its depth and its name, marking the part the cursor is on. Use it to learn what the document contains and how deep it nests when you cannot yet name a value to search for; a row's number jumps the structural cursor to that part, arrow keys walk the list, and Escape closes it and returns focus. The list shows the first forty parts, and the status line says how many were left out" },
    { keys: "X", action: "Insert a symbol by name: type part of a spoken name or glyph and press Enter to insert the highlighted symbol from the current lexicon into the selected part's level. Up and down move through the matches, and Escape closes the list and returns focus. The palette's digits stop at the tenth symbol, so without this a chemistry symbol such as sodium or hydroxide cost a Tab walk through the whole editor (measured: 34 presses from the equation to sodium); now it is X, three letters and Enter, and the insert is undoable with U" },
    { keys: "Shift+I", action: "Insert a part by name: type part of a part name such as fraction, root or exponent and press Enter to insert the highlighted kind from the same list as the Insert node select. Every word must match, up and down move through the matches, and Escape closes the list and returns focus. The select sits after the whole equation in the tab order (measured: 18 Tab presses from the equation, 19 to Insert), so this is the one-key route to wrapping a term in a fraction or adding a radical; the insert goes through the same reducer action as the Insert button, announces itself, and U undoes it" },
    { keys: "?", action: "Open or close this help panel" },
    { keys: "Click or tap the curve", action: "Hear the graph sample under the pointer and park the marker on it, then focus the scrub slider so the arrow keys continue one sample from there; a click within half a sample of a root, the vertex or the y intercept names that exact landmark, and pointing stops a running sweep" },
    { keys: "Space (in graph controls)", action: "Play or stop the sweep; arrowing scrubs points" },
    { keys: "Say or type “voice model status”", action: "Hear the Voice model status exactly: Not connected — no voice model is configured, with typed commands and browser speech still available; opens Settings where the key fields stay disabled and empty until server configuration" },
    { keys: "Say or type “speak faster”, “speak slower”, “normal speed”, or “set speech speed to 1.5”", action: "Step the existing Speech speed setting by 0.1 (or set 0.6 to 1.8 times); “speech speed” alone reads the current value; wording and pitch do not change and no sentence compression is applied" },
  ];
}

/**
 * Pass 167: the filter from pass 140 matched the table's own wording only, so
 * the words a reader actually types for a task missed. Measured on the shipped
 * 38 rows, these intent words returned zero shortcuts while the action existed:
 * sound, listen, audio, mouse, pointer, chart, plot, save, copy, download. The
 * rows say "sonification", "click", "graph", "export". `HELP_SYNONYMS` bridges
 * that gap: it only lists paraphrases of words the rows already use, so the
 * table never promises a capability it does not have (zoom still matches
 * nothing, because there is no zoom). A term matches when the row contains it
 * or any of its listed paraphrases; several terms still must all match.
 */
const HELP_SYNONYMS: Record<string, readonly string[]> = {
  sound: ["sonification", "tone", "pitch", "earcon"],
  audio: ["sonification", "tone", "pitch", "earcon"],
  listen: ["sonification", "speak", "tone"],
  mouse: ["click", "pointer", "tap"],
  pointer: ["click", "mouse", "tap"],
  chart: ["graph", "curve"],
  plot: ["graph", "curve"],
  save: ["export", "alt-text"],
  download: ["export"],
  copy: ["export"],
};

/** The terms one query word stands for: itself plus any listed paraphrase. */
function helpSearchTerms(term: string): string[] {
  const extra = HELP_SYNONYMS[term];
  return extra ? [term, ...extra] : [term];
}

/**
 * Pass 140: the help table holds 34 rows and measured 2710 px tall inside a
 * 788 px dialog at 1280x820, so finding the key for one action meant reading
 * or scrolling the whole list. `filterHelpRows` narrows it in place: every
 * whitespace-separated term must appear somewhere in the row's keys or action,
 * case-insensitively, in any order, or match one of that term's paraphrases
 * from `HELP_SYNONYMS`. A query of only spaces is no query at all, so the full
 * list comes back instead of an empty panel.
 */
export function filterHelpRows(rows: HelpRow[], query: string): HelpRow[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return rows;
  return rows.filter((row) => {
    const haystack = `${row.keys} ${row.action}`.toLowerCase();
    return terms.every((term) => helpSearchTerms(term).some((candidate) => haystack.includes(candidate)));
  });
}

/** The paraphrases the filter understands, for tests and the empty-result hint. */
export function helpSynonyms(): Readonly<Record<string, readonly string[]>> {
  return HELP_SYNONYMS;
}

/**
 * The line under the filter field. It is a polite live region, so the count is
 * spoken once the typing settles rather than on every row rebuild, and it names
 * the query back so a screen-reader user can confirm what was searched.
 */
export function helpFilterSummary(query: string, matched: number, total: number): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) return `Showing every shortcut (${total}).`;
  if (matched === 0) {
    return `No shortcut matches "${trimmed}". Change the filter to see the list again.`;
  }
  return `${matched} of ${total} shortcuts match "${trimmed}".`;
}
