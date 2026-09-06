// MESURE 2 - fs.watch natif Node sur CE WSL, dossier de TEST jetable (JAMAIS un
// projet servi). Mesure : recursif supporte ?, evenements writeFile, evenements
// rename atomique (temp+rename), rafales (pour le debounce), cout, exclusions.
// Regle 13 : dire ce qui est mesure ET ce qui ne l'est pas.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const V = process.version;
const platform = `${os.platform()} ${os.release()}`;
const results = { node: V, platform, tests: {} };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-watch-"));

// --- T1 : recursif supporte sur cette plateforme ? ---
async function t1() {
  const sub = path.join(root, "a", "b"); fs.mkdirSync(sub, { recursive: true });
  let events = []; let err = null; let w;
  try {
    w = fs.watch(root, { recursive: true }, (ev, fn) => events.push({ ev, fn }));
  } catch (e) { err = e.code || e.message; }
  if (!err) {
    await sleep(50);
    fs.writeFileSync(path.join(sub, "nested.md"), "x");   // changement en PROFONDEUR
    await sleep(200);
    w.close();
  }
  results.tests.recursive = { supported: !err, error: err, deepEventSeen: events.some(e => /nested/.test(e.fn || "")), events: events.slice(0,5) };
}

// --- T2 : writeFile dans le dossier surveille (non recursif) ---
async function t2() {
  const dir = path.join(root, "t2"); fs.mkdirSync(dir);
  let events = [];
  const w = fs.watch(dir, (ev, fn) => events.push({ ev, fn, t: Date.now() }));
  await sleep(50);
  fs.writeFileSync(path.join(dir, "doc.md"), "contenu initial");
  await sleep(150);
  fs.writeFileSync(path.join(dir, "doc.md"), "contenu modifie");   // ecrasement
  await sleep(150);
  w.close();
  results.tests.writeFile = { events, changeSeen: events.some(e=>e.ev==="change"), renameSeen: events.some(e=>e.ev==="rename") };
}

// --- T3 : ecriture ATOMIQUE temp+rename (ce que le verbe write fera) ---
async function t3() {
  const dir = path.join(root, "t3"); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "doc.md"), "base");
  let events = [];
  const w = fs.watch(dir, (ev, fn) => events.push({ ev, fn }));
  await sleep(50);
  const tmp = path.join(dir, ".doc.md.tmp-123");
  fs.writeFileSync(tmp, "nouveau contenu");     // 1) ecrire le temp
  fs.renameSync(tmp, path.join(dir, "doc.md")); // 2) rename atomique sur la cible
  await sleep(150);
  w.close();
  // Combien d'evenements pour la cible ? le temp genere-t-il du bruit ?
  results.tests.atomicRename = {
    events,
    targetEvents: events.filter(e => e.fn === "doc.md").length,
    tmpEvents: events.filter(e => (e.fn||"").includes("tmp")).length,
    note: "le verbe write ecrit un temp PREFIXE '.' (exclu du scan .*) puis rename ; le watcher devra filtrer les temp",
  };
}

// --- T4 : RAFALE (5 ecritures rapides) -> combien d'evenements ? (debounce) ---
async function t4() {
  const dir = path.join(root, "t4"); fs.mkdirSync(dir);
  let events = [];
  const w = fs.watch(dir, (ev, fn) => events.push({ ev, fn, t: Date.now() }));
  await sleep(50);
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) { fs.writeFileSync(path.join(dir, "doc.md"), "v"+i); }
  await sleep(400);
  w.close();
  const times = events.map(e=>e.t-t0);
  results.tests.burst = { writes: 5, eventsRecus: events.length, changeEvents: events.filter(e=>e.ev==="change").length, offsetsMs: times, note: "un debounce 300ms/chemin ramene une rafale a 1 evenement effectif" };
}

// --- T5 : COUT (poser N watchers + memoire) ---
async function t5() {
  const dir = path.join(root, "t5"); fs.mkdirSync(dir);
  const N = 200; const subs = [];
  for (let i=0;i<N;i++){ const d=path.join(dir,"d"+i); fs.mkdirSync(d); subs.push(d); }
  const m0 = process.memoryUsage().rss;
  const t0 = Date.now();
  const watchers = subs.map(d => fs.watch(d, ()=>{}));
  const setupMs = Date.now()-t0;
  const m1 = process.memoryUsage().rss;
  watchers.forEach(w=>w.close());
  results.tests.cost = { watchers: N, setupMs, rssDeltaKB: Math.round((m1-m0)/1024), perWatcherKB: +(((m1-m0)/1024)/N).toFixed(2) };
}

// --- T6 : exclusions (node_modules/.git) — recursif fire dessus ? ---
async function t6() {
  const dir = path.join(root, "t6"); fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir,"node_modules")); fs.mkdirSync(path.join(dir,".git"));
  let events=[]; let w; let err=null;
  try { w = fs.watch(dir, { recursive:true }, (ev,fn)=>events.push(fn)); } catch(e){ err=e.code; }
  if(!err){ await sleep(50); fs.writeFileSync(path.join(dir,"node_modules","junk.js"),"x"); fs.writeFileSync(path.join(dir,".git","HEAD"),"x"); await sleep(200); w.close(); }
  results.tests.exclusions = { recursiveAvailable: !err, err, firedOnNodeModules: events.some(f=>/node_modules/.test(f||"")), firedOnGit: events.some(f=>/\.git/.test(f||"")), note: "si recursif indispo, on surveille par dossier et on n'entre pas dans les exclus (comme scan.dossierExclu) ; si dispo, il faut filtrer le chemin a la reception" };
}

for (const t of [t1,t2,t3,t4,t5,t6]) { await t(); }
fs.rmSync(root, { recursive: true, force: true });
fs.writeFileSync("watch-gate/out.json", JSON.stringify(results, null, 2)+"\n");
console.log(JSON.stringify(results, null, 2));
