import {earth} from "./earth";
// Orthographic sphere. Project each latitude with a single rotation per frame.
// Glyph textures are baked once, with no fonts or GPU assets to download.
export interface HeroRectLike { top:number; bottom:number; left:number; right:number; width:number; height:number }
/**
 * Pass 328: the open Tools sheet is a fixed, opaque, viewport-anchored
 * panel. When its rectangle overlaps the hero canvas the globe/orb are
 * fully covered, so drawing them is pure waste (measured live: 24 frames
 * in 1.2s behind the sheet at 1280px and 390px). This replaces the old
 * reliance on the CSS park rule alone, whose :focus-within guard kept the
 * sheet rendered (correctly, to never drop focus) but also kept the tick
 * painting unseen frames. Coverage is geometric, not focus-based: a short
 * panel on a tall viewport that does not reach the canvas must not freeze
 * a still-visible globe. Unknown geometry fails covered for an open panel,
 * since the sheet is opaque by construction.
 */
export function toolsOpenCoversHero(open:boolean, panel:HeroRectLike|null|undefined, hero:HeroRectLike|null|undefined):boolean{
  if(!open) return false;
  if(!panel || !hero || !panel.width || !hero.width) return true;
  return panel.bottom>hero.top && panel.top<hero.bottom && panel.right>hero.left && panel.left<hero.right;
}
export function sky(level:()=>number, listening:()=>boolean){
  const world=document.querySelector<HTMLCanvasElement>("#earth")!;
  const orb=document.querySelector<HTMLCanvasElement>("#orb")!;
  const button=document.querySelector<HTMLButtonElement>("#motion-toggle")!;
  const toolsDisclosure=document.querySelector<HTMLDetailsElement>("#tools-disclosure");
  const toolsPanel=document.querySelector<HTMLElement>("#tools-panel");
  function coveredByTools():boolean{
    return toolsOpenCoversHero(toolsDisclosure?.open===true, toolsPanel?.getBoundingClientRect(), world.getBoundingClientRect());
  }
  const c=world.getContext("2d"),o=orb.getContext("2d");
  if(!c || !o) return;
  const tau=2*Math.PI;
  const atlas=document.createElement("canvas");atlas.width=240;atlas.height=90;
  const g=atlas.getContext("2d")!;
  g.textAlign="center";g.font="bold 25px Consolas,monospace";
  ["#eeebff","#b399ff","#85ddff"].forEach((color,k)=>{
    g.fillStyle=color;
    for(let i=0;i<10;i++)g.fillText(String(i),12+24*i,24+30*k);
  });
  const points:number[][]=[];
  let seed=731;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  earth.forEach((row,j)=>{
    const phi=((j+.5)/earth.length-.5)*Math.PI, r=Math.cos(phi);
    for(let i=0;i<row.length;i++){
      const a=((i+.5)/row.length-.5)*tau;
      const land=row[i]==="1";
      if(!land && random()<.51)continue;
      points.push([r*Math.sin(a),-Math.sin(phi),r*Math.cos(a),land?1:0,Math.floor(random()*10),random()]);
    }
  });
  const stars=Array.from({length:255},()=>[random()*640,random()*500,random()]);
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=reduced.matches,visible=true,frame=0,last=0,clock=0,power=0;
  function glow(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string){
    const v=ctx.createRadialGradient(x,y,0,x,y,r);
    v.addColorStop(0,color);v.addColorStop(1,"transparent");
    ctx.fillStyle=v;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function draw(t:number){
    const w=c!,p=o!;
    w.setTransform(2,0,0,2,0,0);w.clearRect(0,0,640,500);
    w.fillStyle="#c8c3ff";
    for(const [x,y,s] of stars){w.globalAlpha=s*(.49+.27*Math.sin(t*.9+x));w.fillRect(x,y,s*1.8,s*1.8)}
    w.globalAlpha=1;
    w.translate(320,250);
    glow(w,47,1,256,"#5430cc85");glow(w,-105,78,174,"#2960ae61");
    const R=188, angle=t*.108-.32, ca=Math.cos(angle),sa=Math.sin(angle);
    const axis=-.25;
    function orbit(front:boolean) {
      w.save();w.rotate(-.355);
      for(let i=0;i<2;i++){
        const a=front?0:Math.PI, end=a+Math.PI;
        const rad=266+i*17;
        w.beginPath();w.ellipse(0,0,rad,57+i*11,0,a,end);
        w.strokeStyle=i?"#8974ff43":"#ccb6ff88";w.lineWidth=i?.65:.85;w.stroke();
        const theta=(t*(.39+i*.17)+.91+i*3.8)%tau;
        if((theta<Math.PI)===front){
          const x=Math.cos(theta)*rad,y=Math.sin(theta)*(57+i*11);
          glow(w,x,y,15,"#a584ff");w.fillStyle="#fff";w.beginPath();w.arc(x,y,2.25,0,tau);w.fill()
        }
      }w.restore()
    }
    orbit(false);
    const disc=w.createRadialGradient(-64,-88,10,0,0,R);
    disc.addColorStop(0,"#171538");disc.addColorStop(.72,"#0b0a20");disc.addColorStop(.93,"#17103d");disc.addColorStop(1,"#553bb0");
    w.fillStyle=disc;w.beginPath();w.arc(0,0,R,0,tau);w.fill();
    w.save();w.rotate(axis);
    for(const [x,y,z,land,digit,s] of points){
      const depth=z*ca-x*sa;if(depth<.03)continue;
      const xx=(x*ca+z*sa)*R,yy=y*R;
      if(!land){w.globalAlpha=.12+depth*.26;w.fillStyle="#9d8cfd";w.fillRect(xx,yy,1.1,1.1);continue}
      const size=4.5+depth*3.6;
      w.globalAlpha=Math.min(1,(.32+.68*depth)*(.62+s*.62)+.12);
      const shade=xx+.4*yy<-57 ? 2 : (s>.35 && xx<77 ? 0:1);
      w.drawImage(atlas,digit*24,shade*30,24,30,xx-size*.4,yy-size*.5,size*.8,size);
    }
    w.restore();
    const edge=w.createLinearGradient(-160,-130,135,159);
    edge.addColorStop(0,"#abefff");edge.addColorStop(.45,"#8a7aff55");edge.addColorStop(1,"#b48bff");
    w.strokeStyle=edge;w.lineWidth=1.1;w.stroke();
    orbit(true);
    p.setTransform(2,0,0,2,120,120);p.clearRect(-60,-60,120,120);
    const force=paused?0:power;
    const radius=32+force*10+Math.sin(t*1.9)*1.3;
    glow(p,0,0,59,"#7950ffbf");
    const core=p.createRadialGradient(-8,-7,1,0,0,radius);
    core.addColorStop(0,"#160d39");core.addColorStop(.65,"#4825a6");core.addColorStop(1,"#9b7eff");
    p.beginPath();p.arc(0,0,radius,0,tau);p.fillStyle=core;p.fill();
    const rim=p.createLinearGradient(-34,21,32,-20);
    rim.addColorStop(0,"#79eaff");rim.addColorStop(.45,"#e8caff");rim.addColorStop(1,"#a35cff");
    p.strokeStyle=rim;
    for(let j=0;j<15;j++){
      p.beginPath();
      for(let i=0;i<=100;i++){
        const a=i*tau/100;
        const rr=radius+(3+force*6)*Math.sin(a*3+t*2+j*.23)+2.7*Math.cos(5*a-t*2+j*.4)+.41*j;
        p.lineTo(rr*Math.cos(a),rr*Math.sin(a));
      }
      p.globalAlpha=.31+.25*Math.sin(j*.45+t);p.lineWidth=.92;p.stroke();
    }
    p.globalAlpha=1;
  }
  function tick(ms:number){
    if(!visible||document.hidden||paused||coveredByTools())return;
    frame=requestAnimationFrame(tick);
    const dt=ms-last;if(dt<1000/(listening()?46:27))return;
    clock+=Math.min(.085,dt/1000);last=ms;
    power+=(level()-power)*.46;draw(clock);
  }
  function sync(){
    cancelAnimationFrame(frame);
    button.textContent=paused?"Resume motion":"Pause motion";
    if(visible&&!document.hidden&&!coveredByTools()){draw(clock);if(!paused)frame=requestAnimationFrame(tick)}
  }
  button.onclick=()=>{paused=!paused;sync()};
  reduced.onchange=()=>{paused=reduced.matches;sync()};
  document.addEventListener("visibilitychange",sync);
  // Re-sync when coverage can change: Tools toggled (click, keyboard,
  // voice, or a shortcut/jump-link reveal), focus moved, or the viewport
  // resized. sync() redraws exactly once when uncovered and schedules
  // nothing while covered, so a still-visible globe never freezes and a
  // covered one never paints. tick() also re-checks live coverage, so a
  // frame queued just before the sheet opened draws nothing.
  toolsDisclosure?.addEventListener("toggle",()=>sync());
  document.addEventListener("focusin",sync);
  addEventListener("resize",sync);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()}).observe(world.parentElement!);
  sync();
}
