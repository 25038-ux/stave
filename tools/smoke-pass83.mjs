// PASS 83 release smoke (marker: smoke-3): one end-to-end learning flow.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");

const ROOT = new URL("../dist", import.meta.url).pathname;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const server = http.createServer((req, res) => {
  const p = req.url.split("?")[0];
  let file = join(ROOT, p === "/" ? "index.html" : p);
  if (!existsSync(file)) file = join(ROOT, "index.html");
  res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || "/ms-playwright/chromium-1259/chrome-linux64/chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const spoken = [];
await page.addInitScript(() => {
  window.__spoken = [];
  const synth = {
    speak(u) { window.__spoken.push(u.text); try { u.onend && u.onend(); } catch {} },
    cancel() {}, getVoices() { return []; },
    addEventListener() {}, removeEventListener() {},
    speaking: false, pending: false, paused: false,
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    value: class { constructor(t) { this.text = t; } }, configurable: true,
  });
});

const state = () => page.getAttribute("#orb-stage", "data-state");
const report = {};
await page.goto(base, { waitUntil: "load" });
await page.waitForTimeout(600);

// 1. activate the orb with the keyboard (Enter) -- the page's one control.
await page.locator("#orb-stage button, #orb-stage [role=button]").first().focus();
report.focusedTag = await page.evaluate(() => document.activeElement?.tagName + "#" + document.activeElement?.id);
await page.keyboard.press("Enter");
await page.waitForTimeout(700);
report.stateAfterOrbEnter = await state();

// 2. typed turn: open the tools disclosure if the field is not reachable, type a math question.
const field = page.locator("#voice-text");
report.fieldVisibleAtRest = await field.isVisible();
const opener = page.locator("#tools-toggle").first();
if (!(await field.isVisible())) {
  await opener.click().catch(() => {});
  await page.waitForTimeout(200);
}
report.fieldVisibleAfterOpen = await field.isVisible();
if (await field.isVisible()) {
  await field.fill("what is one half plus one half");
  report.noteBeforeSubmit = await page.locator("#voice-note").textContent();
  await field.press("Enter");
  // wait for the verified answer to appear in the live region / status
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    const s = await state();
    const live = await page.locator("#state-line").textContent();
    const status = await page.locator("#status").textContent().catch(() => "");
    if (/^(speaking|idle)$/.test(s || "") && live && live.trim().length > 0 && (s === "speaking")) break;
    await page.waitForTimeout(200);
  }
}
report.stateAfterTurn = await state();
report.stateLine = (await page.locator("#state-line").textContent())?.trim().slice(0, 200);
report.status = (await page.locator("#status").textContent().catch(() => ""))?.trim().slice(0, 200);
report.spoken = await page.evaluate(() => window.__spoken.slice(0, 3));
report.pageErrors = errors;
console.log(JSON.stringify(report, null, 2));
await browser.close();
server.close();
