// PULSE LIVE DES ECHANGES (Lot 3, 08/09) - le buffer des bus.message bruts.
//
// La page GRAPHE fait circuler un point vermillon le long de l'arete from->to a
// chaque echange, et garde l'arete "pleine" pendant la fenetre de fraicheur. La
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
 * Les pulses encore ACTIFS (age < duree) : ceux dont le point vermillon circule
 * encore le long de l'arete. Au-dela, l'echange est passe - l'arete peut rester
 * pleine plus longtemps (traficDepuisPulses + fenetre), mais le point a fini sa
 * course.
 */
export function pulsesActifs(pulses, now, dureeMs) {
  return (pulses ?? []).filter((p) => now - p.at < dureeMs);
}
