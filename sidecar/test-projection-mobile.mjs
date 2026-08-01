// LA PROJECTION MOBILE D'UN ORDRE NE PEUT PLUS PERDRE UN CHAMP EN SILENCE.
//
// LE DEFAUT QUE CE VECTEUR FERME (mesure du 01/08, le matin meme). La liste
// des champs transportes vers le telephone etait enumeree a la main dans
// `mobile/server.mjs`, et `clos` y manquait : un ordre que l'humain avait
// MARQUE FINI se lisait « livré » sur le telephone pendant que le bureau le
// rangeait en CLOS. Le correctif d'alors a ajoute le champ. Il n'a rien change
// au fait qu'ajouter un champ au moteur et oublier de le transporter ne
// produit RIEN - ni erreur, ni rouge, ni trace.
//
// CE QU'IL JUGE : que toute cle produite par le moteur soit SERVIE ou ECARTEE
// AVEC MOTIF, et que la partition soit confrontee a des cles lues sur des
// ordres REELLEMENT produits - par le vrai superviseur, par le vrai verbe de
// dispatch, a travers la vraie route HTTP. Jamais a une liste ecrite ici : une
// partition comparee a une copie d'elle-meme resterait verte sur un champ
// neuf, et c'est le piege que la cloture des routes nomme deja
// (mobile/expose.mjs:338-343).
//
// TROIS FACONS DE RENDRE UN VERT QUI NE MESURE RIEN, traitees une par une :
//   1. zero ordre lu       -> la cloture rend un manque au lieu de passer (A4)
//   2. le controle incapable de rougir -> on lui donne une cle inconnue et on
//      exige le rouge (A5). Sans ce temoin, « rien a signaler » et « je ne
//      sais pas signaler » rendent le meme vert.
//   3. les cles varieraient d'un ordre a l'autre -> le decor couvre les cinq
//      etats et on exige que les cles soient IDENTIQUES partout (A2). Sans ca,
//      un champ n'existant que sur un ordre bloque ne serait jamais confronte.
//
// FALSIFICATION DIFFERENTIELLE, forme deja retenue dans ce depot : le levier
// est joue dans un process a lui, l'observation honnete dans un autre, et on
// exige d'abord qu'elles DIFFERENT. Une assertion qui juge l'etat sabote dans
// l'absolu continue de passer le jour ou l'honnete vaut deja le mensonge.
//
// Usage : node test-projection-mobile.mjs
//         node test-projection-mobile.mjs --observer <port>   (interne)

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { verifierProjectionOrdre, SERVIS, ECARTES } from "./src/mobile/projection-ordre.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SUP = path.join(__dirname, "src/supervisor.mjs");

// ---------------------------------------------------------------------------
// Observateur : monte un vrai decor, rend ce que le moteur produit et ce que
// la route sert. Meme programme avec ou sans levier ; c'est le parent qui
// compare.
// ---------------------------------------------------------------------------

async function observer(port) {
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "projection-mobile-"));
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  const send = makeWriter(proc.stdin);
  let n = 1;
  const pend = new Map();
  readJsonLines(proc.stdout, (m) => {
    if (typeof m.id !== "number") return;
    const q = pend.get(m.id);
    if (!q) return;
    pend.delete(m.id);
    m.ok ? q.resolve(m.result) : q.reject(new Error(m.error.message));
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = n++;
      pend.set(id, { resolve, reject });
      send({ id, method, params });
    });

  await new Promise((r) => setTimeout(r, 1500));
  await rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
  await rpc("agent.create", { slug: "dev", name: "Dev" });
  await rpc("mobile.start", { port, host: "127.0.0.1" });

  const retour = (order_id, type, payload = {}) =>
    rpc("bus.publish", {
      envelope: { from: "dev", to: "jarvis", type, payload: { order_id, ...payload } },
    });

  // ---- LE DECOR : un ordre par etat du bus, plus les deux pannes.
  //
  // Il est monte par le VRAI verbe de dispatch et les vrais retours. Un decor
  // qui ecrirait les enveloppes a la main testerait son auteur : la forme
  // reelle d'un ordre est celle que le producteur produit, pas celle qu'on
  // croit qu'il produit.
  const envoye = await rpc("order.dispatch", { to: "dev", title: "Jamais accuse" });

  const encours = await rpc("order.dispatch", { to: "dev", title: "Accuse, en cours" });
  await retour(encours.order_id, "order-ack");

  const bloque = await rpc("order.dispatch", { to: "dev", title: "Bloque avec raison" });
  await retour(bloque.order_id, "order-ack");
  await retour(bloque.order_id, "order-blocked", { reason: "il manque la cle de jointure" });

  const livre = await rpc("order.dispatch", { to: "dev", title: "Livre non clos" });
  await retour(livre.order_id, "order-done", { summary: "livre, pas encore regarde" });

  const clos = await rpc("order.dispatch", {
    to: "dev",
    title: "Livre puis clos",
    deadline: "2026-08-15",
    priority: "high",
  });
  await retour(clos.order_id, "order-done", { summary: "resume de livraison" });
  await rpc("order.clore", { order_id: clos.order_id, note: "vu et integre" });

  // AMONT INCONNU : un ordre qui declare attendre ce que le bus n'a jamais vu.
  // Il garde son statut du bus et n'a AUCUNE raison de blocage - c'est
  // exactement le blocage silencieux que la fiche doit rendre visible.
  const orphelin = await rpc("order.dispatch", {
    to: "dev",
    title: "Attend un amont que personne n'a vu",
    depends_on: ["JAMAIS-VU-PAR-LE-BUS"],
  });

  // AVAL : un ordre en attend un autre, donc l'amont porte un chiffre non nul.
  const suivant = await rpc("order.dispatch", {
    to: "dev",
    title: "Attend l'ordre envoye",
    depends_on: [envoye.order_id],
  });

  // ---- CE QUE LE MOTEUR PRODUIT, lu au runtime et non deduit d'un type.
  const moteur = await rpc("order.list");

  // ---- CE QUE LA ROUTE SERT, par le chemin reel : appairage puis HTTP.
  const ouv = await rpc("mobile.appairage.ouvrir");
  const rep = await fetch(`http://127.0.0.1:${port}/api/appairage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: ouv.code, nom: "vecteur-projection" }),
  });
  const jeton = (await rep.json()).jeton;
  const r = await fetch(`http://127.0.0.1:${port}/api/planning`, {
    headers: { "x-roster-appareil": jeton },
  });
  const servi = await r.json();

  proc.stdin.end();
  await new Promise((r2) => proc.on("exit", r2));
  fs.rmSync(WS, { recursive: true, force: true });

  const parId = (liste, id) => liste.find((o) => o.order_id === id) ?? null;
  return {
    ordres: moteur.length,
    statuts: [...new Set(moteur.map((o) => (o.clos ? "clos" : o.status)))].sort(),
    clesParOrdre: moteur.map((o) => Object.keys(o).sort()),
    manques: verifierProjectionOrdre(moteur.flatMap(Object.keys)),
    servi: {
      clos: parId(servi, clos.order_id),
      bloque: parId(servi, bloque.order_id),
      orphelin: parId(servi, orphelin.order_id),
      amont: parId(servi, envoye.order_id),
    },
    moteurClos: parId(moteur, clos.order_id),
    suivant: suivant.order_id,
  };
}

if (process.argv.includes("--observer")) {
  const port = Number(process.argv[process.argv.indexOf("--observer") + 1]);
  const vue = await observer(port);
  process.stdout.write("\n@@VUE@@" + JSON.stringify(vue) + "@@FIN@@\n");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Parent
// ---------------------------------------------------------------------------

let echecs = 0;
const check = (cond, libelle) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
};

function lancer(sabotage, port) {
  const env = { ...process.env };
  if (sabotage) env.ROSTER_SABOTAGE = sabotage;
  else delete env.ROSTER_SABOTAGE;
  const r = spawnSync("node", [__filename, "--observer", String(port)], {
    encoding: "utf8",
    env,
    timeout: 90_000,
  });
  const m = /@@VUE@@([\s\S]*?)@@FIN@@/.exec(r.stdout ?? "");
  if (!m) {
    console.error(r.stdout, r.stderr);
    throw new Error(`observateur muet (sabotage=${sabotage ?? "aucun"})`);
  }
  return JSON.parse(m[1]);
}

console.log("--- A. Le decor produit de quoi juger ---");
const h = lancer(null, 8896);

check(h.ordres === 7, `A1 : sept ordres produits par le vrai dispatch (${h.ordres})`);

// LES CINQ ETATS. Sans cette couverture, un champ qui n'existerait que sur un
// ordre bloque ne serait jamais confronte a la partition.
const attendus = ["acked", "blocked", "clos", "dispatched", "done"];
check(
  attendus.every((s) => h.statuts.includes(s)),
  `A2a : les cinq etats sont couverts (${h.statuts.join(", ")})`
);

// ET LA MESURE QUI REND CETTE COUVERTURE CONCLUANTE : les cles ne dependent
// PAS de l'etat. C'est structurel - un ordre est construit une seule fois
// (aggregate.mjs:133) et les retours n'assignent que des cles existantes -
// mais une propriete structurelle doit dire par quel autre moyen elle a ete
// verifiee. Ici : par comparaison des cles de sept ordres dans cinq etats.
const reference = h.clesParOrdre[0].join(",");
check(
  h.clesParOrdre.every((c) => c.join(",") === reference),
  "A2b : tous les ordres portent exactement les memes cles, quel que soit leur etat"
);

console.log("\n--- B. La cloture de la projection ---");

check(
  h.manques.length === 0,
  `B1 : toute cle produite est servie ou ecartee avec motif${
    h.manques.length ? "\n     " + h.manques.join("\n     ") : ""
  }`
);

// LE CONTROLE SAIT ROUGIR. Sans ce temoin, « aucun manque » et « ce controle
// est incapable de nommer un manque » rendent le meme vert. On force la
// branche par une cle inconnue, pas en cassant la partition reelle.
const avecIntrus = verifierProjectionOrdre([...h.clesParOrdre[0], "champ_neuf_du_moteur"]);
check(
  avecIntrus.some((m) => m.includes("champ_neuf_du_moteur")),
  "B2 : TEMOIN - une cle produite et non classee est NOMMEE par le controle"
);

// UNE PREUVE PORTANT SUR ZERO ELEMENT DOIT ECHOUER. Le bus de production etait
// vide six heures avant l'ecriture de ce vecteur : le cas n'est pas theorique.
check(
  verifierProjectionOrdre([]).length > 0,
  "B3 : zero cle lue rend un MANQUE, jamais un vert - « tout est declare » et « je n'ai rien regarde » ne se ressemblent pas"
);

check(
  Object.values(ECARTES).every((motif) => motif && motif.trim().length > 40),
  `B4 : chacun des ${Object.keys(ECARTES).length} champs ecartes porte un motif ecrit`
);

console.log("\n--- C. Ce que le telephone recoit vraiment ---");

const c = h.servi.clos;
check(!!c, "C0 : l'ordre clos est present dans la charge servie");
// LES VALEURS, PAS LA PRESENCE. Un champ present et faux satisferait une
// assertion d'existence : on confronte au moteur, cle par cle.
check(c?.acked_at === null && c?.done_at === h.moteurClos.done_at, "C1 : la chronologie porte les instants du moteur");
check(c?.summary === "resume de livraison", "C2 : le resume de livraison arrive");
check(c?.deadline === "2026-08-15", "C3 : l'echeance arrive");
check(c?.clos?.note === "vu et integre", "C4 : la note de cloture arrive - c'est du texte ecrit par Matteo lui-meme");
check(c?.clos?.at === h.moteurClos.clos.at, "C5 : l'instant de cloture est celui du moteur");
check(c?.cycle === null, "C6 : le champ cycle est transporte (null ici, cf rapport)");
check(Array.isArray(c?.amont_inconnu), "C7 : le champ amont_inconnu est transporte");

const b = h.servi.bloque;
check(
  b?.raison_blocage === "il manque la cle de jointure" && typeof b?.blocked_at === "string",
  "C8 : un ordre bloque porte sa raison ET l'instant du blocage"
);

const orph = h.servi.orphelin;
check(
  orph?.amont_inconnu?.includes("JAMAIS-VU-PAR-LE-BUS"),
  "C9 : un amont que le bus n'a jamais vu est NOMME sur le telephone"
);
check(
  orph?.raison_blocage === null && orph?.status !== "blocked",
  "C10 : et il garde le statut du bus sans raison de blocage - c'est pour ca qu'il fallait le transporter"
);

check(h.servi.amont?.aval_bloque === 1, `C11 : le chiffre de l'aval arrive (${h.servi.amont?.aval_bloque})`);

// TEMOIN DE MINIMISATION : ce qui est ecarte ne doit pas arriver par accident.
// Sans lui, « la partition est respectee » et « on sert tout » se ressemblent.
check(
  Object.keys(ECARTES).every((cle) => !(cle in (c ?? {}))),
  `C12 : TEMOIN - aucun champ ecarte (${Object.keys(ECARTES).join(", ")}) n'arrive sur le telephone`
);

console.log("\n--- D. Falsification : la cloture prouve qu'elle sait echouer ---");

const s = lancer("projection-champ-retire", 8894);

check(
  JSON.stringify(s.manques) !== JSON.stringify(h.manques),
  "D1 : l'observation sabotee DIFFERE de l'honnete - sans quoi l'assertion suivante ne mesure rien"
);
check(
  s.manques.some((m) => m.includes("summary")),
  `D2 : un champ retiré de la projection est NOMME par la cloture${
    s.manques.length ? "\n     " + s.manques.join("\n     ") : " (aucun manque rendu)"
  }`
);
check(
  s.servi.clos && !("summary" in s.servi.clos),
  "D3 : et le levier a bien casse ce qu'il annonce - le champ a reellement quitte la charge servie"
);

console.log(
  `\nPROJECTION MOBILE : ${Object.keys(SERVIS).length} cles servies, ` +
    `${Object.keys(ECARTES).length} ecartees.`
);
console.log(echecs === 0 ? "PROJECTION MOBILE : PASS" : `PROJECTION MOBILE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
