// VERROU DE DESTINATION - decisions PURES, testables a sec.
//
// Meme motif que `autoriseEnvoiPeer` (graphe.mjs) et `decisionGeste`
// (poste/geste.mjs) : la regle vit dans une fonction sans etat, le superviseur
// l'applique au point ou son autorite s'exerce. Une regle de securite enfermee
// dans une closure du superviseur ne se teste qu'en montant tout le moteur ;
// sortie ici, elle s'exerce dans les DEUX sens en trois lignes.
//
// CE QUE CES DEUX REGLES FERMENT, mesure le 09/09/2026. Un agent choisissait
// librement le destinataire de ses envois :
//   - `resoudreDestination` honorait tout `chat_id` present, en PREMIERE ligne,
//     avant tout controle ; le controle de propriete existait plus bas et n'etait
//     jamais atteint ;
//   - rien n'imposait qu'un agent ecrive par SON connecteur : le graphe laisse
//     passer tout envoi dont un bout n'est pas un agent (graphe.mjs:186) et
//     `bus.publish` ne verifie que l'existence du destinataire.
// Verifie empiriquement : texte et photo partis vers un chat jamais appaire.
//
// LE HUB EST LA SEULE EXCEPTION, ET ELLE EST MESUREE. Sur 135 enveloppes reelles
// des deux connecteurs : `hub` est le seul emetteur cross-connecteur (push
// d'approbation, reponse de commande) et le seul a poser un `chat_id` (4 fois,
// toujours action "approval-request"). AUCUN agent n'en a jamais pose. Le trafic
// `dev -> tg:test1` de l'historique est un artefact de reattribution du
// connecteur (cree 22/07 17:11:54, dev y ecrit 17:12:56), eteint depuis le 01/08.
//
// LES LEVIERS VIVENT ICI, dans les fonctions elles-memes, et pas au point
// d'appel du superviseur : c'est ce qui rend le vecteur pur capable de rougir.
// Un levier pose seulement dans le superviseur laisserait le vecteur vert sous
// sabotage - un levier sans vecteur qui rougit ne prouve rien et se compte
// comme dette, pas comme garantie.

import { sabotaged } from "./sabotage.mjs";

/**
 * Un agent n'ecrit que par SON connecteur. Le hub, lui, ecrit par n'importe
 * lequel : c'est lui qui pousse les demandes d'approbation et les reponses de
 * commande vers le canal du proprietaire.
 *
 * @param {{from:string, agentDuConnecteur:string, connecteur:string, hubSlug:string}} p
 * @returns {{ok:boolean, raison?:string}}
 */
export function autoriseEnvoiConnecteur({ from, agentDuConnecteur, connecteur, hubSlug }) {
  // Levier : verrou-envoi-hors-connecteur.
  if (sabotaged("verrou-envoi-hors-connecteur")) return { ok: true };
  if (from === hubSlug) return { ok: true };
  if (from === agentDuConnecteur) return { ok: true };
  return {
    ok: false,
    raison:
      `envoi refuse : "${from}" n'est pas l'agent du connecteur ${connecteur} ` +
      `(agent attendu : "${agentDuConnecteur}"). Un agent n'ecrit que par SON connecteur.`,
  };
}

/**
 * Le `chat_id` porte dans un payload n'est lu que s'il vient du hub. Celui d'un
 * agent est IGNORE - pas refuse : l'agent garde sa voix, il perd seulement le
 * choix du destinataire, et son message repart par les voies qu'il ne choisit
 * pas (son `reply_to`, ou l'ownerChatId de son connecteur).
 *
 * Ignorer plutot que refuser est deliberé : un agent qui ajoute un chat_id de
 * bonne foi (parce qu'il l'a vu dans un message entrant) ne doit pas voir sa
 * reponse disparaitre. Elle part au bon endroit, simplement pas a celui qu'il
 * avait ecrit.
 *
 * @param {{from:string, hubSlug:string}} p
 */
export function chatIdEstAutorise({ from, hubSlug }) {
  // Levier : verrou-chat-id-agent (le chat_id de n'importe qui redevient lu).
  if (sabotaged("verrou-chat-id-agent")) return true;
  return from === hubSlug;
}
