// CE QUI EST JETE DOIT ETRE COMPTABLE.
//
// LE DEFAUT (spec 2.3, section 3). `ordersFromBus` portait deux `continue` qui
// abandonnaient en silence tout ce qui ne se rattachait pas :
//
//   aggregate.mjs:90   une enveloppe sans `order_id`
//   aggregate.mjs:116  un retour dont l'ordre n'etait pas connu
//
// Le second est le grave, et ce n'est pas une ligne de planning perdue : c'est
// un `order-blocked` qui disparait, donc une raison de blocage qui n'a jamais
// existe pour personne. Le cas exact d'un agent allume depuis le telephone.
//
// TROIS NATURES, PAS UN COMPTEUR. Les fondre serait mentir sur la gravite :
//   sans-identifiant   producteur mal forme, interesse celui qui debugue
//   retour-orphelin    rattachable a rien, l'ordre est inconnu du bus
//   retour-hors-ordre  l'ordre EXISTE mais a ete lu apres : le retour etait
//                      rattachable et il a ete perdu. Defaut du MOTEUR.
//
// LE TEMOIN QUI COMPTE LE PLUS est le dernier de ce fichier : un retour
// parfaitement rattachable ne doit PAS etre compte comme jete, et le trafic
// ordinaire du bus non plus. Sans lui, un compteur qui compte tout rendrait
// exactement le meme vert qu'un compteur juste.
//
// Usage : node test-rejets.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { retoursRejetes, tousLesOrdres } from "./src/projects/aggregate.mjs";

let echecs = 0;
const check = (cond, libelle) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
};

// ---------------------------------------------------------------------------
// DECOR : on ecrit les fichiers de bus d'un espace jetable qu'on possede.
// Pas de superviseur, pas de porte : ce module lit des fichiers, on lui en
// donne. C'est aussi le seul moyen de poser un retour AVANT son ordre.
// ---------------------------------------------------------------------------
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "rejets-"));
const boite = path.join(WS, "agents", "dev", "bus");
fs.mkdirSync(boite, { recursive: true });
fs.writeFileSync(path.join(WS, "workspace.json"), JSON.stringify({ version: 1 }));

let rang = 0;
const T0 = Date.parse("2026-08-01T09:00:00.000Z");
const poser = (type, payload, { at = null, from = "jarvis", to = "dev" } = {}) => {
  const env = {
    id: `${type}-${rang}`,
    ts: new Date(at ?? T0 + rang * 60_000).toISOString(),
    from,
    to,
    type,
    reply_to: null,
    payload,
  };
  rang++;
  fs.appendFileSync(path.join(boite, "inbox.jsonl"), JSON.stringify(env) + "\n");
  return env;
};

// 1. UN ORDRE NORMAL, avec son retour : ni l'un ni l'autre ne doit etre jete.
poser("order", { order_id: "o-normal", title: "Ordre normal" });
poser("order-ack", { order_id: "o-normal" });

// 2. DU TRAFIC ORDINAIRE, qui n'a aucune raison de porter un order_id.
poser("info", { text: "bonjour" });
poser("ping", {});
poser("channel-in", { text: "message telegram" });

// 3. UNE ENVELOPPE D'ORDRE SANS IDENTIFIANT : producteur mal forme.
poser("order-blocked", { reason: "j'ai un motif mais je ne dis pas de quel ordre" });

// 4. UN RETOUR ORPHELIN : l'ordre n'existe nulle part. Le cas grave.
poser("order-blocked", {
  order_id: "o-jamais-vu",
  reason: "le merge vise une branche protegee, il faut votre accord",
});

// 5. UN RETOUR ARRIVE AVANT SON ORDRE. Meme instant, donc l'ordre de lecture
//    depend du disque - c'est le cas que la chronologie ne peut pas trancher.
const meme = T0 + 999 * 60_000;
poser("order-done", { order_id: "o-tardif", summary: "livre" }, { at: meme });
poser("order", { order_id: "o-tardif", title: "Ordre lu apres son retour" }, { at: meme });

const r = retoursRejetes(WS);
console.log(JSON.stringify(r.par_motif), "\n");

// ---------------------------------------------------------------------------
// CE QUI EST COMPTE
// ---------------------------------------------------------------------------
check(r.count === 3, `trois enveloppes jetees, pas plus (compte: ${r.count})`);
check(r.par_motif["sans-identifiant"] === 1, "l'enveloppe d'ordre sans identifiant est comptee");
check(r.par_motif["retour-orphelin"] === 1, "le retour sur un ordre inconnu est compte");
check(r.par_motif["retour-hors-ordre"] === 1, "le retour lu avant son ordre est compte a part");

// La raison de blocage doit SURVIVRE au rejet : c'est tout l'interet.
const orphelin = r.rejets.find((x) => x.motif === "retour-orphelin");
check(
  orphelin?.raison === "le merge vise une branche protegee, il faut votre accord",
  "le motif du blocage survit au rejet - sinon on saurait qu'on a perdu, sans savoir quoi"
);
check(r.hint !== null, "un rejet non vide porte de quoi savoir quoi en faire");

// ---------------------------------------------------------------------------
// LES TEMOINS - sans eux, un compteur qui compte tout serait vert
// ---------------------------------------------------------------------------
check(
  !r.rejets.some((x) => x.order_id === "o-normal"),
  "TEMOIN : un retour parfaitement rattachable n'est PAS compte comme jete"
);
check(
  !r.rejets.some((x) => ["info", "ping", "channel-in"].includes(x.type)),
  "TEMOIN : le trafic ordinaire du bus n'est pas compte comme jete"
);

// TEMOIN NEGATIF : sur un espace sans aucun rejet, le compte est zero ET le
// hint est nul. Un compteur qui ne sait pas rendre zero ne mesure rien.
const WS2 = fs.mkdtempSync(path.join(os.tmpdir(), "rejets-vide-"));
fs.mkdirSync(path.join(WS2, "agents", "dev", "bus"), { recursive: true });
fs.writeFileSync(path.join(WS2, "workspace.json"), JSON.stringify({ version: 1 }));
fs.appendFileSync(
  path.join(WS2, "agents", "dev", "bus", "inbox.jsonl"),
  JSON.stringify({
    id: "x", ts: new Date(T0).toISOString(), from: "jarvis", to: "dev",
    type: "order", reply_to: null, payload: { order_id: "o", title: "propre" },
  }) + "\n"
);
const vide = retoursRejetes(WS2);
check(vide.count === 0 && vide.hint === null, `TEMOIN ZERO : un espace propre ne rejette rien (compte: ${vide.count})`);

// ---------------------------------------------------------------------------
// ET SURTOUT : compter ne doit RIEN changer au calcul des ordres.
// ---------------------------------------------------------------------------
const ordres = tousLesOrdres(WS);
check(ordres.length === 2, `le calcul des ordres est inchange (${ordres.length} ordres)`);
check(
  ordres.find((o) => o.order_id === "o-normal")?.status === "acked",
  "l'ordre normal est toujours acquitte"
);

fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(WS2, { recursive: true, force: true });
console.log(echecs === 0 ? "\nREJETS : tout est vert" : `\nREJETS : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
