import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
const page=await ctx.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.protocol==='data:'||u.protocol==='blob:'||u.origin===ORIGIN)return r.continue();return r.abort();});
await page.goto(ORIGIN+'/',{waitUntil:'load',timeout:15000});
await page.waitForTimeout(500);
// reveal the text entry the way a learner does: keyboard shortcut for tools
await page.keyboard.press('t');
await page.waitForTimeout(400);
const toolsOpen=await page.evaluate(()=>{const d=document.getElementById('tools-disclosure');return d?d.open:null;});
let entry=null;
try{ entry=await page.evaluate(()=>{
  const cands=[...document.querySelectorAll('input,textarea,[contenteditable=true]')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&!e.disabled;});
  return cands.map(e=>({id:e.id,tag:e.tagName,type:e.type||null,r:Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)}));
}); }catch(e){entry=String(e);}
console.log('toolsOpen',toolsOpen,'entry',JSON.stringify(entry));
// find a question input
const sel=await page.evaluate(()=>{
  const cands=[...document.querySelectorAll('input,textarea')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&!e.disabled;});
  const q=cands.find(e=>/ask|question|voice-text|expression/i.test(e.id+' '+(e.placeholder||'')));
  window.__qid=(q||cands[0]||{}).id||null; return window.__qid;
});
console.log('sel',sel);
if(sel){
  await page.locator('#'+sel).click();
  await page.locator('#'+sel).fill('what is half plus half');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
}
const after=await page.evaluate(()=>({
  stateLine:(document.querySelector('#state-line')||{}).textContent,
  status:(document.querySelector('#status')||{}).textContent,
  liveRegions:[...document.querySelectorAll('[aria-live]')].map(e=>({id:e.id,live:e.getAttribute('aria-live'),text:(e.textContent||'').trim().slice(0,120)})),
  visual:(document.querySelector('#visual-stage')||{}).textContent?.slice(0,120)||null,
  visualBox:(()=>{const v=document.querySelector('#visual-stage');if(!v)return null;const r=v.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),vis:v.offsetParent!==null};})(),
  toolsHeight:(()=>{const d=document.getElementById('tools-panel');if(!d)return null;const r=d.getBoundingClientRect();return Math.round(r.height);})(),
  visibleButtons:[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();const s=getComputedStyle(b);return r.width>0&&r.height>0&&s.visibility!=='hidden';}).map(b=>(b.id||b.className||b.tagName)+':'+(b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,30)),
}));
console.log(JSON.stringify(after,null,1));
console.log('errors',JSON.stringify(errors));
await browser.close();
