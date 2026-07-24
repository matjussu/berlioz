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
 * @param {object} [opts.optionsSup] options SDK ajoutees au montage (mcpServers
 *        supplementaires, strictMcpConfig...). Le lot du branchement des MCP en a
 *        besoin pour faire VARIER le site de declaration d'un bras a l'autre ;
 *        sans ce point d'entree, chaque bras se monterait a sa facon et on
 *        comparerait des montages plutot que des sites de declaration.
 * @param {string} [opts.attendreFichier] chemin dont on attend l'APPARITION. Sert
 *        au temoin MCP, qui trace son demarrage : c'est la mesure d'execution, et
 *        c'est elle qui donne son delai de reference a un vecteur d'absence.
 * @param {number} [opts.attenteFichierMs] duree max d'attente de ce fichier
 * @returns {Promise<{init:boolean, serveurs:string[], ambiants:string[],
 *   outils:string[], verdict:string[], connexionsAmbiantes:string[],
 *   fichierVuAMs:number|null, attenduMs:number, journal:string}>}
 */
export async function monterSession(
  agentDir,
  {
    attenteVerdictMs = 15000,
    optionsSup = {},
    optionsBuild = {},
    attendreFichier = null,
    attenteFichierMs = 0,
  } = {}
) {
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
    // `optionsBuild` traverse la FONCTION DE PRODUCTION, il ne la contourne
    // pas. C'est la difference entre un garde qui rejoue le chemin reel et une
    // reconstitution : les serveurs d'un agent doivent arriver au SDK par le
    // meme code que celui qui les y mettra en production, sinon la sonde
    // mesurerait un montage qui n'existe nulle part.
    ...optionsBuild,
  });

  const ac = new AbortController();
  // Reference de temps du DELAI D'EXECUTION : l'instant du montage, pas celui
  // de l'init. Un vecteur d'absence attend depuis le moment ou il a monte, donc
  // c'est ce delai-la qu'il faut lui donner - et pas un delai compte depuis un
  // evenement qui arrive lui-meme apres un temps variable.
  const tMontage = Date.now();
  const stream = query({
    prompt: unSeulTour(),
    options: {
      ...options,
      ...optionsSup,
      debug: true,
      debugFile: journalPath,
      abortController: ac,
    },
  });

  const lire = () => {
    try {
      return fs.readFileSync(journalPath, "utf8");
    } catch {
      return "";
    }
  };

  let init = null;
  let fichierVuAMs = null;
  let attenduMs = 0;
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
    //
    // Le fichier attendu suit la meme logique, pour la meme raison : le
    // demarrage des MCP est NON BLOQUANT (sdk.d.ts:1148-1160). On tient donc la
    // session ouverte au moins aussi longtemps qu'on pretend avoir attendu -
    // sinon un vecteur d'absence conclurait sur une session qu'il a coupee
    // avant que le serveur ait eu sa chance de demarrer.
    //
    // LA DUREE D'ATTENTE EST ASSAINIE, et ce n'est pas de la prudence
    // decorative : au premier run de V0, un delai jamais rendu par ce harnais a
    // produit une fenetre NaN. `Date.now() >= NaN` est FAUX pour toujours, donc
    // la borne cessait d'exister en silence - le montage attendait sans fin, en
    // se presentant comme une mesure en cours. Une duree non finie est un
    // defaut d'appelant : on retombe sur l'attente de verdict, on ne s'y suspend
    // pas.
    const attenteFichierSaine = Number.isFinite(attenteFichierMs)
      ? Math.max(0, attenteFichierMs)
      : 0;
    attenduMs = Math.max(attenteVerdictMs, attenteFichierSaine);
    const jusqua = Date.now() + attenduMs;
    for (;;) {
      if (attendreFichier && fichierVuAMs === null && fs.existsSync(attendreFichier))
        fichierVuAMs = Date.now() - tMontage;
      const verdictLu = VERDICTS.test(lire());
      const fichierFini = !attendreFichier || fichierVuAMs !== null;
      if ((verdictLu && fichierFini) || Date.now() >= jusqua) break;
      await new Promise((r) => setTimeout(r, 100));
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
    // Le delai d'execution et la duree REELLEMENT attendue sortent d'ici. Les
    // avoir calcules sans les rendre, c'etait laisser l'appelant croire qu'il
    // les avait : `undefined` s'est propage en NaN, et la fenetre d'un vecteur
    // d'absence a disparu sans un mot.
    fichierVuAMs,
    attenduMs,
    init: Boolean(init),
    // Les sous-agents SUR DISQUE que la session a reellement enregistres. Sans
    // ce champ, "aucun serveur declare en frontmatter n'a demarre" est
    // ambigu : on ne sait pas si la protection a joue ou si le sous-agent
    // n'etait meme pas charge. Une absence n'est lisible que quand on peut
    // montrer que la chose etait bien la.
    agents: init?.agents ?? [],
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

/**
 * Monte une session, lui fait CONSOMMER UN VRAI TOUR, et rend ce qui s'est
 * passe pendant ce tour.
 *
 * POURQUOI CETTE VARIANTE EXISTE. `monterSession` coupe a l'init : elle mesure
 * ce qu'un MONTAGE produit. Or certaines choses ne se produisent qu'a
 * l'USAGE - le serveur MCP declare en frontmatter d'un sous-agent SUR DISQUE ne
 * demarre pas au montage (mesure S1 bras 4 : le sous-agent est pourtant bien
 * enregistre dans `init.agents`, dans les deux bras). Pour savoir ce que
 * `strictMcpConfig` en fait, il faut que le sous-agent soit reellement invoque.
 *
 * ELLE RAPPORTE CE QUE LE MODELE A FAIT, PAS CE QU'ON ESPERAIT. `outilsAppeles`
 * dit quels outils ont ete demandes pendant le tour. Un decor ou l'invocation
 * n'a pas eu lieu doit se lire comme tel : sans ce champ, "le marqueur est
 * absent" se confondrait avec "le modele n'a jamais appele l'outil", et on
 * conclurait sur un chemin jamais emprunte.
 *
 * @returns {Promise<{init:boolean, agents:string[], serveurs:string[],
 *   outilsAppeles:string[], fichierVuAMs:number|null, tourFini:boolean,
 *   attenduMs:number, journal:string}>}
 */
export async function monterEtInvoquer(
  agentDir,
  {
    prompt,
    tools = ["Read"],
    optionsBuild = {},
    attendreFichier = null,
    attenteFichierMs = 60000,
    maxMs = 240000,
  }
) {
  const journalPath = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "sonde-journal-")),
    "debug.log"
  );

  async function* unTour() {
    yield {
      type: "user",
      message: { role: "user", content: [{ type: "text", text: prompt }] },
      parent_tool_use_id: null,
      session_id: "",
    };
    await new Promise(() => {});
  }

  const options = buildSessionOptions({
    agentDir,
    mySlug: "sonde",
    peerLine: "Aucun autre agent sur le bus pour l'instant.",
    tools,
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
    ...optionsBuild,
  });

  const ac = new AbortController();
  const tMontage = Date.now();
  const stream = query({
    prompt: unTour(),
    options: { ...options, debug: true, debugFile: journalPath, abortController: ac },
  });

  let init = null;
  let tourFini = false;
  let fichierVuAMs = null;
  const outilsAppeles = [];
  const limite = setTimeout(() => ac.abort(), maxMs);
  limite.unref?.();

  const guetter = () => {
    if (attendreFichier && fichierVuAMs === null && fs.existsSync(attendreFichier))
      fichierVuAMs = Date.now() - tMontage;
  };

  try {
    for await (const msg of stream) {
      guetter();
      if (msg.type === "system" && msg.subtype === "init") init = msg;
      if (msg.type === "assistant") {
        for (const bloc of msg.message?.content ?? [])
          if (bloc?.type === "tool_use") outilsAppeles.push(bloc.name);
      }
      if (msg.type === "result") {
        tourFini = true;
        break;
      }
    }
    // Le tour peut se conclure AVANT que le serveur du sous-agent ait fini de
    // demarrer : meme course que partout ailleurs, meme traitement. On tient la
    // session ouverte le temps annonce plutot que de conclure sur une absence
    // qu'on n'a pas attendue.
    const jusqua = Date.now() + (Number.isFinite(attenteFichierMs) ? attenteFichierMs : 0);
    while (fichierVuAMs === null && Date.now() < jusqua) {
      guetter();
      await new Promise((r) => setTimeout(r, 200));
    }
  } catch (e) {
    if (!/abort/i.test(String(e?.message))) throw e;
  } finally {
    clearTimeout(limite);
    guetter();
    ac.abort();
    try {
      await stream.return?.();
    } catch {
      /* flux deja coupe */
    }
  }

  await new Promise((r) => setTimeout(r, 300));
  const journal = (() => {
    try {
      return fs.readFileSync(journalPath, "utf8");
    } catch {
      return "";
    }
  })();
  fs.rmSync(path.dirname(journalPath), { recursive: true, force: true });

  return {
    init: Boolean(init),
    agents: init?.agents ?? [],
    serveurs: (init?.mcp_servers ?? []).map((s) => `${s.name}:${s.status}`),
    outilsAppeles,
    fichierVuAMs,
    tourFini,
    attenduMs: Date.now() - tMontage,
    journal,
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
