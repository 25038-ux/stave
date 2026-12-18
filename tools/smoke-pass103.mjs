// PASS 103 release smoke (marker: smoke-3): one end-to-end learning flow in
// Chromium against the built dist/, driven through the page's own controls:
// typed turn -> verified answer -> spoken + mirrored -> visual near orb -> clear.
// Run with `python3 -m http.server 4173 -d dist &` then `node tools/smoke-pass103.mjs`.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN = process.env.ORIGIN ?? 'http://127.0.0.1:4173';

const browser = await chromium.launch({headless: true});
const context = await browser.newContext({viewport: {width: 1280, height: 800}});
// No microphone, no speech voices: the typed path must still carry the flow.
await context.addInitScript(() => {
  window.__spoken = [];
  const synth = {
    speak(u) { window.__spoken.push(u.text); try { u.onend && u.onend(); } catch {} },
    cancel() { window.__cancels = (window.__cancels || 0) + 1; },
    getVoices() { return []; },
    addEventListener() {}, removeEventListener() {},
    speaking: false, pending: false, paused: false,
  };
  Object.defineProperty(window, 'speechSynthesis', {value: synth, configurable: true});
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    value: class { constructor(t) { this.text = t; } }, configurable: true,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {getUserMedia: () => Promise.reject(new DOMException('denied', 'NotAllowedError'))},
    configurable: true,
  });
});

const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto(ORIGIN + '/', {waitUntil: 'load', timeout: 20000});
await page.waitForTimeout(600);

const report = {};
const state = () => page.getAttribute('#orb-stage', 'data-state');
report.stateAtRest = await state();

// 1. the orb is the page's one control; reach it by keyboard.
const orb = page.locator('#orb-stage button, #orb-stage [role=button]').first();
report.orbLabel = await orb.getAttribute('aria-label');
await orb.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
report.stateAfterEnter = await state();
report.stateLineAfterEnter = (await page.locator('#state-line').textContent())?.trim().slice(0, 160);

// 2. typed turn: the field lives in the tools disclosure and must be reachable.
const field = page.locator('#voice-text');
report.fieldVisibleAtRest = await field.isVisible();
if (!(await field.isVisible())) {
  await page.locator('#tools-toggle').first().click().catch(() => {});
  await page.waitForTimeout(200);
}
report.fieldVisibleAfterOpen = await field.isVisible();
await field.fill('what is one half plus one half');
await field.press('Enter');

// 3. verified answer arrives, is spoken and mirrored into the live region.
const t0 = Date.now();
while (Date.now() - t0 < 20000) {
  const s = await state();
  if (s === 'speaking') break;
  await page.waitForTimeout(150);
}
report.stateAfterTurn = await state();
report.stateLineAfterTurn = (await page.locator('#state-line').textContent())?.trim().slice(0, 200);
report.mirror = (await page.locator('#announcer').textContent())?.trim().slice(0, 200);
report.spokenFirst = await page.evaluate(() => window.__spoken.slice(-1)[0] ?? null);
report.spokenCount = await page.evaluate(() => window.__spoken.length);
report.spokenMirrorsStateLine =
  (report.spokenFirst ?? '').includes('1') || (report.stateLineAfterTurn ?? '').includes('1');

// 4. visual near the orb and clear of it.
report.visual = await page.evaluate(() => {
  const stage = document.querySelector('#visual-stage');
  const orbStage = document.querySelector('#orb-stage');
  if (!stage) return {present: false};
  const v = stage.getBoundingClientRect();
  const o = orbStage?.getBoundingClientRect?.() ?? null;
  const overlap = o
    ? !(v.right <= o.left || v.left >= o.right || v.bottom <= o.top || v.top >= o.bottom)
    : null;
  return {
    present: v.width > 0 && v.height > 0,
    hidden: stage.hasAttribute('hidden'),
    box: {x: Math.round(v.x), y: Math.round(v.y), w: Math.round(v.width), h: Math.round(v.height)},
    overlap,
  };
});

// 5. clear: Escape cancels speech and returns the stage to rest.
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
report.stateAfterEscape = await state();
report.cancels = await page.evaluate(() => window.__cancels || 0);
report.visualAfterClear = await page.evaluate(() => {
  const stage = document.querySelector('#visual-stage');
  if (!stage) return {present: false};
  const r = stage.getBoundingClientRect();
  return {present: r.width > 0 && r.height > 0, hidden: stage.hasAttribute('hidden')};
});
report.pageErrors = errors;

console.log(JSON.stringify(report, null, 1));
await browser.close();
