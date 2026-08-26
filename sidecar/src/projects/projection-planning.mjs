// LE MAGASIN DE PROJECTION DU PLANNING - par agent, distinct du bus des ordres.
//
// LE CONTRAT (chantier "planning = projection vivante", 26/08). Le tableau ne
// tient PAS sa propre copie du backlog : il en DERIVE une projection. La source
// reste les fiches de l'agent. Chaque agent POUSSE un instantane de son backlog
// (porte nommee `backlog_push`, cote agent-child) a son boot, puis des updates
// vivants tant qu'il tourne. /clear retire ses cartes (Lot B) ; reboot -> il
// re-pousse. Pas de double tenue.
//
// CE FICHIER EST PUR. Il ne lit ni disque ni horloge : l'instant d'un push est
// PASSE par l'appelant (le superviseur, seul a stamper), comme projection-ordre
// derive de `env.ts`. C'est ce qui le rend testable sans decor.
//
// SCHEMA MINIMAL (contrainte Matteo : ne pas complexifier le travail des
// agents). Une carte = { ref, titre }, et rien d'autre. `ref` est l'identite
// STABLE du chantier, choisie par l'agent : elle sert la re-ecriture (un meme
// chantier re-pousse se reconnait) et la tracabilite du relais (Lot D : deux
// cartes d'agents differents partagent une reference de chantier). Tout le
// reste - la colonne, le statut, "sur main" - est DERIVE automatiquement
// ailleurs (Lot C/D) et n'est jamais pousse par l'agent.
//
// PARTITION DECLAREE, indexee sur les cles de l'item (patron projection-ordre).
// Toute cle produite est SERVIE ou ECARTEE-AVEC-MOTIF ; la cloture
// (verifierProjectionPlanning) refuse une cle ni l'une ni l'autre et refuse une
// preuve portant sur zero cle. C'est ce qui fait qu'AJOUTER un champ a la carte
// sans le declarer devient un CONFLIT au lieu d'un silence.

import { sabotaged } from "../sabotage.mjs";

/** Un magasin neuf : slug d'agent -> { items:[{ref,titre}], pushed_at }. */
export function creerMagasinPlanning() {
  return new Map();
}

/**
 * LES CLES D'UNE CARTE SERVIES : cle poussee par l'agent -> fragment projete.
 * Minimal a dessein. Une cle peut etre renommee ou eclatee ici sans que la
 * partition cesse d'etre indexee sur le producteur - c'est pour ca que la
 * declaration porte une FONCTION et pas un booleen (comme SERVIS d'un ordre).
 */
export const SERVIS_ITEM = {
  ref: (c) => ({ ref: c.ref }),
  titre: (c) => ({ titre: c.titre }),
};

/**
 * LES CLES ECARTEES, chacune avec son motif ECRIT. Vide pour l'instant : le
 * schema minimal ne produit que ce qu'il sert. La map existe pour que le
 * premier champ ajoute-puis-non-transporte devienne un manque, pas un silence.
 */
export const ECARTES_ITEM = {};

/** Une carte projetee, derivee de la partition, jamais reecrite a cote. */
function projeterCarte(c) {
  let vue = {};
  for (const fragment of Object.values(SERVIS_ITEM)) vue = { ...vue, ...fragment(c) };
  return vue;
}

/**
 * Valide et NORMALISE un item pousse. Le schema minimal exige ref ET titre,
 * tous deux chaines non vides : un item incomplet est refuse AVEC motif plutot
 * que range au jugé (regle 9, defaut-deny). On ne garde que les cles servies :
 * un champ non declare pousse par un agent n'est pas transporte, il n'entre pas
 * dans la projection par une porte non prevue.
 */
function normaliserItem(item, i) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`instantane invalide : la carte ${i} n'est pas un objet {ref, titre}`);
  }
  const ref = item.ref;
  const titre = item.titre;
  if (typeof ref !== "string" || !ref.trim()) {
    throw new Error(`instantane invalide : la carte ${i} n'a pas de ref (identite du chantier)`);
  }
  if (typeof titre !== "string" || !titre.trim()) {
    throw new Error(`instantane invalide : la carte ${i} ("${ref}") n'a pas de titre`);
  }
  return projeterCarte({ ref, titre });
}

/**
 * POSE L'INSTANTANE d'un agent. Reecriture COMPLETE (comme TodoWrite reecrit la
 * liste entiere) : ce qui n'est pas dans `items` disparait. Le `slug` est celui
 * de l'agent, IMPOSE par le canal IPC cote superviseur - jamais lu d'une charge
 * utile.
 *
 * @param magasin le magasin (Map)
 * @param slug    l'agent, impose par le canal
 * @param items   la liste COMPLETE des cartes {ref, titre} (vide = backlog vide)
 * @param at      l'instant du push (ISO), stampe par l'appelant
 * @returns { slug, count }
 *
 * FALSIFICATION (regle 9) :
 *   planning-carte-sans-agent  saute le refus du slug vide -> carte orpheline.
 *   planning-instantane-fusion fusionne au lieu de remplacer -> double tenue.
 */
export function poserInstantane(magasin, slug, items, at) {
  // G1 : toute carte est reliee a un agent. Le slug est impose par le canal ;
  // vide ou absent, c'est un producteur mal forme, on refuse.
  if (!sabotaged("planning-carte-sans-agent")) {
    if (typeof slug !== "string" || !slug.trim()) {
      throw new Error("instantane sans agent : le slug est impose par le canal IPC, il ne peut etre vide");
    }
  }
  if (!Array.isArray(items)) {
    throw new Error("instantane invalide : la liste des cartes doit etre un tableau");
  }
  const normalises = items.map((it, i) => normaliserItem(it, i));

  // G2 : reecriture complete. Le levier de fusion garde les anciennes cartes,
  // donc un chantier retire de la fiche survit : la copie parallele que le
  // contrat interdit. Par ref pour ne pas dupliquer une carte re-poussee.
  let finales = normalises;
  if (sabotaged("planning-instantane-fusion")) {
    const anciens = magasin.get(slug)?.items ?? [];
    const parRef = new Map(anciens.map((c) => [c.ref, c]));
    for (const c of normalises) parRef.set(c.ref, c);
    finales = [...parRef.values()];
  }

  magasin.set(slug, { items: finales, pushed_at: at ?? null });
  return { slug, count: finales.length };
}

/**
 * RETIRE l'instantane d'UN agent, et de lui seul (Lot B). Appele au changement
 * de session_id (le /clear mesure) : le fil de l'agent est vide, son backlog
 * pousse est perime, il re-poussera a son reboot. Le scope - seulement le sien -
 * est structurel ici (une seule cle supprimee) ; c'est le HANDLER qui pourrait
 * elargir a tort (magasin.clear()), et c'est la que vit le levier du Lot B.
 *
 * @returns true si un instantane a ete retire, false si l'agent n'en avait pas.
 */
export function retirerAgent(magasin, slug) {
  return magasin.delete(slug);
}

/**
 * LA PROJECTION : une ligne par agent qui a POUSSE, avec ses cartes et l'instant
 * de son push. Triee par slug pour un rendu deterministe.
 *
 * G3 : un agent present dans le magasin apparait, meme si son backlog est VIDE
 * et qu'il n'a aucun ordre - "pousse-vide" (je suis la, rien en cours) n'est pas
 * "jamais pousse" (absent du magasin). En Lot A la projection n'a QUE les
 * instantanes ; le croisement avec les ordres (ou un agent pourrait etre masque
 * faute d'ordre - le defaut historique planning-agent-sans-ordre-muet) arrive au
 * Lot D. Ici le risque falsifiable est de confondre pousse-vide et absent :
 *
 * FALSIFICATION (regle 9) :
 *   planning-solo-masque  exige au moins une carte -> l'agent au backlog vide
 *                         disparait, indistinguable de celui qui n'a jamais pousse.
 */
export function projeterPlanning(magasin) {
  const lignes = [];
  for (const [agent, snap] of magasin.entries()) {
    const cartes = snap?.items ?? [];
    if (sabotaged("planning-solo-masque") && cartes.length === 0) continue;
    lignes.push({ agent, cartes, pushed_at: snap?.pushed_at ?? null });
  }
  lignes.sort((a, b) => a.agent.localeCompare(b.agent));
  return lignes;
}

/**
 * LA CLOTURE : toute cle produite par une carte est servie ou ecartee, et rien
 * n'est declare qui ne soit produit. `clesProduites` doit venir de cartes
 * REELLEMENT posees, lues au runtime - jamais d'une troisieme liste ecrite a la
 * main (elle se comparerait a une copie d'elle-meme). Meme patron, meme piege
 * nomme que verifierProjectionOrdre. Renvoie la liste des manques ; vide = clos.
 */
export function verifierProjectionPlanning(clesProduites) {
  const manques = [];
  const produites = [...new Set(clesProduites ?? [])];

  // UNE PREUVE PORTANT SUR ZERO CLE DOIT ECHOUER. Sans cette branche, un
  // appelant qui ne trouve aucune carte - magasin vide, cartes toutes rejetees -
  // obtiendrait le meme vert que "toutes les cles sont declarees".
  if (produites.length === 0) {
    manques.push(
      "AUCUNE cle produite : la cloture n'a rien mesure. Un vert ici dirait " +
        "« tout est declare » aussi bien que « je n'ai regarde aucune carte ». " +
        "Fournir les cles d'une carte reellement posee."
    );
    return manques;
  }

  for (const cle of produites) {
    const servie = Object.hasOwn(SERVIS_ITEM, cle);
    const ecartee = Object.hasOwn(ECARTES_ITEM, cle);
    if (servie && ecartee) {
      manques.push(
        `"${cle}" est declaree SERVIE et ECARTEE a la fois : la partition n'en ` +
          `est plus une.`
      );
      continue;
    }
    if (!servie && !ecartee) {
      manques.push(
        `"${cle}" est produite par une carte et n'est NI servie NI ecartee. ` +
          `Soit on la transporte, soit on ecrit pourquoi on ne la transporte pas.`
      );
      continue;
    }
    if (ecartee && !String(ECARTES_ITEM[cle] ?? "").trim()) {
      manques.push(`"${cle}" est ecartee sans motif ecrit.`);
    }
  }

  // L'AUTRE SENS : une declaration qui ne correspond a aucune cle produite est
  // morte (elle survit a un renommage et fait croire un champ couvert).
  const set = new Set(produites);
  for (const cle of [...Object.keys(SERVIS_ITEM), ...Object.keys(ECARTES_ITEM)]) {
    if (!set.has(cle)) {
      manques.push(
        `"${cle}" est declaree mais AUCUNE carte produite ne la porte : ` +
          `declaration morte, ou cle renommee.`
      );
    }
  }
  return manques;
}
