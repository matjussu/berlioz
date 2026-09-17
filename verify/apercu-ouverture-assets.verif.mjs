// Vecteur APERCU LEGER + OUVERTURE NATIVE (ordre 2026-09-10-1435), PAR L'ECRAN.
//
// CE QU'IL FERME. Jusqu'au 10/09, seuls les md/txt s'ouvraient dans Berlioz, et
// le clic pleine-carte des autres types appelait openPath dans un `catch {}`
// vide. Mesure du 10/09 : ce chemin echouait de DEUX facons a la fois (la
// commande open_path n'etait pas accordee par `opener:default`, et le chemin
// POSIX de WSL n'est pas resoluble cote Windows), et il ne disait RIEN. Une
// panne muette ressemble trait pour trait a un succes : c'est ce qui lui a
// permis de vivre depuis le chantier reflet-du-dossier sans etre vue.
//
// Ce vecteur mesure donc, a l'ecran, les deux choses qui manquaient :
//   1. qu'un type SANS apercu jusqu'ici s'ouvre maintenant DANS Berlioz ;
//   2. qu'un echec d'ouverture systeme se DIT, au lieu de ne rien faire.
//
// MISE A JOUR DU 17/09 (ordre 2026-09-17-1700, sous-lot 3). Matteo retire le bouton
// « ouvrir dans l'app » de la VIGNETTE : la carte ne porte plus qu'UN geste (le clic
// pleine-carte ouvre l'apercu), et l'ouverture systeme vit desormais UNIQUEMENT dans
// l'apercu (apercu-ouvrir-systeme), joignable meme pour un fichier sans apercu (mode
// none). A1 mesure ce retrait ; O1, deja pose sur le bouton de l'apercu, ne bouge pas.
//
// CE QU'IL NE COUVRE PAS, ET POURQUOI IL NE DOIT PAS. Depuis l'ordre 1908,
// c'est LE MOTEUR qui ouvre - donc un clic qui aboutit ouvrirait une VRAIE
// fenetre sur le bureau de Matteo, meme lance depuis un navigateur de test. Un
// harnais ne touche pas a l'etat de l'utilisateur. Le vecteur provoque donc
// l'echec DELIBEREMENT, en effacant le fichier sous l'asset : le moteur repond
// « fichier introuvable », rien n'est lance, et c'est la propriete qui compte
// qui est mesuree - QUE L'ECHEC SE DIT. L'ouverture REUSSIE se mesure en recette
// Windows, au temoin d'inventaire de fenetres (EnumWindows sur le nom du
// fichier, baseline relevee avant) ; ni le retour du verbe ni le code de sortie
// de Start-Process ne prouvent une ouverture, mesure du 10/09.
//
// Usage : node verify/apercu-ouverture-assets.verif.mjs
// Falsification : ROSTER_SABOTAGE=open-echec-silencieux -> O1 ROUGIT.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
  freePort,
} from "../../.claude/verify-kit/harness.mjs";
import { ongletHaut, ouvrirProjet } from "./portes.mjs";

const { check, done } = makeCheck();
const UI_SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-apercu-ui-ws-"));
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-verif-apercu-"));
const SLUG = "chantier-apercu";

// Captures d'un run sabote : HORS depot, jamais a la place des nominales - une
// capture ne dit pas d'elle-meme dans quel mode elle a ete prise.
const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-apercu-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

// --- decor : un document de CHAQUE famille que l'ordre ajoute ---
function ecrireOoxml(dest, entrees) {
  const contenu = {};
  for (const [nom, xml] of Object.entries(entrees)) contenu[nom] = strToU8(xml);
  fs.writeFileSync(dest, Buffer.from(zipSync(contenu)));
}
ecrireOoxml(path.join(REPO, "note-de-cadrage.docx"), {
  "word/document.xml":
    "<w:document><w:body><w:p><w:r><w:t>Cadrage du chantier assets</w:t></w:r></w:p></w:body></w:document>",
});
fs.writeFileSync(path.join(REPO, "releve.csv"), "date,valeur\n2026-09-10,42\n");
fs.writeFileSync(
  path.join(REPO, "facture.pdf"),
  Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n"),
);

const PORT_PONT = await freePort(18795);

function spawnBridge() {
  return spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT_PONT) },
  });
}
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${PORT_PONT}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }) + "\n");
    });
  } finally {
    ws.close();
  }
}
function attendreDemarrage(b) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    b.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

let bridge = spawnBridge();
let srv = null;
let s = null;
try {
  await attendreDemarrage(bridge);
  await rpc("project.create", { slug: SLUG, name: "Chantier Apercu", repos: [REPO] });

  srv = await startPreview({
    command: `VITE_BRIDGE_PORT=${PORT_PONT} ./node_modules/.bin/vite --port {port} --strictPort`,
  });
  // LE LEVIER DOIT ATTEINDRE LE NAVIGATEUR. `open-echec-silencieux` est lu par
  // `uiSabotaged`, donc par localStorage, pas par process.env : passer
  // ROSTER_SABOTAGE seul aurait sabote le MOTEUR pendant que l'ecran continuait
  // de se comporter honnetement, et ce vecteur serait reste vert en croyant
  // avoir falsifie. Meme patron que liens-projet-geste.verif.mjs.
  s = await launchPage({
    device: "desktop",
    initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
  });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("chantier apercu"),
    { timeout: 30_000 },
  );
  await ouvrirProjet(s.page, SLUG);

  const rendus = await s.page
    .waitForFunction(
      () => {
        const t = document.body.innerText.toLowerCase();
        return t.includes("note-de-cadrage.docx") && t.includes("facture.pdf");
      },
      { timeout: 30_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(rendus, "A0: les documents ajoutes par cet ordre sont rendus dans la section Assets");
  await settle(s.page, { extraMs: 400 });

  // ---------- A1 : UN SEUL geste sur la carte (17/09, sous-lot 3) ----------
  // La carte ne porte plus qu'UN geste : le clic pleine-carte (asset-apercu) ouvre
  // l'apercu. Le bouton « ouvrir dans l'app » a QUITTE la carte ; il vit dans l'apercu.
  // On exige donc SA PRESENCE (l'apercu) ET SON ABSENCE (la carte) : un retrait qui aurait
  // aussi emporte l'ouverture de l'apercu rougirait a O1.
  const gestes = await s.page.evaluate(() => {
    const surface = document.querySelector('[data-surface="assets"]');
    if (!surface) return null;
    return {
      apercus: surface.querySelectorAll("[data-testid='asset-apercu']").length,
      ouvrirCarte: surface.querySelectorAll("[data-testid='asset-ouvrir-systeme']").length,
    };
  });
  check(
    gestes !== null && gestes.apercus >= 3 && gestes.ouvrirCarte === 0,
    `A1: chaque carte ne porte QUE le geste d'apercu ; plus aucun bouton d'ouverture systeme sur la carte (${JSON.stringify(gestes)})`,
  );

  // CAPTURE DE LA GRILLE REELLE, et elle a une raison precise d'exister ici.
  // La baseline `tableau-bord-projet.png` photographie bien la section Assets,
  // mais son decor (`decor-tableau-bord.mjs`) pose un projet SANS depot lie :
  // il n'y a rien a scanner, la section rend « Aucun dossier lie a scanner » et
  // AUCUNE carte. Elle est donc verte et MUETTE sur la carte d'asset - le
  // composant que ce lot modifie n'est photographie nulle part. Cette capture
  // est le seul endroit ou la grille garnie passe devant un oeil.
  const surfaceAssets = await s.page.$('[data-surface="assets"]');
  if (surfaceAssets) await surfaceAssets.screenshot({ path: path.join(CAPTURES, "assets-grille-gestes.png") });

  // ---------- A2 : un docx s'ouvre DANS Berlioz, en texte ----------
  // C'est le type qui n'avait aucun apercu jusqu'a aujourd'hui.
  await s.page.click(
    "[data-surface='assets'] button[data-testid='asset-apercu']:has-text('note-de-cadrage.docx')",
  );
  const docxOuvert = await s.page
    .waitForFunction(
      () => document.querySelector("[data-testid='apercu-texte']") !== null,
      { timeout: 20_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(docxOuvert, "A2: un .docx s'ouvre DANS Berlioz (il n'avait aucun apercu avant cet ordre)");
  check(
    await s.page.evaluate(() => document.querySelector("[data-testid='apercu-ouvrir-systeme']") !== null),
    "A1b: l'ouverture dans l'application vit dans l'apercu (apercu-ouvrir-systeme), seul chemin depuis le retrait du bouton de la carte (17/09)",
  );
  const texteDocx = await s.page.evaluate(
    () => document.querySelector("[data-testid='apercu-texte']")?.textContent ?? "",
  );
  check(
    texteDocx.includes("Cadrage du chantier assets"),
    `A2b: le texte REEL du document est rendu, pas un gabarit (${texteDocx.slice(0, 60)})`,
  );
  check(
    (await s.page.evaluate(
      () => document.querySelector("[data-testid='apercu-office-avertissement']")?.textContent ?? "",
    )).toLowerCase().includes("sans la mise en page"),
    "A2c: l'apercu DIT qu'il n'est pas fidele au lieu de se faire passer pour le document",
  );
  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(CAPTURES, "apercu-docx.png") });

  // ---------- O1 : un echec d'ouverture SE DIT ----------
  //
  // L'echec est PROVOQUE : on efface le fichier sous l'asset. Le moteur repond
  // « fichier introuvable » et ne lance rien - aucune fenetre ne s'ouvre sur le
  // bureau. Avant le 10/09, ce meme echec ne produisait RIEN du tout, et c'etait
  // indistinguable d'un succes ; c'est exactement ce qu'on garde ici.
  fs.rmSync(path.join(REPO, "note-de-cadrage.docx"));
  await s.page.click("[data-testid='apercu-ouvrir-systeme']");
  const echecDit = await s.page
    .waitForFunction(
      () => {
        const el = document.querySelector("[data-testid='apercu-ouverture-echec']");
        return el !== null && (el.textContent ?? "").trim().length > 0;
      },
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(
    echecDit,
    "O1: l'echec d'ouverture systeme est DIT a l'ecran (rougit sous open-echec-silencieux - c'est le defaut d'avant le 10/09)",
  );
  const messageEchec = await s.page.evaluate(
    () => document.querySelector("[data-testid='apercu-ouverture-echec']")?.textContent ?? "",
  );
  check(
    messageEchec.trim().length > 10,
    `O1b: le message dit QUELQUE CHOSE d'utile, pas une chaine vide (${messageEchec.slice(0, 80)})`,
  );
  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(CAPTURES, "apercu-ouverture-echec.png") });

  // ---------- A3 : le pdf passe par les octets, pas par un cadre muet ----------
  await s.page.click("[data-testid='retour']");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="assets"]') !== null,
    { timeout: 20_000 },
  );
  await s.page.click("[data-surface='assets'] button[data-testid='asset-apercu']:has-text('facture.pdf')");
  const pdfCadre = await s.page
    .waitForFunction(() => document.querySelector("[data-testid='apercu-pdf']") !== null, {
      timeout: 20_000,
    })
    .then(() => true)
    .catch(() => false);
  check(pdfCadre, "A3: le pdf recoit un cadre de rendu alimente par ses OCTETS");
  check(
    (await s.page.evaluate(() => document.body.innerText.toLowerCase())).includes("cadre vide"),
    "A3b: si la webview ne sait pas rendre le PDF, l'ecran le DIT au lieu de laisser une page blanche",
  );
  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(CAPTURES, "apercu-pdf.png") });

  // ---------- R1 : le .md n'a PAS regresse ----------
  // Il garde sa vue (Plate, commentaires, edition) : c'est la seule facon de
  // savoir que la generalisation n'a rien casse sur le chemin qui marchait.
  fs.writeFileSync(path.join(REPO, "journal.md"), "# Journal du chantier\n\nUne ligne.\n");
  await s.page.click("[data-testid='retour']");
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("chantier apercu"),
    { timeout: 30_000 },
  );
  await ouvrirProjet(s.page, SLUG);
  const mdVisible = await s.page
    .waitForFunction(() => document.body.innerText.includes("journal.md"), { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  check(mdVisible, "R1: temoin - le .md est bien dans la liste, l'assertion suivante porte donc sur du reel");
  await s.page.click("[data-surface='assets'] button[data-testid='asset-apercu']:has-text('journal.md')");
  const mdRendu = await s.page
    .waitForFunction(
      () => {
        const t = document.body.innerText;
        // La vue Document (Plate) rend le titre ; l'apercu leger rendrait le
        // markdown BRUT dans un <pre>. Les deux se distinguent la-dessus.
        return t.includes("Journal du chantier") && !document.querySelector("[data-testid='apercu-texte']");
      },
      { timeout: 20_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(mdRendu, "R1b: le .md garde sa vue Document RENDUE, il n'est pas tombe dans l'apercu leger");

  check(s.consoleErrors.length === 0, `C1: 0 erreur console (${s.consoleErrors.slice(0, 2).join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge?.kill();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
}
done();
