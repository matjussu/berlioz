import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(),"diag-rename-"));
const doc = path.join(dir,"doc.md");
fs.writeFileSync(doc, "v0\n");
const events = [];
const w = fs.watch(dir, { recursive:true }, (ev,fn)=>events.push({ev,fn,t:Date.now()}));
await sleep(50);

function tag(label){ return events.filter(e=>e.fn==="doc.md").length; }

// 1) ecriture en place
fs.writeFileSync(doc,"v1\n"); await sleep(250);
const a = events.filter(e=>e.fn==="doc.md").length;
console.log("apres write en place #1 : events doc.md =", a);

// 2) temp+rename (ce que fait le verbe write)
const tmp = path.join(dir,".doc.md.tmp-1"); fs.writeFileSync(tmp,"v2\n"); fs.renameSync(tmp,doc); await sleep(250);
const b = events.filter(e=>e.fn==="doc.md").length;
console.log("apres temp+rename       : events doc.md =", b, "(delta", b-a, ")");

// 3) ecriture en place APRES le rename (le cas qui timeout dans la suite)
fs.writeFileSync(doc,"v3\n"); await sleep(250);
const c = events.filter(e=>e.fn==="doc.md").length;
console.log("apres write en place #2 : events doc.md =", c, "(delta", c-b, ")  <-- 0 = watcher mort apres rename");

// 4) et une 2e ecriture en place encore
fs.writeFileSync(doc,"v4\n"); await sleep(250);
const d = events.filter(e=>e.fn==="doc.md").length;
console.log("apres write en place #3 : events doc.md =", d, "(delta", d-c, ")");
w.close(); fs.rmSync(dir,{recursive:true,force:true});
console.log("\nTous les events:", JSON.stringify(events.map(e=>e.ev+":"+e.fn)));
