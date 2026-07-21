// Pourquoi le transport vers le moteur est tombe - en clair, pas en spinner.
//
// Module SANS DEPENDANCE (ni Tauri, ni DOM) pour une raison precise : la
// logique qui decide du message affiche doit etre testable a sec, avec la
// VRAIE ligne emise par un superviseur reellement bloque. `agentHost.ts`
// importe Tauri statiquement et n'est donc pas chargeable hors webview ;
// sans cette extraction, ce comportement ne serait verifiable qu'a l'oeil.
//
// Contexte (incident du 2026-07-21, recette natif) : au rechargement de page,
// le contexte JS est detruit mais le sidecar SURVIT avec le verrou de
// workspace. Le superviseur suivant refuse de demarrer et le dit tres bien
// sur sa sortie standard, puis sort avec le code 2. L'interface jetait ce
// message et laissait tourner un spinner : l'utilisateur voyait "ca charge"
// la ou le systeme savait deja, et depuis le debut, que c'etait bloque.

/** Raison generique, quand rien de plus precis n'a ete recu. */
export const RAISON_GENERIQUE = "agent-host ferme";

/**
 * Reconnait l'annonce de blocage emise par le superviseur avant sa sortie.
 * Rend `{ message, pid }` ou `null` si la ligne est autre chose.
 *
 * On lit l'evenement pour ce qu'il EST (`supervisor.locked`), et on reprend
 * le message tel qu'il a ete redige par le moteur : c'est lui qui sait
 * pourquoi il refuse, l'interface n'a pas a le paraphraser.
 */
export function lireBlocage(ligne) {
  let msg;
  try {
    msg = JSON.parse(ligne);
  } catch {
    return null; // ligne partielle ou bruit : ce n'est pas une erreur
  }
  if (!msg || msg.event !== "supervisor.locked") return null;
  const message = msg.params?.message;
  if (typeof message !== "string" || message.length === 0) return null;
  return { message, pid: msg.params?.pid ?? null };
}

/**
 * Raison a afficher quand le transport tombe.
 *
 * Un blocage CONNU l'emporte toujours sur la raison generique : c'est toute
 * la difference entre un ecran qui nomme l'obstacle et un ecran qui tourne.
 * Sans blocage connu, on rend la raison generique - on n'invente pas une
 * explication qu'on n'a pas.
 */
export function raisonFermeture(blocage) {
  if (!blocage || typeof blocage.message !== "string" || !blocage.message) {
    return RAISON_GENERIQUE;
  }
  return blocage.message;
}
