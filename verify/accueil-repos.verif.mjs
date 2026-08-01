// VECTEUR DE L'ACCUEIL AU REPOS.
//
// Quand rien n'attend une decision, l'espace principal de l'accueil etait
// grand et vide. Ce qu'on y met a ete arbitre : PAS de phrase inspirante -
// Matteo l'a envisagee puis abandonnee, parce que la charte se termine par
// "le reste est du decor" et que l'ecran qu'on regarde le matin en confiance
// est le pire endroit pour ce qui ne dit rien.
//
// CE QUE CE VECTEUR JUGE, ET C'EST DOUBLE :
//  - que les trois colonnes montrent bien du MESURE, pris au bon endroit ;
//  - qu'AUCUNE valeur non mesuree n'y est rendue comme mesuree. C'est la
//    regle dure du produit, et elle a un cas precis ici : un agent dont
//    l'activite n'est pas journalisee n'est PAS un agent silencieux. Le ranger
//    avec les silencieux serait affirmer une mesure qu'on n'a pas.
//
// ET CE QU'IL INTERDIT : le vermillon. Il marque ce sur quoi on peut ou doit
// agir ; ces colonnes sont des valeurs passives. Un agent silencieux depuis
// trois jours n'est pas un appel a l'action, et une alarme permanente cesse
// d'etre lue.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure.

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
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

// EPOQUE EPINGLEE. Les trois colonnes sont des ecarts de temps : sans horloge
// fixe, elles rendraient des valeurs differentes a chaque execution et
// saliraient la capture. Les horodatages du decor sont poses RELATIVEMENT a
// cette epoque, jamais a l'heure reelle - c'est la dette d'outillage du point
// 8.1 du backlog, qu'on ne reintroduit pas ici.
const EPOQUE = Date.parse("2026-07-31T09:00:00.000Z");
const EPINGLE = { "roster:horloge-epinglee": String(EPOQUE) };
const ilYA = (h) => new Date(EPOQUE - h * 3_600_000).toISOString();
const dans = (h) => new Date(EPOQUE + h * 3_600_000).toISOString();

const WS = path.join(os.tmpdir(), "berlioz-repos");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const tuerPont = () => {
  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* port libre */
  }
};

tuerPont();
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: ENFANT },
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

// ---------------------------------------------------------------------------
// LE DECOR
//
// Il est construit pour que CHAQUE colonne ait de la matiere ET un cas limite
// qui doit etre exclu. Sans les exclus, "la colonne ne montre que ce qu'il
// faut" serait vrai faute de candidats a ecarter.
// ---------------------------------------------------------------------------
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "recente",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});
await rpc("agent.create", {
  slug: "dormeur",
  name: "Dormeur",
  description: "silencieux",
  allowed_tools: ["Read"],
  claude_md: "# Dormeur\n",
});
await rpc("agent.create", {
  slug: "inconnu",
  name: "Inconnu",
  description: "sans journal",
  allowed_tools: ["Read"],
  claude_md: "# Inconnu\n",
});

// ORDRES, POSES PAR LE BUS - la seule source reelle.
//
// Premiere version : j'ecrivais des fichiers `orders/<id>.json` d'un format
// que j'avais invente. Le moteur ne les lisait pas, parce que les ordres sont
// DERIVES des enveloppes du bus (`ordersFromBus`). Les deux colonnes
// concernees sont restees vides et le vecteur a rougi - correctement, mais sur
// mon decor. Un test qui invente sa donnee d'entree teste l'auteur du test.
//
// L'horodatage des enveloppes est pose sur l'EPOQUE EPINGLEE, jamais a l'heure
// reelle : c'est la dette du point 8.1 du backlog, qu'on ne reintroduit pas.
//
// LE DECOR N'EMPRUNTE PLUS AUCUNE PORTE DU PRODUIT (lot 1, 01/08). Il posait
// ses ordres par `bus.publish`, c'est-a-dire par le verbe de production ; la
// pose brute d'un ordre est desormais refusee, et la porte nommee horodate a
// l'instant - ce qu'un decor qui a besoin d'un PASSE ne peut pas utiliser.
// Il ecrit donc les fichiers de bus de l'espace jetable qu'il possede, sous le
// validateur du produit. Cf. verify/decor-ordres.mjs.
let rang = 0;
const env = (type, payload, at) =>
  enveloppe({
    id: `${type}-${payload.order_id}`,
    ts: at ?? new Date(EPOQUE - 72 * 3_600_000 + rang++ * 60_000).toISOString(),
    from: "jarvis",
    to: "vigie",
    type,
    payload,
  });
const poser = async (type, payload, at) => poserEnveloppe(WS, env(type, payload, at));

// Livre il y a 3 h : DANS la fenetre de 12 h.
await poser("order", { order_id: "o-livre-recent", title: "LIVRE-RECENT", project: "berlioz" });
await poser("order-done", { order_id: "o-livre-recent" }, ilYA(3));
// Livre il y a 40 h : HORS fenetre, doit etre exclu.
await poser("order", { order_id: "o-livre-vieux", title: "LIVRE-TROP-VIEUX", project: "berlioz" });
await poser("order-done", { order_id: "o-livre-vieux" }, ilYA(40));
// Echeance dans 6 h, non livre : DANS la fenetre de 48 h.
await poser("order", {
  order_id: "o-echeance",
  title: "ECHEANCE-PROCHE",
  project: "berlioz",
  deadline: dans(6),
});
// Echeance dans 200 h : HORS fenetre.
await poser("order", {
  order_id: "o-echeance-loin",
  title: "ECHEANCE-LOINTAINE",
  project: "berlioz",
  deadline: dans(200),
});
// Livre ET porteur d'une echeance : ne doit PAS apparaitre en echeance, sinon
// la colonne ne se viderait jamais.
await poser("order", {
  order_id: "o-livre-avec-echeance",
  title: "LIVRE-MAIS-AVEC-ECHEANCE",
  project: "berlioz",
  deadline: dans(1),
});
await poser("order-done", { order_id: "o-livre-avec-echeance" }, ilYA(2));

// JOURNAUX D'ACTIVITE. Vigie a bouge il y a 1 h, Dormeur il y a 30 h, et
// Inconnu n'a AUCUN journal - c'est le cas "non mesure".
// CHEMIN REEL DU JOURNAL : `agents/<slug>/activite.jsonl`.
//
// Premiere version : j'ecrivais `agents/<slug>/activite/journal.jsonl`, un
// chemin que j'avais suppose. Les trois agents sont alors remontes en NON
// MESURE - ce qui est le comportement JUSTE du produit - et mon assertion
// "l'agent silencieux est nomme" est passee au VERT parce qu'elle cherchait
// un nom dans la colonne sans distinguer les deux listes. Deuxieme fois cette
// nuit que j'invente la donnee d'entree d'un test : un test qui invente son
// entree teste son auteur.
const journal = (slug, h) => {
  const d = path.join(WS, "agents", slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(
    path.join(d, "activite.jsonl"),
    JSON.stringify({ at: ilYA(h), outil: "Read", sens: "lecture", id: "x" }) + "\n",
  );
};
journal("vigie", 1);
journal("dormeur", 30);

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop", reducedMotion: "reduce", initStorage: EPINGLE });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="accueil"]') !== null,
  );
  await settle(s.page, { extraMs: 700 });

  const texte = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil"]')?.innerText ?? "",
  );

  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, sur le DECOR
  //
  // Elle porte sur ce que le decor controle : la file de decisions est bien
  // VIDE. Si une approbation trainait, l'accueil montrerait la file et pas le
  // repos, et toutes les assertions suivantes jugeraient un autre ecran.
  // -------------------------------------------------------------------
  const enAttente = await rpc("approval.list", { status: "pending" });
  check(
    (enAttente ?? []).length === 0 && /rien n'attend votre décision/i.test(texte),
    `decor valide : aucune decision en attente (${(enAttente ?? []).length}), l'accueil est bien AU REPOS`,
  );
  if ((enAttente ?? []).length !== 0) throw new Error("decor insuffisant : NON MESURE");

  // -------------------------------------------------------------------
  // 1. AUCUNE PHRASE. Arbitrage explicite de Matteo.
  //
  // On ne cherche pas des mots precis - une phrase inspirante peut s'ecrire
  // de mille facons. On verifie qu'il n'y a AUCUN paragraphe de prose dans le
  // panneau au repos : la prose est le vehicule de la phrase, les colonnes
  // sont des listes.
  // -------------------------------------------------------------------
  const proses = await s.page.evaluate(
    () => document.querySelectorAll('[data-surface="accueil-repos"] p.rk-prose').length,
  );
  check(
    proses === 0,
    `aucun paragraphe de prose dans l'espace au repos (${proses}) - pas de phrase, pas d'encouragement`,
  );

  // -------------------------------------------------------------------
  // 2. LES TROIS MESURES SONT LA, ET PRISES AU BON ENDROIT
  // -------------------------------------------------------------------
  // ON LIT CHAQUE COLONNE, PAS TOUT L'ECRAN.
  //
  // Premiere version : les assertions cherchaient les titres dans le texte
  // entier de l'accueil. Deux ont rougi a tort - la cascade "ordres en cours"
  // liste evidemment les ordres en cours, dont ECHEANCE-LOINTAINE. La
  // propriete a prouver porte sur ce que la COLONNE retient, pas sur ce que
  // l'ecran contient : mesurer plus large que la propriete fait accuser le
  // produit d'une faute qui n'existe pas.
  const col = async (id) =>
    s.page.evaluate(
      (i) =>
        document.querySelector(`[data-surface="accueil-repos"] [data-colonne="${i}"]`)?.innerText ??
        "",
      id,
    );
  const cLivre = await col("livre");
  const cEcheance = await col("echeance");
  const cSilence = await col("silencieux");

  check(/LIVRE-RECENT/.test(cLivre), "ce qui a ete livre pendant qu'on ne regardait pas est montre");
  check(
    !/LIVRE-TROP-VIEUX/.test(cLivre),
    "un ordre livre il y a 40 h n'est PAS dans la colonne - la fenetre est bornee et annoncee",
  );
  check(/ECHEANCE-PROCHE/.test(cEcheance), "ce qui approche de son echeance est montre");
  check(
    !/ECHEANCE-LOINTAINE/.test(cEcheance),
    "une echeance a 200 h n'est pas dans la colonne - sinon elle ne dit plus 'proche'",
  );
  check(
    !/LIVRE-MAIS-AVEC-ECHEANCE/.test(cEcheance),
    "un ordre DEJA LIVRE ne figure pas dans les echeances - sinon la colonne ne se viderait jamais",
  );
  // ON DISTINGUE LES DEUX LISTES DE LA COLONNE. "Present dans la colonne" ne
  // veut rien dire : les agents non mesures y figurent aussi, et c'est voulu.
  // La propriete est "range parmi les silencieux MESURES".
  const listes = await s.page.evaluate(() => {
    const q = (v) =>
      [
        ...document.querySelectorAll(
          `[data-surface="accueil-repos"] [data-colonne="silencieux"] [data-silence="${v}"]`,
        ),
      ].map((e) => e.innerText.split("\n")[0].trim());
    return { mesures: q("mesure"), nonMesures: q("non-mesure") };
  });
  check(
    listes.mesures.includes("Dormeur"),
    `l'agent silencieux depuis 30 h est range parmi les silencieux MESURES (${listes.mesures.join(", ") || "aucun"})`,
  );
  check(
    !listes.mesures.includes("Vigie") && !listes.nonMesures.includes("Vigie"),
    `l'agent actif il y a 1 h n'apparait dans AUCUNE des deux listes (mesures : ${listes.mesures.join(", ") || "aucun"} / non mesures : ${listes.nonMesures.join(", ") || "aucun"})`,
  );
  check(
    listes.nonMesures.includes("Inconnu") && !listes.mesures.includes("Inconnu"),
    `l'agent sans journal est range en NON MESURE et JAMAIS parmi les silencieux (non mesures : ${listes.nonMesures.join(", ") || "aucun"})`,
  );

  // -------------------------------------------------------------------
  // 3. NON MESURE N'EST PAS SILENCIEUX
  //
  // L'assertion qui porte la regle dure. Un agent sans journal d'activite ne
  // doit pas etre range parmi les silencieux : ce serait affirmer une mesure
  // qu'on n'a pas. Il doit apparaitre, et apparaitre COMME non mesure.
  // -------------------------------------------------------------------
  const rendus = await s.page.evaluate(() => {
    const col = [...document.querySelectorAll('[data-surface="accueil-repos"] [data-colonne]')].find(
      (c) => c.getAttribute("data-colonne") === "silencieux",
    );
    if (!col) return null;
    return {
      texte: col.innerText,
      // Le rendu creux hachure est le vehicule existant du non-mesure.
      // `rk-nm-creux` est la classe du rendu creux hachure, vehicule existant
      // du non-mesure dans tout le produit. On la cible NOMMEMENT plutot que
      // par une heuristique : un selecteur large attraperait n'importe quel
      // svg et verdirait sans rien prouver.
      hachures: col.querySelectorAll(".rk-nm-creux").length,
    };
  });
  check(rendus !== null, "la colonne des silencieux est identifiable");
  check(
    /Inconnu/.test(rendus?.texte ?? ""),
    "l'agent sans journal APPARAIT - le taire ferait croire qu'il va bien",
  );
  check(
    (rendus?.hachures ?? 0) > 0,
    `il est rendu en NON MESURE (${rendus?.hachures ?? 0} rendu(s) creux) et non comme un silence mesure`,
  );

  // -------------------------------------------------------------------
  // 4. AUCUN VERMILLON : ces valeurs sont passives
  // -------------------------------------------------------------------
  const vermillon = await s.page.evaluate(() => {
    const sonde = document.createElement("span");
    sonde.className = "bg-rk-accent";
    document.body.appendChild(sonde);
    const attendu = getComputedStyle(sonde).backgroundColor;
    sonde.remove();
    const repos = document.querySelector('[data-surface="accueil-repos"]');
    if (!repos) return { attendu, fautifs: ["panneau absent"] };
    const fautifs = [...repos.querySelectorAll("*")]
      .filter((e) => {
        const cs = getComputedStyle(e);
        return cs.backgroundColor === attendu || cs.color === attendu;
      })
      .map((e) => e.tagName.toLowerCase() + "." + String(e.className).slice(0, 30));
    return { attendu, fautifs };
  });
  check(
    vermillon.fautifs.length === 0,
    vermillon.fautifs.length === 0
      ? "aucun vermillon dans l'espace au repos - ces valeurs sont passives, pas des appels a l'action"
      : `du vermillon s'est glisse sur une valeur passive : ${vermillon.fautifs.join(", ")}`,
  );

  await s.page.screenshot({ path: path.join(OUT, "accueil-au-repos.png") });
  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.kill();
  tuerPont();
}

done();
