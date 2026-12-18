import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await c.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1500);
const tabUntil = async (sel) => { for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return true; } return false; };
await tabUntil(".orb-ui__root");
const out = await page.evaluate(() => {
  const a = document.activeElement;
  const s = a.querySelector(".orb-ui__surface");
  const cs = getComputedStyle(s);
  const matches = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!r.selectorText) continue;
      if (/focus-visible/.test(r.selectorText) && /orb-ui/.test(r.selectorText)) {
        let hit = false, hitA = false;
        try { hit = s.matches(r.selectorText); } catch {}
        try { hitA = a.matches(r.selectorText); } catch {}
        matches.push({ sel: r.selectorText, hit_surface: hit, hit_control: hitA, style: r.style.cssText.slice(0, 200) });
      }
    }
  }
  return { shadow: cs.boxShadow, filter: cs.filter, inline: s.getAttribute("style"), matches };
});
console.log("ORB4", JSON.stringify(out, null, 1));
await browser.close();
