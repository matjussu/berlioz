// LA PORTE DE L'ORDRE - vecteur du lot 1 (2026-08-01).
//
// CE QUE CE VECTEUR JUGE, et pourquoi il existe.
//
// Mesure du 01/08 au commit dc32278 : aucun code du produit ne construisait
// une enveloppe `type: "order"`, mais DEUX chemins de production pouvaient en
// emettre une - le verbe RPC `bus.publish`, qui accepte n'importe quel type,
// et l'outil MCP `bus_publish` expose a tout agent heberge, dont l'enum porte
// "order". Les fixtures de `verify/` empruntaient le PREMIER. Fixture et
// production passaient donc par la meme porte, et aucun test ne pouvait
// distinguer l'une de l'autre : il n'y avait rien a distinguer.
//
// Ce vecteur juge quatre proprietes :
//   1. l'ordre a une porte NOMMEE (`order.dispatch`) et elle fonctionne
//   2. l'ancienne porte est FERMEE : `bus.publish` refuse le type "order"
//   3. le `from` est IMPOSE par le canal, jamais lu de l'appelant
//   4. l'`order_id` est GENERE, jamais choisi par l'appelant
//
// LES LEVIERS ONT ETE ECRITS AVANT LE CORRECTIF, et exerces sur le code qui
// portait encore le defaut. Un levier ecrit apres coup est un levier taille
// pour passer : il connait la forme de la solution, donc il la decrit au lieu
// de la contraindre.
//
// LE CONTROLE POSITIF N'EST PAS DECORATIF (cf.
// feedback_negative_conclusion_needs_positive_control). "bus.publish refuse
// l'ordre" et "le superviseur est mort" rendent le meme rouge cote appelant.
// Le cas POSITIF - un dispatch legitime qui ATTERRIT dans `order.list` - vit
// donc dans le MEME run et le MEME instrument : sans lui, un superviseur qui
// refuserait TOUT passerait pour un superviseur qui protege l'ordre.
//
// Usage : node test-porte-dispatch.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ecrireGraphe } from "./src/graphe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-porte-dispatch-"));

let echecs = 0;
function check(cond, libelle) {
  if (cond) {
    console.log(`OK   ${libelle}`);
  } else {
    echecs++;
    console.log(`FAIL ${libelle}`);
  }
}

class Harness {
  constructor(env = {}) {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.env = env;
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ...this.env },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
      } else if (msg.event) {
        this.events.push(msg);
        for (const w of [...this.waiters]) {
          if (w.pred(msg)) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            clearTimeout(w.timer);
            w.resolve(msg);
          }
        }
      }
    });
    return this.waitEvent((m) => m.event === "supervisor.ready", 5000);
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  /** Appel dont on ATTEND l'echec : rend l'erreur, ou null si ca a passe. */
  async rpcRefuse(method, params) {
    try {
      await this.rpc(method, params);
      return null;
    } catch (e) {
      return e;
    }
  }
  waitEvent(pred, ms = 5000) {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waitEvent")), ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const h = new Harness();
await h.start();
await h.rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
await h.rpc("agent.create", { slug: "claudette", name: "Claudette" });

// ---------------------------------------------------------------------------
// CONTROLE POSITIF - la porte s'ouvre, et ce qui la franchit ARRIVE.
//
// Il passe en PREMIER a dessein. Un run ou le controle positif echoue ne dit
// rien des refus qui suivent : un moteur qui refuse tout les rendrait tous
// verts. On mesure d'abord que le systeme sait dire OUI.
// ---------------------------------------------------------------------------
const dispatch = await h.rpc("order.dispatch", {
  to: "claudette",
  title: "Socle de reprise sur crash",
  project: "berlioz",
  priority: "high",
});

check(
  typeof dispatch?.order_id === "string" && dispatch.order_id.length > 0,
  "POSITIF-1 : le dispatch rend un order_id"
);

const ordres = await h.rpc("order.list");
const pose = ordres.find((o) => o.order_id === dispatch?.order_id);
check(!!pose, "POSITIF-2 : l'ordre dispatche apparait dans order.list");
check(
  pose?.title === "Socle de reprise sur crash" && pose?.to === "claudette",
  "POSITIF-3 : il porte son titre et son destinataire"
);
check(pose?.project === "berlioz", "POSITIF-4 : il porte son projet declare");
check(pose?.status === "dispatched", "POSITIF-5 : son statut initial est dispatched");

// TEMOIN NEGATIF, dans le meme run : le planning ne montre PAS un ordre qu'on
// n'a pas dispatche. Sans lui, un `order.list` qui rendrait n'importe quoi -
// y compris tout ce qui traine - passerait les cinq assertions ci-dessus.
check(
  !ordres.some((o) => o.title === "Ordre jamais dispatche"),
  "POSITIF-6 : un ordre jamais dispatche n'apparait pas"
);

// ---------------------------------------------------------------------------
// PROPRIETE 3 - le `from` est impose par le canal.
//
// Levier : dispatch-from-libre. Jumeau exact de c1-no-force, qui protege deja
// la meme propriete sur le canal ENFANT. L'asymetrie entre les deux canaux
// etait le trou : l'enfant ne pouvait pas mentir, l'appelant RPC si.
// ---------------------------------------------------------------------------
const menteur = await h.rpc("order.dispatch", {
  to: "claudette",
  title: "Dispatch qui se declare venu de Jarvis",
  from: "jarvis", // champ pirate : ne doit JAMAIS etre lu
});
const posee = (await h.rpc("order.list")).find((o) => o.order_id === menteur?.order_id);
check(
  !!posee && posee.from !== "jarvis",
  "FROM-IMPOSE : le from fourni par l'appelant n'est pas lu"
);

// ---------------------------------------------------------------------------
// PROPRIETE 4 - l'order_id est genere, jamais choisi.
//
// Pourquoi c'est une propriete de securite et pas de confort : un appelant qui
// choisit l'identifiant peut ECRASER l'etat d'un ordre existant, puisque
// `ordersFromBus` indexe par order_id et que la derniere pose gagne
// (aggregate.mjs:92). Choisir l'id, c'est pouvoir reecrire l'ordre d'un autre.
// ---------------------------------------------------------------------------
const refusId = await h.rpcRefuse("order.dispatch", {
  to: "claudette",
  title: "Ordre avec un identifiant choisi",
  order_id: dispatch?.order_id, // tente d'ecraser l'ordre du controle positif
});
check(refusId !== null, "ORDER-ID-GENERE : un order_id fourni est refuse");

const apresTentative = (await h.rpc("order.list")).find(
  (o) => o.order_id === dispatch?.order_id
);
check(
  apresTentative?.title === "Socle de reprise sur crash",
  "ORDER-ID-GENERE-2 : l'ordre vise n'a pas ete ecrase"
);

// ---------------------------------------------------------------------------
// PROPRIETE 2 - l'ancienne porte est fermee.
//
// Levier : order-publish-libre. C'est LA propriete que la garantie 4 de la
// spec 2.3 demandait sans pouvoir la formuler : tant que fixture et production
// passaient par bus.publish, "faire rougir un dispatch de production qui
// emprunterait le chemin d'une fixture" n'avait pas de reponse - c'etait le
// meme chemin.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// D3 (09/09) - UN REFUS DOIT NOMMER LE CHAMP QU'IL ATTEND.
//
// L'erreur disait "titre manquant" alors que le champ s'appelle `title`. Un
// appelant qui la lisait au pied de la lettre ajoutait `titre`, echouait a
// nouveau, et n'apprenait rien au second tour. Mesure Jarvis en heberge le
// 09/09 : il s'est rabattu sur le type `info`, faute de savoir quoi fournir.
// Le champ reste REQUIS (il porte l'identifiant) - c'est le message qu'on
// corrige, pas la regle.
// ---------------------------------------------------------------------------
const refusSansTitre = await h.rpcRefuse("order.dispatch", { to: "claudette" });
check(refusSansTitre !== null, "TITRE-REQUIS : un ordre sans titre est refuse");
check(
  /`?title`?/.test(String(refusSansTitre?.message ?? "")),
  `TITRE-REQUIS-2 : le refus nomme le champ REEL (title), pas sa traduction. Recu : ${String(refusSansTitre?.message ?? "")}`
);

const refusPublish = await h.rpcRefuse("bus.publish", {
  envelope: {
    from: "jarvis",
    to: "claudette",
    type: "order",
    payload: { order_id: "force-par-bus-publish", title: "Ordre par l'ancienne porte" },
  },
});
check(refusPublish !== null, "BUS-FERME : bus.publish refuse le type order");

// Le refus doit LAISSER UNE TRACE, comme le refus d'approbation forgee. Un
// refus muet protege le bus et n'apprend rien a personne.
check(
  h.events.some((m) => m.event === "security.forged-order"),
  "BUS-FERME-2 : le refus emet un evenement de securite"
);

// Et il doit REELLEMENT n'avoir rien pose : un refus qui publie quand meme
// serait vert sur l'exception et faux sur l'effet.
check(
  !(await h.rpc("order.list")).some((o) => o.order_id === "force-par-bus-publish"),
  "BUS-FERME-3 : rien n'a ete pose malgre la tentative"
);

// Les autres types passent toujours : on ferme l'ordre, pas le bus. Sans cette
// assertion, un bus.publish casse pour TOUT passerait les deux precedentes.
const infoOk = await h.rpcRefuse("bus.publish", {
  envelope: { from: "jarvis", to: "claudette", type: "info", payload: { text: "toujours ouvert" } },
});
check(infoOk === null, "BUS-FERME-4 : les autres types passent toujours");

// Les retours d'ordre restent emettables par le bus : ils repondent a un ordre,
// ils ne le creent pas. Les fermer casserait le lot 4 sans rien proteger.
const ackOk = await h.rpcRefuse("bus.publish", {
  envelope: {
    from: "claudette",
    to: "jarvis",
    type: "order-ack",
    payload: { order_id: dispatch?.order_id },
  },
});
check(ackOk === null, "BUS-FERME-5 : les retours d'ordre restent ouverts");

await h.stop();

// ---------------------------------------------------------------------------
// LE CANAL ENFANT - meme fonction, deuxieme entree.
//
// Un agent heberge GARDE le droit de dispatcher : le lui retirer priverait un
// orchestrateur heberge - Jarvis dans Berlioz - de sa capacite centrale, donc
// casserait la migration en croyant securiser le bus. Ce qu'il perd, c'est le
// droit de CHOISIR son identifiant et son emetteur.
//
// Le double `dispatch-child.mjs` tente les deux mensonges sur le VRAI chemin
// IPC, pas par assertion de code.
// ---------------------------------------------------------------------------
const he = new Harness({
  ROSTER_CHILD_PATH: path.join(__dirname, "test/dispatch-child.mjs"),
});
await he.start();
await he.rpc("agent.create", { slug: "orchestrateur", name: "Orchestrateur" });
await he.rpc("agent.create", { slug: "cible", name: "Cible" });
// Depuis le GRAPHE DE COMMUNICATION (C1, 21/08), un agent ne dispatche qu'a un
// pair AUTORISE. Ce vecteur juge la PORTE de l'ordre, pas le graphe : on declare
// donc l'arete dont son scenario a besoin pour que le dispatch legitime passe.
ecrireGraphe(WS, [["orchestrateur", "cible"]]);
await he.rpc("agent.start", { agent: "orchestrateur" });
await he.waitEvent((m) => m.event === "bus.published" || m.event === "security.forged-order", 8000)
  .catch(() => null);
// laisse le temps aux deux tentatives d'aboutir ou d'etre refusees
await new Promise((r) => setTimeout(r, 500));

const parEnfant = await he.rpc("order.list");
const ordreEnfant = parEnfant.find((o) => o.title === "Ordre emis par un agent heberge");
check(!!ordreEnfant, "ENFANT-1 : un agent heberge peut toujours dispatcher");
check(
  ordreEnfant?.from === "orchestrateur",
  "ENFANT-2 : son from est celui de son canal, pas celui qu'il annonce"
);
check(
  ordreEnfant?.order_id !== "choisi-par-l-enfant",
  "ENFANT-3 : son order_id est genere, pas celui qu'il a choisi"
);

await he.stop();

fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nPORTE DISPATCH : tout est vert" : `\nPORTE DISPATCH : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
