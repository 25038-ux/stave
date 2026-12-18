// PASS 100 reproduction probe: measure the orb's accessible name/role/focus
// ring against the built page at mobile-390x844.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const ORIGIN = "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await c.newPage();
await page.goto(ORIGIN + "/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1200);
const pick = (e) => e ? {
  tag: e.tagName,
  cls: typeof e.className === "string" ? e.className : "",
  role: e.getAttribute("role"),
  label: e.getAttribute("aria-label"),
  tabindex: e.getAttribute("tabindex"),
  describedby: e.getAttribute("aria-describedby"),
} : null;
const info = await page.evaluate((src) => {
  const pick = new Function("e", "return (" + src + ")(e);");
  return {
    stage: pick(document.getElementById("orb-stage")),
    root: pick(document.querySelector(".orb-ui__root")),
    control: pick(document.querySelector(".orb-ui__control")),
    buttons: [...document.querySelectorAll("button,[role=button]")].map(pick),
  };
}, pick.toString());
console.log("STATIC", JSON.stringify(info, null, 1));
await page.keyboard.press("Tab");
const focus = await page.evaluate(() => {
  const a = document.activeElement;
  const cs = getComputedStyle(a);
  const surf = a.querySelector?.(".orb-ui__surface");
  return { tag: a.tagName, cls: typeof a.className === "string" ? a.className : "", outline: cs.outline, offset: cs.outlineOffset, surfaceShadow: surf ? getComputedStyle(surf).boxShadow : null };
});
console.log("AFTER-TAB", JSON.stringify(focus));
const snap = await page.accessibility?.snapshot?.({ root: true }).catch(() => null);
console.log("AX", JSON.stringify(snap, null, 1).slice(0, 1800));
await browser.close();
