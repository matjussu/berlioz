// ALLOWLIST des commandes CC natives declenchables depuis Telegram (Lot L2).
//
// SOURCE UNIQUE, DEFAUT-DENY : SEULE une commande listee ici est dispatchee a
// l'agent ; tout le reste est refuse par un retour court. Editer = ajouter ou
// retirer un nom (SANS le "/"). Un point, declaratif.
//
// Curation (go Matteo, ordre Jarvis 2026-08-26-1222) : des commandes de
// COORDINATION et de MEMOIRE, sures a declencher a distance. Rien de destructif.
// Le gate n'est PAS une verif de capacite : un nom autorise mais absent chez
// l'agent rend "Unknown command" cote SDK (inoffensif, mesure L1 test-l1-live).
// C'est une barriere de PERMISSION, defaut-deny.
export const COMMANDES_TELEGRAM = new Set([
  "clear", // route vers agent.clear-reboot cote supervisor (clear + reboot, Lot 0)
  "eod-digest",
  "journal",
  "sync-agents",
  "briefing",
  "vault-boot",
  "planning",
  "inbox-triage",
]);

/**
 * Nom de commande d'un texte, ou null si ce n'est pas une commande "/nom". On
 * parse NOUS-MEMES (les skills ont des tirets, exclus des entities bot_command
 * de Telegram). Insensible a la casse, ignore les arguments et la mention
 * "/cmd@bot".
 * @param {string} text
 * @returns {string|null}
 */
export function nomCommande(text) {
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (!t.startsWith("/") || t.length < 2) return null;
  const premier = t.slice(1).split(/\s/)[0];
  const sansBot = premier.split("@")[0];
  return sansBot ? sansBot.toLowerCase() : null;
}

/**
 * DEFAUT-DENY : true seulement si le nom est dans l'allowlist.
 * @param {string} nom
 * @returns {boolean}
 */
export function estAutorisee(nom) {
  return COMMANDES_TELEGRAM.has(nom);
}

// ---------------------------------------------------------------------------
// ALLOWLIST INTER-AGENTS (Lot B, ordre 2026-09-19-1927). SURFACE SEPAREE de
// Telegram, a dessein (decision Matteo) : un coordinateur qui commande son
// subordonne n'est pas Matteo depuis son telephone - profils de risque distincts.
// Elle AJOUTE /model et /context (utiles agent->agent) ; COMMANDES_TELEGRAM reste
// INCHANGEE (pas de model/context sur Telegram). Defaut-deny, source unique.
// ---------------------------------------------------------------------------
import { sabotaged } from "../sabotage.mjs";

export const COMMANDES_INTER_AGENTS = new Set([
  "clear", // route vers agent.clear-reboot (clear + reboot), comme L2
  "model", // /model <modele> : bascule le modele de la cible (mesure Phase 0 : injection brute OK)
  "context", // /context : etat de contexte de la cible
  // skills de COORDINATION / MEMOIRE, sures a declencher a distance (memes que Telegram) :
  "eod-digest",
  "journal",
  "sync-agents",
  "briefing",
  "vault-boot",
  "planning",
  "inbox-triage",
]);

// Commandes qui PRENNENT un argument obligatoire (le reste de la ligne).
const AVEC_ARG = new Set(["model"]);

/** DEFAUT-DENY inter-agents : true seulement si le nom est dans l'allowlist. */
export function estAutoriseeInterAgent(nom) {
  return COMMANDES_INTER_AGENTS.has(nom);
}

/**
 * Parse STRICT (decision Matteo : "message entier = la commande exacte"). Rend
 * { nom, texte } si le message ENTIER est une commande inter-agents bare, sinon
 * null (defaut-deny) - auquel cas l'appelant le laisse passer en [BUS] normal.
 *  - nom dans COMMANDES_INTER_AGENTS ;
 *  - commande SANS arg : rien apres le nom ("/clear", pas "/clear fais X") ;
 *  - commande AVEC arg : un arg non vide ("/model sonnet").
 * `texte` = la commande normalisee a injecter (nom + arg eventuel, sans @bot).
 *
 * Levier de falsif "allowlist-inter-ouverte" : accepte n'importe quel /nom (le
 * defaut-deny tombe) -> une commande hors-liste serait dispatchee au lieu de
 * passer en [BUS].
 * @param {string} text
 * @returns {{nom:string, texte:string}|null}
 */
export function commandeInterAgent(text) {
  const nom = nomCommande(text);
  if (nom === null) return null;
  if (!estAutoriseeInterAgent(nom) && !sabotaged("allowlist-inter-ouverte")) return null;
  const parts = String(text).trim().split(/\s+/);
  const args = parts.slice(1);
  if (AVEC_ARG.has(nom)) {
    if (args.length === 0) return null; // arg obligatoire manquant
    return { nom, texte: `/${nom} ${args.join(" ")}` };
  }
  if (args.length > 0) return null; // strict : rien apres une commande sans arg
  return { nom, texte: `/${nom}` };
}
