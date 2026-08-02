// L'ACCUEIL N'A PAS LE DROIT D'AVOIR DE TROUS - vecteur du lot 2 (chantier 4.0).
//
// CE QU'IL JUGE. Un arbitrage pose par un agent qui n'a NI PROJET, NI ORDRE, et
// que l'espace de travail ne connait pas, doit etre VISIBLE - sur le bureau ET
// sur le telephone. C'est le cas que Matteo cree lui-meme en allumant un agent
// a distance, et c'est la seule promesse litterale du chantier : rien ne se
// perd. Un arbitrage bien range ne prouverait rien, il montrerait que le
// mecanisme SERT et non qu'il TIENT.
//
// LES DEUX SURFACES DANS LE MEME RUN, et ce n'est pas du zele. Le telephone est
// la seule surface de Matteo pendant son absence : une garantie tenue sur le
// bureau seul laisserait le trou exactement la ou il coute. Les deux ecrans
// lisent le meme contrat physique (`src/lib/arbitrage.mjs`), donc ce vecteur
// mesure aussi qu'ils n'en tirent pas deux lectures differentes.
//
// LE COMPTE QUI NE PEUT PAS MENTIR. Le nombre affiche est compare au nombre que
// le DECOR a pose - un litteral, pas le resultat du predicat qu'on juge. Se
// comparer au predicat prouverait seulement que le produit est d'accord avec
// lui-meme.
//
// LE TEMOIN OBLIGATOIRE. Sous `arbitrage-accueil-muet`, l'ecran laisse tomber a
// l'affichage ce qui n'a pas de projet : le compte doit DIVERGER. Sans ce
// levier, un vert dirait « rien ne se perd » aussi bien que « je ne compte
// rien ». Le meme levier casse les deux surfaces - un defaut, deux visages.
//
// CONTROLE POSITIF DANS CHAQUE PHASE : un arbitrage RATTACHE, qui doit rester
// visible y compris sous le levier. Sans lui, « l'orphelin a disparu » et
// « l'ecran ne rend rien » rendraient le meme rouge.
//
// ZERO QUOTA : aucune session SDK. Le decor ecrit par le magasin du produit.
//
// Usage : node verify/arbitrages-accueil.verif.mjs
//   (le bureau tue le pont 8790 : relever Berlioz ensuite, cf berlioz-debout)

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { garnir, ATTENDU } from "./decor-arbitrages.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const { MagasinArbitrages } = await import(
  path.join(RACINE, "sidecar/src/decisions/magasin.mjs")
);
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

// EPOQUE EPINGLEE : les lignes portent un « il y a N », donc sans horloge fixe
// la capture vieillirait toute seule et la baseline rougirait sur le calendrier
// plutot que sur l'ecran.
const EPOQUE = Date.parse("2026-08-02T09:00:00.000Z");
const EPINGLE = { "roster:horloge-epinglee": String(EPOQUE) };

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-arbitrages-"));
const magasin = garnir(WS, MagasinArbitrages, () => EPOQUE);

// ---------------------------------------------------------------------------
// CONTROLE D'INSTRUMENT : le decor produit-il ce qu'on croit ?
//
// Sans lui, un magasin vide rendrait toutes les assertions de visibilite
// vertes a vide - « l'ecran ne cache rien » est trivialement vrai quand il n'y
// a rien a cacher.
// ---------------------------------------------------------------------------
const pose = magasin.liste();
check(
  pose.length === ATTENDU.enAttente + 1,
  `D0: le decor pose ${ATTENDU.enAttente + 1} arbitrages dont un deja repondu (recu ${pose.length})`
);
const dur = pose.find((a) => a.agent === ATTENDU.agentInconnu);
check(
  !!dur && dur.projet === null && dur.ordre === null,
  `D1: le CAS DUR est bien sans projet et sans ordre (projet=${dur?.projet}, ordre=${dur?.ordre})`
);

let echecPhase = null;

// ===========================================================================
// PHASE 1 - LE TELEPHONE
//
// En premier a dessein : c'est la surface qui compte le plus quand Matteo n'est
// pas au poste, et c'est celle qui a ete servie en dernier lors des deux
// chantiers precedents.
// ===========================================================================
console.log("\n--- 1. le telephone ---");

const port = await freePort(4613);
let srv = null;
let sm = null;
try {
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [],
    // Branche comme en production (supervisor.mjs) : sans lui la route rend
    // `arbitrages_mesures: false` et le vecteur mesurerait l'absence de son
    // propre cablage au lieu de l'ecran.
    listerArbitrages: () => magasin.liste(),
    etatAgents: () => [],
    sentinelleUrl: null,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  const { code } = ouvrirAppairage(WS);
  const appaire = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  check(appaire.ok === true, "M0: l'appairage reel aboutit");

  // ---- rendu NORMAL ----
  sm = await launchPage({
    device: "mobile",
    initStorage: { roster_jeton: appaire.jeton, ...EPINGLE },
  });
  const erreursM = [];
  sm.page.on("console", (m) => m.type() === "error" && erreursM.push(m.text()));
  sm.page.on("pageerror", (e) => erreursM.push(String(e)));

  await sm.page.goto(BASE, { waitUntil: "networkidle" });
  await sm.page.waitForFunction(
    () => document.querySelector('[data-section="arbitrages"]') !== null,
    { timeout: 15_000 }
  );
  await settle(sm.page, { extraMs: 300 });

  const texteM = await sm.page.evaluate(
    () => document.querySelector('[data-section="arbitrages"]')?.innerText ?? ""
  );
  const lignesM = await sm.page.evaluate(
    () => document.querySelectorAll('[data-section="arbitrages"] [data-arbitrage]').length
  );

  check(
    texteM.includes(ATTENDU.visibles[0]),
    "M1: LE CAS DUR - un arbitrage sans projet, sans ordre, d'un agent inconnu est VISIBLE sur le telephone"
  );
  check(
    texteM.includes(ATTENDU.sansProjet),
    `M2: son absence de projet est DITE (« ${ATTENDU.sansProjet} »), ni devinee ni masquee`
  );
  check(
    texteM.includes(ATTENDU.visibles[1]),
    "M3: TEMOIN POSITIF - l'arbitrage rattache est visible lui aussi"
  );
  check(
    !texteM.includes(ATTENDU.absent),
    "M4: un arbitrage DEJA REPONDU n'est pas dans la liste de ce qui attend"
  );
  check(
    lignesM === ATTENDU.enAttente,
    `M5: LE COMPTE NE MENT PAS - ${ATTENDU.enAttente} poses en attente, ${lignesM} rendus`
  );
  check(erreursM.length === 0, `M6: 0 erreur console (${erreursM.length})`);

  await sm.page.screenshot({ path: `${OUT}/arbitrages-telephone.png`, fullPage: true });
  await sm.close();
  sm = null;

  // ---- LE TEMOIN : on casse l'affichage, le compte doit diverger ----
  sm = await launchPage({
    device: "mobile",
    initStorage: {
      roster_jeton: appaire.jeton,
      ...EPINGLE,
      "roster:ui-sabotage": "arbitrage-accueil-muet",
    },
  });
  await sm.page.goto(BASE, { waitUntil: "networkidle" });
  await sm.page.waitForFunction(
    () => document.querySelector('[data-section="arbitrages"]') !== null,
    { timeout: 15_000 }
  );
  await settle(sm.page, { extraMs: 300 });
  const lignesCasse = await sm.page.evaluate(
    () => document.querySelectorAll('[data-section="arbitrages"] [data-arbitrage]').length
  );
  const texteCasse = await sm.page.evaluate(
    () => document.querySelector('[data-section="arbitrages"]')?.innerText ?? ""
  );
  check(
    lignesCasse !== ATTENDU.enAttente,
    `M7: TEMOIN - l'affichage casse, le compte DIVERGE (${lignesCasse} au lieu de ${ATTENDU.enAttente})`
  );
  check(
    texteCasse.includes(ATTENDU.visibles[1]) && !texteCasse.includes(ATTENDU.visibles[0]),
    "M8: TEMOIN - c'est bien l'orphelin qui disparait, le rattache reste : l'ecran filtre, il n'est pas mort"
  );
  await sm.close();
  sm = null;
} catch (e) {
  echecPhase = e;
  check(false, `PHASE TELEPHONE interrompue : ${e?.message ?? e}`);
} finally {
  if (sm) await sm.close().catch(() => {});
  if (srv) await new Promise((r) => srv.close(r));
}

// ===========================================================================
// PHASE 2 - LE BUREAU
// ===========================================================================
console.log("\n--- 2. le bureau ---");

const tuerPont = () => {
  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* port libre */
  }
};

tuerPont();
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  cwd: RACINE,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ROSTER_CHILD_PATH: path.join(RACINE, "sidecar/test/berlioz-child.mjs"),
  },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 15_000);
  pont.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

async function rpc(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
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
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

// Un agent doit exister, sinon l'accueil n'est pas monte du tout (l'onglet est
// gate sur `state.order.length > 0`) et le vecteur mesurerait une absence
// d'ecran au lieu d'un ecran sans arbitrages.
await rpc("agent.create", { slug: "intendant", name: "Intendant", allowed_tools: ["Read"] });

// LE COMPTE DU MOTEUR, par le vrai verbe. Il vient d'une autre source que le
// litteral du decor et que le DOM : trois sources, et c'est ce qui rend
// l'accord informatif.
const compteMoteur = await rpc("arbitrage.compte");
check(
  compteMoteur?.poses === ATTENDU.enAttente + 1 && compteMoteur?.coherent === true,
  `B0: le moteur compte ${compteMoteur?.poses} poses et se declare coherent (${compteMoteur?.coherent})`
);

const srvVite = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
let sb = null;
try {
  sb = await launchPage({ device: "desktop", reducedMotion: "reduce", initStorage: EPINGLE });
  const erreursB = [];
  sb.page.on("console", (m) => m.type() === "error" && erreursB.push(m.text()));
  sb.page.on("pageerror", (e) => erreursB.push(String(e)));

  await sb.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    sb.page,
    srvVite.baseUrl,
    () => document.querySelector('[data-surface="arbitrages"]') !== null
  );
  await settle(sb.page, { extraMs: 700 });

  const texteB = await sb.page.evaluate(
    () => document.querySelector('[data-surface="arbitrages"]')?.innerText ?? ""
  );
  const lignesB = await sb.page.evaluate(
    () => document.querySelectorAll('[data-surface="arbitrages"] [data-arbitrage]').length
  );
  const genreB = await sb.page.evaluate(
    () => document.querySelector('[data-surface="arbitrages"]')?.dataset.genre ?? ""
  );

  check(
    texteB.includes(ATTENDU.visibles[0]),
    "B1: LE CAS DUR est VISIBLE sur le bureau aussi"
  );
  // COMPARAISON INSENSIBLE A LA CASSE, et le motif est mesure plutot que
  // suppose : la ligne de meta du bureau porte `text-transform: uppercase`
  // (index.css, classe `rk-libelle`), donc `innerText` rend « SANS PROJET ».
  // Ce n'est pas une divergence de contenu - les deux surfaces appellent la
  // MEME fonction du contrat physique partage - c'est une regle de style. Une
  // assertion sensible a la casse mesurerait la feuille de style au lieu de la
  // propriete, et se relacherait tout entiere le jour ou on la ferait passer
  // en la reecrivant.
  check(
    texteB.toLowerCase().includes(ATTENDU.sansProjet.toLowerCase()),
    `B2: son absence de projet est DITE, avec les memes mots que sur le telephone (« ${ATTENDU.sansProjet} », a la casse d'affichage pres)`
  );
  check(
    texteB.includes(ATTENDU.visibles[1]),
    "B3: TEMOIN POSITIF - l'arbitrage rattache est visible"
  );
  check(!texteB.includes(ATTENDU.absent), "B4: un arbitrage deja repondu n'y est pas");
  check(
    lignesB === ATTENDU.enAttente,
    `B5: LE COMPTE NE MENT PAS - ${ATTENDU.enAttente} poses, ${lignesB} rendus`
  );
  check(genreB === "plein", `B6: le bloc dit ce qu'il est (genre=${genreB})`);
  check(erreursB.length === 0, `B7: 0 erreur console (${erreursB.length})`);

  await sb.page.screenshot({ path: `${OUT}/arbitrages-bureau.png` });
  await sb.close();
  sb = null;

  // ---- LE TEMOIN, cote bureau ----
  sb = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    initStorage: { ...EPINGLE, "roster:ui-sabotage": "arbitrage-accueil-muet" },
  });
  await sb.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    sb.page,
    srvVite.baseUrl,
    () => document.querySelector('[data-surface="arbitrages"]') !== null
  );
  await settle(sb.page, { extraMs: 700 });
  const lignesCasseB = await sb.page.evaluate(
    () => document.querySelectorAll('[data-surface="arbitrages"] [data-arbitrage]').length
  );
  const texteCasseB = await sb.page.evaluate(
    () => document.querySelector('[data-surface="arbitrages"]')?.innerText ?? ""
  );
  check(
    lignesCasseB !== ATTENDU.enAttente,
    `B8: TEMOIN - l'affichage casse, le compte DIVERGE (${lignesCasseB} au lieu de ${ATTENDU.enAttente})`
  );
  check(
    texteCasseB.includes(ATTENDU.visibles[1]) && !texteCasseB.includes(ATTENDU.visibles[0]),
    "B9: TEMOIN - c'est l'orphelin qui disparait, le rattache reste"
  );
} catch (e) {
  echecPhase = e;
  check(false, `PHASE BUREAU interrompue : ${e?.message ?? e}`);
} finally {
  if (sb) await sb.close().catch(() => {});
  srvVite.stop();
  pont.kill("SIGTERM");
}

// ===========================================================================
// PHASE 3 - LE VIDE DIT LEQUEL IL EST
//
// Les deux phases precedentes ne chargent que l'ecran PLEIN. Or la moitie de la
// promesse tient dans le vide : « aucun arbitrage n'attend » est un fait
// mesure, « je n'ai pas su lire le magasin » est un aveu, et les rendre pareil
// est exactement le defaut qui a coute la matinee du 31/07. Un vecteur qui ne
// charge jamais cette surface la laisse sans temoin.
//
// SUR LE TELEPHONE, parce que les deux etats y sont atteignables sans truquer :
// un magasin vide pour l'un, un serveur sans source branchee pour l'autre - qui
// est la situation reelle d'un poste ou le cablage manque.
// ===========================================================================
console.log("\n--- 3. le vide, et lequel il est ---");

const WS_VIDE = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-arb-vide-"));
const magasinVide = new MagasinArbitrages({ dir: path.join(WS_VIDE, "services", "decisions") });

for (const cas of [
  {
    nom: "MESURE ET VIDE",
    cle: "V",
    brancher: () => magasinVide.liste(),
    genre: "vide",
    attendu: /aucun arbitrage en attente/i,
    interdit: /pas pu être lus/i,
  },
  {
    nom: "NON MESURE",
    cle: "N",
    brancher: null,
    genre: "non-mesure",
    attendu: /pas pu être lus/i,
    interdit: /aucun arbitrage en attente/i,
  },
]) {
  const p = await freePort(4615);
  const serveur = creerServeurMobile({
    workspaceDir: WS_VIDE,
    listerProjets: () => [],
    ...(cas.brancher ? { listerArbitrages: cas.brancher } : {}),
    etatAgents: () => [],
    sentinelleUrl: null,
  });
  await new Promise((r) => serveur.listen(p, "127.0.0.1", r));
  const { code } = ouvrirAppairage(WS_VIDE);
  const jeton = appairer(WS_VIDE, { code, appareil: { nom: "telephone vide" } }).jeton;
  const sv = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
  try {
    await sv.page.goto(`http://127.0.0.1:${p}`, { waitUntil: "networkidle" });
    await sv.page.waitForFunction(
      () => document.querySelector('[data-section="arbitrages"]') !== null,
      { timeout: 15_000 }
    );
    const t = await sv.page.evaluate(
      () => document.querySelector('[data-section="arbitrages"]')?.innerText ?? ""
    );
    const genre = await sv.page.evaluate(
      () => document.querySelector('[data-section="arbitrages"] [data-genre]')?.dataset.genre ?? ""
    );
    check(
      genre === cas.genre,
      `${cas.cle}1: ${cas.nom} - la section se declare « ${cas.genre} » (recu « ${genre} »)`
    );
    check(
      cas.attendu.test(t) && !cas.interdit.test(t),
      `${cas.cle}2: ${cas.nom} - elle le DIT, et ne dit pas l'autre chose`
    );
  } finally {
    await sv.close().catch(() => {});
    await new Promise((r) => serveur.close(r));
  }
}
fs.rmSync(WS_VIDE, { recursive: true, force: true });

fs.rmSync(WS, { recursive: true, force: true });
if (echecPhase) console.log(`\n(derniere exception : ${echecPhase?.message ?? echecPhase})`);
done();
