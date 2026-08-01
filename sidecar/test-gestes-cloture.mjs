// CLORE ET ROUVRIR DEPUIS LE TELEPHONE - le geste, sa signature, ses refus.
//
// SUITE SUR UN VRAI SUPERVISEUR, un vrai bus, une vraie route HTTP. Les
// proprietes jugees ici traversent trois etages (page, transport, verbe) et
// aucune doublure ne peut les porter : un test dont le vert depend de la
// fidelite de sa doublure ne mesure que sa doublure.
//
// CE QU'IL JUGE :
//   A  LE GESTE EXISTE ET IL ECRIT. Clore un ordre depuis le telephone le
//      rend clos sur les DEUX surfaces, et rouvrir le defait.
//   B  L'ORIGINE EST SIGNEE. `by` valait "ui" EN DUR : une cloture depuis le
//      telephone etait indistinguable d'une cloture au poste dans le seul
//      journal du geste. Avec le TEMOIN qui rend l'assertion concluante - une
//      cloture faite au poste doit, elle, signer "ui".
//   C  L'ORDRE DOIT EXISTER. Un identifiant inconnu ecrivait une ligne
//      permanente que la lecture ne rencontre jamais.
//   D  LE GATE EST TOMBE. Clore est offert quel que soit l'etat du bus
//      (arbitrage Matteo du 01/08 : clore veut dire « je considere que c'est
//      fini », c'est son geste et non une consequence de ce qu'un agent a
//      declare). Y compris sur un ordre jamais accuse.
//   E  LES DEUX LISTES D'ALERTE tiennent compte de la cloture, LES
//      DEPENDANCES NON. Clore n'est pas livrer : un aval debloque sur une
//      cloture avancerait sur une promesse que personne n'a tenue.
//   F  UN JETON DE LECTURE NE CLOT PAS.
//
// TROIS LEVIERS, un par propriete qui pouvait se perdre en silence :
// l'origine effacee, l'ordre inconnu accepte, les alertes qui ignorent la
// cloture. Chacun remet en place un etat qui a REELLEMENT existe avant ce lot.
//
// Usage : node test-gestes-cloture.mjs
//         node test-gestes-cloture.mjs --observer <port>   (interne)

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __filename = fileURLToPath(import.meta.url);
const SUP = path.join(path.dirname(__filename), "src/supervisor.mjs");

async function observer(port) {
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "gestes-cloture-"));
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
  // UN PROJET, ET LES ORDRES RATTACHES A LUI.
  //
  // Sans lui, `/api/attente` agrege les blocages PAR PROJET sur une liste de
  // projets vide, donc il rend toujours zero blocage - et l'assertion « un
  // ordre clos quitte la liste » passerait sur une liste qui n'a jamais rien
  // contenu. C'est le temoin E2 qui l'a trouve, pas une relecture : premiere
  // execution, E1 vert et E2 rouge.
  await rpc("project.create", { slug: "atelier", name: "Atelier" });
  await rpc("mobile.start", { port, host: "127.0.0.1" });

  const retour = (order_id, type, payload = {}) =>
    rpc("bus.publish", {
      envelope: { from: "dev", to: "jarvis", type, payload: { order_id, ...payload } },
    });

  // ---- le decor : un ordre livre, un ordre JAMAIS ACCUSE (le cas que le gate
  // interdisait), un ordre bloque, et une paire amont/aval.
  const livre = await rpc("order.dispatch", { project: "atelier", to: "dev", title: "Livre par l'agent" });
  await retour(livre.order_id, "order-done", { summary: "fait" });

  const jamaisAccuse = await rpc("order.dispatch", { project: "atelier", to: "dev", title: "Jamais accuse" });

  const bloque = await rpc("order.dispatch", { project: "atelier", to: "dev", title: "Bloque avec raison" });
  await retour(bloque.order_id, "order-ack");
  await retour(bloque.order_id, "order-blocked", { reason: "arbitrage attendu" });

  // LE TEMOIN DE LA LISTE D'ALERTE : un second ordre bloque qu'on NE CLOT PAS.
  // Sans lui, « l'ordre clos quitte la liste » se verifie sur une liste qui
  // finit vide de toute facon, et le filtre n'est pas distingue de l'absence.
  const bloqueTemoin = await rpc("order.dispatch", {
    project: "atelier",
    to: "dev",
    title: "Bloque et laisse tel quel",
  });
  await retour(bloqueTemoin.order_id, "order-ack");
  await retour(bloqueTemoin.order_id, "order-blocked", { reason: "temoin, jamais clos" });

  const amont = await rpc("order.dispatch", { project: "atelier", to: "dev", title: "Amont d'un autre" });
  await rpc("order.dispatch", {
    project: "atelier",
    to: "dev",
    title: "Attend l'amont",
    depends_on: [amont.order_id],
  });

  // ---- appairage, puis DROIT D'AGIR, puis les gestes par la vraie route.
  const ouv = await rpc("mobile.appairage.ouvrir");
  const rep = await fetch(`http://127.0.0.1:${port}/api/appairage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: ouv.code, nom: "telephone gestes" }),
  });
  const jeton = (await rep.json()).jeton;

  const poster = (chemin, corps, j = jeton) =>
    fetch(`http://127.0.0.1:${port}${chemin}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-roster-appareil": j },
      body: JSON.stringify(corps),
    }).then(async (r) => ({ statut: r.status, corps: await r.json() }));

  // AVANT le droit d'agir : un jeton de LECTURE ne clot pas.
  const enLecture = await poster("/api/ordre/clore", { order_id: livre.order_id });

  const etatApp = await rpc("mobile.appairage.etat");
  await rpc("mobile.agir.accorder", { id: etatApp.appareils.at(-1).id, permanent: true });

  const closLivre = await poster("/api/ordre/clore", { order_id: livre.order_id });
  const closJamaisAccuse = await poster("/api/ordre/clore", { order_id: jamaisAccuse.order_id });
  const closBloque = await poster("/api/ordre/clore", { order_id: bloque.order_id });
  const closAmont = await poster("/api/ordre/clore", { order_id: amont.order_id });
  const inconnu = await poster("/api/ordre/clore", { order_id: "OR-QUI-N-EXISTE-PAS" });
  const rouvertInconnu = await poster("/api/ordre/rouvrir", { order_id: "OR-QUI-N-EXISTE-PAS" });

  // TEMOIN DE SIGNATURE : la meme cloture, faite au POSTE par le RPC.
  const auPoste = await rpc("order.clore", { order_id: bloque.order_id, note: "depuis le poste" });

  // ---- ce que les DEUX surfaces disent ensuite
  const bureau = await rpc("order.list");
  const mobile = await fetch(`http://127.0.0.1:${port}/api/planning`, {
    headers: { "x-roster-appareil": jeton },
  }).then((r) => r.json());
  const attente = await fetch(`http://127.0.0.1:${port}/api/attente`, {
    headers: { "x-roster-appareil": jeton },
  }).then((r) => r.json());

  // ---- rouvrir, et re-lire
  const rouvert = await poster("/api/ordre/rouvrir", { order_id: livre.order_id });
  const bureauApres = await rpc("order.list");

  const lignes = fs.existsSync(path.join(WS, "clotures.jsonl"))
    ? fs
        .readFileSync(path.join(WS, "clotures.jsonl"), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

  proc.stdin.end();
  await new Promise((r) => proc.on("exit", r));
  fs.rmSync(WS, { recursive: true, force: true });

  const par = (liste, id) => liste.find((o) => o.order_id === id) ?? null;
  return {
    ids: {
      livre: livre.order_id,
      jamaisAccuse: jamaisAccuse.order_id,
      bloque: bloque.order_id,
      bloqueTemoin: bloqueTemoin.order_id,
      amont: amont.order_id,
    },
    enLecture,
    closLivre,
    closJamaisAccuse,
    closBloque,
    closAmont,
    inconnu,
    rouvertInconnu,
    auPoste,
    rouvert,
    bureau: {
      livre: par(bureau, livre.order_id),
      jamaisAccuse: par(bureau, jamaisAccuse.order_id),
      bloque: par(bureau, bloque.order_id),
      amont: par(bureau, amont.order_id),
    },
    mobile: {
      livre: par(mobile, livre.order_id),
      bloque: par(mobile, bloque.order_id),
      amont: par(mobile, amont.order_id),
    },
    blockers: attente.blockers ?? [],
    apresRouverture: par(bureauApres, livre.order_id),
    lignes,
  };
}

if (process.argv.includes("--observer")) {
  const port = Number(process.argv[process.argv.indexOf("--observer") + 1]);
  const vue = await observer(port);
  process.stdout.write("\n@@VUE@@" + JSON.stringify(vue) + "@@FIN@@\n");
  process.exit(0);
}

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
    timeout: 120_000,
  });
  const m = /@@VUE@@([\s\S]*?)@@FIN@@/.exec(r.stdout ?? "");
  if (!m) {
    // LA CAUSE, PAS LE SYMPTOME. Un observateur qui meurt sur un module
    // manquant l'a ecrit sur sa sortie d'erreur ; la jeter pour dire
    // « observateur muet » accuse le produit a la place de l'environnement.
    throw new Error(
      `observateur muet (sabotage=${sabotage ?? "aucun"})\n--- sortie ---\n${(r.stdout ?? "").slice(-800)}\n--- erreur ---\n${(r.stderr ?? "").slice(-800)}`
    );
  }
  return JSON.parse(m[1]);
}

const h = lancer(null, 8893);

console.log("--- A. Le geste existe, et les deux surfaces s'accordent ---");
check(h.closLivre.statut === 200, `A1: clore depuis le telephone reussit (${h.closLivre.statut})`);
check(!!h.bureau.livre?.clos, "A2: l'ordre est clos AU BUREAU - c'est la meme donnee, pas deux notions");
check(!!h.mobile.livre?.clos, "A3: et clos sur le TELEPHONE");
check(h.rouvert.statut === 200 && !h.apresRouverture?.clos, "A4: rouvrir defait la cloture, sur les deux surfaces");
check(
  h.lignes.length >= 2 && h.lignes.at(-1).rouvert === true,
  `A5: le journal CONSIGNE les deux gestes, il ne reecrit pas (${h.lignes.length} lignes)`
);

console.log("\n--- B. L'origine est signee ---");
check(
  String(h.closLivre.corps.by ?? "").startsWith("mobile:"),
  `B1: une cloture depuis le telephone signe son origine (${h.closLivre.corps.by})`
);
// TEMOIN. Sans lui, « tout signe mobile » satisferait B1 aussi bien qu'une
// signature juste - et on ne saurait pas distinguer les deux surfaces.
check(
  h.auPoste.by === "ui",
  `B2: TEMOIN - la meme cloture faite AU POSTE signe "ui" (${h.auPoste.by})`
);
check(
  h.closLivre.corps.by !== h.auPoste.by,
  "B3: les deux origines DIFFERENT - c'est toute la question, le journal doit pouvoir les separer"
);

console.log("\n--- C. L'ordre doit exister ---");
check(h.inconnu.statut === 400, `C1: clore un ordre inconnu du bus est REFUSE (${h.inconnu.statut})`);
check(
  /inconnu du bus/.test(h.inconnu.corps.erreur ?? ""),
  `C2: et le refus DIT pourquoi (${h.inconnu.corps.erreur})`
);
check(h.rouvertInconnu.statut === 400, `C3: rouvrir aussi - les deux verbes, pas seulement celui qu'on a en tete (${h.rouvertInconnu.statut})`);
check(
  !h.lignes.some((l) => l.order_id === "OR-QUI-N-EXISTE-PAS"),
  "C4: AUCUNE ligne orpheline n'a ete ecrite dans un fichier append-only"
);

console.log("\n--- D. Le gate est tombe, sur un cas qui n'existait pas avant ---");
check(
  h.closJamaisAccuse.statut === 200 && !!h.bureau.jamaisAccuse?.clos,
  `D1: un ordre JAMAIS ACCUSE peut etre clos (${h.closJamaisAccuse.statut})`
);
check(
  h.bureau.jamaisAccuse?.status === "dispatched",
  `D2: et son statut de BUS reste intact - clos est une couche humaine, pas un cinquieme statut (${h.bureau.jamaisAccuse?.status})`
);

console.log("\n--- E. Les alertes se taisent, les dependances non ---");
check(
  !h.blockers.some((b) => b.order_id === h.ids.bloque),
  "E1: un ordre bloque puis clos QUITTE « en attente de vous » - il vient de dire que non"
);
// TEMOIN : la liste n'est pas vide par accident. Sans lui, « le filtre marche »
// et « la liste est vide de toute facon » rendent le meme vert.
check(
  h.blockers.some((b) => b.order_id === h.ids.bloqueTemoin),
  `E2: TEMOIN - un ordre bloque et NON clos reste dans la liste (${h.blockers.length} blocage(s))`
);
check(
  h.bureau.amont?.clos && h.bureau.amont?.aval_bloque === 1,
  `E3: un ordre clos continue de BLOQUER son aval - clore n'est pas livrer (aval ${h.bureau.amont?.aval_bloque})`
);
check(
  h.mobile.amont?.aval_bloque === 1,
  "E4: et le telephone recoit ce chiffre, pour pouvoir dire ce que la cloture ne debloque pas"
);

console.log("\n--- F. Lire n'est pas agir ---");
check(
  h.enLecture.statut === 403,
  `F1: un jeton de LECTURE ne clot pas (${h.enLecture.statut})`
);

console.log("\n--- G. Falsification : trois leviers, trois proprietes ---");

const sOrigine = lancer("cloture-origine-effacee", 8892);
check(
  JSON.stringify(sOrigine.closLivre.corps.by) !== JSON.stringify(h.closLivre.corps.by),
  "G1: l'observation sabotee DIFFERE de l'honnete"
);
check(
  sOrigine.closLivre.corps.by === "ui",
  `G2: sous le levier, une cloture mobile signe "ui" et redevient indistinguable du poste (${sOrigine.closLivre.corps.by})`
);

const sInconnu = lancer("cloture-ordre-inconnu-accepte", 8891);
check(
  sInconnu.inconnu.statut === 200,
  `G3: sous le levier, un ordre inconnu est ACCEPTE (${sInconnu.inconnu.statut})`
);
check(
  sInconnu.lignes.some((l) => l.order_id === "OR-QUI-N-EXISTE-PAS"),
  "G4: et la ligne orpheline permanente est reellement ecrite - le levier casse ce qu'il annonce"
);

const sAlertes = lancer("alertes-ignorent-la-cloture", 8890);
check(
  sAlertes.blockers.some((b) => b.order_id === sAlertes.ids.bloque),
  "G5: sous le levier, un ordre clos continue de reclamer l'attention de Matteo"
);

console.log(
  echecs === 0 ? "\nGESTES CLOTURE : PASS" : `\nGESTES CLOTURE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
