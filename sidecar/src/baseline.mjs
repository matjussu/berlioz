// BASELINE MESUREE - la parade au faux-rouge du pont (le fil rouge, CONTRACT).
//
// Sur D4 (outils) et D5 (skills/plugins), le REEL inclut LEGITIMEMENT plus que
// le declare projet-scope : built-ins du SDK, skills user-level et plugins
// herites. Compter tout extra comme divergence ferait FAUX-ROUGIR le pont sur
// CHAQUE vrai agent - et un faux danger desarme la relecture autant qu'un faux
// vert. Parade : au lieu d'ENUMERER cette surface heritee (liste figee qui
// perimerait au prochain SDK), on la MESURE, en montant un agent MINIMAL et en
// lisant son system/init. Ensuite, pour tout agent : attendu = baseline U declare.
//
// DECOR-GATE. La capture monte une VRAIE session SDK -> elle depend de l'auth SDK
// abonnement (un DECOR). Absente, la capture ECHOUE ; elle ne se devine pas. Une
// capture ratee/vide = NON MESURE pour D4/D5 (via baselineGate), jamais une
// baseline vide silencieuse (motif etat-qui-survit-a-son-evenement).
//
// TOUR QUASI-NUL : le SDK n'emet system/init qu'APRES la premiere entree (le
// flux est paresseux ; sonde du 23/07). On pousse donc UN message trivial, on
// capture system/init des son arrivee (~750ms, avant que le modele produise quoi
// que ce soit) et on INTERROMPT le tour aussitot. Cout : le traitement d'une
// entree "ok" interrompue, negligeable et sans sortie modele. On ne peut pas
// faire mieux : tools/skills/plugins n'apparaissent QUE dans le message
// system/init streame (le controle initializationResult ne les porte pas).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { sabotaged } from "./sabotage.mjs";

// REPRESENTATIVITE : la baseline doit etre montee SOUS LES MEMES CONDITIONS
// que les vrais agents. On monte donc un roster-bus programmatique LOCAL (meme
// forme qu'agent-child, mais SANS importer agent-child pour eviter ses effets
// de bord process.on).
//
// CORRECTION DU 24/07 - la raison qui etait ecrite ici etait FAUSSE. Elle
// disait : "passer mcpServers programmatiquement DECLENCHE le chargement des
// MCP user-level ; un agent SANS mcpServers en voit 0". Mesure : une session
// montee sans AUCUN mcpServers voit 14 connecteurs ambiants, dont 8 connected.
// Le declencheur reel est l'eligibilite de la session (auth abonnement), pas
// roster-bus. L'erreur venait de l'instrument : la sonde du 23/07 lisait
// `system/init.mcp_servers`, qui annonce zero ambiant quatre fois sur cinq -
// la meme erreur de mesure que ce que repare le lot instrument.
//
// CE QUI RESTE DE LA RAISON, honnetement : monter la baseline comme les vrais
// agents reste souhaitable par principe de representativite. Mais l'argument
// CHIFFRE qui justifiait roster-bus en particulier n'existe plus, et aucune
// mesure ne montre aujourd'hui que sa presence change la surface heritee. Le
// comportement est donc conserve SANS justification etablie, en attente d'un
// reexamen de la baseline (hors lot instrument) - et il vaut mieux le lire ici
// que de croire a un motif qui a ete mesure faux.
// roster-bus est le declencheur declare, EXCLU de baseline.mcp (deja dans
// `declared` cote reconciliation) : la baseline mesure la surface HERITEE.
const NOM_BUS = "roster-bus";
function serveurBusFactice() {
  return createSdkMcpServer({
    name: NOM_BUS,
    version: "0.1.0",
    tools: [tool("bus_publish", "declencheur baseline", { to: z.string() }, async () => ({ content: [{ type: "text", text: "ok" }] }))],
  });
}

function buildEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_BASE_URL;
  return env;
}

// Un dossier projet MINIMAL et VIDE : pas de .claude/skills, pas de settings
// projet, aucun MCP. settingSources:["project"] pointe donc sur du vide -> le
// system/init ne refletera QUE la surface heritee (user-level + built-ins).
function dossierMinimal() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-baseline-"));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  return dir;
}

const CAPTURE_TIMEOUT_MS = Number(process.env.ROSTER_BASELINE_TIMEOUT_MS ?? 30000);

// Cache pour la duree du superviseur : la surface heritee ne change pas en cours
// de session (comme la capacite des modeles). Capturee dans le MEME run que la
// reconciliation, jamais un cache perime d'un autre process.
let cache = null;

/** UN montage minimal -> lit system/init, en extrait la surface heritee. */
async function unMontage() {
  const cwd = dossierMinimal();
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* uneEntree() {
    // Une entree triviale DECLENCHE system/init (flux paresseux), puis on attend
    // pour garder la session ouverte le temps de lire l'init et d'interrompre.
    yield {
      type: "user",
      message: { role: "user", content: [{ type: "text", text: "ok" }] },
      parent_tool_use_id: null,
      session_id: "",
    };
    await jamais;
  }
  const q = query({
    prompt: uneEntree(),
    options: {
      cwd,
      systemPrompt: { type: "preset", preset: "claude_code" },
      settingSources: ["project"],
      permissionMode: "default",
      allowedTools: [],
      // Meme condition de montage que les vrais agents. ATTENTION : ce n'est
      // PAS roster-bus qui declenche l'heritage ambiant (motif mesure faux le
      // 24/07, cf en-tete) - c'est une mesure de representativite, rien de plus.
      mcpServers: { [NOM_BUS]: serveurBusFactice() },
      includePartialMessages: false,
      env: buildEnv(),
    },
  });
  try {
    const init = await Promise.race([
      (async () => {
        for await (const msg of q) {
          if (msg.type === "system" && msg.subtype === "init") return msg;
        }
        return null;
      })(),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout capture baseline")), CAPTURE_TIMEOUT_MS).unref?.()),
    ]);
    if (!init) throw new Error("aucun system/init recu : baseline non capturable");
    const skills = Array.isArray(init.skills)
      ? init.skills.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean)
      : [];
    const plugins = Array.isArray(init.plugins)
      ? init.plugins.map((p) => (typeof p === "string" ? p : p?.name)).filter(Boolean)
      : [];
    // MCP herites : les noms rapportes par system/init, SAUF roster-bus (le
    // declencheur declare). Statut IGNORE : la baseline mesure la PRESENCE
    // heritee, pas la sante (statut variable run-to-run).
    const mcp = (init.mcp_servers ?? []).map((m) => m.name).filter((n) => n && n !== NOM_BUS);
    return { tools: [...(init.tools ?? [])], skills, plugins, mcp, model: init.model ?? null };
  } finally {
    fermer();
    try {
      await q.interrupt?.();
    } catch {
      // fermer une sonde ne doit jamais faire echouer l'appelant.
    }
    try {
      fs.rmSync(cwd, { recursive: true, force: true });
    } catch {
      /* dossier temp : nettoyage best-effort */
    }
  }
}

/**
 * Capture la baseline (tools/skills/plugins/mcp herites) sur session SDK reelle.
 *
 * DOUBLE CAPTURE (finding #2, 23/07) : le set MCP herite tel que lu dans
 * `system/init` varie d'un montage a l'autre en environnement a connecteurs
 * ambiants (cf CONTRACT "Residu assume").
 *
 * PRECISION DU 24/07 : ce n'est pas l'HERITAGE qui est non deterministe, c'est
 * le CLICHE. L'heritage mesure sur la session vivante est stable (14 serveurs,
 * 8 connected, 5 montages sur 5) ; `system/init` en annonce zero quatre fois
 * sur cinq parce qu'il est emis avant que les connecteurs soient branches. La
 * parade ci-dessous reste en place en defense en profondeur, mais sa raison
 * d'etre a change : elle compense un instrument, pas un monde instable. Son
 * reexamen appartient au lot qui reprendra la baseline. Une capture unique laisse une VRAIE divergence Sens 2 rouge sur ces
 * connecteurs herites - un MUR de faux-rouges dans l'UI, exactement le "crier au
 * loup" qui detruit la confiance autant qu'un mensonge. Parade : on capture DEUX
 * fois. `baseline.mcp` = UNION des deux (absorbe tout herite vu par l'une OU
 * l'autre) ; `mcp_stable` = les deux sets sont identiques. Instable -> l'appelant
 * met le volet Sens 2 en NON MESURE (gris), jamais un rouge sur l'heritage flaky.
 * Le signal fort (Sens 1 declare-mort, deterministe) n'en depend pas.
 *
 * @returns {Promise<{tools:string[], skills:string[], plugins:string[], mcp:string[], mcp_stable:boolean, model:string, mesure_a:string}>}
 * @throws si la session ne s'ouvre pas (decor SDK absent). L'APPELANT convertit
 *   l'echec en NON MESURE (il ne fabrique jamais une baseline).
 */
export async function capturerBaseline({ force = false } = {}) {
  if (cache && !force) return cache;

  // SABOTAGE pont-baseline-sabotee : surface VIDE, comme une capture ratee en
  // silence. Le gate (baselineGate) doit la REFUSER -> D3 Sens 2 / D4 / D5 en NON
  // MESURE. mcp_stable:false par surcroit (une baseline degeneree n'est pas stable).
  if (sabotaged("pont-baseline-sabotee")) {
    return { tools: [], skills: [], plugins: [], mcp: [], mcp_stable: false, model: null, mesure_a: new Date().toISOString(), sabotee: true };
  }

  const a = await unMontage();
  const b = await unMontage();
  // LEVIER pont-baseline-instable : la 2e capture recoit un MCP herite
  // synthetique que la 1re n'a pas -> les deux sets DIFFERENT a coup sur ->
  // mcp_stable=false. Prouve deterministiquement "instable -> Sens 2 gris".
  if (sabotaged("pont-baseline-instable")) b.mcp = [...b.mcp, "__mcp-instable-force__"];

  const { mcp, mcp_stable } = fusionnerCaptures(a, b);
  cache = {
    // tools/skills/plugins : de la 1re capture (representatifs ; leur stabilite
    // n'est pas le sujet du finding #2, qui vise le mur de rouges MCP).
    tools: a.tools,
    skills: a.skills,
    plugins: a.plugins,
    mcp,
    mcp_stable,
    model: a.model,
    mesure_a: new Date().toISOString(),
  };
  return cache;
}

/**
 * Fusionne DEUX captures baseline (finding #2). Fonction PURE (testable a sec) :
 * `mcp` = UNION des deux sets herites (absorbe tout MCP vu par l'une OU l'autre,
 * reduit les faux-rouges Sens 2) ; `mcp_stable` = les deux sets sont identiques
 * (sinon la source d'heritage est instable -> l'appelant grise Sens 2).
 * @param {{mcp:string[]}} a
 * @param {{mcp:string[]}} b
 * @returns {{mcp:string[], mcp_stable:boolean}}
 */
export function fusionnerCaptures(a, b) {
  const setA = new Set(a?.mcp ?? []);
  const setB = new Set(b?.mcp ?? []);
  const mcp = [...new Set([...setA, ...setB])].sort();
  const mcp_stable = setA.size === setB.size && [...setA].every((n) => setB.has(n));
  return { mcp, mcp_stable };
}

/**
 * Capture tolerante : rend `null` au lieu de jeter quand le decor manque. Le
 * pont convertit `null` en NON MESURE pour D4/D5 (baselineGate). On distingue le
 * releve ("ce qu'on a vu") du verdict : on retourne la raison de l'echec.
 */
export async function capturerBaselineTolerant(opts) {
  try {
    const b = await capturerBaseline(opts);
    return { baseline: b, erreur: null };
  } catch (e) {
    return { baseline: null, erreur: String(e?.message || e) };
  }
}
