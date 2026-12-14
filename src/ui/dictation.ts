import { createTree, insertChild } from "../core/tree";
import type { StaveTree } from "../core/types";

const words = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
/** Whole utterances only. Never guess, evaluate code, or commit an incomplete term. */
export function dictate(input: string): { tree: StaveTree; display: string } | null {
  if (input.length > 165) return null;
  let s = input.toLowerCase().trim().replace(/[.?!]$/, "").replace(/[−–]/g, "-")
    .replace(/²/g, "^2").replace(/\b(?:ex|ecks)\b/g,"x")
    .replace(/\b(?:to the (?:second|power of two)(?: power)?|squared|square)\b/g,"^2")
    .replace(/\b(?:equals?(?: to)?|is)\b/g,"=").replace(/\bplus\b/g,"+")
    .replace(/\b(?:negative|minus)\b/g,"-").replace(/\b(?:times|multiplied by)\b/g,"*")
    .replace(/[a-z]+/g, w => words.includes(w) ? String(words.indexOf(w)) : w);
  if (/\d\s+\d/.test(s)) return null;
  s=s.replace(/\s/g,"").replace(/(\d)\*x/g,"$1x").replace(/^y=/,"");
  if (!s || (s.includes("=") && !s.endsWith("=0"))) return null;
  const body=s.replace(/=0$/, "");
  const terms=body.match(/[+-]?[^+-]+/g);
  if(!terms || terms.length>7 || terms.join("")!==body) return null;
  let tree=createTree({id:"voice",kind:"Row",pack:"algebra"});
  let order=0, quadratic=0;
  function add(parent:string,kind:"Row"|"Op"|"Term"|"Sup",value?:string) {
    const id="dict"+(++order);
    tree=insertChild(tree,parent,{id,kind,pack:"algebra",...(value ? {value} : {})});
    return id;
  }
  const lhs=add("voice","Row");
  for(const [i,token] of terms.entries()){
    const m=/^([+-]?)(\d{1,3}(?:\.\d{1,3})?)?(x)?(\^2)?$/.exec(token);
    if(!m || (!m[2]&&!m[3]) || (m[4]&&!m[3])) return null;
    if(i || m[1]==="-") add(lhs,"Op",m[1] || "+");
    const term=add(lhs,"Term",(m[2]||"")+(m[3]||""));
    if(m[4]){add(term,"Sup","2");quadratic+=(m[1]==="-"?-1:1)*Number(m[2]||1)}
  }
  if (!quadratic) return null;
  add("voice","Op","=");add("voice","Term","0");
  return {tree,display:body.replace(/\^2/g,"²").replace(/-/g," − ").replace(/\+/g," + ").trim()+" = 0"};
}
