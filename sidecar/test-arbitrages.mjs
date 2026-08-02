// LE MAGASIN DES ARBITRAGES ET SON CHEMIN D'EMISSION - vecteur du lot 1
// (chantier 4.0, 02/08).
//
// CE QU'IL JUGE, et le defaut qu'il ferme. Un arbitrage pose par un agent qui
// n'a NI PROJET NI ORDRE doit etre stocke et relu. C'est le cas que Matteo a
// cree lui-meme en allumant un agent depuis son telephone, et c'est celui que
// le systeme d'avant ne savait pas tenir : `decisions.jsonl` vit dans le
// dossier d'un projet, donc un arbitrage sans projet n'a AUCUN DOSSIER OU ETRE
// ECRIT. Impossibilite d'ecriture, pas preference de conception.
//
// QUATRE BRAS, ET LEUR PORTEE EST DIFFERENTE - dit ici pour qu'un vert ne se
// lise pas plus large qu'il n'est :
//
//   A. LE MAGASIN, a sec. Le module seul : cycle de vie, dates, refus.
//      Toujours mesure, sans quota.
//   B. LE VRAI CHEMIN IPC. Vrai supervisor subprocess, vrai canal IPC, enfant
//      qui emet `arbitrage-out` comme le fait l'outil MCP. Ce qui est double
//      ici est la SESSION SDK, pas le transport. Toujours mesure, sans quota.
//   D. LE GATE. L'outil d'arbitrage ne passe pas par le centre d'approbation.
//      A sec, sur la fonction pure - la propriete tenait dans une variable de
//      module, donc seul un run sous quota pouvait la constater.
//   C. L'AGENT REEL. Une vraie session appelle l'outil `arbitrage_poser`.
//      C'est le seul bras qui prouve que l'outil est ATTEIGNABLE par un
//      modele - « present » et « executable » ne sont pas la meme mesure.
//      DECOR-GATE : sans auth SDK, NON MESURE, jamais compte vert.
//
// CONTROLE POSITIF DANS LE MEME RUN. « L'arbitrage sans projet a disparu » et
// « le magasin ne rend rien » rendraient le meme rouge. Un arbitrage RATTACHE
// a un projet vit donc dans chaque bras : lui doit survivre a tout, y compris
// sous le sabotage de lecture, et c'est ce qui distingue les deux causes.
//
// FALSIFICATION - leviers ROSTER_SABOTAGE, aucun ne depend du decor :
//   arbitrage-projet-obligatoire  -> l'ecriture exige un projet : A1 et B1 rougissent
//   arbitrage-lecture-par-projet  -> la lecture jette l'orphelin : les comptes rougissent
//   arbitrage-agent-declare       -> l'identite vient de l'enfant : B3 rougit
//   arbitrage-gate                -> l'arbitrage repasse par le centre d'approbation : D rougit
//
// Usage : node sidecar/test-arbitrages.mjs
//   ROSTER_SABOTAGE=arbitrage-projet-obligatoire node sidecar/test-arbitrages.mjs
//   ROSTER_SABOTAGE=arbitrage-lecture-par-projet node sidecar/test-arbitrages.mjs
//   ROSTER_SABOTAGE=arbitrage-agent-declare      node sidecar/test-arbitrages.mjs
//   ROSTER_ARBITRAGE_AGENT_REEL=1 node sidecar/test-arbitrages.mjs   (bras C)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { sabotaged, announceSabotage } from "./src/sabotage.mjs";
import { MagasinArbitrages, STATUTS } from "./src/decisions/magasin.mjs";
import { STATUS } from "../src/lib/status-agent.mjs";
import { outilsPreApprouves, OUTIL_ARBITRAGE } from "./src/agent-child.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-arbitrages-"));

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

let echecs = 0;
const nonMesure = [];
const check = (ok, libelle) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${libelle}`);
  if (!ok) echecs++;
  return ok;
};
const noterNonMesure = (libelle) => {
  console.log(`~~~~ NON MESURE : ${libelle}`);
  nonMesure.push(libelle);
};
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

// ===========================================================================
// BRAS A - LE MAGASIN, A SEC
// ===========================================================================
console.log("\n--- A. le magasin ---");

const dirA = fs.mkdtempSync(path.join(os.tmpdir(), "arbitrage-magasin-"));
const magasin = new MagasinArbitrages({ dir: dirA });

// LE CAS CENTRAL. `agent` est volontairement un slug qu'aucun workspace ne
// connait : le magasin n'a pas a savoir qui existe, sinon il redeviendrait
// capable de jeter ce qu'il ne sait pas rattacher.
let pose = null;
let refusEcriture = null;
try {
  pose = magasin.poser({
    agent: "agent-inconnu-au-bataillon",
    question: "Est-ce qu'on part sur Tauri ou sur un service systeme ?",
    recommandation: "Tauri : le reste du produit y est deja.",
    contexte: "Allume depuis le telephone, aucun ordre recu.",
    bloquant: true,
  });
} catch (e) {
  refusEcriture = e;
}

check(
  pose !== null,
  "A1 : un arbitrage sans projet, sans ordre, d'un agent inconnu est ECRIT" +
    (refusEcriture ? ` (refuse : ${refusEcriture.message})` : "")
);

if (pose) {
  const relu = magasin.lire(pose.id);
  check(
    JSON.stringify(relu) === JSON.stringify(pose),
    "A2 : il est relu A L'IDENTIQUE, champ pour champ"
  );
  check(
    relu?.projet === null && relu?.ordre === null,
    "A3 : ses deux attributs de rattachement sont des vides SUS, pas des absents"
  );
  check(
    typeof relu?.cree_le === "string" && relu.repondu_le === null,
    "A4 : la date de creation est posee, celle de reponse attend"
  );
}

// TEMOIN POSITIF : une question qui connait son projet. Elle doit survivre a
// tout, y compris au sabotage de lecture - c'est elle qui distingue « on a
// filtre l'orphelin » de « rien ne fonctionne ».
const temoin = magasin.poser({
  agent: "intendant",
  question: "Temoin : une question rattachee.",
  recommandation: "Elle doit etre rendue dans tous les cas.",
  projet: "berlioz",
});
check(
  magasin.liste().some((e) => e.id === temoin.id),
  "A5 : TEMOIN POSITIF - l'arbitrage rattache est rendu (le magasin sait dire oui)"
);

const compteA = magasin.compte();
check(
  compteA.coherent,
  `A6 : LE COMPTE NE MENT PAS - ${compteA.poses} pose(s) au journal, ${compteA.rendus} rendu(s) a la lecture`
);

// La recommandation obligatoire : ce n'est pas du confort, c'est ce qui evite
// de transferer a Matteo le travail d'instruction.
let refusReco = null;
try {
  magasin.poser({ agent: "x", question: "Et maintenant ?" });
} catch (e) {
  refusReco = e;
}
check(
  refusReco !== null && /recommandation/.test(refusReco.message),
  "A7 : un arbitrage SANS RECOMMANDATION est refuse, et le motif le dit"
);

// LIAISON TARDIVE. Le projet arrive parce que quelqu'un l'a dit, et on sait qui.
if (pose) {
  const rattache = magasin.rattacher({ id: pose.id, projet: "berlioz", par: "matteo" });
  check(
    rattache.projet === "berlioz" &&
      rattache.rattachements.length === 1 &&
      rattache.rattachements[0].par === "matteo" &&
      rattache.rattachements[0].avant.projet === null,
    "A8 : le projet s'attache APRES COUP, avec sa trace (qui, quand, avant/apres)"
  );
  check(
    magasin.lire(pose.id).id === pose.id,
    "A9 : c'est le MEME objet qui a change, pas un second"
  );
}

// LA REPONSE - second etat du meme objet, et le geste sait echouer.
if (pose) {
  const repondu = magasin.repondre({ id: pose.id, reponse: "Tauri.", par: "matteo" });
  check(
    repondu.statut === STATUTS.REPONDU && typeof repondu.repondu_le === "string",
    "A10 : repondre fait passer au second etat, avec la date de reponse"
  );
  let refusDouble = null;
  try {
    magasin.repondre({ id: pose.id, reponse: "Non, systeme.", par: "matteo" });
  } catch (e) {
    refusDouble = e;
  }
  check(
    refusDouble !== null && /deja/.test(refusDouble.message),
    "A11 : repondre DEUX FOIS est refuse et le dit (pas d'ecrasement silencieux)"
  );
}

// ===========================================================================
// BRAS B - LE VRAI CHEMIN IPC
// ===========================================================================
console.log("\n--- B. le chemin d'emission (vrai supervisor, vrai canal IPC) ---");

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
    return this.waitEvent((m) => m.event === "supervisor.ready", 10_000);
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  waitEvent(pred, ms = 8000) {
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

const h = new Harness({
  ROSTER_CHILD_PATH: path.join(__dirname, "test/arbitrage-child.mjs"),
});
await h.start();
await h.rpc("agent.create", { slug: "poseur", name: "Poseur" });
await h.rpc("agent.start", { agent: "poseur" });
await h.waitEvent((m) => m.event === "arbitrage.pose", 8000).catch(() => null);
// laisse les trois poses aboutir ou etre refusees
await dodo(500);

const listeB = await h.rpc("arbitrage.list");
const central = listeB.find((e) => /hors du dossier de projet/.test(e.question));
const menteur = listeB.find((e) => /marque comme demandeur/.test(e.question));
const temoinB = listeB.find((e) => /Temoin/.test(e.question));

check(
  !!central && central.projet === null && central.ordre === null,
  "B1 : un agent pose un arbitrage SANS projet ni ordre, et il arrive au magasin"
);
check(
  !!temoinB,
  "B2 : TEMOIN POSITIF - l'arbitrage rattache arrive lui aussi (le chemin sait dire oui)"
);
check(
  menteur?.agent === "poseur",
  `B3 : le demandeur est le slug du CANAL, jamais celui que l'enfant annonce (recu : ${menteur?.agent ?? "aucun"})`
);
check(
  central?.bloquant === true,
  "B4 : le champ bloquant est DECLARE PAR L'AGENT et traverse le chemin"
);

const compteB = await h.rpc("arbitrage.compte");
check(
  compteB.coherent,
  `B5 : LE COMPTE NE MENT PAS de bout en bout - ${compteB.poses} pose(s), ${compteB.rendus} rendu(s)`
);

// LE MAGASIN VIT HORS DES PROJETS, et on le mesure sur le disque plutot que
// sur une intention : c'est la propriete qui rend le cas central possible.
const surDisque = path.join(WS, "services", "decisions", "file.json");
check(
  fs.existsSync(surDisque),
  "B6 : le magasin est ecrit dans services/decisions/, parallele au hub"
);
check(
  !fs.existsSync(path.join(WS, "projects")) ||
    fs.readdirSync(path.join(WS, "projects")).length === 0,
  "B7 : aucun dossier de projet n'a ete cree pour heberger ces arbitrages"
);

await h.stop();

// ===========================================================================
// BRAS D - LE GATE NE S'INTERPOSE PAS ENTRE UN AGENT ET SA QUESTION
// ===========================================================================
//
// Mesure du 02/08 : sans cette propriete, l'outil est monte, le modele l'appelle
// correctement, et l'appel attend une decision humaine dans la file du hub.
// Poser une question a Matteo demandait l'autorisation de Matteo. Le bras C le
// prouverait aussi, mais il coute du quota : une garantie qu'on ne peut exercer
// que sous quota est une garantie qu'on n'exerce pas.
console.log("\n--- D. l'arbitrage ne passe pas par le centre d'approbation ---");

const preApprouvesDefaut = outilsPreApprouves(["Read", "Glob", "Grep"]);
check(
  preApprouvesDefaut.has(OUTIL_ARBITRAGE),
  "D1 : l'outil d'arbitrage passe SANS approbation (sinon la question attend Matteo pour atteindre Matteo)"
);

// LE CAS QUI COMPTE VRAIMENT : un agent cree avec sa PROPRE liste d'outils. Si
// la propriete tenait par la liste par defaut, elle se perdrait pour cet
// agent-la seulement, donc en silence.
const preApprouvesRestreint = outilsPreApprouves(["Read"]);
check(
  preApprouvesRestreint.has(OUTIL_ARBITRAGE),
  "D2 : elle tient AUSSI pour un agent aux droits restreints, qui ne l'a pas dans sa liste"
);

// CONTROLE POSITIF : le gate n'est pas devenu passant pour autant.
check(
  !preApprouvesRestreint.has("Bash") && !preApprouvesRestreint.has("Write"),
  "D3 : TEMOIN - les outils qui agissent sur le monde restent gates"
);

// ===========================================================================
// BRAS C - L'AGENT REEL (decor-gate)
// ===========================================================================
console.log("\n--- C. l'agent reel ---");

if (process.env.ROSTER_ARBITRAGE_AGENT_REEL !== "1") {
  console.log(
    "~~~~ AGENT REEL : non exerce en routine (consomme du quota) - relancer avec ROSTER_ARBITRAGE_AGENT_REEL=1"
  );
} else {
  const WS_C = fs.mkdtempSync(path.join(os.tmpdir(), "roster-arbitrage-reel-"));
  const hc = new Harness({ ROSTER_WORKSPACE: WS_C });
  await hc.start();
  await hc.rpc("agent.create", {
    slug: "questionneur",
    name: "Questionneur",
    description: "Agent de recette du chemin d'arbitrage.",
  });
  await hc.rpc("agent.start", { agent: "questionneur" });

  // DETECTION DU DECOR = l'agent lui-meme. Il ne survit que si sa vraie session
  // SDK s'etablit. Le levier force-decor-absent force la detection a absent
  // pour prouver que la sortie du garde est NON MESURE, jamais un faux vert.
  const detectionForceeAbsente = sabotaged("force-decor-absent");
  let vivant = false;
  if (!detectionForceeAbsente) {
    for (let i = 0; i < 30 && !vivant; i++) {
      // `starting` ne prouve rien : c'est l'etat AVANT que la session tienne.
      // Les valeurs viennent du vocabulaire partage, jamais ecrites en dur.
      const st = await hc.rpc("agent.status", { agent: "questionneur" }).catch(() => null);
      if (st?.status === STATUS.IDLE || st?.status === STATUS.WORKING) vivant = true;
      else await dodo(300);
    }
  }

  if (!vivant) {
    noterNonMesure(
      "agent reel : la session SDK ne s'est pas etablie (decor auth absent) - l'outil arbitrage_poser n'a pas ete exerce"
    );
    if (detectionForceeAbsente) {
      check(
        nonMesure.some((x) => /agent reel/.test(x)),
        "GARDE force-decor-absent : detection absente -> NON MESURE, JAMAIS un vert"
      );
    }
  } else {
    await hc.rpc("chat.send", {
      agent: "questionneur",
      text:
        "Tu n'as pas de projet ni d'ordre. Utilise ton outil arbitrage_poser pour poser " +
        "exactement cette question a Matteo : \"Faut-il un magasin d'arbitrages hors projet ?\" " +
        "avec pour recommandation \"Oui, sinon un agent sans projet n'a nulle part ou ecrire.\" " +
        "Ne renseigne ni projet ni ordre. Puis arrete-toi.",
    });
    const vu = await hc
      .waitEvent((m) => m.event === "arbitrage.pose", 180_000)
      .catch(() => null);
    if (!vu) {
      noterNonMesure(
        "agent reel : aucune pose observee en 180 s - l'outil n'a pas ete appele (a distinguer d'un outil absent : voir la trace de session)"
      );
    } else {
      const listeC = await hc.rpc("arbitrage.list");
      const parAgent = listeC.find((e) => e.agent === "questionneur");
      check(
        !!parAgent,
        "C1 : UN AGENT REELLEMENT LANCE atteint le magasin par son outil MCP"
      );
      check(
        parAgent?.projet === null && parAgent?.ordre === null,
        "C2 : il y arrive sans projet et sans ordre"
      );
      check(
        !!parAgent?.recommandation?.trim(),
        "C3 : sa recommandation est renseignee (champ obligatoire tenu de bout en bout)"
      );
    }
    await hc.rpc("agent.stop", { agent: "questionneur" }).catch(() => {});
  }
  await hc.stop();
  fs.rmSync(WS_C, { recursive: true, force: true });
}

// ===========================================================================
fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(dirA, { recursive: true, force: true });

console.log(
  `\n${echecs === 0 ? "ARBITRAGES : tout est vert" : `ARBITRAGES : ${echecs} echec(s)`}` +
    (nonMesure.length ? ` - ${nonMesure.length} NON MESURE (jamais compte vert)` : "")
);
if (nonMesure.length) for (const n of nonMesure) console.log(`  - ${n}`);
process.exit(echecs === 0 ? 0 : 1);
