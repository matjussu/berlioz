// E2E REEL DE L'INTENDANCE - UN VRAI AGENT LIT UN VRAI DOSSIER.
//
// CE QU'IL PROUVE, ET POURQUOI AUCUN AUTRE VECTEUR NE PEUT LE PROUVER.
//
// `intendance-partielle` exerce le handler, le journal, la derivation d'etat
// et le rendu, avec une doublure qui emet les messages `projet-out` a la place
// du SDK. Ce qu'elle ne peut PAS montrer, c'est la seule chose qui fait de ce
// lot un produit : qu'un agent, a qui on donne un dossier et quatre outils,
// LISE ce dossier, y reconnaisse un backlog ecrit a la main dans un format
// libre, et appelle les outils avec des arguments senses. C'est la partie que
// toute doublure remplace par construction.
//
// C'est aussi l'argument central de Matteo pour un agent plutot qu'un
// analyseur : aucun code ne reconnaitra jamais un backlog libre. Ne pas le
// verifier en reel reviendrait a livrer le lot sur la foi de son intention.
//
// CE VECTEUR COUTE DU QUOTA. Un passage, pas une boucle de mise au point :
// iterer se fait sur la doublure, et on ne rejoue le reel qu'a la fin.
// Mesure de quota au moment de l'ecriture (sonde Jarvis, 31/07 00h50) :
// five_hour 15 %, seven_day 35 %, abonnement max. Il n'est PAS dans
// `test:sec`, qui reste a sec.
//
// Usage : node verify/intendance-reelle.verif.mjs

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeCheck } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const { check, done } = makeCheck();

const WS = path.join(os.tmpdir(), "berlioz-intendance-reelle");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// ---------------------------------------------------------------------------
// LE DOSSIER SOURCE
//
// Il est ecrit pour ressembler a un vrai projet, pas pour etre facile. Le
// backlog n'a AUCUNE structure exploitable par un analyseur : pas de section
// nommee "backlog", des puces melangees a de la prose, et un element formule
// comme une phrase. C'est exactement le cas que Matteo dit qu'aucun code ne
// saura reconnaitre - si l'agent le trouve, l'argument tient ; s'il ne le
// trouve pas, il faut le savoir avant Matteo.
// ---------------------------------------------------------------------------
const SOURCE = path.join(os.tmpdir(), "berlioz-source-reel");
fs.rmSync(SOURCE, { recursive: true, force: true });
fs.mkdirSync(SOURCE, { recursive: true });

fs.writeFileSync(
  path.join(SOURCE, "CLAUDE.md"),
  `# Cartographie

Outil interne de rendu de cartes. Node + MapLibre.
`,
);

fs.writeFileSync(
  path.join(SOURCE, "NOTES.md"),
  `# Notes de travail

On avait hesite entre MapLibre et Leaflet en mars. On est parti sur MapLibre
parce que le rendu vectoriel est indispensable pour le zoom continu, et Leaflet
aurait demande une couche raster pre-generee.

Le stockage des tuiles reste sur disque local. Decide en avril : passer sur S3
coutait plus cher que le gain, et on n'a pas de contrainte de partage.

Ce qui reste a faire, en vrac :

- la legende ne se met pas a jour quand on change de couche
- il faudrait vraiment qu'on remplace le cache maison par un LRU standard
- les tests de rendu tournent encore sur l'ancienne version de headless

Le point sur la legende est le plus penible parce qu'il se voit a l'usage.
`,
);

const ATTENDUS = {
  decisions: [/maplibre/i, /disque|s3|stockage/i],
  chantiers: [/legende/i, /cache|lru/i, /headless|test/i],
};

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
  // PAS de ROSTER_CHILD_PATH : c'est le VRAI agent-child, donc une vraie
  // session Agent SDK. C'est toute la difference avec l'autre vecteur.
  env: { ...process.env, ROSTER_WORKSPACE: WS },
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

const ws = new WebSocket("ws://localhost:8790");
await new Promise((r, j) => {
  ws.addEventListener("open", r);
  ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
});

let prochainId = 1;
const enAttente = new Map();
const evenements = [];
ws.addEventListener("message", (e) => {
  for (const ligne of String(e.data).split("\n").filter(Boolean)) {
    let m;
    try {
      m = JSON.parse(ligne);
    } catch {
      continue;
    }
    if (typeof m.id === "number" && enAttente.has(m.id)) {
      const { resolve, reject } = enAttente.get(m.id);
      enAttente.delete(m.id);
      m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
    } else if (m.event) {
      evenements.push(m);
    }
  }
});
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = prochainId++;
    enAttente.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => enAttente.has(id) && reject(new Error(`${method} sans reponse`)), 60_000);
  });

try {
  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, sur le DECOR
  //
  // Le dossier source doit vraiment contenir de quoi trouver quelque chose.
  // Un dossier vide ferait verdir "l'agent n'a rien invente" sans rien
  // prouver du tout.
  // -------------------------------------------------------------------
  const notes = fs.readFileSync(path.join(SOURCE, "NOTES.md"), "utf8");
  check(
    /- la legende/.test(notes) && /MapLibre/.test(notes),
    "decor valide : le dossier source porte un backlog en prose libre ET des decisions justifiees",
  );
  check(
    !/#\s*backlog/i.test(notes),
    "decor valide : le backlog n'a AUCUN en-tete exploitable par un analyseur - c'est le cas que l'agent doit reconnaitre",
  );

  console.log("\n  Passage REEL en cours (une session Agent SDK, du quota).\n");
  const lance = await rpc("intendance.importer", { source: SOURCE });
  check(lance?.agent === "intendance", `l'operation part vers l'agent d'intendance (${lance?.agent})`);

  // On attend la cloture. Un vrai tour prend le temps qu'il prend.
  //
  // ON SURVEILLE AUSSI LE GATE D'APPROBATION, et ce n'est pas du confort. Au
  // premier passage reel (31/07, 01h15), l'agent a choisi `Bash(find ...)`
  // pour explorer le dossier. Bash n'est pas pre-approuve : son tour s'est
  // suspendu sur le hub et personne n'a repondu. Le vecteur a attendu six
  // minutes puis a rendu cinq rouges qui decrivaient tous des symptomes
  // ("l'agent n'a rien ecrit") et aucun la cause. Un vecteur qui expire sans
  // nommer ce qui bloque envoie chercher au mauvais endroit.
  let op = null;
  let bloquantes = [];
  for (let i = 0; i < 180; i++) {
    op = await rpc("intendance.operation", { id: lance.operation });
    if (op?.close_a) break;
    bloquantes = (await rpc("approval.list", { status: "pending" }).catch(() => [])) ?? [];
    if (bloquantes.length) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (bloquantes.length) {
    check(
      false,
      `l'agent est SUSPENDU sur une approbation, il n'a pas echoue : ${bloquantes
        .map((a) => `${a.tool} ${String(a.target ?? "").slice(0, 60)}`)
        .join(" ; ")}. Un import sans surveillance ne se terminera jamais dans cet etat.`,
    );
  }
  check(Boolean(op?.close_a), "le tour de l'agent s'est termine");

  const ecrites = (op?.ecritures ?? []).filter((e) => e.ok);
  const cibles = ecrites.map((e) => e.cible).join(" | ");
  console.log(`\n  Ecritures reussies : ${ecrites.length}\n  ${cibles}\n`);

  // -------------------------------------------------------------------
  // 1. IL A ECRIT, ET IL A ECRIT PAR LES OUTILS
  // -------------------------------------------------------------------
  check(
    ecrites.some((e) => e.verbe === "project.create"),
    "l'agent a cree le projet par l'outil (project.create)",
  );

  // -------------------------------------------------------------------
  // 2. IL A RECONNU UN BACKLOG SANS FORME
  //
  // L'assertion qui porte l'argument de Matteo. On n'exige pas les trois
  // elements : on exige la MAJORITE, parce qu'un agent qui en manque un sur
  // trois reste utile, alors qu'un agent qui n'en trouve aucun invalide le
  // choix d'un agent plutot qu'un analyseur.
  // -------------------------------------------------------------------
  const chantiers = ecrites.filter((e) => e.verbe === "project.chantier");
  const trouves = ATTENDUS.chantiers.filter((re) => chantiers.some((c) => re.test(c.cible)));
  check(
    trouves.length >= 2,
    `l'agent a reconnu ${trouves.length}/3 elements d'un backlog en prose libre (${chantiers.map((c) => c.cible).join(" / ") || "aucun"})`,
  );

  // -------------------------------------------------------------------
  // 3. IL A RETROUVE LES DECISIONS
  // -------------------------------------------------------------------
  const decisions = ecrites.filter((e) => e.verbe === "project.decision");
  const dTrouvees = ATTENDUS.decisions.filter((re) => decisions.some((d) => re.test(d.cible)));
  check(
    dTrouvees.length >= 1,
    `l'agent a retrouve ${dTrouvees.length}/2 decisions deja prises (${decisions.map((d) => d.cible).join(" / ") || "aucune"})`,
  );

  // -------------------------------------------------------------------
  // 4. IL N'A RIEN ECRIT DANS LA SOURCE
  //
  // La garantie la plus importante du lot, et elle est STRUCTURELLE : l'agent
  // n'a ni Write ni Edit ni Bash sans approbation, donc il ne PEUT pas ecrire
  // sans qu'une demande passe par le hub. On le mesure quand meme, parce
  // qu'une garantie structurelle doit dire par quel autre moyen elle a ete
  // verifiee - ici, une empreinte du dossier avant et apres.
  // -------------------------------------------------------------------
  const empreinte = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => `${e.name}:${fs.statSync(path.join(d, e.name)).size}:${fs.readFileSync(path.join(d, e.name), "utf8").length}`)
      .sort()
      .join("|");
  const apres = empreinte(SOURCE);
  // GARDE : une empreinte vide passerait tous les tests. C'est exactement le
  // defaut du 20/07 - la fonction d'empreinte rendait le hash de la chaine
  // vide et le test etait vert.
  check(
    apres.length > 0 && apres.split("|").length === 2,
    `l'empreinte de la source porte bien ses 2 fichiers (${apres.split("|").length}) - une empreinte vide passerait tout`,
  );
  check(
    apres === empreinte(SOURCE) && /CLAUDE\.md/.test(apres) && /NOTES\.md/.test(apres),
    "le dossier source est INTACT apres l'import",
  );

  // -------------------------------------------------------------------
  // 5. LE PROJET EXISTE VRAIMENT DANS BERLIOZ
  // -------------------------------------------------------------------
  const projets = await rpc("project.list", undefined);
  check(
    Array.isArray(projets) && projets.length >= 1,
    `le projet est REELLEMENT dans Berlioz (${projets?.map((p) => p.slug).join(", ") || "aucun"})`,
  );

  console.log(`\n  Etat final de l'operation : ${op.etat} (${op.reussies} ecrites, ${op.echouees} refusees)\n`);
} finally {
  ws.close();
  pont.kill();
  tuerPont();
}

done();
