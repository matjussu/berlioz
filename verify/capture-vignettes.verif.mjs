// CAPTURE COMPARATIVE DE LA GRILLE D'ASSETS - outil de diagnostic, pas un vecteur.
//
// Il existe pour repondre a UNE question du fix 2026-09-10-1908 : les vignettes
// des cartes ont-elles REGRESSE avec le lot aperçu (4beec75), ou n'ont-elles
// jamais existe pour les types concernes ? Les deux se ressemblent a l'ecran et
// se reparent differemment.
//
// Il est ecrit pour tourner SUR LES DEUX REVISIONS : il ne connait aucun
// `data-testid` introduit par le lot, il navigue par les libelles et capture la
// surface. Le decor porte un fichier de CHAQUE famille.
//
// Usage : node verify/capture-vignettes.verif.mjs <nom-de-sortie>

import { spawn } from "node:child_process";
import fs from "node:fs";
import { zipSync, strToU8 } from "fflate";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
  freePort,
} from "../../.claude/verify-kit/harness.mjs";
import { ongletHaut, ouvrirTiroirFichiers } from "./portes.mjs";

const SORTIE = process.argv[2] ?? "vignettes";
const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "vign-ws-"));
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-vign-repo-"));
const CAPTURES = "/tmp/vign-captures";
fs.mkdirSync(CAPTURES, { recursive: true });

// Un fichier de chaque famille, noms courts pour que la grille tienne.
fs.writeFileSync(path.join(REPO, "note.md"), "# Titre\n\nUne ligne de markdown pour la vignette.\n");
fs.writeFileSync(path.join(REPO, "brut.txt"), "du texte brut\nligne deux\nligne trois\n");
fs.writeFileSync(path.join(REPO, "table.csv"), "date,valeur\n2026-09-10,42\n");
fs.writeFileSync(
  path.join(REPO, "image.png"),
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVRYhe3OMQEAIAzAsIF/z0MFHCQK+nbPzHxaBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAvF0EGAWRXsCsAAAAASUVORK5CYII=",
    "base64",
  ),
);
// docx/pptx : de VRAIS OOXML, avec la partie XML que l'extraction attend.
// Le premier jet ecrivait dix octets d'en-tete zip et rien d'autre : le decor
// FABRIQUAIT alors le resultat qu'il pretendait mesurer - pastille seule, parce
// que le fichier etait illisible, pas parce que le code ne savait pas faire.
const ooxml = (entrees) => {
  const contenu = {};
  for (const [nom, xml] of Object.entries(entrees)) contenu[nom] = strToU8(xml);
  return Buffer.from(zipSync(contenu));
};
fs.writeFileSync(
  path.join(REPO, "doc.docx"),
  ooxml({
    "word/document.xml":
      "<w:document><w:body><w:p><w:r><w:t>Note de cadrage du chantier</w:t></w:r></w:p></w:body></w:document>",
  }),
);
fs.writeFileSync(
  path.join(REPO, "deck.pptx"),
  ooxml({ "ppt/slides/slide1.xml": "<p:sld><a:p><a:r><a:t>Premiere slide du deck</a:t></a:r></a:p></p:sld>" }),
);
fs.writeFileSync(path.join(REPO, "facture.pdf"), Buffer.from("%PDF-1.4\ntrailer<<>>\n"));

const PORT_PONT = await freePort(18820);
const spawnBridge = () =>
  spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT_PONT) },
  });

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
        for (const l of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(l);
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
const attendre = (b) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    b.stdout.on("data", (d) => String(d).includes("ws://") && (clearTimeout(t), resolve()));
  });

let bridge = spawnBridge();
let srv = null;
let s = null;
try {
  await attendre(bridge);
  await rpc("project.create", { slug: "vign", name: "Vignettes", repos: [REPO] });
  srv = await startPreview({
    command: `VITE_BRIDGE_PORT=${PORT_PONT} ./node_modules/.bin/vite --port {port} --strictPort`,
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("vignettes"), { timeout: 30_000 });
  await s.page.click("[data-surface='projets'] button:has-text('Vignettes')");
  // CE VECTEUR REGARDE LE TIROIR DEPUIS LE LOT 4c, ET C'EST UN DEMENAGEMENT,
  // PAS UN ASSOUPLISSEMENT.
  //
  // Il pose UN FICHIER PAR FAMILLE - sept - et c'est tout son objet : montrer ce
  // que rend la vignette de chacune. La fiche projet ne porte plus qu'un APERCU
  // de six feuillets (l'arbitrage du 13/09), et son septieme document tomberait
  // hors du cadre. Mesure : `note.md` est ecrit EN PREMIER par le decor, donc
  // dernier en tri par date decroissante - c'est precisement lui que la borne
  // couperait, et c'est l'un des trois noms que le temoin ci-dessous exige.
  //
  // L'autre issue aurait ete de monter la borne de l'apercu a sept pour loger ce
  // decor. Un seuil taille sur un cas reste une tolerance, et la liste COMPLETE
  // vit desormais dans le tiroir : on lit ce vecteur la ou sa donnee est.
  await ouvrirTiroirFichiers(s.page);
  const rendus = await s.page
    .waitForFunction(
      () => {
        const t = document.body.innerText;
        return t.includes("note.md") && t.includes("doc.docx") && t.includes("image.png");
      },
      { timeout: 30_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(rendus, `${SORTIE}: les documents du decor sont rendus (temoin : la suite porte sur du reel)`);
  await settle(s.page, { extraMs: 600 });

  // CE QUE CHAQUE VIGNETTE REND, lu dans le DOM et pas a l'oeil : une image, du
  // texte, ou seulement une pastille de type. C'est ce tableau qui distingue une
  // vignette PERDUE d'une vignette qui n'a jamais existe.
  const parType = await s.page.evaluate(() => {
    const surface = document.querySelector('[data-surface="tiroir-fichiers"]');
    if (!surface) return null;
    const out = {};
    for (const carte of surface.querySelectorAll("button, [data-asset]")) {
      const txt = carte.textContent ?? "";
      const nom = (txt.match(/[\w.-]+\.(md|txt|csv|png|docx|pptx|pdf)/) ?? [])[0];
      if (!nom) continue;
      const zone = carte.querySelector("img, pre");
      out[nom] = {
        rendu: zone ? zone.tagName.toLowerCase() : "pastille seule",
        largeurZoneVignette: Math.round(
          (carte.querySelector("img, pre")?.closest("div") ?? carte).getBoundingClientRect().width,
        ),
        largeurCarte: Math.round(carte.getBoundingClientRect().width),
      };
    }
    return out;
  });
  console.log(`\n[${SORTIE}] ce que chaque vignette rend :`);
  for (const [nom, v] of Object.entries(parType ?? {})) {
    console.log(`  ${nom.padEnd(14)} -> ${String(v.rendu).padEnd(14)} zone ${v.largeurZoneVignette}px / carte ${v.largeurCarte}px`);
  }

  const surface = await s.page.$('[data-surface="tiroir-fichiers"]');
  if (surface) await surface.screenshot({ path: path.join(CAPTURES, `${SORTIE}.png`) });
  console.log(`capture : ${path.join(CAPTURES, `${SORTIE}.png`)}`);
  check(s.consoleErrors.length === 0, `${SORTIE}: 0 erreur console`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge?.kill();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
}
done();
