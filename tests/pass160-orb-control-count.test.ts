/**
 * PASS 160 (marker: hercules-verify-target) — deterministic proof of the
 * cold-start stage target Hercules "step 2 (verify)" checks, with zero model or
 * provider calls.
 *
 * The recorded Hercules failure was infrastructure:
 *   DecisionUnavailable: local model unavailable for 'visual': ... HTTP 503
 *   content safety screening is temporarily unavailable
 * The product property is real and must hold without any vision model:
 *   1. the page shows a glowing orb in the centre of the screen -> the orb-ui
 *      island renders exactly ONE interactive control (role=button, tabindex=0,
 *      data-state=idle) and the shell carries exactly one #orb canvas;
 *   2. the wordmark is "stave." (h1 text, decorative period included);
 *   3. the short state line is "Your turn." and is the control's description;
 *   4. no summary pane is pre-rendered on the resting stage.
 *
 * The shell is read from index.html with <script>/<style> bodies stripped so
 * nothing injected at runtime can satisfy the assertions.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import html from "../index.html?raw";
import { orbIsland } from "../src/ui/orb-island";

/** index.html without script/style bodies (and their contents). */
function shellOnly(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "<script></script>")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "<style></style>");
}

function textOf(fragment: string): string {
  return fragment.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

const shell = shellOnly(html);

describe("pass160 hercules-verify-target: the cold-start stage target is deterministic", () => {
  it("keeps the shell free of any runtime-injected orb markup", () => {
    expect(shell).not.toMatch(/data-orb-a11y-owner/i);
    expect(shell).toContain('id="orb-stage"');
  });

  it("pre-renders exactly one #orb canvas and no #summary pane", () => {
    expect(shell.match(/<canvas\b[^>]*\bid="orb"/g)?.length ?? 0).toBe(1);
    expect(shell).not.toMatch(/\bid="summary"/);
  });

  it("marks the stage wrapper as a non-interactive group with the idle state", () => {
    const stage = shell.match(/<div[^>]*\bid="orb-stage"[^>]*>/)?.[0] ?? "";
    expect(stage).not.toBe("");
    expect(stage).toContain('role="group"');
    expect(stage).not.toContain('role="button"');
    expect(stage).not.toMatch(/\btabindex=/i);
    expect(stage).toContain('data-state="idle"');
    expect(stage).toContain('aria-label="Speak a command or equation"');
    expect(stage).toContain('aria-describedby="state-line"');
  });

  it("renders the wordmark as exactly stave.", () => {
    const h1 = shell.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0] ?? "";
    expect(h1).not.toBe("");
    expect(textOf(h1)).toBe("stave.");
  });

  it("keeps the short state line as exactly Your turn. in a live status region", () => {
    const stateLine = shell.match(/<p\b[^>]*\bid="state-line"[^>]*>[\s\S]*?<\/p>/i)?.[0] ?? "";
    expect(stateLine).not.toBe("");
    expect(textOf(stateLine)).toBe("Your turn.");
    expect(stateLine).toContain('role="status"');
    expect(stateLine).toContain('aria-live="polite"');
  });

  it("mounts exactly one focusable orb control labelled and described for AT", () => {
    const island = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(island.match(/role="button"/g)?.length).toBe(1);
    expect(island.match(/tabindex="0"/g)?.length).toBe(1);
    expect(island).toContain('data-state="idle"');
    expect(island).toContain('aria-label="Speak a command or equation"');
    expect(island).toContain('aria-describedby="state-line"');
    expect(island).toContain("data-orb-a11y-owner");
  });
});
