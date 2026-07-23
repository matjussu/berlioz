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
import { query } from "@anthropic-ai/claude-agent-sdk";
import { sabotaged } from "./sabotage.mjs";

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

/**
 * Capture la baseline (tools/skills/plugins herites) sur session SDK reelle.
 *
 * @returns {Promise<{tools:string[], skills:string[], plugins:string[], model:string, mesure_a:string}>}
 * @throws si la session ne s'ouvre pas (decor SDK absent) OU si le levier de
 *   sabotage force une capture vide. L'APPELANT convertit l'echec en NON MESURE
 *   (il ne fabrique jamais une baseline).
 */
export async function capturerBaseline({ force = false } = {}) {
  if (cache && !force) return cache;

  // SABOTAGE pont-baseline-sabotee : on rend une surface VIDE, comme si la
  // capture avait rate en silence. Le gate (baselineGate) doit la REFUSER ->
  // D4/D5 en NON MESURE. Ici on renvoie l'objet degenere sans jeter, pour
  // prouver que meme une baseline "presente mais vide" ne passe pas.
  if (sabotaged("pont-baseline-sabotee")) {
    return { tools: [], skills: [], plugins: [], model: null, mesure_a: new Date().toISOString(), sabotee: true };
  }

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
    cache = {
      tools: [...(init.tools ?? [])],
      skills,
      plugins,
      model: init.model ?? null,
      mesure_a: new Date().toISOString(),
    };
    return cache;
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
