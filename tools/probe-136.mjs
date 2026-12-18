import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const c=await browser.newContext({viewport:{width:1280,height:800}});
const errors=[];
c.on('page',p=>p.on('pageerror',e=>errors.push((e.stack||e.message).split('\n').slice(0,4).join(' | ').slice(0,500))));
await c.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.protocol==='data:'||url.protocol==='blob:')return route.continue();
  if(url.origin!==ORIGIN)return route.abort();
  return route.continue();
});
const p=await c.newPage();
await p.goto(ORIGIN+'/',{waitUntil:'load',timeout:15000});
await p.waitForTimeout(600);

// 1. Turn on the orb, then type a maths turn so the visual stage opens.
const orbBtn=p.locator('#orb').first();
if(await orbBtn.count()) await orbBtn.click({force:true}).catch(()=>{});
await p.waitForTimeout(400);

await p.evaluate(()=>{const d=document.getElementById('tools-disclosure');if(d)d.open=true;});
await p.waitForTimeout(200);
await p.keyboard.press('Escape');
await p.keyboard.type('what is x squared equals nine',{delay:8});
await p.keyboard.press('Enter');
await p.waitForTimeout(2500);

const state=await p.evaluate(()=>{
  const stage=document.querySelector('.visual-stage')||document.getElementById('visual-stage');
  const fig=document.querySelector('figure.visual-card');
  return {
    stateLine:document.getElementById('state-line')?.textContent,
    stageExists:!!stage,
    stageHtmlLen:stage?stage.innerHTML.length:-1,
    figures:document.querySelectorAll('figure.visual-card').length,
    figStyle:fig?fig.getAttribute('style'):null,
    figAriaHidden:fig?fig.getAttribute('aria-hidden'):null,
    figAriaLabel:fig?fig.getAttribute('aria-label'):null,
    figRole:fig?fig.getAttribute('role'):null,
    canvases:document.querySelectorAll('figure.visual-card canvas').length,
    svgs:document.querySelectorAll('figure.visual-card svg').length,
    transcript:document.body.innerText.slice(0,1200),
  };
});
console.log(JSON.stringify(state,null,1).slice(0,3000));
console.log('ERRORS',JSON.stringify(errors));
await browser.close();
