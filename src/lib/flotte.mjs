// LA FLOTTE DE L'ACCUEIL : ce que la ligne d'un agent dit de lui.
//
// Refonte V7, lot 1c. Maquette `berlioz-home.html` zone 5 (l.580-688 et
// l.909-962). Module PUR : il recoit l'agent, le nombre de demandes qui
// l'attendent, sa sante observee et son journal d'activite, et rend l'etat de la
// ligne, son traceur, sa colonne de droite, son geste et ses transitions. Le
// composant met en forme ; ici on decide seulement CE QUI SE DIT.
//
// L'ETAT DE LIGNE, et un seul porte une ondulation :
//   en-cours   statut `working`                  -> l'axe ondule a droite
//   attente    une demande l'attend             -> une pulsation orange le parcourt
//   arrete     `stopped`                        -> « En pause a HH:MM »
//   endormi    suspendu (etat fin)              -> « En pause a HH:MM »
//   erreur     `error` vivant, ou sortie en echec (health.state "dead")
//                                              -> « Erreur a HH:MM »
//   repos, demarrage, en-file                   -> l'axe plein, immobile
// "Actif" au sens de la barre haute compte les VIVANTS, repos compris
// (RosterWindow.tsx). L'ondulation, elle, ne dit que "en cours" : une animation
// porte une information d'etat (spec V7 §2), et un agent au repos ne produit rien.
//
// LA LIGNE EN PAUSE (ordre 2026-09-15-2106, sous-lot 3, decision de Matteo du
// 15/09 sur la maquette « agents arretes retenu »). Un agent qui ne tourne pas ne
// porte plus de sismographe coupe (ligne de silence, prise, traits attenues) mais
// un LIBELLE D'ETAT et un geste. L'etat et son heure ne sont PAS decides ici : ils
// viennent des helpers partages avec la fiche d'agent (`statutAffiche` et
// `heureEtat`, etat-agent.mjs, ordre 2026-09-15-2053), pour que le meme agent se
// lise pareil sur la flotte et dans sa fiche. Ce module ne fait que ranger leur
// cle dans les etats de ligne.
//
// L'ERREUR SORT DE L'ARRET. Jusqu'au 15/09, `stopped` et `error` rendaient tous
// deux "arrete" : une erreur se dessinait comme un arret normal. Elle a desormais
// son etat, "erreur", et il RESTE dans le groupe des etats coupes (COUPES, plus
// bas) : AgentPane.tsx reutilise `etatLigne` et `transitionLigne` pour l'avatar de
// son en-tete, et un crash doit continuer d'y « debrancher » (couplage nomme dans
// la PR, approche validee par Jarvis le 15/09).
//
// CE QUE CE MODULE NE PROMET PAS : qu'un agent en pause ne se reveille pas tout
// seul. C'est faux depuis le 22/08 : `maybeDemarrerParPair` (supervisor.mjs
// l.1101-1125, lu le 15/09) demarre a froid un agent arrete sur le message d'un
// pair ou de son canal.

import { statutAffiche } from "./etat-agent.mjs";

/** Fenetre du sismographe, en minutes (celle de la bande d'activite d'avant). */
export const FENETRE_MIN = 10;

/** Le traceur de chaque etat de ligne VIVANT ; absent = l'axe seul. Une ligne en
 *  pause n'a plus de sismographe du tout (ETATS_PAUSE). */
export const TRACEURS = Object.freeze({ "en-cours": "onde", attente: "pouls" });

/** Les etats de ligne d'un agent qui ne tourne pas : un libelle d'etat et un geste
 *  y remplacent le sismographe et les jetons. */
export const ETATS_PAUSE = Object.freeze(["arrete", "endormi", "erreur"]);

/**
 * L'etat de la ligne d'un agent.
 *
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ demandes?: number, sabote?: boolean, sante?: string | null }} [o]
 *        `demandes` : demandes d'accord en attente pour cet agent ; `sante` :
 *        `observed.health.state` (une sortie en echec est une erreur,
 *        etat-agent.mjs) ; `sabote` : levier `flotte-arret-muet`, INJECTE par
 *        l'appelant
 * @returns {"en-cours" | "attente" | "arrete" | "endormi" | "erreur" | "repos" | "demarrage" | "en-file" | null}
 */
export function etatLigne(agent, { demandes = 0, sabote = false, sante = null } = {}) {
  if (!agent) return null;
  // Une demande qui attend passe devant tout : la session de l'agent est
  // suspendue sur elle, c'est ce qu'il y a a savoir de lui.
  if (demandes > 0) return "attente";
  switch (statutAffiche(agent, { sante }).cle) {
    case "en-file":
      return "en-file";
    case "working":
      return "en-cours";
    case "idle":
      return "repos";
    case "starting":
      return "demarrage";
    // LE DEFAUT QUE LE LEVIER REMET : un agent en pause dessine comme un agent
    // disponible - axe plein, aucun libelle d'etat. On le croirait pret.
    case "endormi":
      return sabote ? "repos" : "endormi";
    case "stopped":
      return sabote ? "repos" : "arrete";
    case "error":
      return sabote ? "repos" : "erreur";
    default:
      return null;
  }
}

/** Le traceur d'un etat de ligne : "onde", "pouls" ou null. */
export function traceur(etat) {
  return TRACEURS[etat] ?? null;
}

/**
 * La colonne de droite d'une ligne VIVANTE : les jetons de la session, puis depuis
 * quand il tourne. Rien d'invente. "continu" de la maquette n'a pas de source
 * (aucun champ de `AgentStatus` ne dit qu'un agent tourne en continu) : il ne
 * s'ecrit pas.
 *
 * Une ligne EN PAUSE n'y porte plus de mesure : son etat et son heure sont au
 * centre, et la colonne porte le geste (`porteLigne`). Retrait decide par Matteo
 * le 15/09 en validant la maquette : la colonne « arret HH:MM » et les jetons d'un
 * agent arrete.
 *
 * @returns {{ jetons: number | null, depuis: string | null, pause: boolean }}
 */
export function droiteLigne(agent, observe, etat) {
  const u = observe?.usage;
  const jetons = u ? (Number(u.input_tokens) || 0) + (Number(u.output_tokens) || 0) : null;
  const pause = ETATS_PAUSE.includes(etat);
  return { jetons, depuis: pause ? null : (agent?.started_at ?? null), pause };
}

/**
 * Le geste d'une ligne en pause, dans sa colonne de droite. Meme verbe que l'ecran
 * d'etat de la fiche (states.tsx, ordre 2026-09-15-2053) : « Reprendre » un agent
 * en pause, « Relancer » un agent en erreur, et celui-la au rang fort. Les deux
 * appellent agent.start. `null` sur une ligne vivante.
 *
 * @returns {{ verbe: "Reprendre" | "Relancer", fort: boolean } | null}
 */
export function porteLigne(etat) {
  if (etat === "erreur") return { verbe: "Relancer", fort: true };
  if (etat === "arrete" || etat === "endormi") return { verbe: "Reprendre", fort: false };
  return null;
}

const VIVANTS = new Set(["en-cours", "attente", "repos", "demarrage"]);
const COUPES = new Set(ETATS_PAUSE);

/**
 * La transition montree entre deux etats de ligne : "debranche" quand un agent
 * vivant se met en pause ou tombe en erreur, "rebranche" quand il repart. Toute
 * autre variation (en cours -> attente, repos -> en cours, pause -> erreur)
 * change la ligne sans transition propre.
 */
export function transitionLigne(avant, apres) {
  if (!avant || !apres || avant === apres) return null;
  if (VIVANTS.has(avant) && COUPES.has(apres)) return "debranche";
  if (COUPES.has(avant) && VIVANTS.has(apres)) return "rebranche";
  return null;
}

/**
 * Les traits du sismographe : les appels d'outil du journal tombes dans la
 * fenetre, places de 0 (il y a dix minutes) a 100 (maintenant). `null` quand
 * l'activite n'est PAS mesuree : une bande vide se lirait "il n'a rien fait",
 * ce qu'on ne sait pas.
 *
 * @param {{ mesure?: boolean, entrees?: { at: string, sens: string }[] } | null | undefined} activite
 * @param {number} fin   maintenant (horloge epinglable)
 * @returns {{ x: number, sens: string }[] | null}
 */
export function traitsSismo(activite, fin, fenetreMin = FENETRE_MIN) {
  if (!activite?.mesure) return null;
  const debut = fin - fenetreMin * 60_000;
  return (Array.isArray(activite.entrees) ? activite.entrees : [])
    .map((e) => ({ t: Date.parse(e?.at ?? ""), sens: e?.sens }))
    .filter((e) => Number.isFinite(e.t) && e.t >= debut && e.t <= fin)
    .map((e) => ({ x: Math.round(((e.t - debut) / (fin - debut)) * 10000) / 100, sens: e.sens }));
}
