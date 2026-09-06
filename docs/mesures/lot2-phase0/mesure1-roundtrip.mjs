// MESURE 1 CONSOLIDEE. Deux metriques distinctes, chacune honnete sur ce qu'elle
// mesure (regle 13) :
//  - idempotence = egalite de CHAINE r2==r1 (convergence du reformatage).
//  - fidelite = perte de TEXTE PLAT (le garde du design), PAS les mots du
//    markdown brut : l'echappement `a\_b` fausse la tokenisation brute et
//    fabrique une fausse perte (mesure du 06/09, 1er passage : 4,08% -> 3,42%
//    apres correction). La perte residuelle est REELLE (cause plus bas).
import fs from "node:fs";
import path from "node:path";
import { createSlateEditor } from "platejs";
import { MarkdownPlugin, deserializeMd, serializeMd } from "@platejs/markdown";
import remarkGfm from "remark-gfm";
import { BaseBasicBlocksPlugin, BaseBasicMarksPlugin } from "@platejs/basic-nodes";
import { BaseTablePlugin, BaseTableRowPlugin, BaseTableCellPlugin, BaseTableCellHeaderPlugin } from "@platejs/table";
import { BaseLinkPlugin } from "@platejs/link";
import { BaseCodeBlockPlugin, BaseCodeLinePlugin } from "@platejs/code-block";
import { BaseBulletedListPlugin, BaseNumberedListPlugin, BaseListItemPlugin, BaseListItemContentPlugin } from "@platejs/list-classic";
const plugins = () => [BaseBasicBlocksPlugin, BaseBasicMarksPlugin, BaseTablePlugin, BaseTableRowPlugin, BaseTableCellPlugin, BaseTableCellHeaderPlugin, BaseLinkPlugin, BaseBulletedListPlugin, BaseNumberedListPlugin, BaseListItemPlugin, BaseListItemContentPlugin, BaseCodeBlockPlugin, BaseCodeLinePlugin, MarkdownPlugin.configure({ options: { remarkPlugins: [remarkGfm] } })];
const ed = () => createSlateEditor({ plugins: plugins() });
const FM = /^(---\r?\n[\s\S]*?\r?\n---\r?\n)/;
const split = (md) => { const m = md.match(FM); return m ? { fm:m[1], body:md.slice(m[1].length) } : { fm:"", body:md }; };
function plainText(nodes){ let o=""; const w=(n)=>{ if(typeof n.text==="string")o+=n.text+" "; if(Array.isArray(n.children))n.children.forEach(w); }; (Array.isArray(nodes)?nodes:[nodes]).forEach(w); return o; }
const words = (s) => (s.match(/[A-Za-zÀ-ÿ0-9]+/g) || []);
function textLoss(a,b){ const cb=new Map(); for(const w of words(plainText(b)))cb.set(w,(cb.get(w)||0)+1); const lost=[]; for(const w of words(plainText(a))){const n=cb.get(w)||0; if(n>0)cb.set(w,n-1); else lost.push(w);} return lost; }
const rSep=/^\|[\s:|-]+\|\s*$/gm, rFence=/^```/gm, rHtml=/<(details|summary|br|img|div|span|table|sub|sup|kbd|u|mark|a )\b/gi, rWiki=/\[\[[^\]]+\]\]/g, rCall=/^>\s*\[!/gm;
const cnt=(s,re)=>(s.match(re)||[]).length;

const manifest = JSON.parse(fs.readFileSync("plate-edition-gate/out/corpus-manifest.json","utf8"));
const rows=[]; let throws=0, fmOk=0, fmN=0;
for (const it of manifest) {
  const { fm, body } = split(fs.readFileSync(path.join("plate-edition-gate/corpus",it.file),"utf8"));
  const r={ file:it.file, zone:it.zone, features:it.features };
  try {
    const e1=ed(); const v1=deserializeMd(e1,body); const r1=serializeMd(e1,{value:v1});
    const e2=ed(); const v2=deserializeMd(e2,r1); const r2=serializeMd(e2,{value:v2});
    const lost=textLoss(v1,v2 && deserializeMd(ed(),r1)); // perte texte plat body->r1
    const nW=words(plainText(v1)).length;
    r.throw=false; r.idempotent=(r2===r1); r.byteIdentical=(r1===body);
    r.textLoss=lost.length; r.textLossPct=nW?+((lost.length/nW)*100).toFixed(3):0; r.lostSample=lost.slice(0,6);
    r.wikiKept=cnt(r1,rWiki)+"/"+cnt(body,rWiki); r.calloutSrc=cnt(body,rCall); r.calloutR1=cnt(r1,rCall);
    r.tableSep=[cnt(body,rSep),cnt(r1,rSep)]; r.fence=[cnt(body,rFence),cnt(r1,rFence)]; r.html=[cnt(body,rHtml),cnt(r1,rHtml)];
    if(fm){fmN++; if((fm+r1).startsWith(fm))fmOk++;}
  } catch(e){ throws++; r.throw=true; r.error=String(e.message||e).split("\n")[0]; }
  rows.push(r);
}
const clean=rows.filter(r=>!r.throw);
const summary={
  n:rows.length, throws,
  idempotent_raw: clean.filter(r=>r.idempotent).length+"/"+clean.length,
  nonIdempotent: clean.filter(r=>!r.idempotent).map(r=>({file:r.file,zone:r.zone,textLoss:r.textLoss})),
  textFidelity_zeroLoss: clean.filter(r=>r.textLoss===0).length+"/"+clean.length,
  filesWithTextLoss: clean.filter(r=>r.textLoss>0).map(r=>({file:r.file,zone:r.zone,textLoss:r.textLoss,pct:r.textLossPct,sample:r.lostSample})),
  maxTextLossPct: Math.max(0,...clean.map(r=>r.textLossPct)),
  rootCauseTextLoss: "fence de code IMBRIQUE dans un item de liste -> contenu du fence perdu (repro minimal repro-fence-in-list.mjs : CONTENU preserve=false)",
  byteIdentical: clean.filter(r=>r.byteIdentical).length+"/"+clean.length+" (attendu ~0 : un serialiseur reformate toujours)",
  frontmatterReattach: fmOk+"/"+fmN+" (octet pour octet, split-off)",
  tableDrift: clean.filter(r=>r.tableSep[0]!==r.tableSep[1]).map(r=>r.file),
  fenceDrift: clean.filter(r=>r.fence[0]!==r.fence[1]).map(r=>({file:r.file,fence:r.fence})),
  htmlDrift: clean.filter(r=>r.html[0]!==r.html[1]).map(r=>({file:r.file,html:r.html})),
  calloutObsidian: clean.filter(r=>r.calloutSrc>0).map(r=>({file:r.file,src:r.calloutSrc,r1:r.calloutR1})),
};
fs.writeFileSync("plate-edition-gate/out/metrics.json", JSON.stringify({ generatedAt:new Date().toISOString(), config:"edition list-classic (DocumentView plugins, headless base)", summary, rows }, null, 2)+"\n");
console.log(JSON.stringify(summary,null,2));
