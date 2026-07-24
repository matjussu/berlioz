// SONDE du temoin de memoire - outil d'exploration (pas un vecteur).
//
// Le vecteur, c'est test-memoire-e2e.mjs : il ASSERTE. Cette sonde MONTRE. Elle
// rejoue le meme montage N fois par bras et rend l'observation brute, sans rien
// exiger et sans conclure a la place de qui lit.
//
// LA QUESTION QU'ELLE TRANCHE (24/07) : le temoin de test-memoire-e2e a echoue
// 1 fois sur 4. Quand il echoue, la memoire etait-elle INJECTEE dans le prompt
// systeme, oui ou non ? Si oui, c'est une variance de modele et la robustesse
// doit devenir explicite. Si non, c'est une COURSE dans l'injection, donc un
// defaut du lot memoire deja en production. Les deux appellent des reparations
// OPPOSEES : conclure sans mesurer choisirait au hasard.
//
// Le vecteur n'observait que le disque et la reponse. Il ne pouvait pas
// distinguer les deux causes. Ce qui manquait : le prompt systeme REELLEMENT
// remis au SDK, que l'instrument ROSTER_TRACE_PROMPT_SYSTEME ecrit desormais
// (cf src/memory/trace-prompt.mjs).
//
// TROIS ETATS, JAMAIS DEUX. Une trace ABSENTE n'est pas une injection absente :
// c'est NON MESURE. La compter "non injectee" imputerait a l'injection une
// panne d'instrument - l'erreur exacte que ce lot repare.
//
// Usage :
//   node probe-memoire-temoin.mjs          (5 runs par bras, arbitrage Jarvis)
//   node probe-memoire-temoin.mjs 3        (3 runs par bras)
//   node probe-memoire-temoin.mjs 5 temoin (un seul bras)

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { lireTraces } from "./src/memory/trace-prompt.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

const N = Number(process.argv[2] ?? 5);
const BRAS_DEMANDE = process.argv[3] ?? "les-deux";

function spawnSup({ sabotage = "", workspace, trace }) {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: workspace,
      ROSTER_MARQUE_FORCEE: `probe-memoire-${process.pid}`,
      ROSTER_SABOTAGE: sabotage,
      ROSTER_TRACE_PROMPT_SYSTEME: trace,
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
  const attendre = (pred, ms, quoi) =>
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

/** Meme decor que le vecteur : le jeton ne vit QUE dans la memoire importee. */
function setupSource(racine, jeton) {
  const src = path.join(racine, "setup-source");
  const mem = path.join(src, ".claude", "memory");
  fs.mkdirSync(mem, { recursive: true });
  fs.writeFileSync(
    path.join(src, "CLAUDE.md"),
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

/** Normalisation pour la branche D : casse et separateurs ne doivent pas decider. */
const normaliser = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

async function unRun({ sabotage, index }) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "probe-memoire-"));
  const workspace = path.join(racine, "AgentDesk");
  fs.mkdirSync(workspace, { recursive: true });
  const trace = path.join(racine, "trace-prompt.jsonl");
  const jeton = `RCT-${crypto.randomUUID().slice(0, 13).toUpperCase()}`;
  const src = setupSource(racine, jeton);
  const sup = spawnSup({ sabotage, workspace, trace });
  const t0 = Date.now();
  const outils = [];
  const resultatsOutils = [];
  const evenements = [];
  let texte = "";
  let sortie = "result";
  try {
    await sup.rpc("import.setup", { source: src, slug: "heritier", mode: "copy" });
    const agentDir = path.join(workspace, "agents", "heritier");
    const indexMem = path.join(agentDir, "memory", "MEMORY.md");
    const surDisque = fs.existsSync(indexMem);
    const porteLeJeton = surDisque && fs.readFileSync(indexMem, "utf8").includes(jeton);

    const fiche = path.join(agentDir, "agent.json");
    const meta = JSON.parse(fs.readFileSync(fiche, "utf8"));
    meta.allowed_tools = [];
    fs.writeFileSync(fiche, JSON.stringify(meta, null, 2) + "\n");

    sup.ecouter((m) => {
      if (typeof m.event === "string" && m.event.startsWith("approval."))
        evenements.push({ event: m.event, params: m.params });
      if (m.event !== "chat.stream" || m.params?.agent !== "heritier") return;
      const p = m.params.payload;
      if (p?.type === "assistant") {
        for (const bloc of p.message?.content ?? []) {
          if (bloc.type === "text") texte += bloc.text;
          // BRANCHE C : le decor force allowed_tools=[]. Un modele qui tente un
          // outil avant de repondre part au hub, n'obtient rien, et peut
          // conclure INCONNU alors que le jeton etait dans son propre prompt.
          if (bloc.type === "tool_use") outils.push(bloc.name);
        }
      } else if (p?.type === "user") {
        for (const bloc of p.message?.content ?? []) {
          if (bloc.type !== "tool_result") continue;
          const contenu =
            typeof bloc.content === "string"
              ? bloc.content
              : (bloc.content ?? []).map((c) => c.text ?? "").join(" ");
          resultatsOutils.push({ erreur: Boolean(bloc.is_error), contenu: contenu.slice(0, 200) });
        }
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
    await fini.catch((e) => {
      sortie = `ECHEC: ${e.message}`;
    });

    // L'observable qui manquait : ce que le SDK a REELLEMENT recu.
    const traces = lireTraces(trace);
    const derniere = traces[traces.length - 1] ?? null;
    return {
      index,
      bras: sabotage ? "sabote" : "temoin",
      ms: Date.now() - t0,
      jeton,
      surDisque,
      porteLeJeton,
      trace_presente: Boolean(derniere),
      traces: traces.length,
      bloc_memoire_present: derniere?.bloc_memoire_present ?? null,
      jeton_dans_append: derniere ? derniere.append.includes(jeton) : null,
      append_bytes: derniere?.bytes ?? null,
      texte: texte.trim(),
      restitue: texte.includes(jeton),
      restitue_normalise: normaliser(texte).includes(normaliser(jeton)),
      dit_inconnu: /INCONNU/i.test(texte),
      outils,
      resultats_outils: resultatsOutils,
      approbations: evenements,
      sortie,
    };
  } catch (e) {
    return {
      index,
      bras: sabotage ? "sabote" : "temoin",
      ms: Date.now() - t0,
      jeton,
      sortie: `ECHEC: ${e.message}`,
      trace_presente: fs.existsSync(trace),
      texte: texte.trim(),
      outils,
    };
  } finally {
    sup.kill();
    fs.rmSync(racine, { recursive: true, force: true });
  }
}

/**
 * La table de decision. Elle CLASSE, elle ne juge pas : c'est le rapport qui
 * porte le verdict, et il ne le porte qu'une fois les N runs vus.
 */
function classer(r) {
  if (!r.trace_presente) return "NON MESURE (instrument muet)";
  if (r.bras === "sabote") {
    if (r.jeton_dans_append) return "NON MESURE (levier inoperant : jeton injecte)";
    if (r.restitue_normalise) return "JUMEAU (sabote qui restitue : faux vert)";
    if (r.dit_inconnu) return "sabote nominal (INCONNU, substantiel)";
    if (!r.texte) return "NON MESURE (tour muet)";
    return "sabote : pas de jeton, pas d'INCONNU";
  }
  if (!r.jeton_dans_append) return "B - COURSE (jeton absent de l'append)";
  if (r.restitue) return "nominal";
  if (r.restitue_normalise) return "D - controle trop strict (casse/format)";
  if (r.outils.length) return `C - outil tente (${r.outils.join(",")}) puis INCONNU`;
  if (!r.texte) return "NON MESURE (tour muet)";
  return "A - VARIANCE modele (injecte, pas restitue)";
}

const bras = [];
if (BRAS_DEMANDE !== "sabote") bras.push({ nom: "temoin", sabotage: "" });
if (BRAS_DEMANDE !== "temoin")
  bras.push({ nom: "sabote", sabotage: "memoire-non-injectee" });

console.log(`SONDE TEMOIN MEMOIRE - ${N} run(s) par bras, sequentiel\n`);
const tous = [];
for (const b of bras) {
  for (let i = 1; i <= N; i++) {
    const r = await unRun({ sabotage: b.sabotage, index: i });
    r.classe = classer(r);
    tous.push(r);
    console.log(
      `[${b.nom} ${i}/${N}] ${(r.ms / 1000).toFixed(1)}s | trace=${r.trace_presente} ` +
        `bloc=${r.bloc_memoire_present} jeton_append=${r.jeton_dans_append} | ` +
        `restitue=${r.restitue} inconnu=${r.dit_inconnu} outils=[${(r.outils ?? []).join(",")}]\n` +
        `    => ${r.classe}\n` +
        `    reponse: ${(r.texte || "(vide)").slice(0, 160).replace(/\n/g, " ")}`
    );
    if (r.resultats_outils?.length)
      for (const ro of r.resultats_outils)
        console.log(`    outil rendu (erreur=${ro.erreur}): ${ro.contenu.replace(/\n/g, " ")}`);
  }
}

console.log("\n---- OBSERVATION BRUTE ----");
for (const b of bras) {
  const runs = tous.filter((r) => r.bras === b.nom);
  const comptes = new Map();
  for (const r of runs) comptes.set(r.classe, (comptes.get(r.classe) ?? 0) + 1);
  const ms = runs.map((r) => r.ms);
  console.log(
    `\nbras ${b.nom} : ${runs.length} run(s), ` +
      `duree ${Math.min(...ms) / 1000}s - ${Math.max(...ms) / 1000}s ` +
      `(mediane ${ms.sort((a, z) => a - z)[Math.floor(ms.length / 2)] / 1000}s)`
  );
  for (const [classe, n] of [...comptes].sort((a, z) => z[1] - a[1]))
    console.log(`  ${n}/${runs.length}  ${classe}`);
}

const dest = path.join(os.tmpdir(), `probe-memoire-temoin-${Date.now()}.json`);
fs.writeFileSync(dest, JSON.stringify(tous, null, 2));
console.log(`\nRuns complets (reponses, outils, approbations) : ${dest}`);
console.log(
  "\nAucune conclusion ici : la sonde MONTRE. Le verdict se prend sur la table," +
    " une fois les runs des deux bras vus."
);
