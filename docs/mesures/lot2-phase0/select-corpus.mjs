import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";

const HOME = os.homedir();
const EXCL = new Set(["node_modules",".git","dist","build","target","out",".pnpm","coverage",".obsidian","_cold","Templates"]);
const PROJETS = path.join(HOME, "projets");
const VAULT = path.join(HOME, "obsidian-vault");

function* walk(base, depth = 0) {
  if (depth > 7) return;
  let ents; try { ents = fs.readdirSync(base, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith(".") && e.name !== ".claude") continue;
    const abs = path.join(base, e.name);
    if (e.isDirectory()) { if (!EXCL.has(e.name)) yield* walk(abs, depth + 1); }
    else if (e.isFile() && e.name.toLowerCase().endsWith(".md")) yield abs;
  }
}
function features(t) {
  return {
    table: /^\|.*\|\s*$/m.test(t) && /^\|[\s:|-]+\|\s*$/m.test(t),
    code: /^```/m.test(t),
    frontmatter: /^---\r?\n[\s\S]*?\r?\n---\r?\n/.test(t),
    callout: /^>\s*\[!/m.test(t),
    wikilink: /\[\[[^\]]+\]\]/.test(t),
    rawhtml: /<(details|summary|br|img|div|span|table|sub|sup|kbd|u|mark|a )\b/i.test(t),
    inlinecode: /`[^`\n]+`/.test(t),
    link: /\[[^\]]+\]\([^)]+\)/.test(t),
  };
}
const AXES = ["table","code","frontmatter","callout","wikilink","rawhtml"];
function collect(root) {
  const out = []; const seen = new Set();
  for (const f of walk(root)) {
    if (seen.has(f)) continue; seen.add(f);
    let t; try { t = fs.readFileSync(f, "utf8"); } catch { continue; }
    if (t.length < 200 || t.length > 60000) continue;
    const ft = features(t);
    out.push({ path: f, bytes: Buffer.byteLength(t), ft, score: AXES.reduce((s,a)=>s+(ft[a]?1:0),0) });
  }
  return out;
}
const projets = collect(PROJETS);
const vault = collect(VAULT);
console.log("projets cand:", projets.length, "vault cand:", vault.length);

// VAULT bucket (10) : cas durs Obsidian -> prioriser callout + wikilink + frontmatter
const vaultPool = vault.slice().sort((a,b)=>
  (b.ft.callout - a.ft.callout) || (b.ft.wikilink - a.ft.wikilink) || (b.score - a.score) || (Math.abs(a.bytes-4000)-Math.abs(b.bytes-4000)));
const vaultSel = [];
// garantir callouts (rares) puis wikilinks puis richesse
for (const want of ["callout","wikilink",null]) {
  for (const c of vaultPool) {
    if (vaultSel.length >= 10) break;
    if (vaultSel.includes(c)) continue;
    if (want && !c.ft[want]) continue;
    if (want === "callout" && vaultSel.filter(x=>x.ft.callout).length >= 5) break;
    if (want === "wikilink" && vaultSel.filter(x=>x.ft.wikilink).length >= 8) break;
    vaultSel.push(c);
  }
}

// PROJETS bucket (14) : vrai cible d'edition -> prioriser table/code/rawhtml/link + varier dossiers
const projPool = projets.slice().sort((a,b)=>
  (b.ft.rawhtml - a.ft.rawhtml) || (b.score - a.score) || (Math.abs(a.bytes-5000)-Math.abs(b.bytes-5000)));
const projSel = [];
const dirsSeen = new Map();
for (const want of ["rawhtml","table","code",null]) {
  for (const c of projPool) {
    if (projSel.length >= 14) break;
    if (projSel.includes(c)) continue;
    if (want && !c.ft[want]) continue;
    // limiter la sur-representation d'un meme dossier
    const d = path.dirname(c.path);
    if (!want && (dirsSeen.get(d)||0) >= 3) continue;
    if (want === "rawhtml" && projSel.filter(x=>x.ft.rawhtml).length >= 4) break;
    if (want === "table" && projSel.filter(x=>x.ft.table).length >= 8) break;
    if (want === "code" && projSel.filter(x=>x.ft.code).length >= 8) break;
    projSel.push(c); dirsSeen.set(d,(dirsSeen.get(d)||0)+1);
  }
}
const corpus = [...projSel.slice(0,14), ...vaultSel.slice(0,10)];

const outDir = "plate-edition-gate/corpus";
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
const manifest = [];
corpus.forEach((c, i) => {
  const t = fs.readFileSync(c.path, "utf8");
  const sha = crypto.createHash("sha256").update(t, "utf8").digest("hex");
  const name = String(i+1).padStart(2,"0") + "-" + path.basename(c.path).replace(/[^\w.-]/g,"_");
  fs.writeFileSync(path.join(outDir, name), t);
  manifest.push({ file: name, source: c.path.replace(HOME,"~"), bytes: c.bytes, sha256: sha,
    zone: c.path.startsWith(VAULT) ? "vault" : "projets", features: Object.keys(c.ft).filter(k=>c.ft[k]) });
});
fs.writeFileSync("plate-edition-gate/out/corpus-manifest.json", JSON.stringify(manifest, null, 2)+"\n");
const cov = {}; for (const a of AXES) cov[a] = corpus.filter(c=>c.ft[a]).length;
console.log("corpus:", corpus.length, "| projets:", projSel.length, "vault:", vaultSel.length);
console.log("couverture:", JSON.stringify(cov));
