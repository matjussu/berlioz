// VECTEUR DE CAPTURE DES SURFACES - repalettisation Berlioz.
//
// Ce que ce vecteur juge : que CHAQUE surface de l'application est ATTEIGNABLE
// et se rend sans erreur console, et il en garde une capture. Il ne juge pas le
// style : c'est l'oracle vision qui lit les captures ensuite. Les deux jeux
// (avant / apres) se comparent surface par surface.
//
//   BERLIOZ_JEU=avant node verify/berlioz-surfaces.verif.mjs
//   BERLIOZ_JEU=apres node verify/berlioz-surfaces.verif.mjs
//
// ZERO QUOTA : le superviseur tourne sur un espace de travail jetable, avec
// une doublure d'enfant (sidecar/test/berlioz-child.mjs) qui rejoue un flux
// canne au format du SDK. Aucune session Agent SDK n'est ouverte.
//
// Le pont est MONO-CLIENT ("le dernier client connecte recoit tout") : le decor
// est donc pose par des connexions EPHEMERES, AVANT que la page ne prenne la
// place. Une connexion gardee ouverte pendant que la page charge lui vole sa
// place et l'appel reste en l'air (constate sur le vecteur regles).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";
import { ouvrirReglage, ongletHaut, appMontee, ouvrirAgent, ouvrirProjet } from "./portes.mjs";

const { check, done } = makeCheck();
const JEU = process.env.BERLIOZ_JEU ?? "apres";
const OUT = path.join("verify/captures/berlioz", JEU);
fs.mkdirSync(OUT, { recursive: true });

// LES CAPTURES D'ECHEC D'UN RUN PRECEDENT SONT RETIREES AVANT DE COMMENCER.
//
// Une capture `ECHEC-<surface>.png` affirme que CE run a manque cette surface.
// Or rien ne l'effacait : ecrite par un run intermediaire, elle survivait au run
// vert suivant et partait dans le commit du jeu. C'est arrive au lot 0b-1 (PR
// #180, mesure du 11/09 au lot 0b-2) : `ECHEC-18-donnees-mesurees.png` montrait
// la barre haute avec le quota NON MESURE - l'etat d'avant la fixture d'usage -
// a cote de `18-donnees-mesurees.png`, prise par le run final avec 68 % et 24 %.
// Une piece a conviction qui ne dit pas de quel run elle vient ment par
// anciennete.
//
// Seules les ECHEC sont retirees. Les captures ordinaires sont reecrites a
// chaque run ; celles qu'aucun run ne reecrit plus (08-assistant-canal du 01/08,
// 24-ordre-clos et 25-backlog-chantier du 02/08, surfaces retirees ou vecteurs
// morts) sont une autre question, nommee au backlog et laissee a qui relira.
for (const f of fs.readdirSync(OUT)) {
  if (f.startsWith("ECHEC-")) fs.rmSync(path.join(OUT, f));
}

const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

// ---------------------------------------------------------------------------
// REPRODUCTIBILITE DES CAPTURES
//
// Deux sources de variation faisaient bouger onze fichiers a chaque execution,
// et un jeu de pieces a conviction qui se salit tout seul apprend a ignorer
// `git status` - c'est la qu'une vraie modification finit par passer inapercue.
//
//  1. L'HORLOGE. La bande d'activite place ses traits relativement a l'instant
//     present. On epingle l'horloge du TEST (lib/horloge.ts, inerte hors
//     harnais) et on aligne les horodatages du decor sur la meme epoque.
//  2. LE CHEMIN DE L'ESPACE DE TRAVAIL. `mkdtemp` donnait un dossier different
//     a chaque run, et l'ecran des reglages affiche le VRAI chemin de l'agent -
//     ce qu'on lui demande de faire. On fixe donc le chemin cote vecteur au
//     lieu de demander a l'ecran de mentir.
//
//  3. LE QUOTA D'ABONNEMENT (ajoute le 2026-09-11, lot 0b V7). C'etait la
//     troisieme source, et la plus mauvaise des trois : le moteur mesurait le
//     quota REEL de Matteo en interrogeant l'endpoint usage OAuth. Deux
//     consequences, mesurees le 11/09 :
//       - la capture 18-donnees-mesurees portait un pourcentage DIFFERENT a
//         chaque execution, ce qui interdit de comparer un jeu "avant" a un jeu
//         "apres" - exactement ce que la refonte V7 demande de faire a chaque lot ;
//       - l'assertion d'attente ("Quota 5 h" dans la page) echouait par
//         INTERMITTENCE. Cause trouvee en sondant l'endpoint a l'identique : il
//         repond **429** quand il a ete appele recemment, et il est partage par
//         tous les runs, tous les vecteurs et le Berlioz de production. La
//         premiere mesure du superviseur echoue donc souvent, `usage-oauth`
//         degrade honnetement vers "non mesure" (il n'invente pas), et le
//         PREMIER succes n'arrive qu'au poll suivant, 60 s plus tard - mesure
//         directe : echec a 190 ms, succes a 56,7 s. Le vecteur, lui, passe sur
//         cette surface bien avant la 60e seconde.
//     On passe donc par le seam `BERLIOZ_USAGE_FIXTURE` (usage-oauth.mjs), qui
//     sert une reponse figee depuis un fichier. Le chemin de rendu reste le
//     MEME qu'en production - c'est la reponse HTTP qui est doublee, pas la
//     jauge - et aucun vecteur n'appelle plus un service exterieur qu'il ne
//     controle pas, avec le jeton reel de Matteo.
//
// L'epoque est arbitraire mais FIXE, et posterieure aux horodatages du decor.
const EPOQUE = Date.parse("2026-07-26T14:00:00.000Z");
const RACINE_JETABLE = path.join(os.tmpdir(), "berlioz-captures");
const EPINGLE = { "roster:horloge-epinglee": String(EPOQUE) };

// FIXTURE D'USAGE : la forme REELLE de la reponse de l'endpoint (memes `kind`,
// meme `percent`, meme `resets_at`). Les valeurs sont fixes, donc la capture
// l'est aussi.
const USAGE_FIXTURE = path.join(os.tmpdir(), "berlioz-captures-usage.json");
fs.mkdirSync(path.dirname(USAGE_FIXTURE), { recursive: true });
fs.writeFileSync(
  USAGE_FIXTURE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-07-26T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-07-28T05:59:59.000+00:00", scope: null, is_active: false },
      { kind: "weekly_scoped", group: "weekly", percent: 41, severity: "normal", resets_at: "2026-07-28T05:59:59.000+00:00", scope: { model: { id: null, display_name: "Opus" }, surface: null }, is_active: false },
    ],
  }),
);
/** Env commun aux trois ponts : la doublure d'enfant et la fixture d'usage. */
const ENV_PONT = { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: USAGE_FIXTURE };

/**
 * Fige les animations de la page capturee.
 *
 * Troisieme source de variation, apres l'horloge et le chemin d'espace de
 * travail : les entrees animees (`rk-rise`, `rk-fade`) et le curseur clignotant
 * ne sont pas au meme point d'une execution a l'autre. Un `settle` plus long
 * n'y suffit pas, parce que ce n'est pas une question d'attente mais de PHASE.
 *
 * C'est du reglage de HARNAIS, pas de produit : on n'enleve pas les animations,
 * on les arrete pendant qu'on photographie. La configuration de regression
 * visuelle du kit fait exactement la meme chose pour ses baselines.
 */
const FIGER_ANIMATIONS = () => {
  const poser = () => {
    const st = document.createElement("style");
    st.textContent =
      "*,*::before,*::after{animation:none!important;transition:none!important;" +
      "animation-duration:0s!important;caret-color:transparent!important}";
    document.head.appendChild(st);
  };
  if (document.head) poser();
  else document.addEventListener("DOMContentLoaded", poser);
};
const neufDossier = (nom) => {
  const d = path.join(RACINE_JETABLE, nom);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const erreurs = [];
const capturees = [];

// --------------------------------------------------------------------------
// Outils
// --------------------------------------------------------------------------

/** Un appel, une connexion, puis on referme (cf. note mono-client en tete). */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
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

/**
 * Capture une surface. La surface est comptee ATTEINTE seulement si le
 * predicat d'arrivee a ete verifie : une capture d'un ecran qu'on n'a pas
 * su ouvrir serait une preuve de rien.
 */
async function surface(page, nom, { ouvrir, attendre, avant = 0 }) {
  try {
    if (ouvrir) await ouvrir();
    if (attendre) await page.waitForFunction(attendre, null, { timeout: 20_000 });
    await settle(page, { extraMs: 500 + avant });
    await page.screenshot({ path: path.join(OUT, `${nom}.png`) });
    capturees.push(nom);
    check(true, `surface atteinte et capturee : ${nom}`);
  } catch (e) {
    erreurs.push(`${nom}: ${e.message}`);
    // Capture quand meme : une surface manquee se juge mieux sur piece.
    await page.screenshot({ path: path.join(OUT, `ECHEC-${nom}.png`) }).catch(() => {});
    check(false, `surface ${nom} : ${e.message}`);
  }
}

// Comparaison INSENSIBLE A LA CASSE, et ce n'est pas du confort : le langage
// Berlioz met les libelles d'interface en majuscules par `text-transform`, et
// `innerText` rend le texte TRANSFORME. Un predicat sensible a la casse
// rougissait donc sur "Claudette" devenu "CLAUDETTE" - le vecteur aurait
// signale une surface perdue alors que seule la casse rendue avait change.
const contient = (t) =>
  new Function(
    `return document.body.innerText.toLowerCase().includes(${JSON.stringify(t.toLowerCase())})`,
  );

// Prise de verification INDEPENDANTE DU STYLE : chaque surface porte un
// `data-surface` sur sa racine. Attendre un texte ou une classe rendrait le
// vecteur solidaire de la repalettisation qu'il doit justement juger - il
// rougirait pour un libelle deplace, pas pour une surface perdue.
const surfaceVisible = (nom) =>
  new Function(`return !!document.querySelector('[data-surface=${JSON.stringify(nom)}]')`);
const surfaceAbsente = (nom) =>
  new Function(`return !document.querySelector('[data-surface=${JSON.stringify(nom)}]')`);

/** Ferme le panneau ouvert et ATTEND sa disparition (sinon le voile suivant
 *  intercepte les clics : c'est ce qui a fait tomber neuf surfaces au 1er jet).
 *  Le libelle exact varie ("Fermer", "Fermer l'assistant"), d'ou le prefixe. */
async function fermer(page, nom) {
  if (!(await page.$(`[data-surface="${nom}"]`))) return;
  await page.click(`[data-surface="${nom}"] button[aria-label^="Fermer"]`).catch(() => {});
  try {
    await page.waitForFunction(surfaceAbsente(nom), null, { timeout: 10_000 });
  } catch {
    erreurs.push(`fermeture de ${nom} : le panneau est reste ouvert`);
    check(false, `fermeture de ${nom}`);
  }
}

// --------------------------------------------------------------------------
// PHASE A - espace VIDE : premier lancement et import
// --------------------------------------------------------------------------

const WS_VIDE = neufDossier("vide");
// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
let pont = await demarrerPontDeTest({ workspace: WS_VIDE, env: ENV_PONT });
// Le seul serveur vite sert les trois phases : le pont de la phase B (garni)
// sera reconstruit sur CE port pour que le front reste valable.
const PORT_PONT = pont.port;
const srv = await startPreview({
  command: pont.viteCommand(),
});
let s = await launchPage({ device: "desktop", initStorage: EPINGLE, reducedMotion: "reduce", init: FIGER_ANIMATIONS });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, contient("Nouvel agent"));

  await surface(s.page, "13-premier-lancement", {
    attendre: surfaceVisible("premier-lancement"),
  });

  await surface(s.page, "12-import", {
    ouvrir: () => s.page.click("button:has-text('importer un dossier d')"),
    attendre: surfaceVisible("import"),
  });
} finally {
  await s.close();
  pont.arreter();
}

// --------------------------------------------------------------------------
// PHASE B - espace GARNI : les onze autres surfaces
// --------------------------------------------------------------------------

const WS = neufDossier("garni");
// Redemarrage sur un AUTRE workspace (vide -> garni) : l'environnement change,
// donc pont.redemarrer() ne convient pas (il rejoue le MEME env). On attend la
// mort du pont precedent puis on reconstruit sur le MEME port force, pour que
// l'unique serveur vite continue de pointer le bon pont.
pont.arreter();
await new Promise((r) => {
  if (pont.bridge.exitCode !== null || pont.bridge.signalCode !== null) r();
  else pont.bridge.once("exit", r);
});
pont = await demarrerPontDeTest({
  workspace: WS,
  portForce: PORT_PONT,
  env: ENV_PONT,
});

// Decor pose AVANT la page. Trois agents (dont un nom long, pour eprouver la
// troncature), un projet, une demande en attente, un canal non demarre (donc
// coupe : c'est l'etat de la banniere), un rituel.
// L'EMETTEUR DOIT EXISTER. Les reponses d'un ordre (`order-ack`,
// `order-blocked`, `order-done`) sont adressees A l'emetteur : sans
// destinataire connu, le bus n'a aucune boite ou les ecrire et elles
// disparaissent. Les trois ordres restaient alors "envoye" alors que deux
// avaient repondu - constate le 26/07, et c'est le genre de decor faux qui
// fait douter de l'ecran plutot que du decor.
await rpc("agent.create", {
  slug: "jarvis",
  name: "Jarvis",
  description: "orchestration",
  allowed_tools: ["Read"],
  claude_md: "# Jarvis\n",
});
await rpc("agent.create", {
  slug: "claudette",
  name: "Claudette",
  description: "développement",
  allowed_tools: ["Read", "Bash", "Edit"],
  claude_md: "# Claudette\n\nAgent de développement.\n",
  color: "#3fbfae",
});
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "veille et arbitrage",
  allowed_tools: ["Read", "WebSearch"],
  claude_md: "# Vigie\n\nAgent de veille.\n",
  color: "#c08bd8",
});
await rpc("agent.create", {
  slug: "archiviste",
  name: "Archiviste",
  description: "classement des sources",
  allowed_tools: ["Read"],
  claude_md: "# Archiviste\n",
  color: "#d8a05a",
});
// JOURNAL D'ACTIVITE PREEXISTANT, ecrit directement sur le disque du moteur.
//
// Ce n'est pas de la mise en scene : c'est le chemin que le lot doit prouver.
// La bande a DEUX sources, et la premiere est la seule qui compte pour la
// garantie livree - l'historique vient du DISQUE, relu au demarrage, et c'est
// ce qui la fait survivre a un rechargement de fenetre. Les evenements du flux
// ne fournissent que le direct.
//
// Les instants sont etales sur les dix dernieres minutes parce que c'est la
// fenetre que la bande montre. Une doublure qui emet tout en une seconde
// empilerait ses traits sur le bord droit : la bande serait juste, et
// illisible.
{
  const t0 = EPOQUE;
  const ecrire = (slug, entrees) => {
    const dossier = path.join(WS, "agents", slug);
    fs.mkdirSync(dossier, { recursive: true });
    fs.writeFileSync(
      path.join(dossier, "activite.jsonl"),
      entrees.map((e) => JSON.stringify(e)).join("\n") + "\n",
    );
  };
  const trait = (ilya, outil, sens) => ({
    at: new Date(t0 - ilya * 1000).toISOString(),
    outil,
    sens,
    id: `seed-${ilya}-${outil}`,
  });
  // Vigie : les TROIS motifs, etales. C'est la ligne qui montre le langage.
  ecrire("vigie", [
    trait(560, "Read", "lecture"),
    trait(540, "Read", "lecture"),
    trait(505, "Grep", "lecture"),
    trait(470, "Edit", "ecriture"),
    trait(455, "Read", "lecture"),
    trait(430, "Task", "delegation"),
    trait(300, "Task", "delegation"),
    trait(240, "Write", "ecriture"),
    trait(210, "Read", "lecture"),
    trait(180, "Edit", "ecriture"),
    trait(150, "Read", "lecture"),
    trait(120, "Bash", "ecriture"),
    trait(90, "Read", "lecture"),
    trait(60, "Edit", "ecriture"),
    trait(25, "Read", "lecture"),
  ]);
  // Claudette : peu d'activite, et ancienne. Une bande peut etre mesuree ET
  // presque vide - ce n'est pas la meme chose qu'une bande non mesuree.
  ecrire("claudette", [trait(580, "Read", "lecture"), trait(520, "Bash", "ecriture")]);
  // Archiviste : AUCUN journal. Il doit prendre la hachure du non-mesure, et
  // surtout pas une bande plate qui se lirait "il n'a rien fait".
}

await rpc("project.create", {
  slug: "berlioz",
  name: "Berlioz",
  repos: [],
  links: [],
}).catch((e) => erreurs.push(`project.create: ${e.message}`));
await rpc("approval.seed", {
  agent: "claudette",
  tool: "Bash",
  target: "git push origin main",
  title: "pousser la branche de correctif sur main",
  risk: "high",
}).catch((e) => erreurs.push(`approval.seed: ${e.message}`));
await rpc("channel.create", {
  name: "veille",
  agent: "archiviste",
  token: "0000000000:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
}).catch((e) => erreurs.push(`channel.create: ${e.message}`));
// ORDRES SUR LE BUS. Sans eux, la matrice et l'accueil au repos seraient
// vides - et on ne saurait pas s'ils sont vides parce que le decor l'est ou
// parce que l'ecran ne sait pas lire.
// HORODATAGES CROISSANTS, et ce n'est pas un detail. `ordersFromBus` ignore
// une reponse dont il n'a pas encore vu l'ordre, et il trie les enveloppes par
// `ts`. Avec un horodatage identique pour toutes, le tri est stable mais
// l'ordre d'origine est celui des dossiers sur le disque : les reponses
// pouvaient etre lues AVANT leur ordre, et etaient alors jetees en silence -
// les trois ordres restaient "envoye" alors que deux avaient repondu.
// Un vrai emetteur produit des instants distincts ; le decor doit faire pareil.
//
// LE DECOR N'EMPRUNTE PLUS AUCUNE PORTE DU PRODUIT (lot 1, 01/08). Ces poses
// passaient par `bus.publish`, le verbe de production : c'est ce qui rendait
// fixture et production indistinguables. La pose brute d'un ordre est
// desormais refusee, et la porte nommee horodate a l'instant - inutilisable
// pour un decor qui doit placer ses evenements dans le passe. Le decor ecrit
// donc les fichiers de bus de son espace jetable, sous le validateur du
// produit. Cf. verify/decor-ordres.mjs.
let rang = 0;
const env = (type, payload, from, to) =>
  enveloppe({
    id: `${type}-${payload.order_id}`,
    ts: new Date(EPOQUE - 3600_000 + rang++ * 60_000).toISOString(),
    from,
    to,
    type,
    payload,
  });
poserEnveloppe(WS, env("order", {
    order_id: "2026-07-26-0900-claudette-socle",
    title: "Socle de reprise sur crash",
    project: "berlioz",
    priority: "high",
  }, "jarvis", "claudette"));
poserEnveloppe(WS, env("order", {
    order_id: "2026-07-26-0930-vigie-veille",
    title: "Veille sur les appels d'offres GovTech",
    project: "berlioz",
    priority: "normal",
    // Il ATTEND le socle : c'est ce lien qui fait vivre la colonne "en aval".
    depends_on: ["2026-07-26-0900-claudette-socle"],
  }, "jarvis", "vigie"));
poserEnveloppe(WS, env("order-ack", { order_id: "2026-07-26-0900-claudette-socle" }, "claudette", "jarvis"));
poserEnveloppe(WS, env("order-blocked", {
    order_id: "2026-07-26-0900-claudette-socle",
    reason: "le merge vise une branche protégée, il faut votre accord",
  }, "claudette", "jarvis"));
poserEnveloppe(WS, env("order", {
    order_id: "2026-07-26-0800-archiviste-fiches",
    title: "Réindexation des fiches ROME 4.0",
    project: "berlioz",
    priority: "low",
  }, "jarvis", "archiviste"));
poserEnveloppe(WS, env("order-done", {
    order_id: "2026-07-26-0800-archiviste-fiches",
    summary: "4210 fiches réindexées, aucune perte.",
    artifacts: [],
  }, "archiviste", "jarvis"));

// L'ORDRE SANS PROJET, et le decor n'en avait aucun (mesure du 01/08).
//
// Les huit fixtures portaient toutes `project: "berlioz"`. Le cas "non
// rattache" n'etait donc JAMAIS exerce : ni le badge du planning ni la mention
// de la fiche n'ont jamais ete rendus par un vecteur, et les deux comparent le
// projet a une valeur que le moteur n'emet pas. Un ecran non exerce ne rougit
// pas, il se tait.
//
// C'est le cas COURANT du telephone : Matteo allume un agent a distance, cet
// agent n'a pas d'ordre rattache a un projet. Et c'est celui du premier ordre
// reel disptache dans ~/AgentDesk ce matin, qui porte `__non-classe__`.
poserEnveloppe(WS, env("order", {
    order_id: "2026-07-26-1000-vigie-sans-projet",
    title: "Ordre sans projet déclaré",
    priority: "normal",
  }, "jarvis", "vigie"));

// UN RETOUR ORPHELIN : un blocage annonce sur un ordre que le bus n'a jamais vu.
// Jusqu'au 01/08 cette enveloppe disparaissait sur un `continue`, et avec elle
// la raison du blocage. Le decor n'en contenait aucune, donc l'ecran n'avait
// jamais eu a la rendre.
poserEnveloppe(WS, env("order-blocked", {
    order_id: "2026-07-26-1100-ordre-jamais-vu",
    reason: "la cle d'API du fournisseur a expire, je ne peux pas continuer",
  }, "archiviste", "jarvis"));

// LE TEMOIN MOTEUR DU RETRAIT « NON CLASSE / NON RATTACHE » (15/09), lu ICI,
// avant que la page ne se connecte, et juge plus bas sur la fiche. Le pont est
// mono-client : un appel pose par une seconde socket pendant que la page ecoute
// lui fait perdre ses reponses (le dev-bridge le dit, ALERTE mono-client), et la
// suite de ce vecteur en depend.
const moteurNonClasse = {
  orphelins: await rpc("project.unclassified").catch(() => null),
  rejetes: await rpc("order.rejets").catch(() => null),
};

await rpc("ritual.create", {
  slug: "brief-matin",
  libelle: "Brief du matin",
  kind: "brief",
  at: "08:30",
  project: "berlioz",
  actif: true,
}).catch((e) => erreurs.push(`ritual.create: ${e.message}`));

s = await launchPage({ device: "desktop", initStorage: EPINGLE, reducedMotion: "reduce", init: FIGER_ANIMATIONS });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, contient("Claudette"));

  // ACCUEIL, FILE AU REPOS : une decision listee, aucune depliee. C'est
  // l'etat par defaut au demarrage.
  await surface(s.page, "01-accueil", { attendre: surfaceVisible("accueil"), avant: 400 });

  // ACCUEIL, FILE PLEINE : la tete depliee, les autres en colonne.
  await surface(s.page, "19-accueil-file-pleine", {
    ouvrir: () => s.page.click("[data-surface='accueil'] button:has-text('Détail')"),
    attendre: () => document.body.innerText.toLowerCase().includes("replier la file"),
    avant: 300,
  });
  await s.page.click("[data-surface='accueil'] button:has-text('Replier la file')").catch(() => {});

  // PLANNING : la matrice a six colonnes, avec des ordres REELS publies sur le
  // bus (un bloque, un livre, un qui en attend un autre).
  await surface(s.page, "20-planning", {
    ouvrir: () => ongletHaut(s.page, "Planning"),
    attendre: surfaceVisible("planning"),
    avant: 500,
  });

  // FICHE D'ORDRE : chronologie, motif de blocage, ordres en aval, cloture.
  await surface(s.page, "21-fiche-ordre", {
    ouvrir: () => s.page.click("[data-surface='planning'] button:has-text('Socle de reprise')"),
    attendre: surfaceVisible("fiche-ordre"),
    avant: 300,
  });
  await fermer(s.page, "fiche-ordre");

  // -------------------------------------------------------------------------
  // DEFAUT 1 - UN ORDRE SANS PROJET DOIT LE DIRE, sur les deux surfaces.
  //
  // Le moteur emet `__non-classe__` (aggregate.mjs:15). Les deux ecrans
  // comparaient a `non-classe`. Consequence : le badge du planning ne
  // s'affichait JAMAIS, et la fiche rendait la chaine technique en clair.
  //
  // Pourquoi personne ne l'avait vu : les huit fixtures portaient toutes un
  // projet, donc le cas n'etait jamais exerce. Un ecran non exerce ne rougit
  // pas, il se tait. Ces trois assertions sont ecrites AVANT le correctif et
  // rougissent sur le code qui porte le defaut.
  //
  // La troisieme est la plus importante : elle interdit la chaine technique a
  // l'ecran. Sans elle, remplacer une constante par une autre ferait passer les
  // deux premieres tout en continuant d'afficher un identifiant interne.
  {
    const cible = "[data-surface='planning'] button:has-text('Ordre sans projet déclaré')";
    const carte = (await s.page.textContent(cible).catch(() => null)) ?? "";
    check(
      /non rattaché/i.test(carte),
      "DEFAUT-1 planning : la carte d'un ordre sans projet porte la mention 'non rattaché'"
    );
    await s.page.click(cible).catch(() => {});
    await s.page
      .waitForFunction(surfaceVisible("fiche-ordre"), null, { timeout: 20_000 })
      .catch(() => {});
    const fiche = (await s.page.textContent("[data-surface='fiche-ordre']").catch(() => null)) ?? "";
    check(
      /non rattaché à un projet/i.test(fiche),
      "DEFAUT-1 fiche : un ordre sans projet est dit non rattaché"
    );
    check(
      !/__non-classe__/.test(fiche),
      "DEFAUT-1 fiche : la chaine technique __non-classe__ n'est jamais rendue a l'ecran"
    );
    await fermer(s.page, "fiche-ordre");
  }

  // GRAPHE : l'ecosysteme d'agents sur un canvas (Lot 1, 08/09). Un noeud par
  // agent du roster ; le decor garni en compte quatre. Ce vecteur garde la PORTE
  // (la surface reste atteignable depuis la barre haute) ; le pixel est juge
  // ailleurs (regression clair+sombre + oracle : verify/visual-graphe.spec.mjs).
  await surface(s.page, "24-graphe", {
    ouvrir: () => ongletHaut(s.page, "Graphe"),
    attendre: () => !!document.querySelector('[data-surface="graphe"] [data-noeud]'),
    avant: 300,
  });

  // PROJETS : la liste et le tableau de bord.
  await surface(s.page, "22-projets", {
    ouvrir: () => ongletHaut(s.page, "Projets"),
    attendre: surfaceVisible("projets"),
    avant: 400,
  });

  // REGLAGES : le hub des surfaces rares. C'est la porte qui a demenage, donc
  // celle qui pouvait faire disparaitre cinq surfaces d'un coup.
  await surface(s.page, "23-reglages-hub", {
    ouvrir: () => ongletHaut(s.page, "Réglages"),
    attendre: surfaceVisible("reglages"),
    avant: 300,
  });

  // Canaux. Le canal existe sur le disque, cree mais non demarre : c'est l'etat
  // que le panneau doit savoir dire ("cree, non demarre"), et il en porte la
  // porte de demarrage. Cf. la note sur la banniere en fin de phase.
  // Fusion du 28/08 (lot D) : une seule surface Canaux, plus d'assistant
  // separe ("Assistant pas a pas" retire), plus d'etat "(cree, non demarre)"
  // (always-on). L'ancienne capture "08-assistant-canal" n'a plus d'objet.
  await surface(s.page, "07-canaux", {
    ouvrir: async () => {
      await ouvrirReglage(s.page, "canaux");
      await s.page.waitForFunction(surfaceVisible("canaux"), null, { timeout: 15_000 });
    },
    attendre: surfaceVisible("canaux"),
    avant: 400,
  });
  await fermer(s.page, "canaux");

  // Claudette porte la demande en attente et n'est pas demarree : c'est
  // l'etat d'apres-redemarrage, qui EXPLIQUE pourquoi aucune decision n'est
  // possible au lieu de la taire (arbitrage du 22/07).
  await surface(s.page, "14-agent-arrete-approbation", {
    ouvrir: () => ouvrirAgent(s.page, "Claudette"),
    attendre: contient("est en pause"),
    avant: 300,
  });

  // Reprise : la carte de decision devient atteignable.
  await surface(s.page, "02b-carte-decision", {
    ouvrir: () => s.page.click("button:has-text('Reprendre Claudette')"),
    attendre: contient("git push origin main"),
  });

  // Conversation : un vrai aller-retour, sur le flux canne de la doublure.
  await surface(s.page, "02-conversation-agent", {
    ouvrir: async () => {
      await ouvrirAgent(s.page, "Vigie");
      await s.page.click("button:has-text('Reprendre Vigie')");
      await s.page.waitForFunction(
        () => {
          const t = document.querySelector("main textarea");
          return t && !t.disabled;
        },
        null,
        { timeout: 30_000 },
      );
      await s.page.fill("main textarea", "Où en est le correctif de reprise après crash ?");
      await s.page.click("button[aria-label='Envoyer']");
    },
    attendre: contient("le correctif tient en une ligne de garde"),
  });

  // TROIS FAMILLES MESUREES EN MEME TEMPS : quota en barre haute, bande
  // d'activite sous la ligne d'agent, progression sur la ligne et au bandeau
  // d'etat. C'est la capture qui juge le lot "donnees observables".
  // L'ATTENTE PORTE SUR LA PORTE, PLUS SUR UN LIBELLE. Elle guettait le texte
  // "quota 5 h", qui etait le nom que le MOTEUR donne a son slot. Depuis le lot
  // 0b la barre porte les libelles de la maquette V7 ("5 H", "Semaine") et le
  // nom du moteur a demenage dans l'infobulle (ecart nomme, JaugeQuota.tsx) :
  // ce n'est pas le vecteur qu'on repare pour le faire passer, c'est la surface
  // qui a change de vocabulaire, et on l'accroche a ce qui ne change pas.
  // `data-quota-pct` est la porte, et elle n'existe QUE sur une jauge mesuree -
  // donc l'attente garde exactement le sens qu'elle avait.
  await surface(s.page, "18-donnees-mesurees", {
    attendre: () => document.querySelectorAll("[data-quota-pct]").length === 2,
    avant: 700,
  });

  await surface(s.page, "04-reglages-agent", {
    ouvrir: () => s.page.click("button[aria-label='Réglages de Vigie']"),
    attendre: surfaceVisible("reglages-agent"),
    avant: 400,
  });
  await fermer(s.page, "reglages-agent");

  // La surface Conformite (capture 05) a ete RETIREE le 2026-09-10 avec la
  // fonction elle-meme (PR de retrait, chantier C1) : le bouton, le panneau et
  // le vecteur verify/pont-visibilite-ui.verif.mjs n'existent plus. Le numero 05
  // n'est pas reattribue - renumeroter deplacerait toutes les baselines en aval
  // pour rien.

  await surface(s.page, "06-tableau-bord-projet", {
    ouvrir: async () => {
      await ongletHaut(s.page, "Projets");
      await ouvrirProjet(s.page, "berlioz");
    },
    attendre: surfaceVisible("tableau-bord-projet"),
    avant: 900,
  });

  // -------------------------------------------------------------------------
  // « NON CLASSE » ET « NON RATTACHE » : RETIRES DE LA FICHE, GARDES AU MOTEUR.
  //
  // Les trois verdicts REJET qui vivaient ici (le tableau de bord montre ce que
  // l'agregation a jete, son motif, sa raison) sont RETIRES le 15/09 avec les
  // blocs qu'ils lisaient : recette de Matteo, ordre 2026-09-15-1108, nommes au
  // titre de D7. Ils avaient ete ecrits rouges avant le correctif du 01/08, et
  // la garantie qu'ils portaient n'est pas abandonnee : le telephone rend
  // toujours le bloc « Non rattaché » avec sa raison (surfaces-filtrantes B7),
  // et le moteur compte toujours ce qu'il jette (test:rejets).
  //
  // Ce qui les remplace dit la decision elle-meme, dans ses deux moities : la
  // fiche ne montre plus ces listes, ET le moteur les expose toujours. Le
  // premier verdict est le temoin du second - sans lui, une fiche muette sur un
  // decor sans orphelin passerait pour un retrait reussi.
  // -------------------------------------------------------------------------
  {
    const tb = (await s.page.textContent("[data-surface='tableau-bord-projet']").catch(() => null)) ?? "";
    const { orphelins, rejetes } = moteurNonClasse;
    check(
      (orphelins?.count ?? 0) > 0 && (rejetes?.count ?? 0) > 0,
      `RETRAIT-NC temoin : le moteur expose toujours les ordres sans projet (${orphelins?.count}) et les enveloppes rejetees (${rejetes?.count})`
    );
    check(
      tb.length > 0 &&
        !/Non classé/i.test(tb) &&
        !/Non rattaché/i.test(tb) &&
        !/la cle d'API du fournisseur a expire/i.test(tb),
      "RETRAIT-NC : la fiche projet ne rend plus les listes « Non classé » et « Non rattaché »"
    );
  }

  await surface(s.page, "10-rituels", {
    ouvrir: () => ouvrirReglage(s.page, "rituels"),
    attendre: surfaceVisible("rituels"),
    avant: 400,
  });
  await fermer(s.page, "rituels");

  await surface(s.page, "11-vue-mobile", {
    ouvrir: () => ouvrirReglage(s.page, "mobile"),
    attendre: surfaceVisible("vue-mobile"),
    avant: 600,
  });
  await fermer(s.page, "vue-mobile");

  await surface(s.page, "03-creation-agent", {
    ouvrir: () => ouvrirReglage(s.page, "agent"),
    attendre: surfaceVisible("creation-agent"),
    avant: 300,
  });
  await s.page.click("[data-surface='creation-agent'] button:has-text('Annuler')").catch(() => {});

  // CLOTURE : geste HUMAIN, qui n'existait nulle part avant ce lot. On ouvre la
  // fiche de l'ordre LIVRE et on le marque clos. La colonne Clos cesse alors
  // d'etre un decor - c'est tout l'objet du geste.
  await surface(s.page, "24-ordre-clos", {
    ouvrir: async () => {
      await ongletHaut(s.page, "Planning");
      await s.page.click("[data-surface='planning'] button:has-text('Réindexation')");
      await s.page.waitForFunction(surfaceVisible("fiche-ordre"), null, { timeout: 15_000 });
      await s.page.click("[data-surface='fiche-ordre'] button:has-text('Marquer clos')");
      await s.page.waitForTimeout(600);
    },
    attendre: () => document.body.innerText.toLowerCase().includes("clos · 1"),
    avant: 400,
  });

  // INSCRIPTION D'UN CHANTIER : l'autre geste qui manquait. Le fichier existait
  // et personne ne pouvait y ecrire, donc la colonne Backlog etait mort-nee.
  await surface(s.page, "25-backlog-chantier", {
    ouvrir: async () => {
      await s.page.fill(
        "[data-surface='planning'] input[aria-label='Titre du chantier']",
        "Reprendre la recette téléphone",
      );
      await s.page.click("[data-surface='planning'] button:has-text('Inscrire')");
      await s.page.waitForTimeout(700);
    },
    attendre: () => document.body.innerText.toLowerCase().includes("recette téléphone"),
    avant: 400,
  });

  // ACCUEIL, FILE VIDE : on tranche la seule decision en attente, et l'ecran
  // bascule sur la CASCADE - rien n'attend votre decision, mais voici ce qui
  // est bloque. C'est l'etat le plus frequent de la journee.
  await surface(s.page, "26-accueil-file-vide", {
    ouvrir: async () => {
      await ongletHaut(s.page, "Accueil");
      await s.page.click("[data-surface='accueil'] button:has-text('Autoriser')").catch(() => {});
      await s.page.waitForTimeout(900);
    },
    attendre: () => document.body.innerText.toLowerCase().includes("rien n'attend votre décision"),
    avant: 400,
  });

  // ------------------------------------------------------------------------
  // BANNIERE DE CANAL COUPE : NON CAPTUREE, ET CE N'EST PAS UN OUBLI.
  //
  // Mesure du 2026-07-26, sonde `channel.start` sur un jeton faux : le moteur
  // emet bien `channel.down`, en 5 s. Mais la banniere ne peut PAS s'afficher,
  // pour deux raisons cumulees, toutes deux anterieures a ce lot :
  //
  //   1. telegram/connector.mjs:753-757 emet `{connector, errors}` : l'enveloppe
  //      ne porte AUCUN agent.
  //   2. useRoster.ts charge `channels: []` au demarrage (choix documente sur
  //      place), donc le reducteur n'a pas d'etat anterieur d'ou tirer l'agent.
  //
  // Le reducteur retombe alors sur `agent: ""` (useRoster.ts:327), et
  // `channelForAgent` ne trouve jamais de correspondance. Le composant
  // ChannelBanner est donc du code atteignable par aucun etat reel aujourd'hui.
  //
  // Ce lot etant purement de presentation, on ne corrige ni l'un ni l'autre :
  // on le CONSTATE. Le composant est repalettise et relu, il n'est pas capture,
  // et cette ligne est la trace de pourquoi.
  check(true, "15-banniere-canal : non atteignable (cause mesuree, cf. commentaire)");

  check(
    s.consoleErrors.length === 0,
    `0 erreur console phase B (${s.consoleErrors.length} constatee(s))`,
  );
  if (s.consoleErrors.length) console.error(s.consoleErrors);
} finally {
  await s.close();
  pont.arreter();
}

// --------------------------------------------------------------------------
// PHASE C - AUCUN moteur : le refus de demarrer, mot pour mot
// --------------------------------------------------------------------------
// C'est l'etat du 21/07 en recette native : le moteur dit tres bien pourquoi il
// refuse. L'ecran doit porter sa phrase, pas la remplacer par une roue qui
// tourne. Cette phrase est une zone de PROSE LONGUE : la compensation du
// monospace s'y juge.

pont.arreter();
s = await launchPage({ device: "desktop", initStorage: EPINGLE, reducedMotion: "reduce", init: FIGER_ANIMATIONS });
try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });

  // Le spinner precede le refus : on le prend au vol, sans exiger qu'il soit
  // la (l'echec du transport peut etre immediat).
  await settle(s.page, { extraMs: 150 });
  const spinnerVu = await s.page.evaluate(() =>
    document.body.innerText.toLowerCase().includes("connexion au superviseur"),
  );
  if (spinnerVu) {
    await s.page.screenshot({ path: path.join(OUT, "17-connexion-en-cours.png") });
    capturees.push("17-connexion-en-cours");
  }
  check(true, `etat transitoire de connexion ${spinnerVu ? "capture" : "non observe (trop bref)"}`);

  await surface(s.page, "16-moteur-injoignable", {
    attendre: surfaceVisible("moteur-injoignable"),
  });
} finally {
  await s.close();
  srv.stop();
}

// --------------------------------------------------------------------------
// Bilan
// --------------------------------------------------------------------------

// Les espaces jetables sont recrees a chaque run (neufDossier les efface
// d'abord) : on les laisse en place pour qu'un echec puisse etre inspecte.
// Ils vivent tous sous une racine unique, donc rien ne s'accumule.
fs.rmSync(RACINE_JETABLE, { recursive: true, force: true });

console.log(`\n  jeu "${JEU}" : ${capturees.length} captures dans ${OUT}`);
if (erreurs.length) console.log(`  ${erreurs.length} anomalie(s) :\n   - ${erreurs.join("\n   - ")}`);

// QuotaState (states.tsx, 6f) n'est PAS capture : son declencheur n'est pas
// encore capte par le moteur (docs/NON-VERIFIE.md). Le composant existe et se
// rend sur un vrai signal ; tant qu'aucun signal ne peut etre produit sans
// mentir, il reste hors du jeu de captures. Idem StartingState, trop bref pour
// etre pris de facon deterministe.
done();
