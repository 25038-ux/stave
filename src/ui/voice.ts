import { canExecutePreviewed, parseVoiceInput, type VoiceCommand, type VoicePreview } from "./commands";
import { sky } from "./sky";
import { toolsDisclosure } from "./tools-disclosure";
import type { StaveTree } from "../core/types";
type Recognizer = {
  lang:string;interimResults:boolean;continuous:boolean;start():void;abort():void;
  onresult:(e:{results:ArrayLike<{0:{transcript:string};isFinal:boolean}>})=>void;
  onerror:(e:{error:string})=>void;onend:()=>void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognizer;webkitSpeechRecognition?:new()=>Recognizer};

/**
 * The note under the voice field echoes the equation a dictate applied, and the
 * echo carries an instruction: "U to undo". That instruction is only true while
 * the applied document is still the one on screen and an edit is still on the
 * undo stack. Measured in Chromium (pass 216) before this rule existed: apply
 * `x² − 4 = 0`, press `U`, and the note still read
 * "Applied x² − 4 = 0   ·   U to undo" over the demo document, while the status
 * line said "No earlier edit is left to undo"; after a later structural edit the
 * note kept pointing `U` at an apply it could no longer take back.
 *
 * Pure and DOM-free so the wording is unit-tested (tests/review-216-*), and
 * deliberately short: the note is `aria-describedby` for the text field and a
 * polite status region, so it is read out on every change.
 */
export type AppliedEchoState = {
  /** The document on screen is the one this apply produced. */
  inStep: boolean;
  canUndo: boolean;
  canRedo: boolean;
};

export function appliedEchoText(display: string, state: AppliedEchoState): string {
  if (state.inStep) return state.canUndo ? `Applied ${display}   ·   U to undo` : `Applied ${display}`;
  // The applied equation is no longer on screen: undo took it back (a redo
  // branch exists) or a later edit replaced it (that edit cleared the branch).
  return state.canRedo
    ? `Applied ${display}   ·   taken back   ·   Y to redo`
    : `Applied ${display}   ·   replaced since`;
}

/** Handle main.ts uses to keep the applied echo honest after any change. */
export type VoiceControl = {
  sync(tree: unknown, canUndo: boolean, canRedo: boolean): void;
};

export type OrbBridge = { level():number; active():boolean; stop?:()=>void };

export function setupVoice(insert:(t:StaveTree)=>void, runCommand:(command:VoiceCommand)=>void, onQuestion?:(text:string)=>void, orb?:OrbBridge): VoiceControl {
  const id=(s:string)=>document.getElementById(s)!;
  const mic=id("speak-equation") as HTMLButtonElement;
  const field=id("voice-text") as HTMLInputElement;
  const note=id("voice-note");
  const C=(window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
  let session:Recognizer|undefined, stream:MediaStream|undefined, ac:AudioContext|undefined;
  let analyser:AnalyserNode|undefined, timeout=0;
  const samples=new Uint8Array(512);
  /** The applied document and the exact echo written for it, or null. */
  let applied:{display:string;key:string}|null=null;
  let echo:string|null=null;
  /** The exact uncertain command already shown in the note, if any. */
  let previewed:VoicePreview|null=null;
  function keyOf(tree:unknown){try{return JSON.stringify(tree)??""}catch{return""}}
  /** Every non-echo note clears `echo`, so sync never clobbers a preview. */
  function setNote(text:string){echo=null;previewed=null;note.textContent=text}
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
    mic.setAttribute("aria-pressed","false");mic.setAttribute("aria-label","Speak a command or equation");
  }
  function preview(){
    if(!field.value.trim()){setNote("");return}
    const parsed=parseVoiceInput(field.value);
    if(parsed.status==="command")setNote(`Command   ${parsed.label}   ·   Enter to run`);
    else if(parsed.status==="confirm"){
      setNote(parsed.preview);
      previewed={text:field.value,command:parsed.command};
    }
    else if(parsed.status==="clarify")setNote(parsed.preview);
    else if(parsed.status==="dictate")setNote(`Preview   ${parsed.display}   ·   Enter to apply`);
    else setNote(parsed.message);
  }
  function execute(command:VoiceCommand){
    // Commands are not edits, so they never write an "Applied … U to undo"
    // echo; the action itself announces its outcome through the app status.
    setNote("");
    field.value="";
    runCommand(command);
  }
  function submit(){
    stop();
    if(!field.value.trim()){setNote("");field.focus();return}
    const parsed=parseVoiceInput(field.value);
    if(parsed.status==="command"){
      execute(parsed.command);
      // Pass 341: a command that dealt with focus itself (the molecule
      // actions reveal and focus the 3D canvas) keeps it; the field is only
      // refocused when it still has focus, so it stays the entry point for
      // every command that does not move focus.
      if(!id("voice-form").hidden && document.activeElement===field)field.focus({preventScroll:true});
      return;
    }
    if(parsed.status==="confirm"){
      // Show the interpretation once before running a bare/ambiguous command.
      // If this exact preview is already on screen, Enter is the confirmation.
      if(canExecutePreviewed(parsed,field.value,previewed)){
        execute(parsed.command);
        if(!id("voice-form").hidden && document.activeElement===field)field.focus({preventScroll:true});
      }else{
        preview();
        field.focus();
      }
      return;
    }
    if(parsed.status==="clarify"){setNote(parsed.preview);field.focus();return}
    if(parsed.status==="unknown"){
      if(onQuestion){const said=field.value.trim();field.value="";onQuestion(said);return}
      setNote(parsed.message);field.focus();return
    }
    const result={tree:parsed.tree,display:parsed.display};
    // Remember the echo before insert() runs: the insert reaches main.ts's
    // `apply`, which calls sync() straight away and must find this echo current.
    applied={display:result.display,key:keyOf(result.tree)};
    echo=appliedEchoText(result.display,{inStep:true,canUndo:true,canRedo:false});
    note.textContent=echo;
    field.value="";insert(result.tree);
    id("expression").focus({preventScroll:true});
  }
  function sync(tree:unknown,canUndo:boolean,canRedo:boolean){
    if(!applied||echo===null||note.textContent!==echo)return;
    const text=appliedEchoText(applied.display,{inStep:keyOf(tree)===applied.key,canUndo,canRedo});
    if(text===echo)return;
    echo=text;note.textContent=text;
  }
  id("voice-form").onsubmit=e=>{e.preventDefault();submit()};
  field.oninput=()=>{if(session)stop();preview()};
  field.onkeydown=e=>{if(e.key==="Escape"){stop();field.value="";setNote("")}e.stopPropagation()};
  function cancel(){stop();setNote("Listening stopped.")}
  mic.onclick=async()=>{
    if(session){cancel();return}
    // One recognizer at a time: take the microphone back from the orb loop
    // before starting the legacy form recognition.
    orb?.stop?.();
    if(!C || !navigator.mediaDevices?.getUserMedia){
      setNote("Speech unavailable here. Type a command such as “help”, or an equation, and press Enter.");field.focus();return;
    }
    const r=new C();session=r;
    mic.setAttribute("aria-pressed","true");mic.setAttribute("aria-label","Stop listening");
    setNote("Allow the microphone to say a command or an equation.");
    r.lang="en-US";r.interimResults=true;r.continuous=false;
    r.onresult=e=>{
      if(session!==r)return;
      const last=e.results[e.results.length-1];field.value=last[0].transcript;
      if(last.isFinal){
        stop();field.focus({preventScroll:true});
        // A clear spoken command runs straight away; a dictated equation and
        // any uncertain wording stay in the field for the learner to confirm.
        const parsed=parseVoiceInput(field.value);
        if(parsed.status==="command")submit();
        else if(parsed.status==="unknown"&&onQuestion){const said=field.value.trim();field.value="";onQuestion(said);}
        else preview();
      }else preview();
    };
    r.onerror=()=>{if(session===r){stop();setNote("Speech unavailable. Type a command or equation, or try again.")}};
    r.onend=()=>{if(session===r){stop();if(field.value)preview();else setNote("No speech heard. Try again or type.")}};
    timeout=window.setTimeout(cancel,30000);
    try{
      ac=new AudioContext();void ac.resume().catch(()=>{});
      const audio=await navigator.mediaDevices.getUserMedia({audio:true});
      if(session!==r){audio.getTracks().forEach(t=>t.stop());return}
      stream=audio;analyser=ac.createAnalyser();analyser.fftSize=512;
      ac.createMediaStreamSource(audio).connect(analyser);
      setNote("Listening…   Speak a command or equation.");r.start();
    }catch{if(session===r){stop();setNote("Microphone unavailable. Type the command or equation instead.")}}
  };
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&session)cancel()},true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&session)cancel()});
  window.addEventListener("pagehide",stop);
  new MutationObserver(()=>{if(session && id("voice-form").hidden)cancel()}).observe(id("voice-form"),{attributes:true,attributeFilter:["hidden"]});
  for(const b of document.querySelectorAll<HTMLElement>("[data-go]")){
    b.onclick=()=>{
      const dest=id(b.dataset.go!);
      toolsDisclosure.revealFor(dest);
      dest.focus({preventScroll:true});
      dest.scrollIntoView({block:"start"});
      // Pass 506: the Settings jump lands on the top of a long panel, so on a
      // narrow screen the Voice model fieldset sits far below the fold. Scroll
      // it into view too, located structurally (the sole masked key field
      // inside Settings) so no client secret path is introduced.
      if(dest.id==="settings-panel"){
        dest.querySelector('input[type="password"]')?.closest("fieldset")?.scrollIntoView({block:"start"});
      }
    }
  }
  id("quick-play").onclick=()=>{if(session)cancel();id("play-button").click()};
  id("quick-stop").onclick=()=>id("stop-button").click();
  if(!C)setNote("Voice needs a compatible browser. You can type a command or equation here.");
  sky(()=>Math.max(level(), orb?.level() ?? 0), ()=>!!session || (orb?.active() ?? false));
  return {sync};
}
