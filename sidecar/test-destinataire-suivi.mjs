// VECTEUR DU DESTINATAIRE SUIVI (lot 2, 01/08).
//
// LA PROPRIETE : un destinataire peut etre SUIVI sans jamais etre EXECUTE. Un
// ordre qui lui est adresse entre dans le bus, se voit dans les digests, porte
// les memes statuts que les autres, et n'est jamais pris par le superviseur.
//
// POURQUOI ELLE NE TIENT PAR AUCUNE GARDE, et pourquoi c'est une bonne
// nouvelle. Elle tient par un DOSSIER : `startAgent` exige
// `WORKSPACE/agents/<slug>/` et jette `agent inconnu` sinon ; `agent.list` lit
// ce meme dossier ; `deliverToAgent` sort faute d'entree au registre ; et
// `bus.publish` ne notifie qu'un ABONNE, or on ne s'abonne qu'en demarrant. La
// borne est donc dans le seul endroit que TOUS les chemins de lancement
// traversent, pas dans chacun des appelants.
//
// LE REVERS, ET C'EST LUI QUI JUSTIFIE CE FICHIER. Une garantie structurelle
// ne montre pas spontanement qu'elle sait manquer : elle est vraie tant que
// personne ne deplace le dossier, et rien ne le dit. Le levier
// `suivi-enregistre-comme-agent` la casse pour de vrai - il enregistre le
// destinataire comme un agent COMPLET, `agent.json` compris, donc reellement
// lancable. C'est exactement la main distraite qui range au mauvais endroit,
// et `ensureWorkspace` la suivra au redemarrage suivant.
//
// CE QUE CE VECTEUR COUTE, et la premiere version de cette phrase etait
// fausse. Elle disait « a sec, aucune session SDK, aucun quota ». Mesure :
//
//   - en NOMINAL, une session est bien ouverte, celle du temoin S7 - il faut
//     un vrai lancement pour prouver que l'instrument sait lancer, sinon
//     « rien n'a ete lance » ne se distingue pas de « rien ne peut l'etre ».
//     Elle est refermee aussitot et ne recoit aucune enveloppe.
//   - sous SABOTAGE, une seconde session s'ouvre, celle du destinataire
//     devenu lancable, et elle RECOIT son ordre en attente (S5b). C'est le
//     cout reel du defaut, et le mesurer est justement l'interet du run.
//
// Donc : deux processus enfants, un tour de modele sous sabotage. Le dire
// plutot que d'annoncer un cout nul qu'un lecteur decouvrirait sur sa facture.
//
// Usage :
//   node test-destinataire-suivi.mjs
//   ROSTER_SABOTAGE=suivi-enregistre-comme-agent node test-destinataire-suivi.mjs
//     -> DOIT rougir. Le script sort en code 1 si le sabotage NE casse RIEN.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { buildDigest } from "./src/projects/aggregate.mjs";
import { ensureProject } from "./src/projects/model.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-suivi-"));

const SABOTE = (process.env.ROSTER_SABOTAGE ?? "").includes(
  "suivi-enregistre-comme-agent"
);

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

class Sup {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    });
    return this.wait((m) => m.event === "supervisor.ready", 10_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  wait(pred, ms = 15_000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${label}`)), ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const SUIVI = "claudette";
let s = new Sup();
await s.start();
ensureProject(WS, "berlioz", { name: "Berlioz" });

try {
  // ------------------------------------------------------------------
  // S0 - CONTROLE D'INSTRUMENT. Le sabotage a-t-il seulement pris ?
  //
  // Sans ce controle, un run sabote dont la variable d'environnement n'aurait
  // pas ete transmise afficherait « tout est vert » et se lirait comme une
  // falsification reussie, alors qu'il n'aurait rien sabote du tout. C'est le
  // mode d'echec du vecteur qui ne rougit pas parce qu'il n'a rien charge.
  // ------------------------------------------------------------------
  const dossierAgent = fs.existsSync(path.join(WS, "agents", SUIVI));
  check(
    SABOTE ? dossierAgent : !dossierAgent,
    `S0 (instrument): le sabotage ${SABOTE ? "A" : "n'a pas"} deplace le dossier ` +
      `(agents/${SUIVI} present=${dossierAgent})`
  );

  // ------------------------------------------------------------------
  // S1 - LE DESTINATAIRE EST ACCEPTE PAR LA PORTE DE L'ORDRE.
  // `dispatcherOrdre` refuse un destinataire non enregistre. C'est la seule
  // raison pour laquelle ce lot existe : sans enregistrement, la double
  // ecriture de Jarvis ne peut pas exister.
  // ------------------------------------------------------------------
  let ordre = null;
  let refus = null;
  try {
    ordre = await s.rpc("order.dispatch", {
      to: SUIVI,
      title: "Un vrai ordre pose au destinataire suivi",
      project: "berlioz",
      priority: "high",
    });
  } catch (e) {
    refus = e.message;
  }
  check(
    ordre !== null,
    `S1: order.dispatch accepte le destinataire suivi (refus=${refus ?? "aucun"})`
  );

  // ------------------------------------------------------------------
  // S2 - L'ORDRE EST ECRIT DANS SON INBOX, et au bon endroit.
  // On lit le DISQUE, pas la reponse du RPC : la reponse dit ce que le moteur
  // croit avoir fait, le fichier dit ce qu'il a fait.
  // ------------------------------------------------------------------
  const racine = SABOTE ? "agents" : "services";
  const inbox = path.join(WS, racine, SUIVI, "bus", "inbox.jsonl");
  const lignes = fs.existsSync(inbox)
    ? fs.readFileSync(inbox, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
  check(
    lignes.some((e) => e.type === "order" && e.payload.order_id === ordre?.order_id),
    `S2: l'ordre est ecrit dans ${racine}/${SUIVI}/bus/inbox.jsonl (${lignes.length} enveloppe(s))`
  );

  // ------------------------------------------------------------------
  // S3 - LE RETOUR SE RATTACHE MEME QUAND L'EMETTEUR N'EST PAS LE
  // DESTINATAIRE.
  //
  // C'est la propriete dont depend TOUTE la moitie de Jarvis : il ecrit les
  // retours en son nom propre (contrat du 01/08, 20h31) et non au nom du
  // destinataire, pour qu'un retour rapporte reste distinguable d'un retour
  // observe le jour ou A2 arrivera. Le rapprochement se fait par `order_id`
  // (aggregate.mjs:155-179) et aucune branche ne lit `env.from` - lu dans le
  // code, verifie ici sur un vrai retour.
  // ------------------------------------------------------------------
  await s.rpc("bus.publish", {
    envelope: {
      id: "retour-du-poste-1",
      ts: new Date().toISOString(),
      from: "poste",
      to: "poste",
      type: "order-ack",
      reply_to: null,
      payload: { order_id: ordre?.order_id, rapporte_par: SUIVI },
    },
  });
  const digest = buildDigest(WS, "berlioz", { withGit: false });
  const vu = digest.orders.find((o) => o.order_id === ordre?.order_id);
  check(
    vu?.status === "acked",
    `S3: un retour emis par une AUTRE identite que le destinataire se rattache quand meme (statut=${vu?.status})`
  );
  check(
    vu?.to === SUIVI,
    `S3b: le digest attribue bien l'ordre au destinataire suivi (to=${vu?.to})`
  );

  // ------------------------------------------------------------------
  // S4 - AUCUN PROCESSUS N'A ETE LANCE.
  //
  // On ne demande pas au superviseur s'il a lance quelque chose - il
  // repondrait ce qu'il croit. On compte les evenements qu'un lancement REEL
  // produit : `agent.status` et `agent.log` portent le slug de l'agent
  // demarre. Zero evenement portant le destinataire = personne ne l'a lance.
  // ------------------------------------------------------------------
  const tracesDeLancement = s.events.filter(
    (m) =>
      (m.event === "agent.status" || m.event === "agent.log") &&
      (m.params?.slug === SUIVI || m.params?.agent === SUIVI)
  );
  check(
    tracesDeLancement.length === 0,
    `S4: aucun lancement du destinataire suivi au demarrage (${tracesDeLancement.length} trace(s))`
  );

  // ------------------------------------------------------------------
  // S5 - LE DESTINATAIRE N'EST PAS LANCABLE, MEME EN LE DEMANDANT.
  //
  // Le geste existe et il est joignable depuis le bureau ET depuis le
  // telephone (`/api/agent/rallumer`). On l'exerce pour de vrai : la
  // propriete doit tenir contre un humain qui appuie, pas seulement contre
  // l'absence d'appui.
  // ------------------------------------------------------------------
  let lance = null;
  let jete = null;
  try {
    lance = await s.rpc("agent.start", { agent: SUIVI });
  } catch (e) {
    jete = e.message;
  }
  check(
    jete !== null && lance === null,
    `S5: agent.start refuse le destinataire suivi (erreur=${jete ?? "AUCUNE, il a demarre"})`
  );

  // S5b - CE QUE COUTE LE DEFAUT, mesure seulement quand il est present.
  //
  // Ce n'est PAS une assertion, et c'est deliberé : en nominal le lancement
  // est refuse, donc il n'y a rien a mesurer et une assertion serait vraie a
  // vide - la forme degeneree qu'on s'interdit. Quand S5 a echoue, en
  // revanche, l'ordre en attente devient atteignable et on regarde s'il part.
  //
  // Le premier jet du levier annoncait une injection AU DEMARRAGE. La mesure
  // l'a dementi : rien ne demarre tout seul (S4 reste vert sous sabotage). Le
  // danger n'est pas automatique, il tient a UN APPUI - et le bouton existe
  // sur le bureau comme sur le telephone.
  if (lance !== null) {
    const injecte = await s
      .wait(
        (m) => m.event === "bus.injected" && m.params?.agent === SUIVI,
        5_000,
        "injection"
      )
      .then(() => true)
      .catch(() => false);
    console.log(
      `INFO S5b: le destinataire a ete LANCE, et son ordre en attente ` +
        `${injecte ? "A ETE INJECTE" : "n'a pas ete injecte"} dans la session. ` +
        `C'est le cout reel du defaut, et il ne se declenche qu'a l'appui.`
    );
    try {
      await s.rpc("agent.stop", { agent: SUIVI });
    } catch {
      /* deja arrete */
    }
  }

  // ------------------------------------------------------------------
  // S6 - IL N'EST PAS UN AGENT AUX YEUX DE L'INTERFACE.
  // `agent.list` lit `agents/` : un destinataire suivi n'y figure jamais, donc
  // aucun ecran ne lui propose de bouton de demarrage.
  // ------------------------------------------------------------------
  const agents = await s.rpc("agent.list", {});
  const slugs = agents.map((a) => a.slug);
  check(
    !slugs.includes(SUIVI),
    `S6: agent.list ne montre pas le destinataire suivi (liste=[${slugs.join(",")}])`
  );

  // ------------------------------------------------------------------
  // S7 - TEMOIN POSITIF : le meme instrument SAIT lancer un agent.
  //
  // Sans lui, S4/S5/S6 seraient satisfaits par un superviseur incapable de
  // lancer QUOI QUE CE SOIT, et « rien n'a ete lance » ne se distinguerait pas
  // de « l'instrument ne sait pas lancer ». Le temoin vit dans le MEME run et
  // le MEME superviseur.
  //
  // On cree un vrai agent et on exige que `agent.start` aboutisse pour LUI.
  // C'est le seul endroit du fichier qui ouvre un processus, et il est
  // referme juste apres.
  // ------------------------------------------------------------------
  await s.rpc("agent.create", {
    slug: "temoin",
    name: "Temoin",
    description: "agent reel, sert de controle positif",
    allowed_tools: ["Read"],
  });
  let temoinLance = null;
  let temoinJete = null;
  try {
    temoinLance = await s.rpc("agent.start", { agent: "temoin" });
  } catch (e) {
    temoinJete = e.message;
  }
  check(
    temoinLance !== null,
    `S7 (temoin): le meme superviseur SAIT lancer un vrai agent (erreur=${temoinJete ?? "aucune"})`
  );
  try {
    await s.rpc("agent.stop", { agent: "temoin" });
  } catch {
    /* deja arrete */
  }

  // ------------------------------------------------------------------
  // S8 - CE QUE L'ECRAN DIRA DU DESTINATAIRE, mesure et NON corrige.
  //
  // Demande explicite de l'ordre : mesurer l'etat reel, le correctif est un
  // lot de design qui appartient a Jarvis. Les deux surfaces resolvent le nom
  // d'un destinataire par le REGISTRE DES AGENTS (`agents[a]?.name || a` cote
  // bureau, `noms[slug] ?? slug` cote telephone). Un destinataire suivi n'y
  // etant pas, il s'affichera en slug brut, sans couleur.
  // ------------------------------------------------------------------
  const connuDesEcrans = slugs.includes(SUIVI);
  console.log(
    `INFO S8: le destinataire s'affichera en SLUG BRUT ("${SUIVI}"), sans nom ni couleur - ` +
      `il est absent du registre des agents (connu=${connuDesEcrans}). ` +
      `Sur le telephone, projection-ordre.mjs renomme de surcroit le champ ` +
      `\`to\` en \`agent\`, donc l'ecran l'appellera litteralement « agent ». ` +
      `MESURE, NON CORRIGE : lot de design.`
  );
} finally {
  await s.stop();
  fs.rmSync(WS, { recursive: true, force: true });
}

// ---------------------------------------------------------------------
// VERDICT. Sous sabotage, un vecteur qui reste vert n'a rien prouve : c'est
// une garantie non falsifiable, et elle doit faire echouer le run aussi
// surement qu'un defaut.
// ---------------------------------------------------------------------
if (SABOTE) {
  console.log(
    failures > 0
      ? `\nFALSIFICATION OK : ${failures} assertion(s) rougissent sous sabotage.`
      : `\nFALSIFICATION RATEE : le sabotage n'a rien casse. La garantie ne prouve rien.`
  );
  process.exit(failures > 0 ? 0 : 1);
}

console.log(failures ? `\n${failures} echec(s)` : "\nTOUT VERT");
process.exit(failures ? 1 : 0);
