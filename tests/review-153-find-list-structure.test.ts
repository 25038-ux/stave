/**
 * Review-153 (accessibility audit, measured in headless Chromium against the
 * built `dist/` before the fix):
 *
 * Opening "Find a part" (K) and typing any matching query produced an axe
 * `list` violation (axe impact class: serious): `#find-results` is an <ol>
 * (`.jump-list`, `list-style: none`) but `renderFindResults` inserted bare
 * <button> elements as its direct children. An <ol> may only contain <li>
 * (plus <script>/<template>), so the exposed "list, N items" did not match the
 * children an assistive technology could enumerate, and the list semantics were
 * dropped or mis-reported. Every other probed state (initial, help, jump,
 * mirror, export, chemistry) was axe-clean, and the static #jump-list was
 * already correct because index.html wraps each button in <li>.
 *
 * This guard pins the generated structure so the violation cannot return: the
 * dynamic rows must be <li> wrappers around exactly one button, and the static
 * list must keep the same shape.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { FIND_RESULT_LIMIT, findParts } from "../src/ui/find";

/** The `{ ... }` body of the first function declaration named `name`. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`no function ${name}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open, index + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

describe("review-153: find results are a valid ordered list", () => {
  it("declares the result list as an empty ordered list", () => {
    expect(html).toMatch(/<ol class="jump-list" id="find-results"><\/ol>/);
  });

  it("wraps every generated result row in an <li>, one button each", () => {
    const body = functionBody(mainSource, "renderFindResults");
    // The row the list receives must be the <li>, not the button.
    expect(body).toContain('document.createElement("li")');
    expect(body).toContain("row.append(item)");
    expect(body).toContain("return row;");
    expect(body).not.toContain("return item;");
    // The row wrapper must be created after the button and its children, so the
    // button keeps its kbd number and full path.
    expect(body.indexOf('document.createElement("li")')).toBeGreaterThan(
      body.indexOf('item.className = "button jump-item find-item"'),
    );
    expect(body).toContain("item.append(number, path)");
  });

  it("keeps the static jump list rows wrapped the same way", () => {
    const start = html.indexOf('id="jump-list"');
    const list = html.slice(html.indexOf("<ol", start - 40), html.indexOf("</ol>", start) + 5);
    const children = list.match(/<li>[\s\S]*?<\/li>/g) ?? [];
    expect(children.length).toBe(6);
    // Nothing but <li> may sit directly inside the <ol>.
    expect(list.replace(/<li>[\s\S]*?<\/li>/g, "").replace(/<ol[^>]*>|<\/ol>|\s+/g, "")).toBe("");
  });

  it("still finds parts so the list is populated in the states that fired axe", () => {
    const tree = buildQuadratic();
    expect(findParts(tree, "5").length).toBeGreaterThan(0);
    const shown = findParts(tree, "term").slice(0, FIND_RESULT_LIMIT);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThanOrEqual(FIND_RESULT_LIMIT);
  });

  it("routes keyboard navigation through the same .find-item buttons inside the rows", () => {
    expect(mainSource).toContain('findResults.querySelector<HTMLButtonElement>(".find-item")');
    expect(mainSource).toContain(
      'findResults.querySelectorAll<HTMLButtonElement>(".find-item")',
    );
    // The selector must stay descendant-based: with an <li> wrapper the buttons
    // are no longer direct children of the list.
    expect(mainSource).not.toContain(":scope > .find-item");
  });
});
