// CLASSEMENT DES CHAMPS DE LA FICHE D'UN AGENT.
//
// Une seule table, consultee par les deux verbes ET par le bureau. Si le
// bureau gardait sa propre liste de champs, le classement deriverait entre
// les deux chemins et on aurait deux verites - dont une seule serait testee.
//
// POURQUOI SCINDER. `agent.update` portait name, description, color,
// allowed_tools, model et effort dans le MEME appel : le confort et les
// DROITS voyageaient ensemble. Exposer ce verbe au telephone aurait expose
// les droits avec. Deux verbes distincts, et surtout : un verbe distinct est
// visible dans le LOG, donc on pourra repondre plus tard a "des droits
// ont-ils ete modifies depuis le telephone". Un evenement qu'on ne peut pas
// compter est un evenement qu'on ne surveillera pas.

import { sabotaged } from "./sabotage.mjs";

/**
 * DENY-BY-DEFAULT. Seul ce qui est explicitement marque "confort" en est.
 * Tout le reste - y compris un champ ajoute demain et oublie ici - est traite
 * comme un DROIT, donc hors de portee du telephone.
 *
 * L'enumeration attrape l'oubli ; elle n'attrape pas l'erreur de classement.
 * Le defaut doit donc pencher du cote sur.
 */
export const CHAMPS_AGENT = {
  name: "confort",
  description: "confort",
  color: "confort",
  model: "confort",
  effort: "confort",
  allowed_tools: "droits",
};

/** Classe d'un champ. Inconnu -> "droits", jamais "confort". */
export function classeDuChamp(nom) {
  return CHAMPS_AGENT[nom] === "confort" ? "confort" : "droits";
}

export function champsDeConfort() {
  return Object.keys(CHAMPS_AGENT).filter((c) => CHAMPS_AGENT[c] === "confort");
}

/**
 * Trie une charge utile en {retenus, refuses}.
 *
 * REFUS MOTIVE, JAMAIS SILENCIEUX. `agent.update` copiait champ a champ et
 * ignorait l'inconnu sans rien dire : l'appelant obtenait un 200 et croyait
 * son reglage applique alors qu'il etait mort. On ne peut pas distinguer
 * "refuse" de "ignore" sans le dire, et une cloture dont les refus sont muets
 * est decorative.
 *
 * @param {object} charge champs proposes
 * @param {"confort"|"droits"} classeAutorisee la seule classe acceptee ici
 */
export function trierChamps(charge, classeAutorisee) {
  const retenus = {};
  const refuses = [];
  for (const [nom, valeur] of Object.entries(charge ?? {})) {
    const connu = Object.hasOwn(CHAMPS_AGENT, nom);
    const classe = classeDuChamp(nom);

    // sabotage : retour au comportement historique. L'inconnu est ignore en
    // silence au lieu d'etre refuse - l'appelant croit avoir regle quelque
    // chose qui n'existe pas.
    if (sabotaged("mobile-champ-inconnu-ignore")) {
      if (classe === classeAutorisee) retenus[nom] = valeur;
      continue;
    }

    // CONNU et CLASSE sont deux axes, pas un.
    //
    // Un premier jet ne testait que la classe. Comme un champ inconnu vaut
    // "droits" par defaut, il passait le verbe de DROITS et se retrouvait
    // ECRIT dans agent.json - alors que l'ancien code, lui, l'ignorait. Le
    // deny-by-default, pense pour fermer, avait ouvert : le defaut sur en
    // ROUTAGE ("traite-le comme un droit") devenait un laissez-passer en
    // ECRITURE ("c'est un droit, donc accepte").
    //
    // Un champ inconnu n'est donc accepte par AUCUN verbe, quelle que soit sa
    // classe. La fiche d'un agent ne recoit que des champs nommes.
    if (!connu) {
      refuses.push({
        champ: nom,
        classe,
        connu: false,
        raison:
          `le champ "${nom}" est inconnu : aucun verbe ne l'ecrit, ni confort ` +
          `ni droits. Le declarer dans CHAMPS_AGENT avec sa classe si c'est un ` +
          `vrai reglage.`,
      });
      continue;
    }

    if (classe !== classeAutorisee) {
      refuses.push({
        champ: nom,
        classe,
        connu,
        raison: `le champ "${nom}" est classe ${classe}, ce verbe n'accepte que ${classeAutorisee}`,
      });
      continue;
    }
    retenus[nom] = valeur;
  }
  return { retenus, refuses };
}
