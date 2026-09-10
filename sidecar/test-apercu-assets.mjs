// APERCU LEGER + OCTETS + OUVERTURE NATIVE (ordre 2026-09-10-1435).
// Suite A SEC : aucune session SDK, aucun quota. Usage : node test-apercu-assets.mjs
//
// LES LEVIERS ET CE QU'ILS DOIVENT FAIRE ROUGIR (regle 9) :
//   ROSTER_SABOTAGE=asset-apercu-unguarded   -> A4 rougit
//   ROSTER_SABOTAGE=asset-bytes-unguarded    -> B4 rougit
//   ROSTER_SABOTAGE=asset-bytes-sans-plafond -> B3 rougit
//   ROSTER_SABOTAGE=asset-open-unguarded     -> O4 rougit
//   ROSTER_SABOTAGE=open-chemin-non-traduit  -> O2 rougit
//
// Le levier `open-chemin-non-traduit` porte le defaut MESURE le 10/09/2026 :
// openPath recevait un chemin POSIX, son metadata() echouait cote Windows et
// RIEN ne s'ouvrait, sans un mot. C'est le vecteur O2 qui l'empeche de revenir.

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, strToU8 } from "fflate";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-apercu-ws-"));
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), "roster-apercu-repo-"));

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

class Sup {
  constructor(env = {}) {
    this.extraEnv = env;
    this.nextId = 1;
    this.pending = new Map();
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id !== "number") return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error(msg.error.message));
    });
  }
  rpc(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`timeout ${method}`));
      }, 15000);
    });
  }
  async stop() {
    this.proc?.kill();
    await new Promise((r) => setTimeout(r, 120));
  }
}

/** Un vrai OOXML : un ZIP portant la partie XML attendue par le format. */
function ecrireOoxml(dest, entrees) {
  const contenu = {};
  for (const [nom, xml] of Object.entries(entrees)) contenu[nom] = strToU8(xml);
  fs.writeFileSync(dest, Buffer.from(zipSync(contenu)));
}

execFileSync("git", ["init", "-q", REPO]);

// --- les documents du projet, POSES DANS LE DOSSIER (le scan les surface) ---
const DOCX = path.join(REPO, "note-de-cadrage.docx");
ecrireOoxml(DOCX, {
  "word/document.xml":
    "<w:document><w:body><w:p><w:r><w:t>Cadrage du chantier</w:t></w:r></w:p>" +
    "<w:p><w:r><w:t>Deuxieme paragraphe &amp; fin</w:t></w:r></w:p></w:body></w:document>",
});
const PPTX = path.join(REPO, "soutenance.pptx");
ecrireOoxml(PPTX, {
  "ppt/slides/slide1.xml": "<p:sld><a:p><a:r><a:t>Titre de la premiere</a:t></a:r></a:p></p:sld>",
  "ppt/slides/slide2.xml": "<p:sld><a:p><a:r><a:t>Contenu de la seconde</a:t></a:r></a:p></p:sld>",
});
const XLSX = path.join(REPO, "budget.xlsx");
ecrireOoxml(XLSX, {
  "xl/sharedStrings.xml": "<sst><si><t>Poste</t></si><si><t>Montant</t></si><si><t>Serveur</t></si></sst>",
});
const CSV = path.join(REPO, "releve.csv");
fs.writeFileSync(CSV, "date,valeur\n2026-09-10,42\n");
const MD = path.join(REPO, "journal.md");
fs.writeFileSync(MD, "# Journal\n\nUne ligne.\n");
const PDF = path.join(REPO, "facture.pdf");
fs.writeFileSync(PDF, Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n"));
const PNG = path.join(REPO, "capture.png");
fs.writeFileSync(
  PNG,
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);
// HORS liste blanche du scan : du code, dans le meme dossier. C'est la propriete
// que les leviers *-unguarded cassent.
const CODE = path.join(REPO, "outil.ts");
fs.writeFileSync(CODE, "export const x = 1;\n");

const s = new Sup();
s.start();
await s.rpc("project.create", { slug: "chantier", name: "Chantier", repos: [REPO] });

// ---------- A : APERCU LEGER ----------
{
  const a = await s.rpc("project.asset.apercu", { slug: "chantier", path: DOCX });
  check(
    a.mode === "office" && a.texte.includes("Cadrage du chantier"),
    `A1: docx -> texte extrait (recu mode=${a.mode})`,
  );
  check(
    a.texte.includes("Deuxieme paragraphe & fin") && a.texte.includes("\n"),
    "A1b: les paragraphes restent separes et les entites XML sont rendues",
  );
  check(a.hash === undefined, "A1c: l'apercu ne rend AUCUN hash (rien ne peut repartir en ecriture)");

  const p = await s.rpc("project.asset.apercu", { slug: "chantier", path: PPTX });
  check(
    p.mode === "office" && p.parties === 2 && p.texte.includes("Titre de la premiere") && p.texte.includes("Contenu de la seconde"),
    `A2: pptx -> les 2 slides, dans l'ordre (recu parties=${p.parties})`,
  );

  const x = await s.rpc("project.asset.apercu", { slug: "chantier", path: XLSX });
  check(
    x.mode === "office" && x.texte.includes("Poste") && x.texte.includes("Serveur"),
    "A3: xlsx -> texte brut des chaines (decision Matteo 10/09 : pas de grille)",
  );

  const c = await s.rpc("project.asset.apercu", { slug: "chantier", path: CSV });
  check(c.mode === "texte" && c.texte.includes("2026-09-10,42"), "A3b: csv -> texte");
  const m = await s.rpc("project.asset.apercu", { slug: "chantier", path: MD });
  check(m.mode === "texte" && m.texte.includes("# Journal"), "A3c: md ne regresse pas");

  // GARDE : un fichier du meme dossier hors liste blanche du scan est REFUSE.
  let refuse = false;
  try {
    await s.rpc("project.asset.apercu", { slug: "chantier", path: CODE });
  } catch {
    refuse = true;
  }
  check(refuse, "A4: apercu REFUSE hors liste blanche du scan (rougit sous asset-apercu-unguarded)");

  let refuseHors = false;
  try {
    await s.rpc("project.asset.apercu", { slug: "chantier", path: "/etc/hostname" });
  } catch {
    refuseHors = true;
  }
  check(refuseHors, "A4b: apercu REFUSE hors racine du projet");

  // Un OOXML sans sa partie n'est pas un document vide : il se DIT illisible.
  const CASSE = path.join(REPO, "casse.docx");
  ecrireOoxml(CASSE, { "word/autre.xml": "<x/>" });
  const k = await s.rpc("project.asset.apercu", { slug: "chantier", path: CASSE });
  check(
    k.mode === "none" && /illisible/.test(k.reason ?? ""),
    `A5: un OOXML illisible le DIT, il ne rend pas un texte vide (recu ${k.mode}/${k.reason})`,
  );

  const pdfA = await s.rpc("project.asset.apercu", { slug: "chantier", path: PDF });
  check(pdfA.mode === "none", "A6: le pdf n'a pas d'apercu TEXTE, il passe par les octets");
}

// ---------- B : OCTETS ----------
{
  const b = await s.rpc("project.asset.bytes", { slug: "chantier", path: PDF });
  check(
    b.mode === "octets" && b.mime === "application/pdf" && Buffer.from(b.base64, "base64").subarray(0, 5).toString() === "%PDF-",
    `B1: pdf -> octets REELS + mime (recu ${b.mode}/${b.mime})`,
  );
  check(b.hash === undefined, "B1b: les octets ne rendent AUCUN hash");

  const i = await s.rpc("project.asset.bytes", { slug: "chantier", path: PNG });
  check(i.mode === "octets" && i.mime === "image/png", "B2: image -> octets, plafond bien plus haut que la vignette");

  // PLAFOND : un fichier au-dela DIT qu'il est trop lourd, il ne rend pas un
  // contenu tronque (un pdf coupe se corrompt, il ne s'affiche pas).
  const GROS = path.join(REPO, "gros.pdf");
  fs.writeFileSync(GROS, Buffer.alloc(17 * 1024 * 1024, 0x41));
  const g = await s.rpc("project.asset.bytes", { slug: "chantier", path: GROS });
  check(
    g.mode === "none" && g.too_large === true && g.base64 === undefined,
    `B3: au-dela du plafond -> refus DIT, aucun octet rendu (rougit sous asset-bytes-sans-plafond ; recu ${g.mode}/${g.too_large})`,
  );
  fs.rmSync(GROS);

  let refuse = false;
  try {
    await s.rpc("project.asset.bytes", { slug: "chantier", path: CODE });
  } catch {
    refuse = true;
  }
  check(refuse, "B4: octets REFUSES hors liste blanche du scan (rougit sous asset-bytes-unguarded)");
}

// ---------- O : OUVERTURE NATIVE ----------
// Les deux branches d'hote se testent EN MODULE et non par RPC : le superviseur
// tient un verrou par workspace (supervisor.mjs:5535), une seconde instance sur
// le meme workspace ne repondrait pas - on mesurerait le verrou, pas le verbe.
{
  const { cheminOuverture } = await import("./src/projects/apercu.mjs");

  process.env.ROSTER_HOTE_WINDOWS = "0";
  const o = cheminOuverture(WS, "chantier", PDF);
  check(
    o.ok === true && o.chemin === PDF && o.traduit === false,
    `O1: hors Windows, le chemin POSIX est rendu tel quel, sans pretendre traduire (recu ${JSON.stringify(o)})`,
  );

  // Hote Windows : le chemin DOIT etre traduit. C'est le vecteur qui porte la
  // mesure du 10/09 - un chemin POSIX rendu ici n'ouvrirait RIEN cote Windows.
  process.env.ROSTER_HOTE_WINDOWS = "1";
  const w = cheminOuverture(WS, "chantier", PDF);
  check(
    w.ok === true && w.traduit === true && w.chemin !== PDF && !w.chemin.startsWith("/"),
    `O2: sous Windows, le chemin est TRADUIT et n'est plus le chemin POSIX (rougit sous open-chemin-non-traduit ; recu ${JSON.stringify(w)})`,
  );

  // Un fichier disparu ne rend pas un chemin a ouvrir : il DIT l'absence.
  const DISPARU = path.join(REPO, "efface.pdf");
  fs.writeFileSync(DISPARU, "%PDF-1.4\n");
  fs.rmSync(DISPARU);
  const d = cheminOuverture(WS, "chantier", DISPARU);
  check(d.ok === false && /introuvable/.test(d.raison ?? ""), "O3: fichier disparu -> ok:false qui DIT pourquoi");

  let refuse = false;
  try {
    cheminOuverture(WS, "chantier", "/etc/hostname");
  } catch {
    refuse = true;
  }
  check(
    refuse,
    "O4: ouverture REFUSEE hors liste blanche du scan - sinon n'importe quel fichier du disque s'ouvrirait (rougit sous asset-open-unguarded)",
  );

  delete process.env.ROSTER_HOTE_WINDOWS;
  // CABLAGE : le verbe repond bien par RPC. Sans ce vecteur, tout le bloc
  // ci-dessus resterait vert sur un verbe que l'ecran ne pourrait pas appeler.
  const rpcOpen = await s.rpc("project.asset.open", { slug: "chantier", path: PDF });
  check(
    typeof rpcOpen?.ok === "boolean" && typeof rpcOpen?.chemin === "string",
    `O5: project.asset.open repond par RPC (cablage supervisor ; recu ${JSON.stringify(rpcOpen)})`,
  );
}

// ---------- R : readAsset n'a PAS bouge ----------
{
  const r = await s.rpc("project.asset.read", { slug: "chantier", path: MD });
  check(
    r.mode === "text" && typeof r.hash === "string" && r.hash.length > 0,
    "R1: project.asset.read rend toujours texte + hash (le contrat d'ecriture est intact)",
  );
  const rd = await s.rpc("project.asset.read", { slug: "chantier", path: DOCX });
  check(
    rd.mode === "none" && rd.hash === undefined,
    "R2: read REFUSE toujours le docx et ne rend pas de hash dessus - un aller-retour lecture/ecriture ne peut pas ecraser le binaire",
  );
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(REPO, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nAPERCU LEGER + OCTETS + OUVERTURE : A1-A6, B1-B4, O1-O4, R1-R2 = PASS"
    : `\nAPERCU LEGER + OCTETS + OUVERTURE : ${failures} echec(s)`,
);
process.exit(failures === 0 ? 0 : 1);
