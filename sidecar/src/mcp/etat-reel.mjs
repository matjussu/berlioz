// L'ETAT REEL DES MCP D'UNE SESSION - et le droit de ne pas conclure.
//
// LE DEFAUT REPARE. Le pont lisait la dimension MCP dans `system/init.mcp_servers`.
// C'est un CLICHE pris a l'emission de l'init, alors que les connecteurs se
// branchent en asynchrone. Mesure du 24/07, agents non isoles : QUATRE FOIS SUR
// CINQ l'init annonce zero connecteur ambiant pendant que huit tournent, et la
// seule fois ou il les liste, aucun n'y est `connected`. Le pont pouvait donc
// afficher "0 herite" - RASSURER - sur un agent qui heritait pour de bon. Un
// faux vert est pire qu'un faux rouge : un rouge se relit, un vert ne se rouvre
// jamais.
//
// CE QUI JUSTIFIE LA FENETRE, et ce n'est PAS la lenteur du systeme : a
// `init+0ms`, un agent NON isole rend UN SEUL serveur (roster-bus, `connected`,
// aucun `pending`). Cette lecture est TERMINALE, CONFIANTE, et FAUSSE - huit
// connecteurs arrivent apres. Elle est surtout IDENTIQUE, octet pour octet, a
// celle d'un agent correctement isole. Aucune lecture unique, meme issue d'une
// source settled, ne peut donc distinguer un monde propre d'un monde pas encore
// arrive. Il faut du TEMPS, et c'est structurel.
//
// LA SOURCE. `mcpServerStatus()` du SDK, sur la session VIVANTE. Elle n'est pas
// cassee, contrairement a ce qui avait ete conclu le 23/07 : elle etait
// interrogee sur une session MORTE (fermer le flux ferme le canal de controle).
// Mesure : utilisable 9 montages sur 9 tant que la session est ouverte. Elle
// expose `pending`, ce qui distingue enfin "pas encore stabilise" de "zero".
//
// CE MODULE EST PUR. Il ne parle a personne : il recoit des releves et rend un
// verdict. C'est ce qui le rend falsifiable a sec, sans monter de session.

import { sabotaged } from "../sabotage.mjs";

/** Statuts qui ne bougeront plus d'eux-memes. `pending`, lui, bouge encore. */
export const TERMINAUX = new Set(["connected", "failed", "needs-auth", "disabled"]);

/**
 * TROIS ETATS, jamais deux (condition posee a l'arbitrage du 24/07).
 * Fondre l'attente et l'aveu perdrait de l'information : "en cours" se
 * resoudra, "non mesure" est un echec qui demande une action.
 */
export const ETAT = {
  EN_COURS: "mesure-en-cours", // transitoire, VISIBLE, jamais affiche comme vide
  MESURE: "mesure", // stabilise au sens des trois conditions
  NON_MESURE: "non-mesure", // aveu motive - JAMAIS un 0 de circonstance
};

/**
 * Bornes ADOSSEES A DES MESURES, pas devinees (5 montages, 24/07) :
 * stabilisation observee a 3008, 3008, 3010, 3012 et 4016 ms apres l'init.
 *
 * - PAS       : granularite a laquelle les arrivees ont ete observees.
 * - QUORUM    : nombre de releves consecutifs identiques exiges. Couvre les ~2 s
 *               de brassage observees (pending 4 -> 2 -> 0).
 * - PLANCHER  : 1,5 x le maximum observe. AVANT ce delai on n'AFFIRME rien, meme
 *               si le quorum est atteint - c'est ce qui interdit de conclure sur
 *               la lecture terminale de `init+0ms`.
 * - FENETRE   : 5 x le maximum observe. Au-dela sans stabilite -> NON MESURE.
 */
export const BORNES = { PAS_MS: 1000, QUORUM: 3, PLANCHER_MS: 6000, FENETRE_MS: 20000 };

/** Signature d'un releve : composition ET statuts. Deux sets differents -> deux signatures. */
export function signature(serveurs) {
  return (serveurs ?? [])
    .map((s) => `${s.name}:${s.status}`)
    .sort()
    .join("|");
}

/**
 * Tranche a partir de la SUITE des releves.
 *
 * @param {Array<{tMs:number, serveurs?:Array<{name:string,status:string}>, erreur?:string}>} releves
 *        tMs = millisecondes depuis system/init.
 * @param {object} [bornes]
 * @returns {{etat:string, serveurs:Array|null, raison:string|null, stabiliseAMs:number|null}}
 */
export function trancher(releves, bornes = BORNES) {
  const { QUORUM, PLANCHER_MS, FENETRE_MS } = bornes;
  const suite = releves ?? [];

  // UNE LISTE VIDE N'EST PAS UNE MESURE - trouve par le levier
  // `pont-mcp-instrument-cliche`, qui restait vert en rendant `[]`.
  //
  // Un agent Roster a TOUJOURS roster-bus, injecte programmatiquement par
  // l'enfant : une liste vide ne decrit donc aucun monde reel, elle decrit un
  // instrument aveugle. L'accepter, c'etait laisser une mesure portant sur zero
  // serveur passer pour un resultat - exactement la forme degeneree interdite,
  // et la plus dangereuse ici puisqu'elle conclut "rien n'herite".
  //
  // Tot dans la fenetre, une liste vide est simplement une liste pas encore
  // remplie : EN COURS. A la fin, c'est un aveu : NON MESURE.
  const exploitable = (r) => !r.erreur && Array.isArray(r.serveurs) && r.serveurs.length > 0;
  const bons = suite.filter(exploitable);
  const echecs = suite.filter((r) => r.erreur).length;
  if (!bons.length) {
    const derniere = suite[suite.length - 1];
    const vide = derniere && !derniere.erreur;
    if (vide && derniere.tMs < FENETRE_MS)
      return { etat: ETAT.EN_COURS, serveurs: null, raison: "aucun serveur encore inscrit", stabiliseAMs: null };
    return {
      etat: ETAT.NON_MESURE,
      serveurs: null,
      raison: derniere?.erreur
        ? `la session n'a pas repondu : ${derniere.erreur}`
        : vide
          ? "aucun serveur inscrit, pas meme roster-bus : instrument aveugle"
          : "aucun releve exploitable",
      stabiliseAMs: null,
    };
  }

  // UN ECHEC DE LECTURE CASSE LA SERIE (correction d'audit, 24/07).
  //
  // Le defaut trouve par l'audit : `bons` filtrait les erreurs, puis le quorum
  // portait sur les 3 dernieres lectures EXPLOITABLES - pas sur 3 releves
  // CONSECUTIFS. Une suite ok / ECHEC / ok / ECHEC / ok concluait donc MESURE
  // alors que la session avait echoue deux fois. Le code implementait "3
  // lectures exploitables, eventuellement espacees par des pannes" pendant que
  // la conception et les commentaires annoncaient "stable sur 3 releves".
  // L'ecart entre l'affirmation et l'implementation, dans le lot qui repare un
  // instrument : exactement ce que la regle 10 interdit.
  //
  // Arbitrage : l'echec casse la serie, plutot que d'ecrire la garantie faible.
  // Une session qui repond par intermittence est instable, et c'est LE cas ou on
  // veut un aveu plutot qu'une conclusion. Le cout mesure est nul : sur session
  // vivante, mcpServerStatus a repondu 9 fois sur 9 (sonde du 24/07) - la regle
  // stricte ne mord que la ou on veut qu'elle morde.
  const dernier = suite[suite.length - 1];
  if (!exploitable(dernier)) {
    const raison = dernier.erreur
      ? `la session n'a pas repondu au dernier releve : ${dernier.erreur}`
      : "aucun serveur inscrit au dernier releve";
    return dernier.tMs >= FENETRE_MS
      ? { etat: ETAT.NON_MESURE, serveurs: null, raison, echecs, stabiliseAMs: null }
      : { etat: ETAT.EN_COURS, serveurs: null, raison, echecs, stabiliseAMs: null };
  }

  // SABOTAGE : le critere retombe sur "aucun pending", en oubliant que la LISTE
  // peut encore grossir. C'est la faute exacte que la sonde a commise a son
  // premier run - et elle conclut a `0 ambiant` en 1 ms, avec aplomb.
  if (sabotaged("pont-mcp-liste-partielle")) {
    const aucunPending = dernier.serveurs.every((s) => TERMINAUX.has(s.status));
    return aucunPending
      ? { etat: ETAT.MESURE, serveurs: dernier.serveurs, raison: null, stabiliseAMs: dernier.tMs }
      : { etat: ETAT.EN_COURS, serveurs: null, raison: "des serveurs sont encore pending", stabiliseAMs: null };
  }

  // Condition 1 : plus aucun serveur en cours de connexion.
  if (dernier.serveurs.some((s) => !TERMINAUX.has(s.status))) {
    return dernier.tMs >= FENETRE_MS
      ? {
          etat: ETAT.NON_MESURE,
          serveurs: null,
          raison: `des serveurs sont encore en attente apres ${FENETRE_MS} ms`,
          echecs,
          stabiliseAMs: null,
        }
      : { etat: ETAT.EN_COURS, serveurs: null, raison: "des serveurs sont encore en attente", echecs, stabiliseAMs: null };
  }

  // Condition 2 : la signature ne bouge plus depuis QUORUM releves. C'est CE
  // critere qui protege de la liste incomplete - une lecture terminale mais
  // partielle ne tient pas le quorum, puisque la liste grossit ensuite.
  //
  // Le quorum porte sur la SUITE BRUTE, pas sur les seules lectures reussies :
  // trois releves consecutifs, tous exploitables, tous de meme signature.
  const sig = signature(dernier.serveurs);
  const queue = suite.slice(-QUORUM);
  const quorumTenu =
    queue.length >= QUORUM && queue.every((r) => exploitable(r) && signature(r.serveurs) === sig);

  // Condition 3 : le plancher. Meme quorum tenu, on n'affirme pas avant, parce
  // qu'un monde pas encore arrive peut tenir un quorum sur une liste partielle.
  // La serie finale se compte elle aussi sur la suite brute : un echec en plein
  // milieu la rouvre, il ne s'efface pas.
  let premierDeLaSerie = dernier;
  for (let i = suite.length - 1; i >= 0; i--) {
    const r = suite[i];
    if (!exploitable(r) || signature(r.serveurs) !== sig) break;
    premierDeLaSerie = r;
  }

  if (quorumTenu && dernier.tMs >= PLANCHER_MS) {
    return {
      etat: ETAT.MESURE,
      serveurs: dernier.serveurs,
      raison: null,
      // Les echecs RENCONTRES avant la serie finale sont rapportes meme quand on
      // conclut : la mesure est valide, le chemin pour y arriver a cahote, et
      // taire le second ferait passer une lecture agitee pour une lecture calme.
      echecs,
      stabiliseAMs: premierDeLaSerie.tMs,
    };
  }

  if (dernier.tMs >= FENETRE_MS) {
    // SABOTAGE : au bout de la fenetre, l'instrument REND ZERO au lieu d'avouer.
    // C'est la forme degeneree interdite - une mesure portant sur rien qui passe
    // pour un resultat. Elle est la parce que c'est la pente naturelle du code :
    // il faut bien renvoyer quelque chose, et [] est plus commode que null.
    if (sabotaged("pont-mcp-fenetre-muette"))
      return { etat: ETAT.MESURE, serveurs: [], raison: null, stabiliseAMs: dernier.tMs };
    return {
      etat: ETAT.NON_MESURE,
      serveurs: null,
      raison: `pas de stabilisation dans les ${FENETRE_MS} ms suivant l'init`,
      echecs,
      stabiliseAMs: null,
    };
  }

  return {
    etat: ETAT.EN_COURS,
    serveurs: null,
    // La raison DIT ce qui manque, et distingue les trois causes : on attend le
    // plancher, la liste bouge encore, ou la serie a ete cassee par un echec de
    // lecture. Les confondre ferait diagnostiquer une session instable comme un
    // monde qui n'a pas fini d'arriver.
    raison: quorumTenu
      ? "en attente du plancher d'observation"
      : queue.some((r) => !exploitable(r))
        ? "la serie a ete interrompue par un releve en echec"
        : "la liste bouge encore",
    echecs,
    stabiliseAMs: null,
  };
}

/**
 * LA BOUCLE DE RELEVE. Toutes ses dependances sont injectees (lecture, horloge,
 * attente) : elle se falsifie donc a sec, sans monter une session de 20 s.
 *
 * @param {object} p
 * @param {() => Promise<Array>} p.lire        appelle mcpServerStatus() sur la session vivante
 * @param {Array|null} [p.cliche]              system/init.mcp_servers, UNIQUEMENT pour le levier
 * @param {(v:object) => void} [p.surEtape]    notifie chaque transition (l'attente doit se VOIR)
 */
export async function releverEtat({
  lire,
  cliche = null,
  bornes = BORNES,
  maintenant = () => Date.now(),
  dormir = (ms) => new Promise((r) => setTimeout(r, ms)),
  surEtape = null,
}) {
  // SABOTAGE : l'instrument RETOMBE SUR LE CLICHE de system/init au lieu
  // d'interroger la session. C'est le defaut d'origine remis en place ; sous ce
  // levier, un agent qui herite reellement doit pouvoir s'afficher isole - et le
  // vecteur du sens rassurant doit rougir.
  const lecture = sabotaged("pont-mcp-instrument-cliche") ? async () => cliche ?? [] : lire;

  const t0 = maintenant();
  const releves = [];
  let dernierEtat = null;
  for (;;) {
    const tMs = maintenant() - t0;
    try {
      releves.push({ tMs, serveurs: await lecture() });
    } catch (e) {
      releves.push({ tMs, erreur: String(e?.message || e) });
    }
    const verdict = trancher(releves, bornes);
    // L'ATTENTE DOIT SE VOIR : on notifie des le premier tour, pour qu'un ecran
    // affiche "mesure en cours" au lieu de paraitre vide. Un panneau vide se lit
    // "rien", ce qui deplacerait le mensonge au lieu de le corriger.
    if (surEtape && verdict.etat !== dernierEtat) {
      dernierEtat = verdict.etat;
      surEtape(verdict);
    }
    if (verdict.etat !== ETAT.EN_COURS) return { ...verdict, releves: releves.length };
    await dormir(bornes.PAS_MS);
  }
}

/**
 * Ce que le pont consomme. Les serveurs AMBIANTS sont ceux que l'agent n'a pas
 * demandes : ni roster-bus (injecte par Roster), ni ses MCP declares.
 *
 * `needs-auth` COMPTE comme herite (arbitrage 24/07) : un connecteur present mais
 * non authentifie est bien la, et il peut devenir `connected` par une action
 * faite ailleurs. Il est rendu a part parce que la correction n'est pas la meme.
 */
export function ambiants(serveurs, declares = []) {
  const sien = new Set(["roster-bus", ...declares]);
  const dehors = (serveurs ?? []).filter((s) => !sien.has(s.name));
  return {
    tous: dehors.map((s) => s.name),
    connectes: dehors.filter((s) => s.status === "connected").map((s) => s.name),
    aAuthentifier: dehors.filter((s) => s.status === "needs-auth").map((s) => s.name),
  };
}

/**
 * Verdict d'isolation - AIDE DE VERIFICATION, pas un chemin de production.
 *
 * CORRECTION D'AUDIT (24/07) : ce commentaire affirmait etre "le seul point ou
 * 'isole' peut etre prononce". C'etait FAUX. En production, personne n'appelle
 * cette fonction ni `ambiants` : c'est `reconcilierMcp` qui tranche la dimension
 * MCP a partir de la mesure. Les deux servent aux vecteurs, qui ont besoin de
 * poser la question "cet agent peut-il s'afficher isole ?" sans rejouer tout le
 * comparateur. Une affirmation d'exclusivite qu'aucun cablage ne soutient est
 * precisement le motif de baseline.mjs, en plus petit - donc corrigee, pas
 * conservee.
 *
 * Ce qu'elle garantit, elle, reste vrai et c'est ce qui compte pour les
 * vecteurs : sans mesure conclue, "isole" ne se prononce pas. On rend `null` -
 * ni oui ni non - parce que l'absence de mesure n'est pas une innocence.
 */
export function verdictIsolation(mesure, declares = []) {
  if (!mesure || mesure.etat !== ETAT.MESURE) {
    return {
      isole: null, // ni oui ni non : l'absence de mesure n'est pas une innocence
      etat: mesure?.etat ?? ETAT.NON_MESURE,
      raison: mesure?.raison ?? "aucune mesure disponible",
      ambiants: null,
    };
  }
  const amb = ambiants(mesure.serveurs, declares);
  return { isole: amb.tous.length === 0, etat: ETAT.MESURE, raison: null, ambiants: amb };
}
