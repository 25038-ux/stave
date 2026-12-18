// PASS 150 live-app probe (marker: manim-clip-matching).
// Proves the cached 'x-squared-roots' clip actually plays on the built app:
// the typed quadratic reply must select the clip, append figure[data-manim-clips]
// with an /manim/ img + non-empty alt into #visual-stage, and carry a caption.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN = process.env.ORIGIN ?? 'http://127.0.0.1:4173';
const REPLY = 'The quadratic has roots at 2 and 3.';
const QUESTION = 'What are the roots of x squared equals 9?';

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

// Answer the tutor model call with a quadratic reply so clip selection is exercised.
await page.route('**/v1/chat/completions', async (route) => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      id: 'probe', object: 'chat.completion', created: 0, model: 'probe',
      choices: [{index: 0, message: {role: 'assistant', content: REPLY}, finish_reason: 'stop'}],
    }),
  });
});

await page.goto(ORIGIN + '/', {waitUntil: 'load', timeout: 20000});
await page.waitForTimeout(500);

// The tutor panel lives behind the Tools disclosure; open it like a learner would.
await page.evaluate(() => {
  const details = document.querySelector('#tools-toggle')?.closest('details');
  if (details) details.open = true;
  const toggle = document.querySelector('#tools-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
});

const note = await page.evaluate((QUESTION) => {
  const input = document.querySelector('#tutor-ask-input');
  if (!input) return 'no tutor-ask-input';
  input.value = QUESTION;
  input.dispatchEvent(new Event('input', {bubbles: true}));
  // Enter in the ask field is the documented submit path (tutor-panel.ts).
  input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
  const button = document.querySelector('#tutor-ask');
  if (button && !button.disabled) button.click();
  return 'asked';
}, QUESTION);

await page.waitForTimeout(1500);

const report = await page.evaluate(() => {
  const stage = document.querySelector('#visual-stage');
  const figure = stage?.querySelector('figure[data-manim-clips]') ?? null;
  const img = figure?.querySelector('img') ?? null;
  return {
    note: null,
    explanation: (document.querySelector('#tutor-explanation')?.textContent ?? '').slice(0, 200),
    hasFigure: !!figure,
    clipId: figure?.getAttribute('data-clip-id') ?? figure?.getAttribute('data-manim-clips') ?? null,
    imgSrc: img?.getAttribute('src') ?? null,
    imgAlt: img?.getAttribute('alt') ?? null,
    ariaLabel: figure?.getAttribute('aria-label') ?? null,
    caption: (figure?.querySelector('figcaption,[data-manim-caption]')?.textContent ?? '').slice(0, 160),
    stageText: (stage?.textContent ?? '').slice(0, 200),
  };
});
report.note = note;
report.pageErrors = errors;
console.log(JSON.stringify(report, null, 1));
await browser.close();
