// PASS 143 release smoke probe (marker: smoke-3): measures the end-to-end
// typed flow on the built dist/ and records why the typed field is hidden.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN = process.env.ORIGIN ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({headless: true});
const context = await browser.newContext({viewport: {width: 1280, height: 800}});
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
await page.waitForTimeout(800);
const report = {};
report.toggles = await page.evaluate(() =>
  [...document.querySelectorAll('button,[role=button],summary')].map((b) => ({
    id: b.id || null,
    text: (b.textContent || '').trim().slice(0, 40),
    label: b.getAttribute('aria-label'),
    expanded: b.getAttribute('aria-expanded'),
    hidden: b.closest('[hidden]') ? true : false,
  })).filter((b) => /tool/i.test(b.text) || /tool/i.test(b.id ?? '') || /tool/i.test(b.label ?? '')));
report.voiceTextAncestors = await page.evaluate(() => {
  const f = document.querySelector('#voice-text');
  if (!f) return null;
  const out = [];
  let n = f.parentElement;
  while (n && n !== document.body) {
    out.push({tag: n.tagName, id: n.id || null, hidden: n.hasAttribute('hidden'), display: getComputedStyle(n).display});
    n = n.parentElement;
  }
  return out;
});
report.state = await page.getAttribute('#orb-stage', 'data-state');
console.log(JSON.stringify(report, null, 1));
console.log('pageErrors', errors);
await browser.close();
