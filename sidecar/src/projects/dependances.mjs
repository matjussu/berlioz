// DEPENDANCES ENTRE ORDRES - fermeture transitive de l'aval.
//
// Le champ `depends_on` (CONTRACT v0.4) nomme l'AMONT : les ordres que
// celui-ci attend. Ce module calcule l'inverse, qui est la seule chose
// interessante : pour un ordre donne, combien d'ordres l'attendent. C'est le
// chiffre qui permet de dire "trois ordres a l'arret derriere celui-ci".
//
// Module PUR : ni disque, ni horloge, ni evenement. Il prend une liste
// d'ordres et rend un verdict par ordre. Un calcul de graphe qui lirait
// l'heure serait intestable, et il n'en a aucun besoin.
//
// LES QUATRE REGLES DU CONTRAT, et pourquoi chacune existe :
//
//  1. Un ordre LIVRE ne bloque plus, et on ne traverse pas a travers lui.
//     Sans cette regle le compteur ne redescend jamais et l'ecran annonce une
//     file qui n'existe plus. Corollaire moins evident : si B est livre, C qui
//     attendait B n'attend plus A non plus - la chaine est COUPEE en B, elle
//     n'est pas seulement raccourcie.
//  2. La fermeture est TRANSITIVE. Un compte direct sous-estime toujours, et
//     il sous-estime le plus quand la chaine est longue, c'est-a-dire quand
//     l'information compte le plus.
//  3. Les CYCLES sont nommes. C'est une erreur de dispatch, pas une donnee.
//     Le marquage des visites garantit la terminaison ; sans lui, deux ordres
//     qui s'attendent l'un l'autre suffisent a suspendre le moteur.
//  4. Un amont INCONNU du bus bloque et se nomme. On ne peut pas prouver qu'il
//     est livre : le sens prudent est de surestimer le blocage, jamais de le
//     taire.

import { sabotaged } from "../sabotage.mjs";

/**
 * @param {{order_id:string, status:string, depends_on?:string[]}[]} ordres
 * @returns {Map<string, {depends_on:string[], aval:number, aval_ids:string[],
 *                        cycle:string[]|null, amont_inconnu:string[]}>}
 */
export function calculerDependances(ordres) {
  const connus = new Map(ordres.map((o) => [o.order_id, o]));
  const livre = (id) => connus.get(id)?.status === "done";

  // AMONT declare, nettoye. On ne garde que des chaines : un producteur peut
  // envoyer n'importe quoi, et un `depends_on` mal forme ne doit pas faire
  // tomber le calcul de tout un projet.
  const amont = new Map();
  for (const o of ordres) {
    const brut = Array.isArray(o.depends_on) ? o.depends_on : [];
    amont.set(
      o.order_id,
      brut.filter((x) => typeof x === "string" && x.length > 0),
    );
  }

  // AVAL : l'inverse. `aval.get(A)` = les ordres qui attendent A directement.
  const aval = new Map(ordres.map((o) => [o.order_id, []]));
  for (const [id, liste] of amont) {
    for (const p of liste) {
      if (!aval.has(p)) aval.set(p, []); // amont inconnu : il a quand meme un aval
      aval.get(p).push(id);
    }
  }

  const resultat = new Map();
  for (const o of ordres) {
    const id = o.order_id;
    const declares = amont.get(id) ?? [];

    // Regle 4 : ce que le bus n'a jamais vu ne peut pas etre prouve livre.
    const inconnus = sabotaged("deps-amont-inconnu-ignore")
      ? []
      : declares.filter((x) => !connus.has(x));

    resultat.set(id, {
      depends_on: declares,
      aval: 0,
      aval_ids: [],
      cycle: detecterCycle(id, amont),
      amont_inconnu: inconnus,
    });
  }

  // Fermeture transitive de l'aval, ordre par ordre.
  for (const o of ordres) {
    const id = o.order_id;
    const vue = resultat.get(id);

    // Regle 1 : un ordre livre ne bloque rien. On le dit ici plutot que de
    // laisser le parcours rendre zero par accident - l'intention doit etre
    // lisible.
    if (livre(id) && !sabotaged("deps-amont-livre-bloque")) continue;

    const atteints = new Set();
    const file = [...(aval.get(id) ?? [])];
    // `vus` porte la TERMINAISON. Sur un graphe qu'aucune regle n'empeche
    // d'etre cyclique, c'est lui qui garantit qu'on sort.
    const vus = new Set([id]);
    while (file.length) {
      const x = file.shift();
      if (vus.has(x)) continue;
      vus.add(x);

      // Regle 1, corollaire : on ne compte PAS un ordre livre, et on ne
      // TRAVERSE PAS a travers lui. Ce qui l'attendait n'attend plus l'amont.
      if (livre(x) && !sabotaged("deps-amont-livre-bloque")) continue;

      atteints.add(x);
      // Regle 2 : sans cette ligne, le compte est direct au lieu d'etre
      // transitif. C'est exactement ce que le levier `deps-non-transitif`
      // supprime.
      if (!sabotaged("deps-non-transitif")) file.push(...(aval.get(x) ?? []));
    }
    vue.aval = atteints.size;
    vue.aval_ids = [...atteints].sort();
  }

  return resultat;
}

/**
 * Cycle passant par `depart`, en remontant l'amont. Rend le chemin en clair,
 * `depart` compris, ou null.
 *
 * Une auto-dependance est un cycle de longueur un : elle est traitee par le
 * meme chemin, sans cas particulier.
 */
function detecterCycle(depart, amont) {
  if (sabotaged("deps-cycle-avale")) return null;
  const chemin = [];
  const dansChemin = new Set();
  const epuises = new Set();

  const descendre = (id) => {
    if (dansChemin.has(id)) {
      // On retombe sur un noeud du chemin courant : le cycle est la portion
      // qui va de sa premiere apparition jusqu'ici.
      return chemin.slice(chemin.indexOf(id)).concat(id);
    }
    if (epuises.has(id)) return null;
    dansChemin.add(id);
    chemin.push(id);
    for (const p of amont.get(id) ?? []) {
      const trouve = descendre(p);
      if (trouve) return trouve;
    }
    chemin.pop();
    dansChemin.delete(id);
    epuises.add(id);
    return null;
  };

  const cycle = descendre(depart);
  // On ne rend le cycle que s'il PASSE par l'ordre demande. Un cycle situe
  // ailleurs dans le graphe est le probleme de ses propres ordres : l'accuser
  // ici nommerait un fautif qui n'en est pas un.
  return cycle && cycle.includes(depart) ? cycle : null;
}
