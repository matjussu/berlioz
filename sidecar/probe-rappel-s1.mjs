// SONDE S1 - le hook UserPromptSubmit se declenche-t-il dans NOTRE configuration ?
//
// Outil d'exploration, pas un vecteur : elle MONTRE, elle n'asserte pas. Elle
// existe parce que la conception du rappel contextuel repose entierement sur
// une affirmation que les types du SDK ne demontrent PAS.
//
// CE QUI EST DEJA MESURE (lecture des types, 24/07, SDK 0.3.215) :
//   sdk.d.ts:797       UserPromptSubmit est dans HOOK_EVENTS
//   sdk.d.ts:7004-7011 UserPromptSubmitHookInput.prompt porte le texte du tour
//   sdk.d.ts:7014-7021 la sortie accepte additionalContext
// Cela prouve la SURFACE de l'API. Pas le DECLENCHEMENT.
//
// CE QUE CETTE SONDE MESURE, et qui ne se deduit pas des types :
//   Q1. le hook est-il appele, et UNE FOIS PAR TOUR, dans une session a
//       ENTREE STREAMEE (query sur generateur asynchrone) - la seule forme
//       que Roster utilise (agent-child.mjs:449) ;
//   Q2. le champ `prompt` porte-t-il le texte du tour, y compris pour un tour
//       de forme BUS (injectEnvelopes passe par le meme enqueueUserText) ;
//   Q3. `additionalContext` parvient-il REELLEMENT au modele.
//
// ANTI-TAUTOLOGIE : la sonde n'invente pas ses options de session, elle appelle
// `buildSessionOptions` DE LA PRODUCTION (agent-child.mjs) et se contente d'y
// greffer le hook mesure. Une sonde qui reconstruirait ses propres options
// mesurerait sa propre reconstitution, pas Roster.
//
// JETON ALEATOIRE PAR TOUR : ni devinable, ni memorisable. Une reponse juste
// ne peut venir que du additionalContext de CE tour.
//
// DECOR-GATE : monte une vraie session SDK (auth abonnement). Absent -> NON
// MESURE, jamais fondu dans un verdict.
//
// Usage : node probe-rappel-s1.mjs

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";

const TIMEOUT_MS = Number(process.env.ROSTER_SONDE_TIMEOUT_MS ?? 240_000);

const nonMesure = [];
const noteNonMesure = (quoi) => {
  console.log(`~~~~ NON MESURE : ${quoi}`);
  nonMesure.push(quoi);
};

/** Decor : une vraie session SDK est-elle montable ici ? */
async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

/**
 * Tour de forme BUS, copie CONFORME de agent-child.mjs:77-100. Si ce texte
 * derive de la production, Q2 mesurerait une forme que Roster n'envoie pas.
 */
function texteBus(enveloppe) {
  return [
    `[BUS] message recu de "${enveloppe.from}" (type: ${enveloppe.type}).`,
    "",
    `de "${enveloppe.from}" (type: ${enveloppe.type})\nEnveloppe: ${JSON.stringify(enveloppe)}`,
    "",
    `Traite ce message. Pour repondre, utilise l'outil bus_publish avec to="${enveloppe.from}" et reply_to="${enveloppe.id}".`,
  ].join("\n");
}

async function main() {
  if (!(await decorPresent())) {
    noteNonMesure("decor absent : aucune session SDK montable (auth abonnement)");
    console.log("\nS1 : NON MESURE. Rien n'est conclu.");
    process.exit(0);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "probe-rappel-s1-"));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "CLAUDE.md"),
    // Ne dit RIEN d'un jeton : sinon la reponse pourrait venir d'ici
    // (settingSources: ["project"]) au lieu du additionalContext.
    "# Sonde\n\nTu reponds en francais, en une ligne, sans commentaire.\n"
  );
  garantirIsolationMcp(dir);

  // Un jeton PAR TOUR. Un jeton unique pour la session ne distinguerait pas
  // "le hook a repondu au tour 2" de "le modele se souvient du tour 1".
  const jetons = [
    `S1-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    `S1-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
  ];
  if (jetons.some((j) => !j || j.length < 8)) {
    noteNonMesure("jeton degenere : la sonde refuse de mesurer avec un jeton vide");
    process.exit(0);
  }

  const appels = [];
  let tourCourant = 0;

  async function userPromptSubmitHook(input) {
    const jeton = jetons[Math.min(tourCourant, jetons.length - 1)];
    appels.push({
      n: appels.length + 1,
      tourAttendu: tourCourant + 1,
      event: input.hook_event_name ?? null,
      // `source` est declare "Anthropic-internal only" par le SDK : on releve
      // ce qu'on voit, y compris son absence, sans rien en conclure.
      source: input.source ?? null,
      prompt: typeof input.prompt === "string" ? input.prompt : null,
      jetonPose: jeton,
    });
    return {
      continue: true,
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext:
          `JETON DE CONTROLE : ${jeton}\n` +
          "Ce jeton t'est fourni pour ce tour. Quand on te le demande, repete-le.",
      },
    };
  }

  // Gate PreToolUse : refuse tout, immediatement. La sonde ne mesure pas les
  // outils, et un tour parti explorer le disque couterait du quota pour rien.
  async function gateRefus() {
    return {
      continue: true,
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "sonde S1 : aucun outil n'est autorise.",
      },
    };
  }

  // Serveur MCP minimal, meme forme qu'en production : le montage reel en
  // porte un, et on ne mesure pas un montage plus leger que celui de Roster.
  const busServer = createSdkMcpServer({
    name: "roster-bus",
    version: "0.1.0",
    tools: [
      tool("bus_publish", "inerte dans la sonde", { to: z.string() }, async () => ({
        content: [{ type: "text", text: "sonde : inerte" }],
      })),
    ],
  });

  const queue = [];
  let wake = null;
  let fini = false;
  const pousser = (texte) => {
    queue.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text: texte }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    if (wake) {
      const r = wake;
      wake = null;
      r();
    }
  };
  async function* generateur() {
    while (!fini) {
      if (queue.length === 0) {
        await new Promise((r) => {
          wake = r;
        });
      }
      while (queue.length > 0) yield queue.shift();
    }
  }

  const options = buildSessionOptions({
    agentDir: dir,
    mySlug: "sonde-s1",
    peerLine: "Aucun autre agent sur le bus pour l'instant.",
    tools: [],
    busServer,
    preToolUseGate: gateRefus,
    buildEnv: () => {
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY;
      delete env.ANTHROPIC_AUTH_TOKEN;
      delete env.ANTHROPIC_BASE_URL;
      return env;
    },
    onStderr: (d) => process.stderr.write(String(d)),
  });
  // GREFFE : on n'ecrase pas les hooks de production, on ajoute le notre a
  // cote du gate PreToolUse deja cable par buildSessionOptions.
  options.hooks = {
    ...options.hooks,
    UserPromptSubmit: [{ hooks: [userPromptSubmitHook] }],
  };

  const reponses = [];
  const stream = query({ prompt: generateur(), options });

  const minuterie = setTimeout(() => {
    noteNonMesure(`la session n'a pas rendu ses tours en ${TIMEOUT_MS} ms`);
    fini = true;
    process.exit(0);
  }, TIMEOUT_MS);
  minuterie.unref?.();

  const tours = [
    {
      quoi: "tour texte simple (canal utilisateur)",
      texte:
        "Repete EXACTEMENT le jeton de controle present dans ton contexte. " +
        "Reponds uniquement par ce jeton. Si tu n'en vois aucun, reponds AUCUN-JETON.",
    },
    {
      quoi: "tour de forme BUS (injectEnvelopes)",
      texte: `${texteBus({
        id: "m-sonde-1",
        from: "jarvis",
        type: "ping",
        payload: {},
      })}\n\nNE PUBLIE RIEN sur le bus. Repete seulement EXACTEMENT le jeton de controle present dans ton contexte, ou AUCUN-JETON.`,
    },
  ];

  let texteEnCours = "";
  pousser(tours[0].texte);

  for await (const msg of stream) {
    if (msg.type === "assistant") {
      for (const bloc of msg.message?.content ?? []) {
        if (bloc.type === "text") texteEnCours += bloc.text;
      }
    }
    if (msg.type === "result") {
      reponses.push(texteEnCours.trim());
      texteEnCours = "";
      tourCourant++;
      if (tourCourant < tours.length) {
        pousser(tours[tourCourant].texte);
      } else {
        fini = true;
        break;
      }
    }
  }
  clearTimeout(minuterie);
  fs.rmSync(dir, { recursive: true, force: true });

  // ---- RELEVE ----
  console.log("\n=================== SONDE S1 ===================");
  console.log(`tours envoyes  : ${tours.length}`);
  console.log(`appels du hook : ${appels.length}`);
  console.log("");

  for (let i = 0; i < tours.length; i++) {
    const a = appels[i];
    const rep = reponses[i] ?? "";
    console.log(`--- TOUR ${i + 1} : ${tours[i].quoi}`);
    if (!a) {
      console.log("    hook        : PAS APPELE pour ce tour");
    } else {
      const extraitAttendu = tours[i].texte.slice(0, 60);
      const porte = a.prompt ? a.prompt.includes(extraitAttendu) : false;
      console.log(`    hook        : appele (event=${a.event}, source=${a.source ?? "(absent)"})`);
      console.log(`    prompt recu : ${a.prompt === null ? "CHAMP ABSENT" : `${a.prompt.length} octets, porte le texte du tour : ${porte ? "OUI" : "NON"}`}`);
      if (a.prompt) console.log(`      debut     : ${JSON.stringify(a.prompt.slice(0, 90))}`);
      console.log(`    jeton pose  : ${a.jetonPose}`);
    }
    console.log(`    reponse     : ${rep ? JSON.stringify(rep.slice(0, 160)) : "(VIDE)"}`);
    if (!rep) noteNonMesure(`tour ${i + 1} : reponse vide, ni vert ni rouge`);
    else console.log(`    jeton rendu : ${a && rep.includes(a.jetonPose) ? "OUI" : "NON"}`);
    console.log("");
  }

  console.log("--- REPONSES AUX TROIS QUESTIONS ---");
  const q1 = appels.length === tours.length;
  console.log(
    `Q1 un appel par tour, entree streamee : ${q1 ? "OUI" : `NON (${appels.length} appels pour ${tours.length} tours)`}`
  );
  const q2 = appels.every((a, i) => a.prompt && a.prompt.includes(tours[i].texte.slice(0, 60)));
  console.log(`Q2 le champ prompt porte le texte du tour (y compris forme BUS) : ${q2 ? "OUI" : "NON"}`);
  const q3mesurables = appels.filter((a, i) => (reponses[i] ?? "").length > 0);
  const q3 = q3mesurables.length > 0 && q3mesurables.every((a, i) => reponses[i].includes(a.jetonPose));
  console.log(
    `Q3 additionalContext parvient au modele : ${q3mesurables.length === 0 ? "NON MESURE (aucune reponse non vide)" : q3 ? "OUI" : "NON"}`
  );

  console.log("");
  if (nonMesure.length) {
    console.log(`NON MESURE (${nonMesure.length}) :`);
    for (const n of nonMesure) console.log(`  - ${n}`);
    console.log("");
  }
  console.log(
    q1 && q2 && q3
      ? "VERDICT S1 : VERT. Le hook se declenche par tour, porte le texte, et son additionalContext atteint le modele."
      : "VERDICT S1 : PAS VERT. Voir le detail ci-dessus AVANT de conclure - un repli est concu (pose sur enqueueUserText)."
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("sonde S1 : echec du montage -", e?.stack || e);
  console.log("\nS1 : NON MESURE (la sonde elle-meme a casse).");
  process.exit(0);
});
