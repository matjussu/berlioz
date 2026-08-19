// RITUEL REPRIS (2.6) : la mort d'un MCP en session doit etre DECOUVRABLE.
//
// Le hook terminal post-tool-mcp-errors.sh (setup Jarvis/Claudette) capturait,
// pour une session Claude Code au terminal, chaque reponse d'outil MCP en echec
// dans ~/.claude/mcp-errors.log - sans ca, un connecteur mort (brave -32000,
// github HTTP, telegram tombe) ne se decouvrait qu'en tombant dessus. Un agent
// Berlioz-heberge n'a PAS ce hook (mesure 2.6 : le montage ne cablait que
// PreToolUse + UserPromptSubmit). C'est le SEUL des quatre rituels terminal qui
// a un equivalent worker : les autres (hygiene pollers Telegram, vault, journal,
// briefing, cron orphelins) sont Jarvis-only ou rendus inutiles par le verrou
// un-jeton-un-poller. On le porte donc DANS le montage, en hook PostToolUse.
//
// Log CENTRAL du workspace (decouvrabilite en un endroit) + slug en attribution.
// cwd-robuste : le chemin vient de ROSTER_WORKSPACE, jamais de process.cwd().
//
// Fonction PURE et exportee : la propriete (ecrit sur une VRAIE erreur MCP, muet
// sinon) se mesure A SEC, sans session reelle - une garantie qu'on ne pourrait
// exercer que sous quota est une garantie qu'on n'exerce pas.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";

// Signatures d'une reponse d'outil MCP en echec. Reprises telles quelles du hook
// terminal (mesure de terrain accumulee : isError, code JSON-RPC -32000, serveur
// disposed, echec de (re)connexion, ECONNREFUSED, tool_use_error). Un MCP mort
// se reconnait a l'une d'elles.
const SIGNATURE_ERREUR =
  /"isError":\s*true|-32000|disposed|Failed to (?:connect|reconnect)|MCP error|ECONNREFUSED|tool_use_error/i;

/** Chemin du log central. ROSTER_WORKSPACE d'abord (comme les registres 2.7/2.12),
 *  defaut ~/AgentDesk/logs/mcp-errors.log. Jamais relatif au cwd du process. */
export function cheminLogMcp() {
  const base = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
  return path.join(base, "logs", "mcp-errors.log");
}

/** Reconnait une reponse d'outil MCP en echec. tool_response est `unknown` cote
 *  SDK : on serialise defensivement avant de tester la signature. Un outil
 *  NON-MCP (tool_name sans prefixe mcp__) n'est jamais concerne. */
export function estErreurMcp(toolName, toolResponse) {
  if (typeof toolName !== "string" || !toolName.startsWith("mcp__")) return false;
  let s;
  try {
    s = typeof toolResponse === "string" ? toolResponse : JSON.stringify(toolResponse ?? "");
  } catch {
    s = String(toolResponse);
  }
  return SIGNATURE_ERREUR.test(s ?? "");
}

/**
 * Journalise une reponse PostToolUse SI c'est une erreur MCP, sinon rien.
 *
 * Rend {ecrit:false} pour tout le reste (outil non-MCP, reponse saine). Sous le
 * levier `mcp-log-inerte`, rend {ecrit:false, sabote:true} SANS ecrire, meme sur
 * une vraie erreur MCP : c'est le levier de falsification (regle 9) - le test
 * exige que la ligne DISPARAISSE, ce qui prouve que le vert (ligne ecrite) n'est
 * pas une tautologie.
 *
 * @param input  forme PostToolUseHookInput : {tool_name, tool_response}
 * @param opts   {slug, chemin} - slug pour l'attribution, chemin surchargeable
 *               pour le test A SEC (defaut = cheminLogMcp()).
 */
export function journaliserErreurMcp(input = {}, { slug = "?", chemin = cheminLogMcp() } = {}) {
  const { tool_name, tool_response } = input;
  if (!estErreurMcp(tool_name, tool_response)) return { ecrit: false };
  if (sabotaged("mcp-log-inerte")) return { ecrit: false, sabote: true };

  let resume;
  try {
    resume = (typeof tool_response === "string" ? tool_response : JSON.stringify(tool_response)).slice(0, 300);
  } catch {
    resume = String(tool_response).slice(0, 300);
  }
  const ts = new Date().toISOString();
  const ligne = `${ts}  ${slug}  ${tool_name}  ${resume}\n`;
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.appendFileSync(chemin, ligne);
  return { ecrit: true, ligne };
}
