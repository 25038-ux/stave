// PASS 84 reproduction probe: measure the orb's interactive affordance on the
// live build at mobile-390x844 (cursor, role, name, tabindex, focus ring).
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true,executablePath:'/ms-playwright/chromium-1259/chrome-linux64/chrome'});
const c=await browser.newContext({viewport:{width:390,height:844}});
const page=await c.newPage();
await page.goto(ORIGIN+'/',{waitUntil:'load',timeout:20000});
await page.waitForTimeout(1200);
const info=await page.evaluate(()=>{
  const stage=document.getElementById('orb-stage');
  const root=document.querySelector('.orb-ui__root');
  const ctrl=document.querySelector('.orb-ui__control');
  const pick=(e)=>e?{tag:e.tagName,role:e.getAttribute('role'),label:e.getAttribute('aria-label'),tabindex:e.getAttribute('tabindex'),cursor:getComputedStyle(e).cursor,outline:getComputedStyle(e).outline,box:e.getBoundingClientRect().toJSON()}:null;
  return {stage:pick(stage),root:pick(root),control:pick(ctrl)};
});
console.log(JSON.stringify(info,null,1));
const t=await page.locator('.orb-ui__root').first();
if(await t.count()){
  await t.hover();
  const hover=await page.evaluate(()=>{const r=document.querySelector('.orb-ui__root');return {cursor:getComputedStyle(r).cursor, filter:getComputedStyle(r.querySelector('.orb-ui__surface')||r).filter};});
  console.log('HOVER',JSON.stringify(hover));
  await page.keyboard.press('Tab');
  const focused=await page.evaluate(()=>{const a=document.activeElement;const cs=getComputedStyle(a);return {tag:a.tagName,cls:a.className,outline:cs.outline,outlineOffset:cs.outlineOffset};});
  console.log('FOCUS',JSON.stringify(focused));
}
await browser.close();
