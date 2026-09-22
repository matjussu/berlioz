// APERCU LEGER + OCTETS + OUVERTURE NATIVE (ordre 2026-09-10-1435).
// Suite A SEC : aucune session SDK, aucun quota. Usage : node test-apercu-assets.mjs
//
// LES LEVIERS ET CE QU'ILS DOIVENT FAIRE ROUGIR (regle 9) :
//   ROSTER_SABOTAGE=asset-apercu-unguarded   -> A4 rougit
//   ROSTER_SABOTAGE=asset-bytes-unguarded    -> B4 rougit
//   ROSTER_SABOTAGE=asset-bytes-sans-plafond -> B3 rougit
//   ROSTER_SABOTAGE=asset-open-unguarded     -> O6 rougit
//   ROSTER_SABOTAGE=open-resultat-non-lu     -> O4, O4b rougissent
//   ROSTER_SABOTAGE=open-chemin-non-traduit  -> O2 rougit
//   ROSTER_SABOTAGE=open-chemin-concatene    -> O3 rougit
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

// ---------- V : VIGNETTE DES DOCUMENTS OFFICE (ordre 2026-09-10-1908) ----------
// ADDITION, pas restauration. Mesure du 10/09 : le meme decor rejoue sur 0fb3459
// et sur 4beec75 rendait une pastille SEULE pour docx/pptx des DEUX cotes, et le
// `git diff` de preview.mjs entre les deux revisions est vide. Ces types
// n'avaient jamais de vignette.
{
  const v = await s.rpc("project.asset.preview", { slug: "chantier", path: DOCX });
  check(
    v.mode === "text" && v.text.includes("Cadrage du chantier"),
    `V1: la VIGNETTE d'un docx montre son texte (recu mode=${v.mode})`,
  );
  const vp = await s.rpc("project.asset.preview", { slug: "chantier", path: PPTX });
  check(vp.mode === "text" && vp.text.includes("Titre de la premiere"), "V2: idem pour un pptx");

  // Le plafond de la VIGNETTE reste celui de la vignette : elle ne devient pas
  // un aperçu plein-ecran par la bande.
  const LONG = path.join(REPO, "long.docx");
  const paragraphes = Array.from({ length: 400 }, (_, i) => `<w:p><w:r><w:t>paragraphe numero ${i} avec du remplissage</w:t></w:r></w:p>`).join("");
  ecrireOoxml(LONG, { "word/document.xml": `<w:document><w:body>${paragraphes}</w:body></w:document>` });
  const vl = await s.rpc("project.asset.preview", { slug: "chantier", path: LONG });
  check(
    vl.mode === "text" && vl.text.length <= 2000 && vl.truncated === true,
    `V3: la vignette reste BORNEE au plafond de 2000 et le DIT (recu ${vl.text?.length} car, truncated=${vl.truncated})`,
  );

  // Un OOXML illisible ne fabrique pas une vignette vide : la carte retombe sur
  // sa pastille, ce qu'elle faisait deja avant cette addition.
  const CASSE2 = path.join(REPO, "illisible.docx");
  ecrireOoxml(CASSE2, { "word/autre.xml": "<x/>" });
  const vc = await s.rpc("project.asset.preview", { slug: "chantier", path: CASSE2 });
  check(vc.mode === "none", `V4: un docx illisible retombe sur la pastille, pas sur une vignette vide (recu ${vc.mode})`);

  // Le pdf, lui, n'a toujours pas de vignette : on n'a pas de rendu de page.
  const vpdf = await s.rpc("project.asset.preview", { slug: "chantier", path: PDF });
  check(vpdf.mode === "none", "V5: le pdf n'a toujours pas de vignette - on ne l'invente pas");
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

// ---------- O : OUVERTURE NATIVE (le MOTEUR ouvre, et il LIT son issue) ----------
// A SEC : `spawnFn` est injecte, donc AUCUNE fenetre ne s'ouvre sur le bureau de
// Matteo. La doublure ne porte aucune garantie - elle sert a LIRE ce qui serait
// lance et a simuler une issue. Qu'une fenetre apparaisse n'appartient qu'a la
// recette : `Start-Process` accepte un lancement sans garantir un affichage.
{
  const { ouvrirAssetNatif } = await import("./src/projects/apercu.mjs");
  /** Doublure de spawn : enregistre l'appel et rejoue l'issue demandee. */
  const espion = (code = 0, stderr = "") => {
    const vus = [];
    const fn = (cmd, args) => {
      vus.push({ cmd, args });
      const handlers = {};
      const enfant = {
        on(ev, cb) {
          handlers[ev] = cb;
          return enfant;
        },
        stderr: { on: (_ev, cb) => stderr && cb(Buffer.from(stderr)) },
      };
      setTimeout(() => handlers.close?.(code), 0);
      return enfant;
    };
    return { vus, fn };
  };

  process.env.ROSTER_HOTE_WINDOWS = "0";
  {
    const e = espion(0);
    const r = await ouvrirAssetNatif(WS, "chantier", PDF, { spawnFn: e.fn });
    check(
      r.ok === true && r.lance === true && e.vus[0].cmd === "xdg-open" && e.vus[0].args[0] === PDF,
      `O1: hors Windows, l'ouverture part par xdg-open sur le chemin POSIX (recu ${JSON.stringify(r)})`,
    );
  }

  // O1b/O1c (portage macOS v1, lot 3) : la commande non-Windows depend de la
  // plateforme, INJECTABLE (pas de monkey-patch de process.platform). Chemin en
  // ARGUMENT dans les deux cas. ROSTER_HOTE_WINDOWS reste "0" (hors Windows).
  {
    const eMac = espion(0);
    const rMac = await ouvrirAssetNatif(WS, "chantier", PDF, { spawnFn: eMac.fn, plateforme: "darwin" });
    check(
      rMac.ok === true && eMac.vus[0].cmd === "open" && eMac.vus[0].args[0] === PDF,
      `O1b: sur macOS (darwin), l'ouverture part par 'open' avec le chemin en ARGUMENT (recu ${JSON.stringify(eMac.vus[0])})`,
    );
    const eLin = espion(0);
    await ouvrirAssetNatif(WS, "chantier", PDF, { spawnFn: eLin.fn, plateforme: "linux" });
    check(
      eLin.vus[0].cmd === "xdg-open" && eLin.vus[0].args[0] === PDF,
      `O1c: sur linux (plateforme injectee), l'ouverture reste xdg-open avec le chemin en ARGUMENT (recu ${JSON.stringify(eLin.vus[0])})`,
    );
  }

  process.env.ROSTER_HOTE_WINDOWS = "1";
  {
    const e = espion(0);
    const r = await ouvrirAssetNatif(WS, "chantier", PDF, { spawnFn: e.fn });
    const lance = e.vus[0];
    check(
      r.ok === true && r.traduit === true && !r.chemin.startsWith("/"),
      `O2: sous Windows, le chemin est TRADUIT avant d'ouvrir (rougit sous open-chemin-non-traduit ; recu ${r.chemin})`,
    );
    // LA PROPRIETE DE SECURITE : le chemin est un PARAMETRE LIE, il suit
    // `-Cible` et n'est jamais colle dans un `-Command`. Un nom de fichier ne
    // peut donc pas se faire passer pour de la commande.
    const i = (lance?.args ?? []).indexOf("-Cible");
    const enCommande = (lance?.args ?? []).some((a) => String(a).startsWith("Start-Process"));
    check(
      lance?.cmd === "powershell.exe" && i >= 0 && lance.args[i + 1] === r.chemin && !enCommande,
      `O3: le chemin suit -Cible en PARAMETRE, aucun -Command ne le porte (rougit sous open-chemin-concatene ; argv=${JSON.stringify(lance?.args)})`,
    );
    check(
      (lance?.args ?? []).includes("-File") && (lance?.args ?? []).some((a) => String(a).endsWith("ouvrir.ps1")),
      "O3b: c'est bien le script embarque qui est lance, pas une commande improvisee",
    );
  }

  // LE VECTEUR DE LA RECETTE DU 10/09. Le lanceur echoue, et le verbe doit le
  // DIRE au lieu de reaffirmer un succes. C'est le defaut qui a produit « rien
  // ne se passe, sans message » : lance:true etait ecrit en dur.
  {
    const e = espion(3, "Cette commande ne peut pas etre executee");
    const r = await ouvrirAssetNatif(WS, "chantier", PDF, { spawnFn: e.fn });
    check(
      r.ok === false && /n'a pas ouvert le fichier/.test(r.raison ?? ""),
      `O4: un lanceur qui rend un code NON NUL donne ok:false (rougit sous open-resultat-non-lu ; recu ${JSON.stringify(r)})`,
    );
    check(
      /Cette commande ne peut pas/.test(r.raison ?? ""),
      `O4b: la raison porte ce que le lanceur a REELLEMENT dit sur stderr, pas un message generique (recu ${r.raison})`,
    );
  }

  // Un fichier disparu n'ouvre rien et DIT pourquoi.
  {
    const DISPARU = path.join(REPO, "efface.pdf");
    fs.writeFileSync(DISPARU, "%PDF-1.4\n");
    fs.rmSync(DISPARU);
    const e = espion(0);
    const r = await ouvrirAssetNatif(WS, "chantier", DISPARU, { spawnFn: e.fn });
    check(
      r.ok === false && /introuvable/.test(r.raison ?? "") && e.vus.length === 0,
      "O5: fichier disparu -> ok:false qui DIT pourquoi, et RIEN n'est lance",
    );
  }

  // LA BORNE. Elle remplace le scope statique du plugin : seul un asset du
  // projet s'ouvre, et la regle est celle du scan, pas un glob.
  {
    const e = espion(0);
    let refuse = false;
    try {
      await ouvrirAssetNatif(WS, "chantier", "/etc/hostname", { spawnFn: e.fn });
    } catch {
      refuse = true;
    }
    check(
      refuse && e.vus.length === 0,
      "O6: ouverture REFUSEE hors liste blanche du scan, et rien n'est lance (rougit sous asset-open-unguarded)",
    );
  }

  delete process.env.ROSTER_HOTE_WINDOWS;
  // CABLAGE, sur un chemin qui sera REFUSE : le superviseur du test n'a pas de
  // doublure, un appel qui aboutit ouvrirait une VRAIE fenetre. Le refus
  // traverse la meme chaine RPC et prouve deux choses - le verbe est joignable,
  // et la borne tient jusqu'au bout du transport.
  let refuseParRpc = false;
  try {
    await s.rpc("project.asset.open", { slug: "chantier", path: "/etc/hostname" });
  } catch {
    refuseParRpc = true;
  }
  check(
    refuseParRpc,
    "O7: project.asset.open est joignable par RPC et y REFUSE un chemin hors racine (cablage + borne de bout en bout)",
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
    ? "\nAPERCU LEGER + VIGNETTE OFFICE + OCTETS + OUVERTURE : A1-A6, V1-V5, B1-B4, O1-O7, R1-R2 = PASS"
    : `\nAPERCU LEGER + OCTETS + OUVERTURE : ${failures} echec(s)`,
);
process.exit(failures === 0 ? 0 : 1);
