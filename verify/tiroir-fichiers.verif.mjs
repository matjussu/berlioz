// VECTEUR DU TIROIR FICHIERS (lot 4c) - la porte, la recherche UNIQUE, et des
// compteurs qui ne mentent pas.
//
// CE QU'IL GARDE, ET POURQUOI CES TROIS-LA.
//
// 1. LA PORTE. « Tout voir · N » ouvre le tiroir, et N est le compte REEL du
//    dossier, pas celui de l'apercu. C'est l'invariant « tout geste a une porte
//    visible » (conception §2) : Ctrl+K accelere, il ne remplace pas, et c'est
//    donc la porte que ce vecteur emprunte.
//
// 2. LA RECHERCHE UNIQUE (arbitrage Matteo du 13/09). La fiche garde un apercu
//    NON filtrable ; taper ne se fait que dans le tiroir. Une garantie de
//    NON-COEXISTENCE se perd par AJOUT - le geste le plus naturel du monde etant
//    de remettre un champ dans la fiche « puisqu'il y en avait un avant ».
//
// 3. LES COMPTEURS REELS. La maquette (berlioz-projets.html l.905-906) compte
//    sur un echantillon et l'extrapole ; elle le fait parce qu'elle n'a que 20
//    items pour 84. Nous avons la liste entiere.
//
// FALSIFICATION - QUEL LEVIER FAIT TOMBER QUOI, mesure et non suppose :
//
//   ROSTER_SABOTAGE=assets-recherche-double   -> T2 et T4 ROUGISSENT
//   ROSTER_SABOTAGE=assets-compte-extrapole   -> T8 ROUGIT
//
// UN PIEGE ECARTE A LA CONCEPTION, ecrit ici pour qu'on ne le refasse pas. Le
// controle « l'apercu ne bouge pas quand on tape » semblait le bon temoin de la
// recherche unique. Il ne l'est PAS : le levier `assets-recherche-double` ajoute
// un second etat de requete dans la FICHE, et taper dans le TIROIR ne le touche
// pas - le controle serait reste vert des deux cotes, donc il n'aurait mesure
// que sa propre presence. Ce qui discrimine reellement est le NOMBRE de champs
// de recherche presents sur la surface. L'insensibilite de l'apercu reste
// verifiee (T5), mais elle est gardee par `assets-recherche-inerte`, pas par
// celui-ci, et ce vecteur ne pretend pas le contraire.
//
// Le pont de dev est MONO-CLIENT : tout le decor est pose AVANT que la page ne
// se connecte (lecon du 03/08, cf projets-ui.verif.mjs). Aucun appel moteur ne
// s'intercale entre les gestes d'ecran.
//
// Usage : node verify/tiroir-fichiers.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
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

const { check, done } = makeCheck();
const UI_SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-tiroir-ws-"));
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-verif-tiroir-"));
const SLUG = "chantier-tiroir";
const DIR = path.join(WS, "projects", SLUG);

// Captures d'un run sabote : HORS depot, jamais a la place des nominales - une
// capture ne dit pas d'elle-meme dans quel mode elle a ete prise.
const CAPTURES = UI_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-tiroir-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

execSync(
  `git init -q && git -c user.email=t@t -c user.name=Test commit -q --allow-empty -m "socle"`,
  { cwd: REPO },
);

// DECOR : HUIT documents, donc PLUS que la borne de l'apercu (six). C'est ce
// qui rend la borne mesurable - avec six ou moins, « l'apercu est borne » et
// « l'apercu montre tout » rendraient le meme verdict.
//
// LES NOMS SONT PREFIXES a-h, ET CE N'EST PAS DU RANGEMENT. Le levier
// `assets-compte-extrapole` compte sur la PREMIERE MOITIE de la liste et
// l'extrapole ; la liste lui arrive dans l'ordre du scan, c'est-a-dire par
// CHEMIN. Le prefixe commande donc exactement ce que l'echantillon contient.
//
// PREMIER JET, MESURE LE 13/09 : les noms etaient « naturels » (cadrage.md,
// capture-ecran.png, contrat.pdf, journal.txt...) et la premiere moitie tombait
// a 1 image, 1 document, 2 code - soit la PROPORTION EXACTE du dossier entier.
// L'extrapolation par k=2 rendait alors {2, 2, 4}, c'est-a-dire le compte VRAI :
// le levier etait vert, et T8 ne mesurait rien. Un echantillon proportionnel au
// tout rend l'extrapolation indistinguable du comptage.
//
// Les quatre premiers sont donc TOUS du code, et les quatre derniers portent
// les images et les documents. L'echantillon rend alors {0, 0, 8} la ou la
// verite est {2, 2, 4}, et les trois familles divergent. Des familles inegales
// ne suffisaient pas : c'est l'inegalite ENTRE LA MOITIE ET LE TOUT qui fait
// mordre le levier.
const PNG_REEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVRYhe3OMQEAIAzAsIF/z0MFHCQK+nbPzHxaBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAvF0EGAWRXsCsAAAAASUVORK5CYII=",
  "base64",
);
const DOCUMENTS = [
  // La moitie basse par chemin : QUE du code. C'est elle que l'echantillon du
  // levier prend, et c'est ce qui le rend discriminant.
  ["a-cadrage.md", "# Cadrage\n\nune ligne.\n"],
  ["b-journal.txt", "du texte brut\n"],
  ["c-mesures.csv", "date,valeur\n2026-09-13,42\n"],
  ["d-releve.md", "# Releve\n\nautre ligne.\n"],
  // La moitie haute : les images et les documents, que l'echantillon ne voit
  // jamais.
  ["e-capture-ecran.png", PNG_REEL],
  ["f-logo-marque.svg", "<svg xmlns='http://www.w3.org/2000/svg'></svg>"],
  ["g-contrat.pdf", "%PDF-1.4\ntrailer<<>>\n"],
  ["h-note-interne.docx", "docx"],
];
for (const [nom, contenu] of DOCUMENTS) {
  fs.writeFileSync(path.join(REPO, nom), contenu);
}
const TOTAL = DOCUMENTS.length;
const FAMILLES_ATTENDUES = { images: 2, documents: 2, code: 4 };

const PORT_PONT = await freePort(18840);

function spawnBridge() {
  // LE LEVIER D'INTERFACE NE DOIT PAS ATTEINDRE LE MOTEUR, et ce n'est pas une
  // precaution de style.
  //
  // MESURE DU 13/09 : `{...process.env}` faisait entrer
  // `ROSTER_SABOTAGE=assets-recherche-double` dans `dev-bridge.mjs`, dont
  // `validateSabotageNames` interrompt le demarrage sur un nom inconnu - a
  // raison, puisque c'est un levier d'UI et que le catalogue moteur n'a aucune
  // raison de le porter. Le pont ne demarrait donc jamais, et le vecteur mourait
  // sur « dev-bridge timeout » : pas un rouge, une ABSENCE DE MESURE. Le garde
  // de `makeCheck` l'a dit en toutes lettres (« VERDICT INCOMPLET, 0 assertion
  // rendue ») et je ne l'ai pas lu, parce que mon propre filtre de sortie ne
  // gardait que les lignes contenant « VERIF ».
  //
  // L'AUTRE ISSUE aurait ete de declarer ce levier cote moteur. C'eut ete du
  // decor dans un catalogue qui ne le lit jamais : les sept leviers purement UI
  // du depot en sont absents. On retire donc la variable de l'env de l'enfant -
  // le geste exact de `mobile-planning-agents.verif.mjs` l.266 et de
  // `test-gestes-cloture.mjs` l.222. Le levier d'UI voyage par `initStorage`,
  // jamais par le moteur.
  const env = { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT_PONT) };
  delete env.ROSTER_SABOTAGE;
  return spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env,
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

/** Les champs de recherche presents sur TOUTE la surface projet. C'est le
 *  compte qui porte la garantie de non-coexistence. */
const champsDeRecherche = (page) =>
  page.evaluate(
    () =>
      document.querySelectorAll('[data-surface="tableau-bord-projet"] input[type="search"]').length,
  );

/**
 * Les noms rendus par l'apercu de la fiche, dans l'ordre.
 *
 * ON LIT LA PORTE DU NOM, PAS LE BOUTON. Le premier jet lisait le `textContent`
 * du bouton entier : il ramenait l'apercu du fichier, son type et sa date colles
 * au nom. Une assertion de recherche y aurait passe sur le CONTENU d'un
 * document en croyant juger son nom - or `filtrerAssets` filtre sur le nom.
 * C'etait vert, et vert pour une raison fausse.
 */
const nomsApercu = (page) =>
  page.$$eval("[data-surface='assets'] [data-testid='asset-nom']", (els) =>
    els.map((e) => (e.textContent ?? "").trim()),
  );

let bridge = spawnBridge();
let srv = null;
let s = null;
try {
  await attendreDemarrage(bridge);
  // TOUT LE DECOR AVANT LA PAGE : le pont est mono-client, un appel moteur
  // apres coup prendrait la place de la page et elle cesserait de se rafraichir.
  await rpc("project.create", { slug: SLUG, name: "Chantier Tiroir", repos: [REPO] });
  const pj = JSON.parse(fs.readFileSync(path.join(DIR, "project.json"), "utf8"));
  check(pj.slug === SLUG, "D0: le projet de decor existe sur le disque");

  srv = await startPreview({
    command: `VITE_BRIDGE_PORT=${PORT_PONT} ./node_modules/.bin/vite --port {port} --strictPort`,
  });
  s = await launchPage({
    device: "desktop",
    initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
  });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("chantier tiroir"),
    { timeout: 30_000 },
  );
  await s.page.click("[data-surface='projets'] button:has-text('Chantier Tiroir')");
  const fichePrete = await s.page
    .waitForFunction(() => document.querySelector('[data-surface="assets"]') !== null, {
      timeout: 30_000,
    })
    .then(() => true)
    .catch(() => false);
  check(fichePrete, "D1: la fiche projet et sa section Assets sont atteintes");
  await settle(s.page, { extraMs: 500 });

  // ---------- T1 : LA PORTE DIT LE COMPTE REEL, PAS CELUI DE L'APERCU ----------
  const porte = await s.page.evaluate(
    () => document.querySelector("[data-testid='assets-tout-voir']")?.textContent?.trim() ?? "",
  );
  check(
    porte.includes(String(TOTAL)),
    `T1: la porte annonce le compte REEL du dossier (attendu ${TOTAL}, lu « ${porte} »)`,
  );

  // ---------- T2 : AUCUN CHAMP DE RECHERCHE DANS LA FICHE ----------
  //
  // LE CONTROLE QUI PORTE L'ARBITRAGE, et celui que le levier fait tomber.
  const avantOuverture = await champsDeRecherche(s.page);
  check(
    avantOuverture === 0,
    `T2: la fiche ne porte AUCUN champ de recherche avant ouverture du tiroir (${avantOuverture} trouve(s))`,
  );

  // ---------- T3 : L'APERCU EST BORNE, LE DOSSIER NE L'EST PAS ----------
  const apercuAvant = await nomsApercu(s.page);
  check(
    apercuAvant.length === 6 && TOTAL > 6,
    `T3: l'apercu de la fiche est borne a six feuillets sur ${TOTAL} documents (${apercuAvant.length} rendu(s))`,
  );

  // ---------- T4 : LE TIROIR S'OUVRE PAR SA PORTE, ET SA RECHERCHE EST UNIQUE ----------
  await ouvrirTiroirFichiers(s.page);
  await settle(s.page, { extraMs: 300 });
  const apresOuverture = await champsDeRecherche(s.page);
  check(
    apresOuverture === 1,
    `T4: tiroir ouvert, il existe EXACTEMENT UN champ de recherche sur la surface projet (${apresOuverture} trouve(s))`,
  );

  // ---------- T5 : LE TIROIR PORTE LA LISTE COMPLETE ----------
  const dansTiroir = await s.page.$$eval(
    "[data-surface='tiroir-fichiers'] [data-testid='asset-apercu']",
    (els) => els.length,
  );
  check(
    dansTiroir === TOTAL,
    `T5: le tiroir rend les ${TOTAL} documents du dossier, la ou l'apercu en montrait six (${dansTiroir})`,
  );

  // ---------- T6 : LA RECHERCHE DU TIROIR FILTRE REELLEMENT ----------
  await s.page.fill("[data-testid='tiroir-recherche']", "cadrage");
  await settle(s.page, { extraMs: 300 });
  const filtres = await s.page.$$eval(
    "[data-surface='tiroir-fichiers'] [data-testid='asset-nom']",
    (els) => els.map((e) => (e.textContent ?? "").trim()),
  );
  // EGALITE EXACTE sur le nom, et non un `includes` sur le texte de la carte :
  // « cadrage.md » doit etre LE resultat, pas un resultat parmi une bouillie ou
  // le mot pourrait venir de l'apercu d'un autre document.
  check(
    filtres.length === 1 && filtres[0] === "a-cadrage.md",
    `T6: la frappe filtre le tiroir sur le NOM du fichier (${filtres.length} resultat(s) : ${filtres.join(", ")})`,
  );

  // ---------- T7 : L'APERCU DE LA FICHE NE SUIT PAS LA FRAPPE ----------
  //
  // Verifie, mais garde par `assets-recherche-inerte` et non par le levier de
  // ce lot - l'en-tete de ce fichier dit pourquoi.
  const apercuPendant = await nomsApercu(s.page);
  check(
    JSON.stringify(apercuPendant) === JSON.stringify(apercuAvant),
    "T7: l'apercu de la fiche est inchange pendant que le tiroir filtre - une seule liste bouge",
  );
  await s.page.fill("[data-testid='tiroir-recherche']", "");
  await settle(s.page, { extraMs: 300 });

  // ---------- T8 : LES COMPTEURS SONT REELS ----------
  const pied = await s.page.evaluate(
    () => document.querySelector("[data-testid='tiroir-familles']")?.innerText ?? "",
  );
  const lu = {};
  for (const m of pied.matchAll(/(\d+)\s+(images|documents|code|autres)/gi)) {
    lu[m[2].toLowerCase()] = Number(m[1]);
  }
  const somme = Object.values(lu).reduce((a, b) => a + b, 0);
  check(
    lu.images === FAMILLES_ATTENDUES.images &&
      lu.documents === FAMILLES_ATTENDUES.documents &&
      lu.code === FAMILLES_ATTENDUES.code,
    `T8: le pied compte CHAQUE document par sa nature (attendu ${JSON.stringify(FAMILLES_ATTENDUES)}, lu ${JSON.stringify(lu)})`,
  );
  check(
    somme === TOTAL,
    `T8bis: la somme des familles vaut le dossier entier (${somme} / ${TOTAL}) - aucun document hors compte`,
  );

  // ---------- T9 : LE RESUME PORTE LE DOSSIER ----------
  const resume = await s.page.evaluate(
    () => document.querySelector("[data-testid='tiroir-resume']")?.textContent?.trim() ?? "",
  );
  check(
    new RegExp(`^${TOTAL}\\s·`).test(resume) && /\d+(,\d+)?\s?(o|Ko|Mo|Go)\b/.test(resume),
    `T9: le resume donne le compte et un poids derives de la liste (lu « ${resume} »)`,
  );

  const tiroir = await s.page.$('[data-surface="tiroir-fichiers"]');
  if (tiroir) await tiroir.screenshot({ path: path.join(CAPTURES, "tiroir-fichiers.png") });

  // ---------- T10 : ECHAP FERME, CTRL+K ROUVRE ----------
  await s.page.keyboard.press("Escape");
  await settle(s.page, { extraMs: 300 });
  const ferme = await s.page.evaluate(
    () => document.querySelector('[data-surface="tiroir-fichiers"]') === null,
  );
  check(ferme, "T10: Echap ferme le tiroir");

  await s.page.keyboard.press("Control+k");
  const rouvert = await s.page
    .waitForFunction(() => document.querySelector('[data-surface="tiroir-fichiers"]') !== null, {
      timeout: 5_000,
    })
    .then(() => true)
    .catch(() => false);
  check(rouvert, "T10bis: Ctrl+K rouvre le tiroir - l'accelerateur existe a cote de la porte");

  check(s.consoleErrors.length === 0, `T11: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
}

done();
