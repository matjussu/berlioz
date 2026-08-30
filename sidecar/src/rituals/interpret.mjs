// Interpretation du francais (R1). Le texte libre "toutes les 30 min, resume
// les news tech" est lu par l'IA pour en EXTRAIRE l'horaire ; la mission reste
// le texte libre, les agents viennent du multi-select (JAMAIS du texte).
//
// DEUX TEMPS, la confirmation est bloquante par CONSTRUCTION :
//   1. interpreterTexte -> propose {schedule, horaire_humain, mission, agents}.
//      Elle N'ECRIT RIEN.
//   2. l'utilisateur CONFIRME -> createAutomation (automations.mjs) ecrit.
// Deux verbes distincts : rien ne peut etre cree sans passer par le second.
//
// Le vrai parse passe par query() HEADLESS one-shot (0 session agent, pattern
// capabilities.mjs). Il n'est pas unit-testable ; interpreterTexte prend donc
// un `parse` INJECTABLE (comme dispatch pour R0), et les tests l'injectent.

// Le SDK est charge PARESSEUSEMENT dans parseViaLLM (seul point qui l'utilise) :
// le coeur testable (interpreterTexte/construirePrompt/parseReponseLLM) reste
// sans dependance externe, donc rejouable a sec sans node_modules installe.
import { validerSchedule } from "../schedule.mjs";
import { createAutomation } from "./automations.mjs";
import { sabotaged } from "../sabotage.mjs";

/**
 * Prompt d'extraction. On demande UNIQUEMENT l'horaire (le QUAND) ; le QUOI
 * reste le texte tel quel cote appelant. Sortie exigee : JSON seul.
 */
export function construirePrompt(texte) {
  return [
    "Tu extrais l'HORAIRE d'une instruction d'automatisation ecrite en francais.",
    "Tu ne t'occupes QUE du QUAND (la programmation), pas du QUOI (la mission).",
    "",
    "Formes de schedule possibles (choisis-en UNE) :",
    '  - intervalle regulier : {"type":"interval","every_minutes":N}  (N >= 15)',
    '  - chaque jour a une heure : {"type":"daily","at":"HH:MM"}',
    '  - certains jours : {"type":"weekly","days":[0..6],"at":"HH:MM"}  (0=dimanche)',
    "",
    "Reponds STRICTEMENT en JSON, sans aucun texte autour :",
    '  {"schedule": <une des formes>, "horaire_humain": "<reformulation courte en francais>"}',
    "",
    `Instruction : "${texte}"`,
  ].join("\n");
}

/**
 * Extrait l'objet JSON d'une reponse LLM, tolerant a de la prose autour. Jette
 * si aucun JSON exploitable - un echec DIT, jamais un objet vide silencieux.
 */
export function parseReponseLLM(raw) {
  const s = String(raw ?? "");
  const i = s.indexOf("{");
  const j = s.lastIndexOf("}");
  if (i < 0 || j <= i) throw new Error("aucun JSON dans la reponse du modele");
  return JSON.parse(s.slice(i, j + 1));
}

/**
 * Vrai parse via query() headless one-shot. Aligne sur l'usage query() prouve
 * dans ce codebase (agent-child.mjs:1121-1146) : on itere le stream, on accumule
 * le texte (stream_event/text_delta + blocs assistant), on s'arrete au result.
 * 0 session d'agent consommee. NON unit-teste (LLM) : verifie en live.
 */
export async function parseViaLLM(texte, { cwd = process.cwd() } = {}) {
  const { query } = await import("@anthropic-ai/claude-agent-sdk");
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* entree() {
    yield { type: "user", message: { role: "user", content: construirePrompt(texte) } };
    await jamais; // ne pas clore avant d'avoir lu le result
  }
  const q = query({ prompt: entree(), options: { cwd } });
  let out = "";
  try {
    for await (const msg of q) {
      if (msg.type === "stream_event" && msg.event?.delta?.type === "text_delta") {
        out += msg.event.delta.text ?? "";
      } else if (msg.type === "assistant" && Array.isArray(msg.message?.content)) {
        for (const b of msg.message.content) if (b.type === "text") out += b.text ?? "";
      } else if (msg.type === "result") {
        if (!out && typeof msg.result === "string") out = msg.result;
        break;
      }
    }
  } finally {
    fermer();
    try {
      await q.interrupt?.();
    } catch {
      // la fermeture d'une sonde ne doit jamais faire echouer l'appelant
    }
  }
  return parseReponseLLM(out);
}

/**
 * Interprete le texte libre et PROPOSE une automatisation. N'ECRIT RIEN : la
 * creation reste createAutomation, apres confirmation explicite. Un horaire que
 * l'IA n'a pas su lire (schedule invalide) rend {ok:false, raison} : la
 * confirmation ne s'offre pas, jamais un horaire invente presente comme sur.
 *
 * @param {{texte:string, agents:string[]}} entree
 * @param {{parse?: (texte:string)=>Promise<{schedule,horaire_humain}>}} deps
 */
export async function interpreterTexte(workspaceDir, { texte, agents }, { parse = (t) => parseViaLLM(t) } = {}) {
  let brut;
  try {
    brut = await parse(texte);
  } catch (e) {
    return { ok: false, raison: `interpretation impossible : ${String(e?.message || e)}` };
  }

  // Validation de l'horaire EXTRAIT. Invalide -> on bloque (regle 9 : une preuve
  // sur un horaire non compris doit echouer, pas passer). Sous sabotage, on
  // saute la validation et on presente l'invalide comme valide.
  if (!sabotaged("automation-interpret-force-valide")) {
    try {
      validerSchedule(brut?.schedule);
    } catch (e) {
      return { ok: false, raison: `horaire non compris : ${String(e?.message || e)}` };
    }
  }

  const interpretation = {
    schedule: brut.schedule,
    horaire_humain: brut.horaire_humain ?? null,
    mission: texte, // le QUOI reste le texte libre
    agents: Array.isArray(agents) ? agents : [],
  };

  // CONFIRMATION BLOQUANTE : interpret n'ecrit rien. Sous sabotage, elle cree
  // tout de suite -> quelque chose est ecrit avant validation (le vecteur
  // rien-avant-confirmation rougit).
  if (sabotaged("automation-interpret-auto-create")) {
    try {
      createAutomation(workspaceDir, { slug: `auto-${Date.now()}`, ...interpretation });
    } catch {
      // la creation forcee peut echouer (slug, schedule) : peu importe, le
      // levier a deja rompu la propriete des qu'il tente d'ecrire.
    }
  }

  return { ok: true, interpretation };
}
