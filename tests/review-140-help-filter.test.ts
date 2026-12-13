// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { filterHelpRows, helpFilterSummary, helpRows } from "../src/ui/describe";
import type { HelpRow } from "../src/ui/describe";

/**
 * Pass 140 (feature discovery): finding one key in the keyboard help panel.
 *
 * Measured in headless Chromium against `dist/` before this change, 1280x820:
 * pressing `?` opens a dialog 788 px tall holding a 34-row table 2710 px tall,
 * with no field in the dialog (`#help-dialog input` count 0). A keyboard user
 * who wants the undo key had to read or scroll the whole list, and the keys are
 * sorted by key rather than by task. `filterHelpRows` narrows the list from a
 * labelled search field; every term must appear in the row's keys or action.
 *
 * These tests are module-level and DOM-contract level only: the live dialog,
 * focus behaviour and announcement were measured in Chromium and are recorded
 * in decision.txt, not asserted here.
 */

const rows = helpRows();

describe("help filter (F076-1 follow-up: finding a shortcut)", () => {
  it("returns every row for an empty or whitespace-only query", () => {
    expect(filterHelpRows(rows, "")).toEqual(rows);
    expect(filterHelpRows(rows, "   ")).toEqual(rows);
    expect(filterHelpRows(rows, "\t\n ")).toEqual(rows);
  });

  it("matches keys and action text case-insensitively", () => {
    const lower = filterHelpRows(rows, "undo");
    expect(lower.length).toBeGreaterThan(0);
    expect(filterHelpRows(rows, "UNDO")).toEqual(lower);
    expect(filterHelpRows(rows, "  Undo  ")).toEqual(lower);
  });

  it("puts the U shortcut in a list short enough to scan, with U first", () => {
    // The filter is a plain substring match over keys and action text, so other
    // actions that mention undoing come along; what matters for findability is
    // that the 34-row table collapses to a handful and the key row leads.
    const keys = filterHelpRows(rows, "undo").map((row) => row.keys);
    expect(keys[0]).toBe("U");
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.length).toBeLessThan(rows.length / 4);
    // "redo" also appears in U's own sentence ("…U just undid, so redo …"), and
    // the filter keeps table order rather than ranking key hits first, so Y is
    // in the list but not necessarily on top. That trade is recorded as a
    // known limitation; the count is what makes the list scannable.
    const redoKeys = filterHelpRows(rows, "redo").map((row) => row.keys);
    expect(redoKeys).toContain("Y");
    expect(redoKeys.length).toBeLessThan(rows.length / 4);
  });

  it("answers a whole shortcut name from the key column, not just prose", () => {
    // "ctrl+z" style keys are listed by name, so a user who knows the chord can
    // type it: the row for it must survive the filter.
    for (const row of rows) {
      const first = row.keys.split(" / ")[0].trim();
      if (first.length < 2) continue; // single letters collide with words
      expect(filterHelpRows(rows, first).map((r) => r.keys)).toContain(row.keys);
    }
  });

  it("requires every term, in any order (AND, not OR)", () => {
    const both = filterHelpRows(rows, "graph play");
    expect(both.length).toBeGreaterThan(0);
    for (const row of both) {
      const haystack = `${row.keys} ${row.action}`.toLowerCase();
      expect(haystack).toContain("graph");
      expect(haystack).toContain("play");
    }
    expect(filterHelpRows(rows, "play graph")).toEqual(both);
    expect(filterHelpRows(rows, "play zzzznomatch")).toEqual([]);
  });

  it("keeps the matched rows in the original order and never mutates them", () => {
    const snapshot = rows.map((row) => ({ ...row }));
    const fraction = filterHelpRows(rows, "fraction");
    expect(fraction.length).toBeGreaterThan(1);
    const order = fraction.map((row) => rows.indexOf(row));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(rows.map((row) => ({ ...row }))).toEqual(snapshot);
  });

  it("finds a row by a word taken from its own action, for every row", () => {
    // Guards the wiring against a row whose text is stored somewhere the
    // filter does not search: each row must be reachable from its own words.
    for (const row of rows) {
      const word = row.action
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, " ")
        .split(/\s+/)
        .find((part) => part.length >= 4);
      expect(word, `no searchable word in: ${row.action}`).toBeTruthy();
      expect(filterHelpRows(rows, word as string)).toContain(row);
    }
  });

  it("reports a count that matches what the filter returns", () => {
    const total = rows.length;
    const matched = filterHelpRows(rows, "undo").length;
    const summary = helpFilterSummary("undo", matched, total);
    expect(summary).toContain(`${matched} of ${total}`);
    expect(summary).toContain('"undo"');
  });

  it("words the three summary states differently", () => {
    expect(helpFilterSummary("", rows.length, rows.length)).toBe(
      `Showing every shortcut (${rows.length}).`,
    );
    expect(helpFilterSummary("   ", rows.length, rows.length)).toBe(
      `Showing every shortcut (${rows.length}).`,
    );
    const none = helpFilterSummary("zzzznomatch", 0, rows.length);
    expect(none).toContain("No shortcut matches");
    expect(none).toContain('"zzzznomatch"');
    expect(none).not.toContain("0 of");
  });

  it("trims the query it names back, so the announcement is not padded", () => {
    const matched = filterHelpRows(rows, "  undo ").length;
    expect(helpFilterSummary("  undo ", matched, rows.length)).toContain('"undo"');
  });
});

describe("help filter controls in the shipped markup", () => {
  it("has one labelled search field inside the help dialog", () => {
    const dialog = html.slice(html.indexOf('<dialog id="help-dialog"'));
    const end = dialog.indexOf("</dialog>");
    const panel = dialog.slice(0, end);
    expect(panel).toContain('id="help-filter"');
    expect(panel).toContain('type="search"');
    expect(panel).toContain('<label for="help-filter">');
    expect(panel).not.toContain('id="help-filter" type="search" required');
  });

  it("shows the count in a polite live region that the field describes itself by", () => {
    const status = /<p[^>]*id="help-filter-status"[^>]*>/.exec(html)?.[0] ?? "";
    expect(status).toContain('role="status"');
    expect(status).not.toContain('aria-live="assertive"');
    const field = /<input[^>]*id="help-filter"[^>]*>/.exec(html)?.[0] ?? "";
    expect(field).toContain('aria-describedby="help-filter-status"');
    expect(field).toContain('autocomplete="off"');
  });

  it("keeps the table body and its caption so rows stay a table for assistive tech", () => {
    expect(html).toContain('<tbody id="help-body">');
    expect(html).toContain("<caption>Named keys used by STAVE</caption>");
  });
});

describe("help filter is wired into the running shell", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

  it("renders the table from the filter instead of once at boot", () => {
    expect(source).toContain("filterHelpRows(helpRows(), query)");
    expect(source).toContain('helpFilter.addEventListener("input", renderHelpTable)');
  });

  it("resets the filter whenever the panel opens, so the list is never mysteriously short", () => {
    expect(source).toMatch(/helpFilter\.value = "";\s*renderHelpTable\(\);/);
  });

  it("keeps one explanatory row instead of an empty table when nothing matches", () => {
    expect(source).toContain('keys.textContent = "No match"');
  });

  it("does not swallow Escape: no keydown trap is added on the field", () => {
    // The shared router maps Escape and nothing else while a text field has
    // focus, so help still closes from inside the filter.
    expect(source).not.toContain('helpFilter.addEventListener("keydown"');
  });

  it("declares every row the filter is tested against as a HelpRow", () => {
    const typed: HelpRow[] = filterHelpRows(helpRows(), "");
    expect(typed.length).toBeGreaterThan(30);
  });
});
