// PULSE LIVE DES ECHANGES (Lot 3, 08/09) - le buffer des bus.message bruts.
//
// La page GRAPHE fait courir un paquet le long du fil from->to a chaque echange
// (un carre orange depuis le lot 5 V7), et garde le fil "plein" pendant la
// fenetre de fraicheur. La
// SOURCE est un buffer d'enveloppes bus.message brutes, DISTINCT du fil de
// conversation (capterTrafic, trafic-fil.mjs) qu'on ne touche pas : deux lectures
// de la meme source, jamais une qui derive l'autre.
//
// PUR ET BORNE. Le buffer garde les N plus recents, dedupe par id (le bus livre
// at-least-once), et n'enregistre que les echanges agent<->agent - un bout
// non-agent (connecteur tg:*, hub, humain) n'a pas d'arete a animer. Ce n'est pas
// une garantie regle 9 (le pulse est un ornement, pas une frontiere) : on le
// teste directement, sans levier de sabotage.

/** Un bout est-il un agent connu ? Le pulse suit une arete agent<->agent. */
function estAgent(agents, slug) {
  return !!agents && Object.prototype.hasOwnProperty.call(agents, slug);
}

/** Clef canonique d'une arete (paire triee) - meme forme que graphe.mjs, pour se
 *  brancher sur styleArete sans reinventer la cle. */
export const cleArete = (a, b) => (a < b ? `${a}\t${b}` : `${b}\t${a}`);

/**
 * Ajoute une enveloppe bus.message au buffer de pulses. Rend le MEME tableau si
 * l'enveloppe est ignoree (bout non-agent, ou id deja vu) - pas de re-render
 * inutile cote React.
 *
 * @param {{id,from,to,at}[]} pulses  buffer courant
 * @param {Record<string,unknown>} agents  annuaire (pour le filtre agent<->agent)
 * @param {{id:string,from:string,to:string}} envelope  l'enveloppe bus
 * @param {{at?:number,max?:number}} [opts]  at = instant de reception (defaut now), max = borne
 * @returns {{id,from,to,at}[]}
 */
export function capterPulse(pulses, agents, envelope, { at, max = 40 } = {}) {
  const { id, from, to } = envelope ?? {};
  if (!estAgent(agents, from) || !estAgent(agents, to)) return pulses;
  if (pulses.some((p) => p.id === id)) return pulses; // dedup at-least-once
  const suivant = [...pulses, { id, from, to, at: at ?? Date.now() }];
  return suivant.length > max ? suivant.slice(suivant.length - max) : suivant;
}

/**
 * { clefArete -> dernier at }. Une arete devient PLEINE apres un echange, pendant
 * la fenetre de fraicheur (styleArete lit cette map). Le sens de l'echange ne
 * compte pas : la clef est canonique, on garde le plus recent des deux sens.
 */
export function traficDepuisPulses(pulses) {
  const t = {};
  for (const p of pulses ?? []) {
    const k = cleArete(p.from, p.to);
    if (t[k] == null || p.at > t[k]) t[k] = p.at;
  }
  return t;
}

/**
 * Les pulses encore ACTIFS (age < duree) : ceux dont le paquet longe encore le
 * fil. Au-dela, l'echange est passe - le fil peut rester plein plus longtemps
 * (traficDepuisPulses + fenetre), mais le paquet a fini sa course.
 */
export function pulsesActifs(pulses, now, dureeMs) {
  return (pulses ?? []).filter((p) => now - p.at < dureeMs);
}

/**
 * QUAND LE GRAPHE DOIT-IL SE REDESSINER ? (lot 5 V7, 15/09)
 *
 * Deux echeances, et au repos aucune :
 *  - `enCourse` : un paquet longe encore un fil (age < dureeMs). L'ecran anime
 *    image par image tant que c'est vrai ;
 *  - `dansMs` : dans combien de millisecondes le prochain fil PLEIN redevient
 *    pointille. Meme borne que styleArete (plein tant que `now - at <= fenetreMs`),
 *    donc la bascule tombe a `at + fenetreMs + 1`. `null` si aucun fil n'est plein.
 *
 * Avant ce lot, l'horloge tournait image par image pendant TOUTE la fenetre de
 * fraicheur apres chaque echange (lecture de `useHorlogeAnimee`, Graph.tsx sur
 * main eb5e438 : boucle tant que `t - p.at < 8000`), alors que le point n'avait
 * que 700 ms de course. Un minuteur pose sur l'echeance suffit.
 *
 * @param {{from:string,to:string,at:number}[]} pulses
 * @param {number} now
 * @param {{dureeMs:number, fenetreMs:number}} opts
 * @returns {{enCourse:boolean, dansMs:number|null}}
 */
export function prochainReveil(pulses, now, { dureeMs, fenetreMs }) {
  const liste = pulses ?? [];
  const enCourse = liste.some((p) => now - p.at < dureeMs);
  let dansMs = null;
  for (const at of Object.values(traficDepuisPulses(liste))) {
    const reste = at + fenetreMs + 1 - now;
    if (reste > 0 && (dansMs == null || reste < dansMs)) dansMs = reste;
  }
  return { enCourse, dansMs };
}
