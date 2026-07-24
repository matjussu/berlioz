// HARNAIS PARTAGE : monter une VRAIE session SDK et lire ce qu'elle a monte.
//
// Utilise par la sonde (probe-isolation-mcp.mjs) et par le vecteur sur session
// reelle (test-isolation-mcp-e2e.mjs). Un seul montage pour les deux : si la
// sonde et le vecteur montaient differemment, le vecteur ne mesurerait pas ce
// que la sonde a explore.
//
// LE POINT DELICAT, mesure le 24/07 : les connecteurs claude.ai se branchent
// de facon ASYNCHRONE ("[MCP] claude.ai connectors running fully async
// (nonblocking)"). system/init peut donc partir AVANT eux - c'est toute
// l'explication de l'intermittence constatee en phase 1 (14/15 un jour, 0 sur
// 14 montages un autre). Consequence directe : COMPTER les serveurs dans
// system/init n'est pas un instrument fiable. Le verdict d'eligibilite ecrit
// par le CLI dans son journal de debug, lui, est deterministe - c'est une
// DECISION, pas une course. On lit donc le journal, et on attend qu'il ait
// tranche avant de couper.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createSdkMcpServer, tool, query } from "@anthropic-ai/claude-agent-sdk";
import { buildSessionOptions } from "../src/agent-child.mjs";

/** Meme forme que le bus reel : un MCP passe EXPLICITEMENT via mcpServers. */
export const busSonde = createSdkMcpServer({
  name: "roster-bus",
  version: "0.1.0",
  tools: [
    tool("bus_publish", "sonde", { to: z.string() }, async () => ({
      content: [{ type: "text", text: "ok" }],
    })),
  ],
});

/**
 * Le CLI n'initialise la session qu'a l'arrivee du PREMIER message (mesure :
 * un generateur qui ne produit rien ne declenche aucun system/init). On en
 * envoie donc un, et on coupe des qu'on a ce qu'on est venu chercher - avant
 * que le modele ait fini de repondre.
 */
async function* unSeulTour() {
  yield {
    type: "user",
    message: { role: "user", content: [{ type: "text", text: "ping" }] },
    parent_tool_use_id: null,
    session_id: "",
  };
  await new Promise(() => {});
}

const VERDICTS = /\[claudeai-mcp\] (Disabled|No access token|Missing|Fetched|Fetch failed)/;

/**
 * Monte une session dans `agentDir` et rend ce qu'elle a REELLEMENT monte.
 *
 * @param {string} agentDir dossier de l'agent (son .claude/settings.json fait foi)
 * @param {object} opts
 * @param {number} opts.attenteVerdictMs delai max d'attente du verdict CLI
 * @returns {Promise<{init:boolean, serveurs:string[], ambiants:string[],
 *   outils:string[], verdict:string[], connexionsAmbiantes:string[], journal:string}>}
 */
export async function monterSession(agentDir, { attenteVerdictMs = 15000 } = {}) {
  const journalPath = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "sonde-journal-")),
    "debug.log"
  );

  const options = buildSessionOptions({
    agentDir,
    mySlug: "sonde",
    peerLine: "Aucun autre agent sur le bus pour l'instant.",
    tools: ["Read"],
    busServer: busSonde,
    preToolUseGate: async () => ({ continue: true }),
    buildEnv: () => {
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY;
      delete env.ANTHROPIC_AUTH_TOKEN;
      delete env.ANTHROPIC_BASE_URL;
      return env;
    },
    onStderr: () => {},
  });

  const ac = new AbortController();
  const stream = query({
    prompt: unSeulTour(),
    options: { ...options, debug: true, debugFile: journalPath, abortController: ac },
  });

  const lire = () => {
    try {
      return fs.readFileSync(journalPath, "utf8");
    } catch {
      return "";
    }
  };

  let init = null;
  const limite = setTimeout(() => ac.abort(), 120000);
  limite.unref?.();
  try {
    for await (const msg of stream) {
      if (msg.type === "system" && msg.subtype === "init") {
        init = msg;
        break;
      }
    }
    // Le verdict d'eligibilite peut arriver APRES l'init (course asynchrone) :
    // on l'attend explicitement au lieu de conclure sur ce qui se trouvait la.
    const jusqua = Date.now() + attenteVerdictMs;
    while (Date.now() < jusqua && !VERDICTS.test(lire())) {
      await new Promise((r) => setTimeout(r, 250));
    }
  } catch (e) {
    if (!/abort/i.test(String(e?.message))) throw e;
  } finally {
    clearTimeout(limite);
    ac.abort();
    try {
      await stream.return?.();
    } catch {
      /* flux deja coupe */
    }
  }

  await new Promise((r) => setTimeout(r, 300)); // laisse le journal se vider
  const journal = lire();
  fs.rmSync(path.dirname(journalPath), { recursive: true, force: true });

  const lignes = journal.split("\n");
  const serveurs = (init?.mcp_servers ?? []).map((s) => `${s.name}:${s.status}`);
  return {
    init: Boolean(init),
    serveurs,
    ambiants: serveurs.filter((s) => !s.startsWith("roster-bus")),
    outils: init?.tools ?? [],
    verdict: lignes.filter((l) => l.includes("[claudeai-mcp]")),
    // Une tentative de connexion a un connecteur ambiant laisse cette trace,
    // qu'elle aboutisse ou non. C'est la mesure d'EFFET la moins ambigue :
    // isole, il ne doit y en avoir AUCUNE.
    connexionsAmbiantes: lignes.filter((l) => /claude\.ai proxy transport/i.test(l)),
    journal,
  };
}

/**
 * Ouvre une session et la REND VIVANTE a l'appelant.
 *
 * `monterSession` ci-dessus coupe des qu'elle a lu ce qu'elle voulait ; or
 * `mcpServerStatus()` n'est interrogeable que sur une session OUVERTE (fermer le
 * flux ferme le canal de controle - c'est ce qui l'avait fait declarer cassee le
 * 23/07). Les vecteurs qui mesurent l'etat reel ont donc besoin de cette
 * variante, et de la fermer eux-memes.
 *
 * @returns {Promise<{stream:object, init:object|null, fermer:() => Promise<void>}>}
 */
export async function ouvrirSession(agentDir, { attenteInitMs = 60000 } = {}) {
  const options = buildSessionOptions({
    agentDir,
    mySlug: "sonde",
    peerLine: "Aucun autre agent sur le bus pour l'instant.",
    tools: ["Read"],
    busServer: busSonde,
    preToolUseGate: async () => ({ continue: true }),
    buildEnv: () => {
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY;
      delete env.ANTHROPIC_AUTH_TOKEN;
      delete env.ANTHROPIC_BASE_URL;
      return env;
    },
    onStderr: () => {},
  });

  const ac = new AbortController();
  const stream = query({ prompt: unSeulTour(), options: { ...options, abortController: ac } });

  let init = null;
  const boucle = (async () => {
    for await (const msg of stream) {
      if (msg.type === "system" && msg.subtype === "init") init = msg;
    }
  })().catch(() => {});

  const limite = Date.now() + attenteInitMs;
  while (!init && Date.now() < limite) await new Promise((r) => setTimeout(r, 50));

  return {
    stream,
    get init() {
      return init;
    },
    fermer: async () => {
      ac.abort();
      try {
        await stream.return?.();
      } catch {
        /* deja coupe */
      }
      await boucle;
    },
  };
}

/** Le CLI a-t-il REELLEMENT recupere des connecteurs ? (et combien) */
export function serveursRecuperes(verdict) {
  for (const l of verdict) {
    const m = l.match(/\[claudeai-mcp\] Fetched (\d+) servers/);
    if (m) return Number(m[1]);
  }
  return null; // aucun fetch annonce : voir le verdict pour la raison
}
