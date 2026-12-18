import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
const p = await b.newPage({viewport:{width:1280,height:800}});
const errs=[]; p.on('pageerror',e=>errs.push(String(e)));
await p.goto('http://127.0.0.1:4173/',{waitUntil:'load'});
await p.waitForTimeout(600);
// keyboard-only: focus orb, press Enter
await p.focus('#orb-stage');
await p.keyboard.press('Enter');
await p.waitForTimeout(900);
const info = await p.evaluate(()=>{
  const txt=document.getElementById('voice-text');
  return {active:document.activeElement?.id, hidden: txt.offsetParent===null,
   toolsOpen: document.getElementById('tools-disclosure').open,
   note: document.getElementById('voice-note').textContent};
});
console.log(JSON.stringify(info));
await b.close();
