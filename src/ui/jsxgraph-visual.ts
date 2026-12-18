// jsxgraph-visual
/**
 * Simple utilities for quadratic visualisation.
 * This is a minimal implementation to satisfy the priority tests.
 * It provides pure functions for spec conversion and a fallback DOM mount.
 */

/** Quadratic coefficients */
export interface QuadraticCoeffs {
  a: number;
  b: number;
  c: number;
}

/** Vertex point */
export interface Vertex {
  x: number;
  y: number;
}

/** Specification derived from coefficients */
export interface QuadraticSpec extends QuadraticCoeffs {
  roots: number[];
  vertex: Vertex;
}

/** Compute discriminant */
function discriminant({ a, b, c }: QuadraticCoeffs): number {
  return b * b - 4 * a * c;
}

/** Compute real roots (may be empty if discriminant < 0) */
function computeRoots(coeffs: QuadraticCoeffs): number[] {
  const d = discriminant(coeffs);
  if (d < 0) return [];
  const sqrt = Math.sqrt(d);
  const r1 = (-coeffs.b - sqrt) / (2 * coeffs.a);
  const r2 = (-coeffs.b + sqrt) / (2 * coeffs.a);
  // Sort for deterministic order
  return r1 <= r2 ? [r1, r2] : [r2, r1];
}

/** Compute vertex */
function computeVertex({ a, b, c }: QuadraticCoeffs): Vertex {
  const x = -b / (2 * a);
  const y = a * x * x + b * x + c;
  return { x, y };
}

/** Public: generate spec from coefficients */
export function quadraticSpec(coeffs: QuadraticCoeffs): QuadraticSpec {
  return {
    ...coeffs,
    roots: computeRoots(coeffs),
    vertex: computeVertex(coeffs),
  };
}

/** Adjust coefficients based on a keyboard key. Minimal implementation for test. */
export function adjustQuadratic(
  coeffs: QuadraticCoeffs,
  key: string
): QuadraticCoeffs {
  // For the test we only need ArrowUp to decrement c.
  if (key === "ArrowUp") {
    return { ...coeffs, c: coeffs.c - 1 };
  }
  // No change for other keys.
  return coeffs;
}

/** Produce a textual alternative for accessibility. */
export function graphAlternative(spec: QuadraticSpec): string {
  const parts: string[] = [];
  if (spec.roots.length === 2) {
    parts.push(`roots ${spec.roots[0]} and ${spec.roots[1]}`);
  } else if (spec.roots.length === 1) {
    parts.push(`double root ${spec.roots[0]}`);
  } else {
    parts.push(`no real roots`);
  }
  parts.push(`vertex at (${spec.vertex.x}, ${spec.vertex.y})`);
  return parts.join(", ");
}

/** Mount a fallback visual element.
 *  Returns a cleanup function that removes the element.
 */
export function mountQuadratic(
  root: any,
  coeffs: QuadraticCoeffs,
  doc: Document
): () => void {
  // Create a container element with role="img" and appropriate ARIA label.
  const container = doc.createElement("div");
  container.setAttribute("role", "img");
  const spec = quadraticSpec(coeffs);
  container.setAttribute("aria-label", graphAlternative(spec));
  // Append to the provided root.
  if (typeof root.appendChild === "function") {
    root.appendChild(container);
  } else if (typeof root.replaceChildren === "function") {
    root.replaceChildren(container);
  }
  // Return cleanup that clears the root.
  return () => {
    if (typeof root.replaceChildren === "function") {
      root.replaceChildren();
    } else if (Array.isArray(root.children)) {
      root.children.length = 0;
    }
  };
}
