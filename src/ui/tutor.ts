import { cleanFloat, parseDecimalValue } from "./evaluate";
import { evaluateQuadratic, vertexOf } from "./graph";
import type { QuadraticCoefficients } from "./graph";
import { formatQuadratic, speakValue } from "./view";

/**
 * Pass 294: an accessible tutor for the current maths tree.
 *
 * Pure and DOM-free. Every number below is computed from the authored
 * quadratic's own coefficients (a, b, c) — never from the demo curve the graph
 * falls back to — so the panel, the live region and speech can share one
 * string. There is no backend and no network: the explanation is arithmetic on
 * the document the learner already typed.
 *
 * The worked example comes first: x² − 4 = 0 is the difference of squares, so
 * its roots ±2, its vertex (0, −4) and its symmetry about the y-axis are shown
 * concretely, and only then generalised to any a x² + b x + c with a ≠ 0
 * (two roots, a repeated root, or no real roots).
 */

export type TutorAction = "explain" | "why" | "hint" | "quiz";

export type TutorQuiz = {
  /** The question shown and spoken, verbatim. */
  prompt: string;
  /** The single numeric answer the check accepts. */
  answer: number;
  /** How the answer is named, e.g. "the smaller root". */
  answerName: string;
};

export type TutorContent =
  | {
      status: "ok";
      coeffs: QuadraticCoefficients;
      /** Cache key: identical coefficients must not reset hint/quiz progress. */
      key: string;
      expression: string;
      discriminant: number;
      discriminantRoot: number | null;
      roots: number[];
      vertex: { x: number; y: number };
      yIntercept: number;
      opens: "upward" | "downward";
      /** The one correct explanation: equation, shape, vertex, roots. */
      explanation: string;
      /** Why: the causal reasons behind the shape and the roots. */
      why: string;
      /** Progressive hints; level 0 is the gentlest next step. */
      hints: string[];
      quiz: TutorQuiz;
    }
  | { status: "refused"; message: string };

const REFUSAL =
  "The tutor works on a readable quadratic in x, like x squared minus four equals zero. " +
  "This document is not one, so there is nothing honest to explain yet. Nothing changed.";

/** Roots of a x² + b x + c from the discriminant, sorted, float-cleaned. */
export function tutorRoots(coeffs: QuadraticCoefficients): {
  discriminant: number;
  discriminantRoot: number | null;
  roots: number[];
} {
  const discriminant = cleanFloat(coeffs.b * coeffs.b - 4 * coeffs.a * coeffs.c);
  if (coeffs.a === 0) return { discriminant, discriminantRoot: null, roots: [] };
  if (discriminant < 0) return { discriminant, discriminantRoot: null, roots: [] };
  const root = cleanFloat(Math.sqrt(discriminant));
  if (discriminant === 0) {
    return { discriminant, discriminantRoot: root, roots: [cleanFloat(-coeffs.b / (2 * coeffs.a))] };
  }
  const first = cleanFloat((-coeffs.b - root) / (2 * coeffs.a));
  const second = cleanFloat((-coeffs.b + root) / (2 * coeffs.a));
  return {
    discriminant,
    discriminantRoot: root,
    roots: [Math.min(first, second), Math.max(first, second)],
  };
}

function signed(value: number): string {
  return value < 0 ? `- ${speakValue(Math.abs(value))}` : `+ ${speakValue(value)}`;
}

function quizFor(
  coeffs: QuadraticCoefficients,
  discriminant: number,
  roots: number[],
  vertex: { x: number; y: number },
): TutorQuiz {
  if (roots.length === 2 && roots[0] !== roots[1]) {
    return {
      prompt:
        `Quiz: for ${formatQuadratic(coeffs)}, what is the smaller root? ` +
        `Type a number and press Check answer.`,
      answer: roots[0],
      answerName: "the smaller root",
    };
  }
  if (roots.length === 1) {
    return {
      prompt:
        `Quiz: for ${formatQuadratic(coeffs)}, what is its only (repeated) root? ` +
        `Type a number and press Check answer.`,
      answer: roots[0],
      answerName: "the repeated root",
    };
  }
  // No real roots: the discriminating quantity is the discriminant itself.
  return {
    prompt:
      `Quiz: for ${formatQuadratic(coeffs)}, there is no real root. ` +
      `What is the discriminant, b squared minus 4ac? Type a number and press Check answer.`,
    answer: discriminant,
    answerName: "the discriminant",
  };
}

/** Build the full tutor content for one authored quadratic, or refuse honestly. */
export function tutorFor(coeffs: QuadraticCoefficients | null): TutorContent {
  if (!coeffs || coeffs.a === 0 || !Number.isFinite(coeffs.a + coeffs.b + coeffs.c)) {
    return { status: "refused", message: REFUSAL };
  }
  const { a, b, c } = coeffs;
  const expression = formatQuadratic(coeffs);
  const { discriminant, discriminantRoot, roots } = tutorRoots(coeffs);
  const rawVertex = vertexOf(coeffs);
  const vertex = { x: cleanFloat(rawVertex.x), y: cleanFloat(rawVertex.y) };
  const opens: "upward" | "downward" = a > 0 ? "upward" : "downward";
  const isDemo = a === 1 && b === 0 && c === -4;

  // --- Explanation (the one correct account, same string seen and heard) ---
  const shape =
    a > 0
      ? `Because a is ${speakValue(a)}, which is positive, the curve opens upward, so the vertex is its lowest point.`
      : `Because a is ${speakValue(a)}, which is negative, the curve opens downward, so the vertex is its highest point.`;
  const vertexLine =
    `The vertex is at x equals ${speakValue(vertex.x)}, y equals ${speakValue(vertex.y)}: ` +
    `x is minus b over 2a, that is ${speakValue(-b)} over ${speakValue(2 * a)}.`;
  const interceptLine = `It crosses the y-axis at x equals 0, y equals ${speakValue(c)}, because setting x to 0 leaves only c.`;
  let rootsLine: string;
  if (roots.length === 2) {
    rootsLine =
      `The discriminant is ${speakValue(discriminant)}, whose square root is ${speakValue(discriminantRoot ?? 0)}. ` +
      `The roots are x equals ${speakValue(roots[0])} and x equals ${speakValue(roots[1])}: ` +
      `each one makes the left-hand side zero, which is why the curve crosses the x-axis there.`;
  } else if (roots.length === 1) {
    rootsLine =
      `The discriminant is 0, so both copies of the root coincide: the only root is x equals ${speakValue(roots[0])}. ` +
      `The curve touches the x-axis at the vertex instead of crossing it.`;
  } else {
    rootsLine =
      `The discriminant is ${speakValue(discriminant)}, which is negative, so there is no real root: ` +
      `the curve never reaches the x-axis. Its vertex y is ${speakValue(vertex.y)}, never 0, which confirms it stays on one side.`;
  }
  const demoLine = isDemo
    ? ` Start with the worked example: x squared minus four is a difference of squares, ` +
      `(x minus 2)(x plus 2), so the roots are 2 and minus 2, symmetric about the y-axis because there is no x term.`
    : "";
  const explanation =
    `Your equation is ${expression}. ${demoLine} ${shape} ${vertexLine} ${interceptLine} ${rootsLine}`;

  // --- Why (causal, generalising the worked example) ---
  const symmetry =
    b === 0
      ? `There is no x term (b is 0), so the curve is symmetric about the y-axis and the vertex sits at x equals 0.`
      : `Because b is ${speakValue(b)}, not 0, the symmetry axis is shifted to x equals ${speakValue(vertex.x)} instead of the y-axis.`;
  const scale =
    a === 1
      ? `The coefficient of x squared is 1, so the curve rises or falls at the unit rate before the x term is added.`
      : `The coefficient of x squared is ${speakValue(a)}, so the curve is stretched vertically by that factor compared with x squared.`;
  const signLine =
    roots.length === 0
      ? `With a negative discriminant the expression keeps one sign everywhere, which is why there is no crossing.`
      : discriminant === 0
        ? `A discriminant of exactly 0 is the boundary case: the vertex lands on the x-axis, giving one repeated root.`
        : `A positive discriminant means the quadratic formula gives two different real values, which is why there are two crossings.`;
  const why = `Why: ${shape} ${symmetry} ${scale} ${signLine} ${interceptLine}`;

  // --- Progressive hints (the next hint only, level by level) ---
  const hints: string[] = [
    `Hint 1: read off a, b and c from ${expression}: a is ${speakValue(a)}, b is ${speakValue(b)}, c is ${speakValue(c)}.${isDemo ? " For x squared minus four, b is 0." : ""}`,
    `Hint 2: the discriminant is b squared minus 4ac, here ${speakValue(b)} squared minus 4 times ${speakValue(a)} times ${speakValue(c)}, which is ${speakValue(discriminant)}. Its sign tells you how many real roots there are.`,
  ];
  if (roots.length === 2) {
    hints.push(
      `Hint 3: take the square root of the discriminant, ${speakValue(discriminantRoot ?? 0)}, then the roots are (minus b plus or minus that) over 2a: (${speakValue(-b)} plus or minus ${speakValue(discriminantRoot ?? 0)}) over ${speakValue(2 * a)}.`,
    );
  } else if (roots.length === 1) {
    hints.push(
      `Hint 3: with discriminant 0 the formula collapses to minus b over 2a, which is ${speakValue(-b)} over ${speakValue(2 * a)}.`,
    );
  } else {
    hints.push(
      `Hint 3: a negative discriminant has no real square root, so stop there: there is no real root to find, and the answer to check is the discriminant itself.`,
    );
  }
  hints.push(
    `Hint ${hints.length + 1}: check any root by substitution: at x equals the root, ${expression} must give y equals 0. For instance at the vertex x equals ${speakValue(vertex.x)}, y is ${speakValue(evaluateQuadratic(coeffs, vertex.x))}.`,
  );

  return {
    status: "ok",
    coeffs,
    key: `${a}|${b}|${c}`,
    expression,
    discriminant,
    discriminantRoot,
    roots,
    vertex,
    yIntercept: cleanFloat(c),
    opens,
    explanation,
    why,
    hints,
    quiz: quizFor(coeffs, discriminant, roots, vertex),
  };
}

/** The hint at a given level, clamped; level 0 is the first next step. */
export function tutorHint(content: Extract<TutorContent, { status: "ok" }>, level: number): string {
  const clamped = Math.max(0, Math.min(content.hints.length - 1, Math.floor(level) || 0));
  return content.hints[clamped];
}

export type TutorCheck =
  | { verdict: "correct"; message: string }
  | { verdict: "wrong"; message: string }
  | { verdict: "invalid"; message: string };

/**
 * Check one typed (or dictated-transcript) quiz answer. Parsing is the same
 * strict decimal grammar as the value probe, so "1.4.2" or a word can never
 * pass, and the tolerance matches the three-decimal speech rule: an answer
 * spoken as "about 1.414" is accepted, a different number is not.
 */
export function checkTutorAnswer(
  content: Extract<TutorContent, { status: "ok" }>,
  raw: string,
): TutorCheck {
  const parsed = parseDecimalValue(raw, "x");
  if (!parsed.ok) return { verdict: "invalid", message: parsed.message };
  const expected = content.quiz.answer;
  const tolerance = Math.max(0.0016, Math.abs(expected) * 1e-9);
  if (Math.abs(parsed.value - expected) <= tolerance) {
    return {
      verdict: "correct",
      message:
        `Correct. ${content.expression} has ${content.quiz.answerName} ` +
        `${speakValue(expected)} — that is the value you typed. ${content.why}`,
    };
  }
  return {
    verdict: "wrong",
    message:
      `Not yet: ${speakValue(parsed.value)} is not ${content.quiz.answerName} of ${content.expression}. ` +
      `${tutorHint(content, 1)} Try again — press Check answer with a new number, or press Hint for the next step. Nothing in the equation changed.`,
  };
}
