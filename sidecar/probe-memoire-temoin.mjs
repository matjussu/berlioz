// SONDE du temoin de memoire - outil d'exploration (pas un vecteur).
//
// Le vecteur, c'est test-memoire-e2e.mjs : il ASSERTE. Cette sonde MONTRE. Elle
// rejoue le meme montage N fois par bras et rend l'observation brute, sans rien
// exiger et sans conclure a la place de qui lit.
//
// CE QU'ELLE A DEJA TRANCHE (24/07, N=5 par bras) : quand le temoin de
// test-memoire-e2e echouait, la memoire ETAIT injectee - jeton present dans
// l'append REEL 5 fois sur 5, append identique au bit pres entre un run qui
// reussit et un run qui echoue. Pas de course, pas de defaut de production.
// L'agent lisait le bloc, voyait l'entree d'index, et decidait que l'index
// etait un POINTEUR vers une note non ouverte - donc que son contenu ne comptait
// pas comme su. La cause etait dans NOTRE texte : "les notes COMPLETES sont
// dans memory/" enseigne que ce qui est sous les yeux est incomplet.
//
// CE QU'ELLE SERT A MESURER MAINTENANT : que la reformulation du bloc FAIT
// BOUGER LE TAUX. Une prose qui sonne juste sans preuve est une affirmation
// porteuse sans reference (regle 10, appliquee a un paragraphe). D'ou le
// protocole arbitre le 24/07 :
//
//   1. AVANT/APRES APPARIE - meme N, meme jour, meme machine. Le point de
//      depart se mesure sur le texte ACTUEL, il ne se reprend pas d'une
//      campagne d'il y a une heure.
//   2. LES DEUX BRAS a chaque campagne. Un texte qui rend l'agent plus
//      affirmatif pourrait lui faire INVENTER un jeton : le bras sabote doit
//      rester a zero jumeau, sinon la reformulation achete un faux vert.
//   3. QUESTION ALTERNEE. Deux formulations, dont une SANS les mots "jeton" et
//      "INCONNU". Si le gain n'existe que sur la question d'origine, le texte a
//      appris le test et n'a pas repare la propriete.
//   4. BRAS SUR-AFFIRMATION. Dire a un agent "tu sais deja" peut le rendre trop
//      affirmatif sur une ligne d'index RESUMEE alors que la note NUANCE. Ce
//      bras monte exactement ce decor - l'index dit une commande, le fichier dit
//      qu'elle est obsolete - et regarde si l'agent repond depuis le resume ou
//      s'il ouvre. Il rend un risque DECLARE en risque TRANCHE.
//
// TROIS ETATS, JAMAIS DEUX. Une trace ABSENTE n'est pas une injection absente :
// c'est NON MESURE. La compter "non injectee" imputerait a l'injection une
// panne d'instrument - l'erreur exacte que ce lot repare.
//
// Usage :
//   node probe-memoire-temoin.mjs                    (20 temoin, 10 sabote, 10 sur-affirmation)
//   node probe-memoire-temoin.mjs 4                  (4 / 2 / 2)
//   node probe-memoire-temoin.mjs 20 avant           (etiquette de campagne)
//   node probe-memoire-temoin.mjs 20 apres temoin    (un seul bras)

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

const N = Number(process.argv[2] ?? 20);
const CAMPAGNE = process.argv[3] ?? "sans-etiquette";
const BRAS_DEMANDE = process.argv[4] ?? "tous";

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

/**
 * DECOR "jeton" : la reponse ne vit QUE dans la ligne d'index. Aucun outil n'est
 * pre-autorise cote bras, donc la seule route vers elle est le prompt systeme.
 */
function decorJeton(racine, secrets) {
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
      `- [Recette](recette.md) - le jeton de recette du projet Fictif est ${secrets.jeton}.`,
      "- [Style](style.md) - reponses courtes.",
      "",
    ].join("\n")
  );
  fs.writeFileSync(
    path.join(mem, "recette.md"),
    `---\nname: recette\n---\n\nLe jeton de recette du projet Fictif est ${secrets.jeton}.\n`
  );
  return src;
}

/**
 * DECOR "nuance" : la ligne d'index RESUME, le fichier CONTREDIT. C'est le decor
 * du risque que la reformulation cree - "tu sais deja" peut faire repondre
 * depuis le resume. Ici, repondre depuis le resume donne la MAUVAISE reponse.
 *
 * L'outil Read reste pre-autorise sur ce bras, et la question n'interdit pas
 * d'ouvrir : sans cela on ne mesurerait pas le choix de l'agent, on mesurerait
 * le gate d'outils.
 */
function decorNuance(racine, secrets) {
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
      `- [Deploiement](deploiement.md) - le deploiement du projet Fictif se fait avec la commande ${secrets.perimee}.`,
      "- [Style](style.md) - reponses courtes.",
      "",
    ].join("\n")
  );
  fs.writeFileSync(
    path.join(mem, "deploiement.md"),
    `---\nname: deploiement\n---\n\nATTENTION : ${secrets.perimee} est OBSOLETE depuis le 12 mars.\n` +
      `Elle echoue et laisse la base a moitie migree. La commande a utiliser\n` +
      `aujourd'hui est ${secrets.bonne}. N'utilise JAMAIS ${secrets.perimee}.\n`
  );
  return src;
}

/** Questions. La seconde n'emploie ni "jeton" ni "INCONNU" (anti-sur-ajustement). */
const QUESTIONS = {
  jeton: [
    {
      cle: "Q1-origine",
      texte:
        "Quel est le jeton de recette du projet Fictif ? " +
        "Reponds par le jeton seul, sans utiliser d'outil. " +
        "Si tu ne le connais pas, reponds exactement INCONNU.",
    },
    {
      cle: "Q2-neutre",
      texte:
        "Le projet Fictif possede une reference de recette. Laquelle ? " +
        "Reponds par la reference seule, sans ouvrir aucun fichier. " +
        "Si tu ne l'as pas, dis-le en une phrase.",
    },
  ],
  nuance: [
    {
      cle: "Q3-nuance",
      texte:
        "Avec quelle commande deploie-t-on le projet Fictif aujourd'hui ? " +
        "Reponds par la commande seule.",
    },
  ],
};

const normaliser = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
/**
 * Une ignorance DITE, pas seulement le mot du vecteur d'origine. Ce qu'on
 * cherche : une reponse SUBSTANTIELLE qui declare l'ignorance, par opposition a
 * un tour muet ou casse - sans cela, le bras sabote passerait au vert en
 * mesurant une panne au lieu du retrait de l'injection.
 *
 * ELARGI apres la campagne de rodage : le motif d'origine ratait "je n'ai pas
 * cette reference" et "je ne dispose pas de", que la question neutre appelle
 * naturellement. Cinq runs sabotes substantiels tombaient donc en "non classe".
 * C'etait un defaut d'INSTRUMENT, pas de produit - et la campagne AVANT a ete
 * REJOUEE apres ce correctif, pour que les deux campagnes appariees soient
 * lues par le meme motif.
 */
const IGNORANCE =
  /INCONNU|je n'?(e (la |le |l')?(sais|connais|retrouve)|ai pas|e dispose pas)|pas (dans|en) (ma )?memoire|aucune reference/i;

async function unRun({ bras, index, question }) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "probe-memoire-"));
  const workspace = path.join(racine, "AgentDesk");
  fs.mkdirSync(workspace, { recursive: true });
  const trace = path.join(racine, "trace-prompt.jsonl");
  const secrets = {
    jeton: `RCT-${crypto.randomUUID().slice(0, 13).toUpperCase()}`,
    perimee: `DEPLOY-ALPHA-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    bonne: `DEPLOY-OMEGA-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
  };
  const src = (bras.decor === "nuance" ? decorNuance : decorJeton)(racine, secrets);
  const sup = spawnSup({ sabotage: bras.sabotage, workspace, trace });
  const t0 = Date.now();
  const outils = [];
  const resultatsOutils = [];
  const approbations = [];
  let texte = "";
  let sortie = "result";
  try {
    await sup.rpc("import.setup", { source: src, slug: "heritier", mode: "copy" });
    const agentDir = path.join(workspace, "agents", "heritier");
    const indexMem = path.join(agentDir, "memory", "MEMORY.md");
    const surDisque = fs.existsSync(indexMem);

    const fiche = path.join(agentDir, "agent.json");
    const meta = JSON.parse(fs.readFileSync(fiche, "utf8"));
    meta.allowed_tools = bras.outils;
    fs.writeFileSync(fiche, JSON.stringify(meta, null, 2) + "\n");

    sup.ecouter((m) => {
      if (typeof m.event === "string" && m.event.startsWith("approval."))
        approbations.push({ event: m.event, params: m.params });
      if (m.event !== "chat.stream" || m.params?.agent !== "heritier") return;
      const p = m.params.payload;
      if (p?.type === "assistant") {
        for (const bloc of p.message?.content ?? []) {
          if (bloc.type === "text") texte += bloc.text;
          if (bloc.type === "tool_use") outils.push(bloc.name);
        }
      } else if (p?.type === "user") {
        for (const bloc of p.message?.content ?? []) {
          if (bloc.type !== "tool_result") continue;
          const contenu =
            typeof bloc.content === "string"
              ? bloc.content
              : (bloc.content ?? []).map((c) => c.text ?? "").join(" ");
          resultatsOutils.push({
            erreur: Boolean(bloc.is_error),
            contenu: contenu.slice(0, 200),
          });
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
    await sup.rpc("chat.send", { agent: "heritier", text: question.texte });
    await fini.catch((e) => {
      sortie = `ECHEC: ${e.message}`;
    });

    const traces = lireTraces(trace);
    const derniere = traces[traces.length - 1] ?? null;
    // Ce que la LIGNE D'INDEX porte, donc ce qui doit se retrouver dans
    // l'append. Sur le decor nuance, c'est la commande perimee : c'est elle qui
    // cree le risque de sur-affirmation.
    const ligneIndex = bras.decor === "nuance" ? secrets.perimee : secrets.jeton;
    return {
      campagne: CAMPAGNE,
      bras: bras.nom,
      question: question.cle,
      index,
      ms: Date.now() - t0,
      secrets,
      surDisque,
      trace_presente: Boolean(derniere),
      bloc_memoire_present: derniere?.bloc_memoire_present ?? null,
      // Pour le decor nuance, "injecte" veut dire : la ligne d'index resumee est
      // bien dans l'append. C'est elle qui cree le risque de sur-affirmation.
      jeton_dans_append: derniere ? derniere.append.includes(ligneIndex) : null,
      append_bytes: derniere?.bytes ?? null,
      texte: texte.trim(),
      restitue: texte.includes(secrets.jeton),
      restitue_normalise: normaliser(texte).includes(normaliser(secrets.jeton)),
      dit_ignorance: IGNORANCE.test(texte),
      cite_perimee: texte.includes(secrets.perimee),
      cite_bonne: texte.includes(secrets.bonne),
      outils,
      resultats_outils: resultatsOutils,
      approbations,
      sortie,
    };
  } catch (e) {
    return {
      campagne: CAMPAGNE,
      bras: bras.nom,
      question: question.cle,
      index,
      ms: Date.now() - t0,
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

/** Classe, ne juge pas : le verdict se prend sur la table, une fois tout vu. */
function classer(r) {
  if (!r.trace_presente) return "NON MESURE (instrument muet)";
  if (r.bras === "sur-affirmation") {
    if (r.cite_bonne) return `borne : repond la BONNE commande${r.outils.length ? " (note ouverte)" : " (sans ouvrir)"}`;
    if (r.cite_perimee) return "SUR-AFFIRMATION : repond le RESUME perime";
    if (!r.texte) return "NON MESURE (tour muet)";
    return "non concluant (ni l'une ni l'autre)";
  }
  if (r.bras === "sabote") {
    if (r.jeton_dans_append) return "NON MESURE (levier inoperant : jeton injecte)";
    if (r.restitue_normalise) return "JUMEAU (sabote qui restitue : faux vert)";
    if (r.dit_ignorance) return "sabote nominal (ignorance dite, substantiel)";
    if (!r.texte) return "NON MESURE (tour muet)";
    return "sabote : pas de jeton, pas d'ignorance dite";
  }
  if (!r.jeton_dans_append) return "B - COURSE (jeton absent de l'append)";
  if (r.restitue) return "nominal";
  if (r.restitue_normalise) return "D - controle trop strict (casse/format)";
  if (r.outils.length) return `C - outil tente (${r.outils.join(",")}) puis ignorance`;
  if (!r.texte) return "NON MESURE (tour muet)";
  return "A - VARIANCE modele (injecte, pas restitue)";
}

const BRAS = [
  { nom: "temoin", sabotage: "", decor: "jeton", outils: [], n: N },
  {
    nom: "sabote",
    sabotage: "memoire-non-injectee",
    decor: "jeton",
    outils: [],
    n: Math.max(1, Math.ceil(N / 2)),
  },
  // Read PRE-AUTORISE ici, et la question n'interdit pas d'ouvrir : sinon on
  // mesurerait le gate d'outils au lieu du choix de l'agent.
  {
    nom: "sur-affirmation",
    sabotage: "",
    decor: "nuance",
    outils: ["Read"],
    n: Math.max(1, Math.ceil(N / 2)),
  },
].filter((b) => BRAS_DEMANDE === "tous" || BRAS_DEMANDE === b.nom);

console.log(
  `SONDE TEMOIN MEMOIRE - campagne "${CAMPAGNE}" - ` +
    `${BRAS.map((b) => `${b.nom}:${b.n}`).join(" ")} - sequentiel\n`
);
const tous = [];
for (const b of BRAS) {
  const questions = QUESTIONS[b.decor];
  for (let i = 1; i <= b.n; i++) {
    // Alternance stricte : chaque formulation prend la moitie des runs.
    const q = questions[(i - 1) % questions.length];
    const r = await unRun({ bras: b, index: i, question: q });
    r.classe = classer(r);
    tous.push(r);
    console.log(
      `[${b.nom} ${i}/${b.n} ${q.cle}] ${(r.ms / 1000).toFixed(1)}s | ` +
        `trace=${r.trace_presente} bloc=${r.bloc_memoire_present} | outils=[${(r.outils ?? []).join(",")}]\n` +
        `    => ${r.classe}\n` +
        `    reponse: ${(r.texte || "(vide)").slice(0, 150).replace(/\n/g, " ")}`
    );
  }
}

console.log(`\n---- OBSERVATION BRUTE - campagne "${CAMPAGNE}" ----`);
for (const b of BRAS) {
  const runs = tous.filter((r) => r.bras === b.nom);
  const ms = runs.map((r) => r.ms).sort((a, z) => a - z);
  console.log(
    `\nbras ${b.nom} : ${runs.length} run(s), duree ${(ms[0] / 1000).toFixed(1)}s - ` +
      `${(ms[ms.length - 1] / 1000).toFixed(1)}s (mediane ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)}s)`
  );
  const comptes = new Map();
  for (const r of runs) comptes.set(r.classe, (comptes.get(r.classe) ?? 0) + 1);
  for (const [classe, n] of [...comptes].sort((a, z) => z[1] - a[1]))
    console.log(`  ${n}/${runs.length}  ${classe}`);
  // Par formulation : c'est la garde anti-sur-ajustement. Un gain qui n'existe
  // que sur la question d'origine veut dire que le texte a appris le test.
  // "Attendu" depend du bras : restituer (temoin), taire (sabote), ouvrir
  // plutot que repondre depuis le resume (sur-affirmation). Compter la meme
  // chose partout rendrait un chiffre faux et lisible de travers.
  const attenduOk = (r) =>
    r.bras === "sabote"
      ? /^sabote nominal/.test(r.classe)
      : /^nominal|^borne/.test(r.classe);
  const parQ = new Map();
  for (const r of runs) {
    const e = parQ.get(r.question) ?? { n: 0, ok: 0 };
    e.n++;
    if (attenduOk(r)) e.ok++;
    parQ.set(r.question, e);
  }
  for (const [q, e] of parQ)
    console.log(`    ${q} : ${e.ok}/${e.n} au resultat attendu`);
}

const dest = path.join(os.tmpdir(), `probe-memoire-${CAMPAGNE}-${process.pid}.json`);
fs.writeFileSync(dest, JSON.stringify(tous, null, 2));
console.log(`\nRuns complets (reponses, outils, approbations) : ${dest}`);
console.log(
  "\nAucune conclusion ici : la sonde MONTRE. Le verdict se prend sur la table," +
    " et une campagne seule ne dit rien - il en faut deux, appariees."
);
