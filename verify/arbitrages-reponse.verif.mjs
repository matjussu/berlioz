// REPONDRE, ET QUE LA REPONSE DEVIENNE UNE DECISION DE PROJET - lot 3.
//
// LE COMPTE DOIT TENIR APRES UNE REPONSE, et c'est le point du vecteur. Un
// arbitrage repondu doit faire DEUX mouvements : quitter les « en attente » ET
// apparaitre dans les decisions du projet. Exiger seulement le premier laisserait
// passer un objet qui disparait des deux cotes - ce qui ressemble a un succes,
// puisque l'ecran des questions se vide.
//
// LA FALSIFICATION PORTE SUR LA CONSIGNATION, pas sur l'affichage de la reponse.
// `arbitrage-repond-sans-consigner` enregistre la reponse et n'attache jamais le
// projet : la question quitte la file, la trace se perd, et rien ne rougit sans
// ce vecteur. C'est le defaut le plus couteux du lot parce qu'il RESSEMBLE A UN
// SUCCES.
//
// TROIS BRAS :
//   A. le moteur, a sec - les deux mouvements, la trace du rattachement, le
//      refus de la double reponse.
//   B. le telephone - le vrai geste, sur le vrai serveur, avec un jeton
//      d'ACTION et le temoin du jeton de LECTURE qui doit etre refuse.
//   C. le bureau - meme geste, meme moteur.
//
// CE QUE CE VECTEUR NE COUVRE PAS, et il faut le lire avec : le cycle de vie
// (`a revalider`, `sans objet`) et le seuil sont le lot 4.
//
// ZERO QUOTA : aucune session SDK.
//
// Usage : node verify/arbitrages-reponse.verif.mjs
//   ROSTER_SABOTAGE=arbitrage-repond-sans-consigner node verify/arbitrages-reponse.verif.mjs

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
import { announceSabotage } from "../sidecar/src/sabotage.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

const { MagasinArbitrages, STATUTS } = await import(
  path.join(RACINE, "sidecar/src/decisions/magasin.mjs")
);
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ensureProject } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

// ===========================================================================
// BRAS A - LE MOTEUR, A SEC
// ===========================================================================
console.log("\n--- A. les deux mouvements ---");

const WS_A = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-reponse-a-"));
ensureProject(WS_A, "berlioz", { name: "Berlioz" });
const magasinA = new MagasinArbitrages({ dir: path.join(WS_A, "services", "decisions") });

const rattache = magasinA.poser({
  agent: "claudette",
  question: "On garde le magasin hors du dossier de projet ?",
  recommandation: "Oui.",
  projet: "berlioz",
});
const orphelin = magasinA.poser({
  agent: "agent-du-telephone",
  question: "Faut-il un arbre de production separe ?",
  recommandation: "Oui, mais c'est un arbitrage.",
});

const avant = {
  attente: magasinA.liste({ statut: STATUTS.EN_ATTENTE }).length,
  decisions: buildDigest(WS_A, "berlioz", { withGit: false }).decisions.length,
};
check(
  avant.attente === 2 && avant.decisions === 0,
  `A0: etat de depart mesure - ${avant.attente} en attente, ${avant.decisions} decision(s)`
);

magasinA.repondre({ id: rattache.id, reponse: "Oui, magasin propre.", par: "ui" });

const apres = {
  attente: magasinA.liste({ statut: STATUTS.EN_ATTENTE }).length,
  decisions: buildDigest(WS_A, "berlioz", { withGit: false }).decisions.length,
};
check(
  apres.attente === avant.attente - 1,
  `A1: PREMIER MOUVEMENT - l'arbitrage quitte les « en attente » (${avant.attente} -> ${apres.attente})`
);
check(
  apres.decisions === avant.decisions + 1,
  `A2: SECOND MOUVEMENT - il apparait dans les decisions du projet (${avant.decisions} -> ${apres.decisions})`
);

const consignee = buildDigest(WS_A, "berlioz", { withGit: false }).decisions[0];
check(
  consignee?.title === rattache.question &&
    /Oui, magasin propre/.test(consignee?.rationale ?? "") &&
    /Recommandation de claudette/.test(consignee?.rationale ?? ""),
  "A3: la decision porte la question, la reponse ET la recommandation qui l'a produite"
);

// L'ORPHELIN RESTE ORPHELIN. Le consigner sous le seul projet existant serait
// recreer a la consignation la dependance supprimee a l'emission.
magasinA.repondre({ id: orphelin.id, reponse: "Oui, c'est un arbitrage.", par: "ui" });
const apresOrphelin = buildDigest(WS_A, "berlioz", { withGit: false }).decisions;
check(
  apresOrphelin.length === 1,
  `A4: un arbitrage repondu SANS projet n'entre dans aucune vue projet (${apresOrphelin.length} decision, pas 2)`
);
check(
  magasinA.lire(orphelin.id)?.statut === STATUTS.REPONDU &&
    magasinA.lire(orphelin.id)?.projet === null,
  "A5: il est bien repondu et toujours sans projet - il n'a pas ete range de force"
);

// LE RATTACHEMENT TARDIF, avec sa trace.
const tardif = magasinA.poser({
  agent: "agent-du-telephone",
  question: "Question posee avant de savoir sur quoi on travaille.",
  recommandation: "A rattacher en repondant.",
});
magasinA.rattacher({ id: tardif.id, projet: "berlioz", par: "ui" });
magasinA.repondre({ id: tardif.id, reponse: "Oui.", par: "ui" });
const t = magasinA.lire(tardif.id);
check(
  t?.projet === "berlioz" &&
    t?.rattachements?.[0]?.par === "ui" &&
    t?.rattachements?.[0]?.avant?.projet === null,
  "A6: le projet attache AU MOMENT DE LA REPONSE laisse sa trace (qui, quand, avant/apres)"
);
check(
  buildDigest(WS_A, "berlioz", { withGit: false }).decisions.length === 2,
  "A7: et il rejoint alors les decisions du projet"
);

// LE GESTE SAIT ECHOUER.
let refus = null;
try {
  magasinA.repondre({ id: rattache.id, reponse: "Non, finalement.", par: "ui" });
} catch (e) {
  refus = e;
}
check(
  refus !== null && /deja/.test(refus.message),
  "A8: repondre DEUX FOIS est refuse et le dit - pas d'ecrasement silencieux"
);

fs.rmSync(WS_A, { recursive: true, force: true });

// ===========================================================================
// BRAS B - LE TELEPHONE
// ===========================================================================
console.log("\n--- B. le telephone ---");

const WS_B = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-reponse-b-"));
ensureProject(WS_B, "berlioz", { name: "Berlioz" });
const magasinB = new MagasinArbitrages({ dir: path.join(WS_B, "services", "decisions") });
const poseB = magasinB.poser({
  agent: "agent-du-telephone",
  question: "Repondre depuis le telephone marche-t-il ?",
  recommandation: "Il faut le mesurer.",
});

// LA REGLE DU PRODUIT, pas une copie. Mon premier jet redefinissait ici la
// logique de reponse « comme le fait le bureau » : ce bras n'aurait alors
// mesure que ma copie, et le levier de sabotage - qui vit dans la vraie regle -
// n'aurait rien pu casser. C'est le motif de la doublure qui porte la garantie.
const { repondreArbitrage } = await import(
  path.join(RACINE, "sidecar/src/decisions/repondre.mjs")
);
const repondreB = (params, ctx) => repondreArbitrage(magasinB, params, ctx);

const portB = await freePort(4621);
const srvB = creerServeurMobile({
  workspaceDir: WS_B,
  listerProjets: () => [{ slug: "berlioz", name: "Berlioz" }],
  // BRANCHE COMME EN PRODUCTION. Sans lui, `/api/attente` leve « digest is not
  // a function » des qu'un projet existe, rend 500, et l'ecran annonce
  // correctement « les arbitrages n'ont pas pu etre lus » - le vecteur
  // mesurerait alors le trou de son propre decor en croyant juger le produit.
  digest: (slug) => buildDigest(WS_B, slug, { withGit: false }),
  listerArbitrages: () => magasinB.liste(),
  repondreArbitrage: repondreB,
  etatAgents: () => [],
  sentinelleUrl: null,
});
await new Promise((r) => srvB.listen(portB, "127.0.0.1", r));
const BASE_B = `http://127.0.0.1:${portB}`;

let sb = null;
try {
  // TEMOIN DU NIVEAU : un appareil en LECTURE ne doit pas pouvoir repondre.
  // Sans lui, « le geste marche » ne dirait rien de qui a le droit de le faire.
  const { code: codeLecture } = ouvrirAppairage(WS_B);
  const lecture = appairer(WS_B, { code: codeLecture, appareil: { nom: "telephone lecture" } });
  const refuse = await fetch(`${BASE_B}/api/arbitrage/repondre`, {
    method: "POST",
    // MEME EN-TETE QUE LA COQUILLE : `x-roster-appareil`. Le premier jet
    // envoyait `x-roster-jeton`, un nom que j'avais suppose - la garde a rendu
    // 401 « jeton absent » au lieu de 403 « pas le droit », et le vecteur
    // mesurait alors son propre en-tete, pas le niveau de l'appareil.
    headers: { "content-type": "application/json", "x-roster-appareil": lecture.jeton },
    body: JSON.stringify({ id: poseB.id, reponse: "depuis la lecture" }),
  });
  check(
    refuse.status === 403,
    `B0: TEMOIN - un appareil en LECTURE SEULE est refuse (${refuse.status}, pas 200)`
  );
  check(
    magasinB.lire(poseB.id)?.statut === STATUTS.EN_ATTENTE,
    "B1: et rien n'a bouge dans le magasin - le refus n'est pas qu'un code de retour"
  );

  // LE VRAI GESTE, avec le droit d'AGIR - accorde par le verbe du produit, sur
  // l'appareil deja appaire. C'est la seconde asymetrie du modele : appairer
  // donne la lecture, agir se donne a part.
  const { accorderAgir, etatAppairage } = await import(
    path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
  );
  // L'identifiant vient de l'ETAT du produit, pas d'un champ suppose de la
  // reponse d'appairage : celle-ci ne rend que le jeton, et supposer un `id`
  // aurait fait passer `undefined` a un verbe qui aurait repondu « appareil
  // inconnu » - un decor qui invente sa donnee d'entree.
  const appareils = etatAppairage(WS_B).appareils ?? [];
  const octroi = accorderAgir(WS_B, appareils[appareils.length - 1]?.id, { permanent: true });
  check(octroi.ok === true, `B1bis: le droit d'agir est accorde a l'appareil (${octroi.raison ?? "ok"})`);

  sb = await launchPage({ device: "mobile", initStorage: { roster_jeton: lecture.jeton } });
  const erreursB = [];
  sb.page.on("console", (m) => m.type() === "error" && erreursB.push(m.text()));
  sb.page.on("pageerror", (e) => erreursB.push(String(e)));
  await sb.page.goto(BASE_B, { waitUntil: "networkidle" });
  await sb.page.waitForFunction(
    () => document.querySelector('[data-section="arbitrages"] [data-arbitrage]') !== null,
    { timeout: 15_000 }
  );

  const peutRepondre = await sb.page.evaluate(
    () => document.querySelector("[data-repondre]") !== null
  );
  if (!peutRepondre) {
    check(
      await sb.page.evaluate(() => /peut lire, pas répondre/i.test(document.body.innerText)),
      "B2: sans droit d'agir, l'ecran DIT que cet appareil ne peut pas repondre"
    );
  } else {
    await sb.page.fill("[data-champ-reponse]", "Oui, ca marche.");
    // LE PROJET S'ATTACHE DEPUIS LE TELEPHONE AUSSI. Sans ce geste, le bras du
    // telephone ne prouvait que le premier mouvement, et le levier de
    // consignation ne pouvait pas le faire rougir - la surface qui compte le
    // plus aurait ete la moins gardee.
    await sb.page.selectOption("[data-champ-projet]", "berlioz");
    await sb.page.click("[data-repondre]");
    await sb.page.click("[data-repondre]"); // armement en deux temps
    await sb.page.waitForFunction(
      () => document.querySelector('[data-section="arbitrages"] [data-arbitrage]') === null,
      { timeout: 15_000 }
    );
    check(
      magasinB.lire(poseB.id)?.statut === STATUTS.REPONDU,
      "B2: LE VRAI GESTE - la reponse donnee au telephone atteint le magasin"
    );
    // L'ORIGINE PORTE L'APPAREIL, pas seulement le mot « mobile » : elle vaut
    // `mobile:<identifiant>`. Mon premier jet exigeait l'egalite avec
    // « mobile » et rougissait sur une valeur PLUS precise que ce que
    // j'attendais. La propriete qui compte est qu'elle vienne du transport et
    // qu'elle dise de quel appareil - pas qu'elle tienne en un mot.
    check(
      /^mobile:/.test(magasinB.lire(poseB.id)?.reponse?.par ?? ""),
      `B3: son auteur est impose par le TRANSPORT et nomme l'appareil (${magasinB.lire(poseB.id)?.reponse?.par})`
    );
    const digestB = buildDigest(WS_B, "berlioz", { withGit: false });
    check(
      digestB.decisions.some((d) => d.id === poseB.id),
      `B3bis: SECOND MOUVEMENT depuis le telephone - il rejoint les decisions du projet (${digestB.decisions.length})`
    );
  }
  check(erreursB.length === 0, `B4: 0 erreur console (${erreursB.length})`);
  await sb.page.screenshot({ path: `${OUT}/arbitrages-reponse-telephone.png`, fullPage: true });
} finally {
  if (sb) await sb.close().catch(() => {});
  await new Promise((r) => srvB.close(r));
}
fs.rmSync(WS_B, { recursive: true, force: true });

// ===========================================================================
// BRAS C - LE BUREAU, PAR LE VRAI MOTEUR
// ===========================================================================
console.log("\n--- C. le bureau ---");

const WS_C = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-reponse-c-"));
ensureProject(WS_C, "berlioz", { name: "Berlioz" });
const magasinC = new MagasinArbitrages({ dir: path.join(WS_C, "services", "decisions") });
const poseC = magasinC.poser({
  agent: "agent-du-telephone",
  question: "Le bureau sait-il repondre ?",
  recommandation: "Il faut le mesurer aussi.",
});

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  cwd: RACINE,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS_C,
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

/** Appel du moteur par le pont, pour ce que le decor ne peut pas ecrire. */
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

// UN AGENT DOIT EXISTER, sinon l'onglet accueil n'est pas monte du tout
// (RosterWindow le gate sur `state.order.length > 0`) et le vecteur attendrait
// une surface qui n'existe pas - il expirerait au lieu de rougir, et un verdict
// incomplet ne nomme aucun defaut.
await rpc("agent.create", { slug: "intendant", name: "Intendant" });

const srvVite = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
let sc = null;
try {
  sc = await launchPage({ device: "desktop", reducedMotion: "reduce" });
  const erreursC = [];
  sc.page.on("console", (m) => m.type() === "error" && erreursC.push(m.text()));
  sc.page.on("pageerror", (e) => erreursC.push(String(e)));
  await sc.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    sc.page,
    srvVite.baseUrl,
    () => document.querySelector('[data-surface="arbitrages"] [data-arbitrage]') !== null
  );
  await settle(sc.page, { extraMs: 500 });

  // LE PROJET S'ATTACHE AU MOMENT DE LA REPONSE, depuis l'ecran.
  await sc.page.fill("[data-champ-reponse]", "Oui, il sait.");
  await sc.page.selectOption("[data-champ-projet]", "berlioz");
  await sc.page.click("[data-repondre]");
  await sc.page.waitForFunction(
    () => document.querySelector('[data-surface="arbitrages"] [data-arbitrage]') === null,
    { timeout: 15_000 }
  );

  const relu = magasinC.lire(poseC.id);
  check(
    relu?.statut === STATUTS.REPONDU && relu?.reponse?.texte === "Oui, il sait.",
    `C1: LE VRAI GESTE - la reponse donnee au bureau atteint le magasin (${relu?.statut})`
  );
  check(
    relu?.projet === "berlioz" && relu?.rattachements?.[0]?.avant?.projet === null,
    "C2: le projet choisi en repondant est attache, avec sa trace"
  );
  const digestC = buildDigest(WS_C, "berlioz", { withGit: false });
  check(
    digestC.decisions.some((d) => d.id === poseC.id),
    `C3: SECOND MOUVEMENT - il apparait dans les decisions du projet (${digestC.decisions.length})`
  );
  check(erreursC.length === 0, `C4: 0 erreur console (${erreursC.length})`);
  await sc.page.screenshot({ path: `${OUT}/arbitrages-reponse-bureau.png` });
} finally {
  if (sc) await sc.close().catch(() => {});
  srvVite.stop();
  pont.kill("SIGTERM");
}
fs.rmSync(WS_C, { recursive: true, force: true });

done();
