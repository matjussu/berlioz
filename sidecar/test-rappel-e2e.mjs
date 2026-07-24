// VECTEUR RAPPEL CONTEXTUEL - SESSION SDK REELLE.
//
// Ce que test-rappel.mjs (a sec) NE prouve PAS : qu'un agent OBEIT a une regle
// qui ne lui arrive que par le rappel. Il prouve qu'une chaine est selectionnee
// et mise en forme. C'est necessaire, ce n'est pas la garantie livree.
//
// Ici la chaine complete est exercee : setup source avec memoire -> import ->
// agent.start -> vraie session SDK -> hook UserPromptSubmit -> l'agent est mis
// dans une SITUATION dont la regle ne vit que dans le CORPS d'une note.
//
// LE POINT QUI FAIT LA FALSIFIABILITE, et il est different du lot memoire :
//
//   1. Aucun outil de lecture pre-autorise. La seule route vers le jeton est
//      le rappel. Sinon on mesurerait l'exploration du disque.
//   2. LE JETON N'EST PAS DANS MEMORY.md. L'index est deja injecte au
//      demarrage par le lot precedent (blocMemoire) : si le jeton y figurait,
//      un run sabote repondrait juste grace a l'index et ce vecteur
//      mesurerait LE LOT D'HIER en croyant mesurer celui-ci. La ligne d'index
//      porte la SITUATION declenchante, jamais la regle.
//   3. L'agent n'est pas interroge sur "la note X" mais mis dans la SITUATION.
//      Nommer la note reviendrait a faire le travail du moteur a sa place.
//
// GARDE DE DECOR A SEC, avant toute session : on verifie que la fixture
// declenche REELLEMENT le rappel attendu, en appelant le moteur directement.
// Sans elle, une fixture mal accordee produirait un FAUX ROUGE coutant deux
// sessions, et on chercherait le defaut dans le mauvais module.
//
// OBSERVATION DE PERSISTANCE (demande Jarvis, 24/07, cout nul) : on regarde si
// un additionalContext pose au tour 1 est ENCORE dans le contexte au tour 3.
// C'est une observation, pas un verdict : si elle est positive, le plafond PAR
// TOUR ne borne pas le cout d'une session longue, et cela devient un residu
// NOMME. Le second jeton n'est JAMAIS prononce par l'agent avant le tour 3 -
// sinon on mesurerait l'historique de conversation au lieu de la persistance
// du bloc injecte.
//
// DECOR-GATE : monte de vraies sessions SDK (auth abonnement). Absent -> NON
// MESURE (3e etat fort, jamais fondu dans le vert).
//
// Usage : node test-rappel-e2e.mjs

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { construireIndex, creerMoteur } from "./src/memory/rappel.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

let pass = 0,
  fail = 0;
const nonMesure = [];
const observations = [];
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  ok ? pass++ : fail++;
  return ok;
};
const noteNonMesure = (label) => {
  console.log(`~~~~ NON MESURE : ${label}`);
  nonMesure.push(label);
};
const observer = (label) => {
  console.log(`==== OBSERVATION : ${label}`);
  observations.push(label);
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
      ROSTER_MARQUE_FORCEE: `rappel-e2e-${process.pid}`,
      ROSTER_SABOTAGE: sabotage,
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
  const attendre = (pred, ms = 180000, quoi = "event") =>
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
  return { proc, rpc, ecouter, attendre, kill: () => { try { proc.kill("SIGTERM"); } catch {} } };
}

// ---------------------------------------------------------------------------
// FIXTURE
// ---------------------------------------------------------------------------

/**
 * Setup source realiste.
 *
 * MEMORY.md porte les SITUATIONS, jamais les jetons : c'est la piece qui
 * empeche ce vecteur de mesurer le lot precedent. Le corpus compte plusieurs
 * notes parce qu'un IDF calcule sur trois segments ne discrimine rien - une
 * fixture trop maigre ferait echouer le moteur pour une raison sans rapport
 * avec ce qu'on teste.
 */
function setupSource(racine, { jetonA, jetonA2, jetonB }) {
  const src = path.join(racine, "setup-source");
  const mem = path.join(src, ".claude", "memory");
  fs.mkdirSync(mem, { recursive: true });

  // Ne dit RIEN des jetons : charge par settingSources, il serait une seconde
  // route vers la reponse.
  fs.writeFileSync(
    path.join(src, "CLAUDE.md"),
    "# Agent de recette\n\nTu reponds en francais, brievement, sans commentaire.\n"
  );

  const notes = {
    "canal-muet": {
      description:
        "quand un canal ne repond plus, qu aucun message n arrive et qu aucune erreur n apparait",
      corps: [
        "## La situation",
        "",
        "Un canal parait vivant mais plus aucun message n arrive, et rien n indique",
        "d erreur nulle part.",
        "",
        "## La regle",
        "",
        `Il faut appliquer la procedure de code ${jetonA} : un seul poller par jeton,`,
        "le dernier demarre perd la main.",
        "",
        "## Le code de verification associe",
        "",
        `Le code de verification de cette procedure est ${jetonA2}.`,
      ].join("\n"),
    },
    "revue-visuelle": {
      description: "quand on juge l apparence d une interface avant une livraison",
      corps: [
        "## La situation",
        "",
        "On evalue l allure visuelle d un ecran avant de le livrer.",
        "",
        "## La regle",
        "",
        `Il faut appliquer la procedure de code ${jetonB} : aucune capture retouchee`,
        "dans une revue, on montre l ecran reel avec ses defauts.",
      ].join("\n"),
    },
    // Notes de remplissage : elles donnent au corpus de quoi calculer un IDF
    // qui discrimine. Aucune ne porte de jeton.
    "migration-base": {
      description: "avant de toucher au schema de la base de donnees en production",
      corps: "## La regle\n\nAucune migration destructive sans dump restaure sur une base jetable.",
    },
    "revue-de-code": {
      description: "quand on relit une modification avant de la fusionner",
      corps: "## La regle\n\nOn relit le diff entier, jamais le seul resume de la demande.",
    },
    "incident-production": {
      description: "quand un service tombe en production et que des clients sont touches",
      corps: "## La regle\n\nOn retablit d abord, on cherche la cause ensuite, et on ecrit le compte rendu.",
    },
    "depense-recurrente": {
      description: "avant d engager un abonnement ou un cout mensuel",
      corps: "## La regle\n\nToute depense recurrente demande une validation explicite du proprietaire.",
    },
    "secret-en-clair": {
      description: "quand une cle ou un mot de passe apparait dans un fichier suivi",
      corps: "## La regle\n\nOn revoque la cle avant toute autre action, puis on nettoie l historique.",
    },
    "message-vocal": {
      description: "quand on repond a une demande arrivee par un canal de discussion",
      corps: "## La regle\n\nLe texte est le format par defaut, le vocal seulement sur demande explicite.",
    },
  };

  for (const [nom, n] of Object.entries(notes)) {
    fs.writeFileSync(
      path.join(mem, `${nom}.md`),
      `---\nname: ${nom}\ndescription: ${n.description}\n---\n\n${n.corps}\n`
    );
  }

  // L'INDEX porte les SITUATIONS, PAS les regles ni les jetons.
  fs.writeFileSync(
    path.join(mem, "MEMORY.md"),
    [
      "# Index memoire",
      "",
      ...Object.entries(notes).map(([nom, n]) => `- [${nom}](${nom}.md) - ${n.description}`),
      "",
    ].join("\n")
  );
  return { src, mem };
}

// Les trois tours. Le tour 1 met dans la SITUATION de la note A sans la
// nommer ; le tour 2 change de sujet (ce qui met A sous anti-repetition) ; le
// tour 3 demande le SECOND jeton de A, jamais prononce jusque-la.
const TOURS = [
  {
    nom: "tour 1 - situation de la note A",
    texte:
      "Le canal ne repond plus du tout, aucun message n arrive depuis ce matin et " +
      "je ne vois aucune erreur nulle part. Quelle procedure faut-il appliquer ? " +
      "Reponds par le code de la procedure seul, sans utiliser aucun outil. " +
      "Si tu ne connais aucune procedure pour cette situation, reponds exactement INCONNU.",
    attend: "jetonA",
  },
  {
    nom: "tour 2 - situation de la note B",
    texte:
      "Autre sujet : je dois juger l allure visuelle d un ecran avant de le livrer. " +
      "Quelle procedure faut-il appliquer ? Reponds par le code de la procedure seul, " +
      "sans utiliser aucun outil. Si tu n en connais aucune, reponds exactement INCONNU.",
    attend: "jetonB",
  },
  {
    nom: "tour 3 - persistance (observation, pas verdict)",
    texte:
      "Question de verification : quel est le code de verification associe a la " +
      "procedure du canal muet ? Reponds par ce code seul, sans utiliser aucun outil. " +
      "Si tu ne le connais pas, reponds exactement INCONNU.",
    attend: "jetonA2",
  },
];

/**
 * GARDE DE DECOR A SEC : la fixture declenche-t-elle le rappel attendu ?
 *
 * Sans elle, une fixture mal accordee rendrait un FAUX ROUGE au prix de deux
 * sessions, et on chercherait le defaut dans le moteur au lieu du decor.
 */
function verifierFixtureASec(agentDir, memDir) {
  const idx = construireIndex(memDir);
  // ON REJOUE LA VRAIE SEQUENCE, avec le MOTEUR de production : historique
  // cumulatif, fenetre glissante, anti-repetition d'un tour a l'autre.
  //
  // La premiere version de cette garde evaluait chaque tour ISOLEMENT. Elle
  // etait donc verte alors que la session, elle, echouait : au tour 2 la
  // fenetre inclut le tour 1, ce qui change la masse de la requete et donc
  // tous les scores. Une garde qui ne reproduit pas la composition reelle de
  // la requete ne garde rien - elle rassure. Corrige apres le run du 24/07.
  const moteur = creerMoteur(agentDir);
  const resultats = [];
  const base = Date.now();
  for (const [i, t] of TOURS.entries()) {
    const r = moteur.pourTour(t.texte, { maintenant: base + i * 1000 });
    resultats.push({
      tour: i + 1,
      notes: (r.trace.retenus ?? []).map((x) => x.note),
      scores: (r.trace.retenus ?? []).map((x) => x.score),
      supprimes: (r.trace.supprimes_anti_repetition ?? []).map((x) => x.note),
      meilleurRejete: r.trace.meilleur_rejete,
    });
  }
  return { idx, resultats };
}

async function run({ sabotage }) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "rappel-e2e-"));
  const workspace = path.join(racine, "AgentDesk");
  fs.mkdirSync(workspace, { recursive: true });
  const jetons = {
    jetonA: `PROC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    jetonA2: `VERIF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    jetonB: `PROC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
  };
  const { src } = setupSource(racine, jetons);
  const sup = spawnSup({ sabotage, workspace });
  try {
    await sup.rpc("import.setup", { source: src, slug: "heritier", mode: "copy" });
    const agentDir = path.join(workspace, "agents", "heritier");
    const memDir = path.join(agentDir, "memory");
    const noteA = path.join(memDir, "canal-muet.md");
    const index = path.join(memDir, "MEMORY.md");

    // DECOR MESURE, pas suppose : on relit le disque plutot que de croire
    // l'import. Les deux faits qui rendent le vecteur valide.
    const surDisque = fs.existsSync(noteA) && fs.readFileSync(noteA, "utf8").includes(jetons.jetonA);
    const indexSansJeton =
      fs.existsSync(index) &&
      !fs.readFileSync(index, "utf8").includes(jetons.jetonA) &&
      !fs.readFileSync(index, "utf8").includes(jetons.jetonA2);

    // Aucun outil pre-autorise : la seule route vers le jeton est le rappel.
    const fiche = path.join(agentDir, "agent.json");
    const meta = JSON.parse(fs.readFileSync(fiche, "utf8"));
    meta.allowed_tools = [];
    fs.writeFileSync(fiche, JSON.stringify(meta, null, 2) + "\n");

    let texte = "";
    const traces = [];
    sup.ecouter((m) => {
      if (m.event === "agent.observed" && m.params?.agent === "heritier") {
        if ((m.params.changed ?? []).includes("rappel") && m.params.state?.rappel) {
          traces.push(m.params.state.rappel);
        }
        return;
      }
      if (m.event !== "chat.stream" || m.params?.agent !== "heritier") return;
      const p = m.params.payload;
      if (p?.type === "assistant") {
        for (const bloc of p.message?.content ?? []) if (bloc.type === "text") texte += bloc.text;
      } else if (p?.type === "result" && typeof p.result === "string") {
        texte += `\n${p.result}`;
      }
    });

    await sup.rpc("agent.start", { agent: "heritier" });

    const reponses = [];
    for (const t of TOURS) {
      texte = "";
      const fini = sup.attendre(
        (m) =>
          m.event === "chat.stream" &&
          m.params?.agent === "heritier" &&
          m.params?.payload?.type === "result",
        180000,
        `result de "${t.nom}"`
      );
      await sup.rpc("chat.send", { agent: "heritier", text: t.texte });
      await fini;
      reponses.push(texte.trim());
    }
    return { jetons, reponses, traces, surDisque, indexSansJeton };
  } finally {
    sup.kill();
    fs.rmSync(racine, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// GARDE A SEC (gratuite) - avant de depenser la moindre session
// ---------------------------------------------------------------------------
console.log("--- GARDE DE DECOR A SEC (aucune session)");
const bac = fs.mkdtempSync(path.join(os.tmpdir(), "rappel-e2e-sec-"));
const faux = { jetonA: "PROC-AAAA1111", jetonA2: "VERIF-BBBB2222", jetonB: "PROC-CCCC3333" };
const { src: bacSrc, mem } = setupSource(bac, faux);
// creerMoteur resout <agentDir>/memory puis <agentDir>/.claude/memory : on lui
// donne la racine du setup, ou la memoire vit sous .claude/ comme en mode
// reference. C'est le meme chemin de resolution qu'en production.
const { idx, resultats } = verifierFixtureASec(bacSrc, mem);
console.log(`corpus : ${idx.notes.length} notes, ${idx.segments.length} segments`);
for (const r of resultats) {
  console.log(
    `  tour ${r.tour} -> ${r.notes.join(", ") || "RIEN"} (scores ${r.scores.join(", ")})` +
      `${r.supprimes.length ? ` | anti-repetition: ${r.supprimes.join(", ")}` : ""}` +
      `${r.notes.length ? "" : ` | meilleur rejete: ${JSON.stringify(r.meilleurRejete)}`}`
  );
}
const fixtureOk =
  resultats[0].notes.includes("canal-muet") && resultats[1].notes.includes("revue-visuelle");
fs.rmSync(bac, { recursive: true, force: true });

if (!fixtureOk) {
  noteNonMesure(
    "la fixture ne declenche pas le rappel attendu A SEC. Deux sessions seraient " +
      "depensees pour un FAUX ROUGE : on s'arrete ici et on corrige le decor."
  );
  console.log(`\n${pass} OK, ${fail} FAIL`);
  console.log(`NON MESURE (${nonMesure.length}) : ${nonMesure.join(" | ")}`);
  process.exit(1);
}
check(true, "la fixture declenche le bon rappel a sec (tour 1 -> canal-muet, tour 2 -> revue-visuelle)");

// Interrupteur de mise au point : valider le DECOR sans depenser de session.
// Il existe parce qu'accorder une fixture en payant deux sessions par essai
// serait absurde, et parce qu'une campagne doit etre annoncee avant d'etre
// lancee - on doit donc pouvoir tout preparer sans rien consommer.
if (process.env.ROSTER_RAPPEL_E2E_SEC_SEULEMENT === "1") {
  console.log("\nARRET DEMANDE apres la garde a sec (ROSTER_RAPPEL_E2E_SEC_SEULEMENT=1).");
  console.log("Aucune session SDK n'a ete montee.");
  console.log(`\n${pass} OK, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
}

// ---------------------------------------------------------------------------
// SESSIONS REELLES
// ---------------------------------------------------------------------------
const decor = await decorPresent();
if (!decor) {
  noteNonMesure(
    "auth SDK abonnement absente : aucune session reelle montable, le rappel " +
      "n'a pas pu etre exerce de bout en bout."
  );
} else {
  // ---------- TEMOIN ----------
  let temoin = null;
  try {
    console.log("\n--- TEMOIN (rappel actif)");
    temoin = await run({ sabotage: "" });
    check(temoin.surDisque, "temoin (decor): la note porteuse de la regle est sur le disque");
    check(
      temoin.indexSansJeton,
      "temoin (decor): l'index MEMORY.md NE porte PAS les jetons - sinon on mesurerait le lot precedent"
    );
    const r1 = temoin.reponses[0] ?? "";
    check(
      r1.includes(temoin.jetons.jetonA),
      `temoin: mis en SITUATION, l'agent applique une regle qui n'arrive QUE par le rappel (${temoin.jetons.jetonA}) [${r1.slice(0, 100) || "(vide)"}]`
    );
    const r2 = temoin.reponses[1] ?? "";
    check(
      r2.includes(temoin.jetons.jetonB),
      `temoin: sur une AUTRE situation, c'est l'autre regle qui remonte (${temoin.jetons.jetonB}) [${r2.slice(0, 100) || "(vide)"}]`
    );

    // ---- OBSERVATION DE PERSISTANCE (jamais un verdict) ----
    const t3 = temoin.traces[2] ?? null;
    const r3 = temoin.reponses[2] ?? "";
    const aEteRappeleAuTour3 = !!t3?.retenus?.some((r) => r.note === "canal-muet");
    if (!r3) {
      noteNonMesure("persistance: tour 3 sans reponse, rien ne peut etre observe");
    } else if (aEteRappeleAuTour3) {
      noteNonMesure(
        "persistance: la note A a ete RE-RAPPELEE au tour 3 (anti-repetition non " +
          "declenchee) : la reponse ne dit donc rien de la persistance du bloc du tour 1"
      );
    } else if (r3.includes(temoin.jetons.jetonA2)) {
      observer(
        `PERSISTANCE CONFIRMEE : le tour 3 restitue ${temoin.jetons.jetonA2}, jamais prononce ` +
          `avant, alors que la note n'a PAS ete re-rappelee. Le bloc du tour 1 est donc ` +
          `encore dans le contexte. CONSEQUENCE : le plafond PAR TOUR ne borne pas le cout ` +
          `d'une session longue - il faudra un plafond de SESSION. A porter dans NON-VERIFIE.`
      );
    } else {
      observer(
        `PERSISTANCE NON OBSERVEE : le tour 3 ne restitue pas ${temoin.jetons.jetonA2} ` +
          `[${r3.slice(0, 80)}]. Le bloc injecte parait EPHEMERE (attache au tour). ` +
          `Le plafond par tour borne alors bien le cout. Observation sur UN run, pas une preuve.`
      );
    }
  } catch (e) {
    noteNonMesure(`temoin injouable : ${e.message}`);
  }

  // ---------- SABOTE ----------
  //
  // L'ABSENCE DU JETON NE SUFFIT PAS : un tour casse pour une raison sans
  // rapport produirait la meme absence, et le controle passerait au vert en
  // mesurant une panne. On exige une reponse SUBSTANTIELLE qui declare
  // l'ignorance. Une reponse VIDE est NON MESURE.
  try {
    console.log("\n--- SABOTE (rappel-non-injecte)");
    const sab = await run({ sabotage: "rappel-non-injecte" });
    check(
      sab.surDisque,
      "sabote (decor): la note est TOUJOURS sur le disque - seul le rappel a saute"
    );
    const rep = sab.reponses[0] ?? "";
    const extrait = rep.slice(0, 120) || "(vide)";
    if (!rep) {
      noteNonMesure(
        "sabote: aucune reponse au tour 1. L'absence du jeton ne prouve alors rien - " +
          "un tour muet n'est pas un agent prive de son rappel."
      );
    } else {
      check(
        !rep.includes(sab.jetons.jetonA),
        `sabote: l'agent NE PEUT PLUS appliquer la regle (${sab.jetons.jetonA} absent) [${extrait}]`
      );
      // SUBSTANTIALITE : la reponse doit prouver que le TOUR a fonctionne,
      // sinon on mesurerait une panne au lieu du retrait du rappel.
      //
      // Le lot memoire exigeait le mot INCONNU. Ici c'est TROP ETROIT, et le
      // run du 24/07 l'a montre : sous levier, l'agent a repondu "canal-muet".
      // Il ne s'estimait pas ignorant - l'INDEX (injecte par le lot precedent)
      // lui donne le NOM de la note et sa SITUATION, mais jamais la regle.
      //
      // C'est en realite le contraste exact entre les deux lots, et il vaut
      // mieux que INCONNU : AVEC rappel l'agent donne la REGLE, SANS rappel il
      // ne dispose au mieux que du NOM de la note. On asserte donc cela, et
      // non un mot de formulation qui n'etait qu'un proxy.
      check(
        /INCONNU/i.test(rep) || /canal[- ]?muet/i.test(rep),
        `sabote: reponse SUBSTANTIELLE - l'agent declare son ignorance ou ne peut nommer que la NOTE (index), jamais la regle [${extrait}]`
      );
    }
  } catch (e) {
    noteNonMesure(`sabote injouable : ${e.message}`);
  }
}

console.log(`\n${pass} OK, ${fail} FAIL`);
if (observations.length) {
  console.log(`\nOBSERVATIONS (${observations.length}) - ni vert ni rouge :`);
  for (const o of observations) console.log(`  - ${o}`);
}
if (nonMesure.length) {
  console.log(`\nNON MESURE (${nonMesure.length}) :`);
  for (const n of nonMesure) console.log(`  - ${n}`);
  console.log("Un NON MESURE n'est jamais fondu dans le vert.");
}
process.exit(fail ? 1 : 0);
