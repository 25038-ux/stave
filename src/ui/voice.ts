import { dictate } from "./dictation";
import { sky } from "./sky";
import type { StaveTree } from "../core/types";
type Recognizer = {
  lang:string;interimResults:boolean;continuous:boolean;start():void;abort():void;
  onresult:(e:{results:ArrayLike<{0:{transcript:string};isFinal:boolean}>})=>void;
  onerror:(e:{error:string})=>void;onend:()=>void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognizer;webkitSpeechRecognition?:new()=>Recognizer};
export function setupVoice(insert:(t:StaveTree)=>void) {
  const id=(s:string)=>document.getElementById(s)!;
  const mic=id("speak-equation") as HTMLButtonElement;
  const field=id("voice-text") as HTMLInputElement;
  const note=id("voice-note");
  const C=(window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
  let session:Recognizer|undefined, stream:MediaStream|undefined, ac:AudioContext|undefined;
  let analyser:AnalyserNode|undefined, timeout=0;
  const samples=new Uint8Array(512);
  function level(){
    if(!analyser)return 0;
    analyser.getByteTimeDomainData(samples);
    let n=0;for(const s of samples)n+=(s-128)**2;
    return Math.min(1,Math.sqrt(n/samples.length)/14);
  }
  function stop(){
    clearTimeout(timeout);
    const old=session;session=undefined;
    try{old?.abort()}catch{}
    stream?.getTracks().forEach(t=>t.stop());stream=undefined;
    if(ac)void ac.close().catch(()=>{});ac=undefined;analyser=undefined;
    mic.setAttribute("aria-pressed","false");mic.setAttribute("aria-label","Speak an equation");
  }
  function preview(){
    const draft=dictate(field.value);
    note.textContent=draft?"Preview   "+draft.display+"   ·   Enter to apply":field.value?"Try “x squared minus four equals zero”.":"";
  }
  function submit(){
    stop();
    const result=dictate(field.value);
    if(!result){note.textContent="Use a quadratic in x, such as x² − 4 = 0.";field.focus();return}
    insert(result.tree);field.value="";
    note.textContent="Applied "+result.display+"   ·   U to undo";
    id("expression").focus({preventScroll:true});
  }
  id("voice-form").onsubmit=e=>{e.preventDefault();submit()};
  field.oninput=()=>{if(session)stop();preview()};
  field.onkeydown=e=>{if(e.key==="Escape"){stop();field.value="";note.textContent=""}e.stopPropagation()};
  function cancel(){stop();note.textContent="Listening stopped."}
  mic.onclick=async()=>{
    if(session){cancel();return}
    if(!C || !navigator.mediaDevices?.getUserMedia){
      note.textContent="Speech unavailable here. Type x² − 4 = 0 and press Enter.";field.focus();return;
    }
    const r=new C();session=r;
    mic.setAttribute("aria-pressed","true");mic.setAttribute("aria-label","Stop listening");
    note.textContent="Allow the microphone to speak one quadratic.";
    r.lang="en-US";r.interimResults=true;r.continuous=false;
    r.onresult=e=>{
      if(session!==r)return;
      const last=e.results[e.results.length-1];field.value=last[0].transcript;
      preview();if(last.isFinal){stop();field.focus({preventScroll:true})}
    };
    r.onerror=()=>{if(session===r){stop();note.textContent="Speech unavailable. Type a quadratic or try again."}};
    r.onend=()=>{if(session===r){stop();if(field.value)preview();else note.textContent="No speech heard. Try again or type."}};
    timeout=window.setTimeout(cancel,30000);
    try{
      ac=new AudioContext();void ac.resume().catch(()=>{});
      const audio=await navigator.mediaDevices.getUserMedia({audio:true});
      if(session!==r){audio.getTracks().forEach(t=>t.stop());return}
      stream=audio;analyser=ac.createAnalyser();analyser.fftSize=512;
      ac.createMediaStreamSource(audio).connect(analyser);
      note.textContent="Listening…   Speak a quadratic.";r.start();
    }catch{if(session===r){stop();note.textContent="Microphone unavailable. Type the equation instead."}}
  };
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&session)cancel()},true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&session)cancel()});
  window.addEventListener("pagehide",stop);
  new MutationObserver(()=>{if(session && id("voice-form").hidden)cancel()}).observe(id("voice-form"),{attributes:true,attributeFilter:["hidden"]});
  for(const b of document.querySelectorAll<HTMLElement>("[data-go]")){
    b.onclick=()=>{const dest=id(b.dataset.go!);dest.focus({preventScroll:true});dest.scrollIntoView({block:"start"})};
  }
  id("quick-play").onclick=()=>{if(session)cancel();id("play-button").click()};
  id("quick-stop").onclick=()=>id("stop-button").click();
  if(!C)note.textContent="Voice needs a compatible browser. You can type here.";
  sky(level,()=>!!session);
}
