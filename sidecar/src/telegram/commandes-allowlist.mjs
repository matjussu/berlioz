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
