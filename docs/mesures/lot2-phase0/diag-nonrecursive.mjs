import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(),"diag-nr-"));
const doc = path.join(dir,"doc.md");
fs.writeFileSync(doc, "v0\n");

for (const mode of [{recursive:false, name:"NON-recursif sur le dossier"}, {recursive:true, name:"recursif (rappel)"}]) {
  const events = [];
  const w = fs.watch(dir, { recursive: mode.recursive }, (ev,fn)=>{ if(fn==="doc.md") events.push(ev); });
  await sleep(50);
  fs.writeFileSync(doc,"a\n"); await sleep(200); const a=events.length;
  const tmp=path.join(dir,".doc.md.tmp-1"); fs.writeFileSync(tmp,"b\n"); fs.renameSync(tmp,doc); await sleep(200); const b=events.length;
  fs.writeFileSync(doc,"c\n"); await sleep(200); const c=events.length;
  const tmp2=path.join(dir,".doc.md.tmp-2"); fs.writeFileSync(tmp2,"d\n"); fs.renameSync(tmp2,doc); await sleep(200); const d=events.length;
  fs.writeFileSync(doc,"e\n"); await sleep(200); const e=events.length;
  w.close();
  console.log(`${mode.name}: enPlace1=${a}  +rename=${b-a}  +enPlace2=${c-b}  +rename2=${d-c}  +enPlace3=${e-d}  => ${ (c-b)>0 && (e-d)>0 ? "SURVIT au rename" : "MEURT apres rename"}`);
}
fs.rmSync(dir,{recursive:true,force:true});
