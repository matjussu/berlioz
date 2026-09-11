// LA FLOTTE DE L'ACCUEIL : ce que la ligne d'un agent dit de lui.
//
// Refonte V7, lot 1c. Maquette `berlioz-home.html` zone 5 (l.580-688 et
// l.909-962). Module PUR : il recoit l'agent, le nombre de demandes qui
// l'attendent, son etat observe et son journal d'activite, et rend l'etat de la
// ligne, son traceur, sa colonne de droite et ses transitions. Le composant met
// en forme ; ici on decide seulement CE QUI SE DIT.
//
// L'ETAT DE LIGNE, et un seul porte une ondulation :
//   en-cours   statut `working`                -> l'axe ondule a droite
//   attente    une demande l'attend           -> une pulsation orange le parcourt
//   arrete     `stopped` ou `error`           -> tirets, prise debranchee
//   endormi    suspendu (etat fin)            -> tirets, prise en veille
//   repos, demarrage, en-file                 -> l'axe plein, immobile
// "Actif" au sens de la barre haute compte les VIVANTS, repos compris
// (RosterWindow.tsx l.121). L'ondulation, elle, ne dit que "en cours" : une
// animation porte une information d'etat (spec V7 §2), et un agent au repos ne
// produit rien.

import { statutAffiche } from "./etat-agent.mjs";

/** Fenetre du sismographe, en minutes (celle de la bande d'activite d'avant). */
export const FENETRE_MIN = 10;

/** Le traceur de chaque etat de ligne ; absent = l'axe seul. */
export const TRACEURS = Object.freeze({ "en-cours": "onde", attente: "pouls", arrete: "coupe", endormi: "veille" });

/**
 * L'etat de la ligne d'un agent.
 *
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ demandes?: number, sabote?: boolean }} [o] `demandes` : demandes
 *        d'accord en attente pour cet agent ; `sabote` : levier
 *        `flotte-arret-muet`, INJECTE par l'appelant
 * @returns {"en-cours" | "attente" | "arrete" | "endormi" | "repos" | "demarrage" | "en-file" | null}
 */
export function etatLigne(agent, { demandes = 0, sabote = false } = {}) {
  if (!agent) return null;
  // Une demande qui attend passe devant tout : la session de l'agent est
  // suspendue sur elle, c'est ce qu'il y a a savoir de lui.
  if (demandes > 0) return "attente";
  const fin = statutAffiche(agent).cle;
  if (fin === "en-file") return "en-file";
  if (fin === "endormi") return "endormi";
  switch (agent.status) {
    case "working":
      return "en-cours";
    case "idle":
      return "repos";
    case "starting":
      return "demarrage";
    case "stopped":
    case "error":
      // LE DEFAUT QUE LE LEVIER REMET : un agent arrete dessine comme un agent
      // disponible - axe plein, prise branchee. On le croirait pret.
      return sabote ? "repos" : "arrete";
    default:
      return null;
  }
}

/** Le traceur d'un etat de ligne : "onde", "pouls", "coupe", "veille" ou null. */
export function traceur(etat) {
  return TRACEURS[etat] ?? null;
}

/**
 * La colonne de droite : les jetons de la session, puis depuis quand il tourne
 * ou l'heure de son arret. Rien d'invente. "continu" de la maquette n'a pas de
 * source (aucun champ de `AgentStatus` ne dit qu'un agent tourne en continu) :
 * il ne s'ecrit pas. Un arret sans `stopped_at` mesure se dit "arret", sans
 * heure (agentHost.ts, commentaire de `stopped_at`).
 *
 * @returns {{ jetons: number | null, depuis: string | null, arret: string | null, arrete: boolean }}
 */
export function droiteLigne(agent, observe, etat) {
  const u = observe?.usage;
  const jetons = u ? (Number(u.input_tokens) || 0) + (Number(u.output_tokens) || 0) : null;
  const arrete = etat === "arrete" || etat === "endormi";
  return {
    jetons,
    depuis: arrete ? null : (agent?.started_at ?? null),
    arret: arrete ? (agent?.stopped_at ?? null) : null,
    arrete,
  };
}

const VIVANTS = new Set(["en-cours", "attente", "repos", "demarrage"]);
const COUPES = new Set(["arrete", "endormi"]);

/**
 * La transition montree entre deux etats de ligne : "debranche" quand un agent
 * vivant s'arrete ou s'endort, "rebranche" quand il repart. Toute autre
 * variation (en cours -> attente, repos -> en cours) change le traceur sans
 * transition propre.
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
