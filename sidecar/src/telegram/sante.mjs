// SANTE D'UN CANAL - le verdict, en un seul endroit.
//
// LE MODE DE PANNE QU'IL FAUT RENDRE VISIBLE, et il vient d'incidents reels
// sur le canal de Jarvis : un bot Telegram tombe le plus souvent par une
// ECOUTE MORTE QUI GARDE TOUTES LES APPARENCES D'UN CANAL CONFIGURE. Deux
// causes vecues :
//   - une boucle d'evenements qui s'endort sans que rien ne le signale ;
//   - deux ecoutes concurrentes sur le meme jeton (409), ou les messages
//     partent chez l'autre.
// Dans les deux cas la configuration est parfaite et le contact est perdu.
//
// D'OU LA REGLE DE CE MODULE : `running` NE SUFFIT PAS, et c'est meme le
// drapeau qui ment. Il est pose a `true` au demarrage et n'est remis a `false`
// que par un arret explicite ou trois erreurs d'affilee. Une boucle suspendue
// dans un `await` qui ne rend jamais la main le laisse a `true` pour toujours.
// Un ecran qui l'afficherait dirait "en marche" au moment precis ou le contact
// est perdu - c'est l'etat qui survit a l'evenement qu'il decrit, motif paye
// cinq fois sur ce projet.
//
// CE QUI MESURE VRAIMENT : `lastHeartbeat`, reecrit a CHAQUE tour de boucle
// reussi (`pollOnce`). Un battement qui vieillit est une boucle qui ne tourne
// plus, quel que soit l'etat du drapeau.

/**
 * PLAFOND DU LONG-POLL, mesure et non choisi : `getUpdates` est appele avec
 * `timeout = 25` (sidecar/src/telegram/api.mjs:58), donc un tour sain dure au
 * plus ~26 s. Le seuil de sommeil est pris a TROIS fois ce plafond : en
 * dessous, un reseau lent ferait crier une ecoute saine ; au-dela, on
 * laisserait un silence passer pour une attente.
 *
 * Ce n'est pas un chiffre rond choisi pour faire joli - il derive du plafond,
 * et si le plafond change, celui-ci doit changer avec.
 */
export const PLAFOND_TOUR_MS = 26_000;
export const SEUIL_SOMMEIL_MS = 3 * PLAFOND_TOUR_MS;

/**
 * Verdict d'ecoute. Quatre valeurs, et "non-mesuree" en est une a part
 * entiere : un canal qui tourne mais n'a pas encore battu une seule fois n'est
 * ni vivant ni endormi, et le dire serait affirmer ce qu'on ne sait pas.
 *
 * @returns {{etat: "vivante"|"endormie"|"arretee"|"non-mesuree", depuis_ms: number|null, raison: string}}
 */
export function verdictEcoute({ running, lastHeartbeat, maintenant = Date.now() }) {
  if (!running)
    return {
      etat: "arretee",
      depuis_ms: null,
      raison: "l'ecoute n'est pas lancee : aucun message ne peut arriver",
    };

  const t = lastHeartbeat ? new Date(lastHeartbeat).getTime() : NaN;
  if (Number.isNaN(t))
    return {
      etat: "non-mesuree",
      depuis_ms: null,
      raison:
        "l'ecoute est lancee mais n'a pas encore battu : on ne peut pas encore dire si elle tourne",
    };

  const age = maintenant - t;
  if (age > SEUIL_SOMMEIL_MS)
    return {
      etat: "endormie",
      depuis_ms: age,
      raison:
        `aucun battement depuis ${Math.round(age / 1000)} s alors qu'un tour sain en dure au plus ` +
        `${Math.round(PLAFOND_TOUR_MS / 1000)} : la boucle ne tourne plus, ou un autre process ` +
        `interroge le meme bot`,
    };

  return {
    etat: "vivante",
    depuis_ms: age,
    raison: `dernier battement il y a ${Math.round(age / 1000)} s`,
  };
}
