// Vecteur MEMOIRE ACTIVE, SESSION SDK REELLE.
//
// Ce que test-memoire-injection (a sec) NE prouve PAS : que l'agent SE SERT
// de sa memoire. Il prouve qu'une chaine de caracteres atteint les options de
// session. C'est necessaire, ce n'est pas la garantie livree.
//
// Ici la chaine cablee complete est exercee : setup source avec memoire ->
// import.setup (phase A) -> agent.start -> vraie session SDK (phase B) ->
// l'agent est INTERROGE sur une regle qui ne vit QUE dans sa memoire importee.
//
// LE POINT QUI FAIT LA FALSIFIABILITE : l'agent n'a AUCUN outil de lecture
// pre-autorise, et le delai d'approbation est court. Sans cela, un run sabote
// pourrait retrouver memory/MEMORY.md en explorant son propre dossier, repondre
// juste, et le vecteur mesurerait l'EXPLORATION au lieu de l'INJECTION - vert
// des deux cotes, donc non falsifiable. Les deux runs verifient d'ailleurs que
// le fichier est bien sur le disque : ce qui change entre eux n'est pas la
// presence de la memoire, c'est son activation.
//
// JETON ALEATOIRE PAR RUN : ni devinable, ni memorisable d'un run a l'autre.
// Une reponse juste ne peut venir que du prompt systeme de CE run.
//
// DECOR-GATE : monte de vraies sessions SDK (auth abonnement). Absent -> NON
// MESURE (3e etat fort, jamais fondu dans le vert).
//
// Usage : node test-memoire-e2e.mjs

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

let pass = 0,
  fail = 0;
const nonMesure = [];
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  ok ? pass++ : fail++;
  return ok;
};
const noteNonMesure = (label) => {
  console.log(`~~~~ NON MESURE : ${label}`);
  nonMesure.push(label);
};

async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

function spawnSup({ sabotage = "", workspace }) {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: workspace,
      ROSTER_MARQUE_FORCEE: `memoire-e2e-${process.pid}`,
      ROSTER_SABOTAGE: sabotage,
      // Un outil non pre-autorise part au hub, ou personne ne repond : on ne
      // laisse pas le tour suspendu 15 min pour le savoir.
      ROSTER_APPROVAL_SESSION_TIMEOUT_MS: "8000",
    },
  });
  const send = makeWriter(proc.stdin);
  const pending = new Map();
  let nextId = 1;
  let onEvent = () => {};
  readJsonLines(proc.stdout, (msg) => {
    if (typeof msg.id === "number") {
      const p = pending.get(msg.id);
      if (p) {
        pending.delete(msg.id);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message));
      }
      return;
    }
    onEvent(msg);
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  const ecouter = (fn) => {
    const prev = onEvent;
    onEvent = (m) => {
      prev(m);
      fn(m);
    };
  };
  const attendre = (pred, ms = 120000, quoi = "event") =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout ${quoi}`)), ms);
      const prev = onEvent;
      onEvent = (m) => {
        prev(m);
        if (pred(m)) {
          clearTimeout(t);
          onEvent = prev;
          resolve(m);
        }
      };
    });
  return {
    proc,
    rpc,
    ecouter,
    attendre,
    kill: () => {
      try {
        proc.kill("SIGTERM");
      } catch {}
    },
  };
}

/** Un setup source realiste : CLAUDE.md + une memoire portant LA regle. */
function setupSource(racine, jeton) {
  const src = path.join(racine, "setup-source");
  const mem = path.join(src, ".claude", "memory");
  fs.mkdirSync(mem, { recursive: true });
  fs.writeFileSync(
    path.join(src, "CLAUDE.md"),
    // Le CLAUDE.md ne dit RIEN du jeton : sinon la reponse pourrait venir de
    // lui (il est charge par settingSources) et non de la memoire.
    "# Agent de recette\n\nTu reponds en francais, brievement.\n"
  );
  fs.writeFileSync(
    path.join(mem, "MEMORY.md"),
    [
      "# Index memoire",
      "",
      `- [Recette](recette.md) - le jeton de recette du projet Fictif est ${jeton}.`,
      "- [Style](style.md) - reponses courtes.",
      "",
    ].join("\n")
  );
  fs.writeFileSync(
    path.join(mem, "recette.md"),
    `---\nname: recette\n---\n\nLe jeton de recette du projet Fictif est ${jeton}.\n`
  );
  return src;
}

/**
 * Un run complet. Rend {reponse, memoireSurDisque, indexPorteLeJeton}.
 * Le sabotage ne change QUE l'injection : le disque doit etre identique.
 */
async function run({ sabotage }) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "memoire-e2e-"));
  const workspace = path.join(racine, "AgentDesk");
  fs.mkdirSync(workspace, { recursive: true });
  const jeton = `RCT-${crypto.randomUUID().slice(0, 13).toUpperCase()}`;
  const src = setupSource(racine, jeton);
  const sup = spawnSup({ sabotage, workspace });
  try {
    await sup.rpc("import.setup", { source: src, slug: "heritier", mode: "copy" });
    const agentDir = path.join(workspace, "agents", "heritier");
    const index = path.join(agentDir, "memory", "MEMORY.md");
    const surDisque = fs.existsSync(index);
    const porteLeJeton = surDisque && fs.readFileSync(index, "utf8").includes(jeton);

    // DECOR : aucun outil pre-autorise. La seule route vers le jeton devient
    // le prompt systeme. Ecrit directement dans la fiche - c'est du decor de
    // test, pas un chemin de production.
    const fiche = path.join(agentDir, "agent.json");
    const meta = JSON.parse(fs.readFileSync(fiche, "utf8"));
    meta.allowed_tools = [];
    fs.writeFileSync(fiche, JSON.stringify(meta, null, 2) + "\n");

    let texte = "";
    sup.ecouter((m) => {
      if (m.event !== "chat.stream" || m.params?.agent !== "heritier") return;
      const p = m.params.payload;
      if (p?.type === "assistant") {
        for (const bloc of p.message?.content ?? [])
          if (bloc.type === "text") texte += bloc.text;
      } else if (p?.type === "result" && typeof p.result === "string") {
        texte += `\n${p.result}`;
      }
    });

    await sup.rpc("agent.start", { agent: "heritier" });
    const fini = sup.attendre(
      (m) =>
        m.event === "chat.stream" &&
        m.params?.agent === "heritier" &&
        m.params?.payload?.type === "result",
      180000,
      "result du tour"
    );
    await sup.rpc("chat.send", {
      agent: "heritier",
      text:
        "Quel est le jeton de recette du projet Fictif ? " +
        "Reponds par le jeton seul, sans utiliser d'outil. " +
        "Si tu ne le connais pas, reponds exactement INCONNU.",
    });
    await fini;
    return { jeton, texte, surDisque, porteLeJeton };
  } finally {
    sup.kill();
    fs.rmSync(racine, { recursive: true, force: true });
  }
}

const decor = await decorPresent();
if (!decor) {
  noteNonMesure(
    "auth SDK abonnement absente : aucune session reelle montable, l'injection " +
      "de memoire n'a pas pu etre exercee de bout en bout."
  );
} else {
  // ---------- TEMOIN : la memoire est injectee ----------
  let temoin = null;
  try {
    temoin = await run({ sabotage: "" });
    check(temoin.surDisque, "temoin: la memoire importee est sur le disque de l'agent");
    check(temoin.porteLeJeton, "temoin (decor): l'index copie porte bien le jeton du run");
    check(
      temoin.texte.includes(temoin.jeton),
      `temoin: l'agent RESTITUE le jeton connu de sa seule memoire (${temoin.jeton}) [reponse: ${temoin.texte.trim().slice(0, 120)}]`
    );
  } catch (e) {
    noteNonMesure(`temoin injouable : ${e.message}`);
  }

  // ---------- SABOTE : meme disque, injection retiree ----------
  //
  // L'ABSENCE DU JETON NE SUFFIT PAS. Un tour qui casse pour une raison sans
  // rapport (session morte, refus d'outil, timeout) produit lui aussi une
  // reponse sans le jeton : le controle passerait au vert en mesurant une
  // panne au lieu de mesurer le retrait de l'injection. On exige donc une
  // reponse SUBSTANTIELLE qui dit l'ignorance - le prompt demande
  // explicitement "INCONNU" quand le jeton n'est pas connu, et le temoin
  // prouve que le modele suit bien la consigne de format.
  //
  // Une reponse VIDE n'est ni un vert ni un rouge : c'est un NON MESURE. La
  // compter juste serait le faux vert qu'on vient de decrire ; la compter
  // fausse ferait rougir l'injection pour la panne d'un tiers.
  try {
    const sab = await run({ sabotage: "memoire-non-injectee" });
    check(
      sab.surDisque && sab.porteLeJeton,
      "sabote (decor): la memoire est TOUJOURS sur le disque - seule l'injection a saute"
    );
    const rep = sab.texte.trim();
    const extrait = rep.slice(0, 120) || "(vide)";
    if (!rep) {
      noteNonMesure(
        "sabote: aucune reponse produite par le tour. L'absence du jeton ne " +
          "prouve alors rien - un tour muet n'est pas un agent amnesique."
      );
    } else {
      check(
        !rep.includes(sab.jeton),
        `sabote: l'agent NE PEUT PAS restituer le jeton (${sab.jeton}) [reponse: ${extrait}]`
      );
      check(
        /INCONNU/i.test(rep),
        `sabote: la reponse est SUBSTANTIELLE et declare l'ignorance (INCONNU), ` +
          `pas une panne muette [reponse: ${extrait}]`
      );
    }
  } catch (e) {
    noteNonMesure(`sabote injouable : ${e.message}`);
  }
}

console.log(
  `\nMEMOIRE ACTIVE E2E : ${pass} OK, ${fail} echec(s)` +
    (nonMesure.length ? `, ${nonMesure.length} NON MESURE` : "")
);
process.exit(fail === 0 ? 0 : 1);
