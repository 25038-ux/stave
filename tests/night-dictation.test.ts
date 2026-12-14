import {it, expect} from "vitest";
import {dictate} from "../src/ui/dictation";
import {readAuthoredQuadratic} from "../src/ui/graph";
import {validateTreeInvariants} from "../src/core/tree";
it("turns a spoken polynomial into the graph's actual document",()=>{
  for(const s of ["two x squared plus three x minus five equals zero","2x²+3x−5=0","2*x^2+3x-5"]){
    const tree=dictate(s)!.tree;
    expect(readAuthoredQuadratic(tree)).toEqual({a:2,b:3,c:-5});
    expect(()=>validateTreeInvariants(tree)).not.toThrow();
  }
});
it("rejects incomplete, ambiguous, unsupported and non-quadratic speech",()=>{
  for(const s of ["x squared plus","x squared equals 3","open a file","x cubed","x²-x²","one two x squared","x^2+1=2=0","-","1+2"])expect(dictate(s)).toBeNull();
});
