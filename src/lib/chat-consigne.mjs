// CONSIGNE POSEE PAR LE MOTEUR : projection PURE dans le fil.
//
// POURQUOI CE MODULE EXISTE (chantier C6 du 10/09, ordre 2026-09-10-0745).
// Un import de projet ouvre la fenetre de l'intendant, et cette fenetre
// s'ouvrait sur un fil VIDE. La cause n'etait pas un affichage casse : la
// bulle "Vous" du fil est posee par l'ECRAN au moment de la frappe
// (useRoster.send -> dispatch user-msg), et un import ne passe par aucune
// frappe. Le moteur envoyait la consigne a l'enfant sans que rien ne la
// raconte. Mesure du 10/09 (vecteur intendance-partielle, avant correctif) :
// `[data-role="user"]` = 0 bulle dans le panneau, `[data-role="agent"]` = 1.
// L'agent, lui, arrivait bien : c'est la DEMANDE qui manquait.
//
// LA PROVENANCE EST PORTEE, PAS OMISE. Le texte de la consigne est un prompt
// technique compose par le moteur (consigneImport, ~20 lignes) ; Matteo n'a
// tape aucune de ces lignes, il a clique "Importer". Le rendre comme une
// bulle "Vous" nue affirmerait qu'il l'a ecrite. On le rend donc avec le meme
// libelle discret que l'entrant Telegram ("via Telegram") - meme patron, meme
// raison : le fil dit d'ou vient ce qu'il montre.
//
// LE LEVIER EST INJECTE, jamais lu ici (regle 9, et surtout
// `feedback_vector_branching_on_its_own_lever`) : le moteur lit `sabotaged()`
// (process.env), la webview lit `uiSabotaged()` (localStorage), et ce module
// ne peut connaitre ni l'un ni l'autre sans devenir intestable dans l'autre
// monde. L'appelant lit son levier et le passe. Meme patron que
// assets-vue.mjs et liens-projet.mjs.

/**
 * Origines connues d'un tour pose par le moteur, et leur libelle.
 *
 * Une origine INCONNUE n'est pas jetee et ne rend pas la bulle muette : elle
 * se rend par un libelle generique. Meme doctrine que « Non classe » et que
 * LIENS_CONNUS - ce qu'on ne sait pas nommer reste visible, parce qu'une
 * bulle sans provenance se lirait comme une phrase de Matteo.
 */
export const ORIGINES_CONNUES = {
  intendance: "via l'intendance",
};

/** Libelle de provenance d'une origine. Jamais vide pour une origine posee. */
export function libelleOrigine(origine) {
  const cle = String(origine ?? "").trim();
  if (!cle) return "via le moteur";
  return ORIGINES_CONNUES[cle.toLowerCase()] ?? "via le moteur";
}

/**
 * Construit la bulle d'une consigne posee par le moteur.
 *
 * `role: "user"` parce que c'est bien la DEMANDE du tour, du cote de qui
 * demande - c'est ce qui la range a droite et ce qui rend le tour mesurable
 * (`debutTourValide` cherche le dernier message user pour dater le debut du
 * tour ; sans elle il rendait null et l'encart d'activite perdait sa duree).
 *
 * @param {{agent:string,text:string,origine?:string,at:string}} p
 * @param {{sansProvenance?:boolean}} leviers injectes par l'appelant
 */
export function consigneBubble(p, { sansProvenance = false } = {}) {
  const bubble = {
    role: "user",
    text: p.text ?? "",
    done: true,
    at: p.at,
    kind: "text",
  };
  // FORME INTERDITE sous levier : une consigne du moteur rendue comme une
  // phrase tapee par Matteo. La bulle reste, la provenance disparait.
  if (!sansProvenance) {
    bubble.source = { channel: "moteur", via: libelleOrigine(p.origine) };
  }
  return bubble;
}
