import type { ValidationIssue, ValidationReport } from "../core/validate";

/**
 * A spoken notice for a document whose validation status just changed.
 *
 * Validation already prints to the page (and `#validation` is a live region on
 * its own), but an author who is listening rather than looking only heard the
 * node they inserted. Deepening a document past DEMO_MAX_DEPTH therefore added
 * warnings in silence until they happened to press the validation button. The
 * reducer appends this notice to the announcement for the edit that caused the
 * change, so a screen-reader user hears it once, in the same utterance, without
 * having to discover `E` first.
 *
 * Only additions and removals are reported: an unchanged report is null, so
 * moving the cursor never repeats the whole validation list.
 */
export type ValidationChange = {
  /** Sentence to append to the edit's announcement. */
  text: string;
  /** An added structural error outranks the edited node's own haptic class. */
  severity: "error" | "warning";
};

function issueKey(issue: ValidationIssue): string {
  return `${issue.severity}|${issue.code}|${issue.nodeId ?? ""}|${issue.message}`;
}

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function validationChange(
  before: ValidationReport,
  after: ValidationReport,
): ValidationChange | null {
  const beforeKeys = new Set(before.issues.map(issueKey));
  const afterKeys = new Set(after.issues.map(issueKey));
  const added = after.issues.filter((issue) => !beforeKeys.has(issueKey(issue)));
  const cleared = before.issues.filter((issue) => !afterKeys.has(issueKey(issue)));
  if (added.length === 0 && cleared.length === 0) return null;

  const errors = added.filter((issue) => issue.severity === "error");
  const warnings = added.filter((issue) => issue.severity === "warning");
  const parts: string[] = [];

  if (added.length > 0) {
    const labels: string[] = [];
    if (errors.length > 0) labels.push(countLabel(errors.length, "new error"));
    if (warnings.length > 0) labels.push(countLabel(warnings.length, "new warning"));
    const first = errors[0] ?? warnings[0];
    const lead = `Validation changed: ${labels.join(" and ")}.`;
    // The first new issue carries the recovery advice ("Press Escape ...").
    // Later ones are available through E instead of a minute of speech.
    const more = added.length > 1 ? ` ${countLabel(added.length - 1, "more issue")} available.` : "";
    parts.push(`${lead} ${first.accessibleMessage}${more} Press E to review issues.`);
  }

  if (cleared.length > 0) {
    parts.push(
      `Validation: ${countLabel(cleared.length, "issue")} cleared.`,
    );
  }

  return {
    text: parts.join(" "),
    severity: errors.length > 0 ? "error" : "warning",
  };
}
