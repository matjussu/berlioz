// CE QU'UN ORDRE DEVIENT EN ARRIVANT SUR LE TELEPHONE, et la cloture qui
// empeche un champ de se perdre en route.
//
// LE DEFAUT QUE CE FICHIER FERME (mesure du 01/08). La projection enumerait
// ses champs a la main dans `server.mjs`, et `clos` manquait a la liste : un
// ordre que l'humain avait MARQUE FINI se lisait « livré » sur le telephone
// pendant que le bureau le rangeait en CLOS. L'enumeration n'etait pas le
// defaut - la minimisation est voulue, un telephone n'a pas besoin des chemins
// d'artefacts. Le defaut, c'est qu'AUCUN temoin ne confrontait cette liste a
// ce que le moteur produit. Ajouter un champ au moteur et oublier de le
// transporter ne produisait rien du tout : pas une erreur, pas un rouge, rien.
//
// LA FORME RETENUE : UNE PARTITION DECLAREE. Toute cle produite par le moteur
// est SERVIE ou ECARTEE-AVEC-MOTIF. Une cle qui n'est ni l'une ni l'autre fait
// rougir. On ne peut pas mecaniser le jugement « ce champ n'a pas d'usage sur
// un telephone » ; on peut exiger qu'il ait ete ECRIT, un champ a la fois.
// C'est exactement le mouvement de `pourquoi_sans_jeton` dans expose.mjs, et
// c'est ce qui distingue une liste blanche d'un motif : le prochain oubli
// devient un CONFLIT au lieu d'un silence.
//
// INDEXEE SUR LA CLE DU MOTEUR, et pas sur le nom servi. Le risque qu'on garde
// est « le moteur gagne un champ que personne ne transporte » ; l'inventaire
// doit donc etre indexe sur la dimension ou le risque varie. C'est la lecon de
// la cloture des routes, qui comparait des noms de HANDLERS et ne voyait donc
// pas deux CHEMINS d'icones non declares (expose.mjs:88-93). Un inventaire
// indexe sur une dimension ne mesure pas l'exhaustivite d'une autre.
//
// CE QUE CETTE CLOTURE NE FAIT PAS, et il faut le dire. Celle des routes
// s'execute au demarrage et EMPECHE le serveur de se lever ; celle-ci ne le
// peut pas. Elle a besoin des cles d'un ordre REELLEMENT produit, et un
// serveur qui demarre sur un bus vide n'en a aucun. Elle vit donc dans un
// vecteur (`test-projection-mobile.mjs`), qui la nourrit d'ordres produits par
// le vrai moteur. C'est structurellement plus faible qu'un refus de demarrer,
// et c'est le prix de la dimension mesuree.

import { sabotaged } from "../sabotage.mjs";

/**
 * LES CLES SERVIES : cle produite par le moteur -> fragment servi.
 *
 * Une cle peut donner plusieurs champs (`blocked` porte la raison ET l'instant
 * de la chronologie), et un champ peut etre renomme (`to` devient `agent`,
 * parce que c'est le mot de l'ecran et pas celui du bus). C'est pour ca que la
 * declaration porte une FONCTION et pas un booleen : la partition doit rester
 * indexee sur le producteur meme quand la forme servie s'en ecarte.
 */
function servis() {
  const table = {
    order_id: (o) => ({ order_id: o.order_id }),
    title: (o) => ({ title: o.title }),
    // Le mot de l'ecran. Le bus dit `to`, le telephone dit « agent ».
    to: (o) => ({ agent: o.to }),
    project: (o) => ({ project: o.project }),
    status: (o) => ({ status: o.status }),
    priority: (o) => ({ priority: o.priority }),
    dispatched_at: (o) => ({ dispatched_at: o.dispatched_at }),

    // ---- LA CHRONOLOGIE. Chaque etape porte son instant, et une etape qui
    // n'a pas eu lieu vaut null - elle ne s'affiche pas, elle n'est pas grisee.
    acked_at: (o) => ({ acked_at: o.acked_at }),
    // `blocked` rend DEUX champs. `raison_blocage` existait deja et garde son
    // nom : le renommer casserait l'ecran du planning (index.html) dans un lot
    // qui n'a pas le droit d'y toucher. L'instant l'accompagne desormais,
    // parce qu'une chronologie sans l'heure du blocage n'est pas une
    // chronologie.
    blocked: (o) => ({
      raison_blocage: o.blocked?.reason ?? null,
      blocked_at: o.blocked?.at ?? null,
    }),
    done_at: (o) => ({ done_at: o.done_at }),
    // LA NOTE DE CLOTURE ARRIVE (arbitrage du 01/08). La projection ne portait
    // que l'instant, avec un motif ecrit : « on transporte l'instant, pas la
    // note ». Ce motif tenait tant que la cloture ne se faisait qu'au poste.
    // Il tombe des lors que Matteo clot depuis son telephone : la note est un
    // texte qu'il a ecrit LUI-MEME, et la lui cacher sur sa seule surface
    // serait un choix, pas une minimisation.
    clos: (o) => ({ clos: o.clos ? { at: o.clos.at, note: o.clos.note ?? null } : null }),

    deadline: (o) => ({ deadline: o.deadline }),
    summary: (o) => ({ summary: o.summary }),

    // ---- LES DEUX PANNES. Elles n'existaient que dans la fiche du bureau
    // (FicheOrdre.tsx), donc nulle part pour qui n'a qu'un telephone.
    //
    // Ce ne sont pas des metriques de graphe, et c'est ce qui les distingue de
    // l'aval : un cycle est une ERREUR DE DISPATCH que rien ne resoudra tout
    // seul, et un amont inconnu est un ordre A L'ARRET qui garde le statut du
    // bus, quel qu'il soit - l'ecran dit « envoyé » ou « en cours » pendant que
    // rien ne partira jamais. Les deux sont deja calcules par le moteur
    // (aggregate.mjs:220-229) : les transporter ne coute aucun calcul.
    cycle: (o) => ({ cycle: o.cycle }),
    amont_inconnu: (o) => ({ amont_inconnu: o.amont_inconnu }),

    // LE CHIFFRE DE L'AVAL, ET LUI SEUL. La liste reste ecartee : « quels
    // ordres attendent celui-ci » est du pilotage de file devant un grand
    // ecran. Le CHIFFRE, dans le contexte « tu viens de clore, voila ce que ca
    // ne debloque pas », est la consequence immediate du geste - clore n'est
    // pas livrer, donc l'aval reste bloque, et une fiche qui le tairait
    // recreerait le blocage silencieux qu'on vient de remonter.
    aval_bloque: (o) => ({ aval_bloque: o.aval_bloque }),
  };

  // SABOTAGE : un champ produit cesse d'etre transporte ET cesse d'etre
  // declare. C'est l'etat EXACT d'avant le 01/08 pour `clos` - le levier ne
  // mime pas le defaut, il le remet en place. Le controle doit nommer le champ
  // manquant ; s'il reste vert, il ne prouvait rien.
  if (sabotaged("projection-champ-retire")) delete table.summary;
  return table;
}

export const SERVIS = servis();

/**
 * LES CLES ECARTEES, chacune avec son motif ECRIT.
 *
 * Un motif vide vaut absence : la cloture le refuse. Ecarter est une decision,
 * et une decision qui ne s'ecrit pas est un oubli qui a l'air d'une decision.
 */
export const ECARTES = {
  from: (
    "L'EMETTEUR de l'ordre. Ecarte parce que la fiche nomme UN acteur, celui " +
    "qui travaille, et que le telephone n'a pas la place d'en nommer deux. " +
    "COUT ASSUME ET NON ATTENUE : tant que les agents ne sont pas heberges " +
    "dans Berlioz, les ordres qui concernent l'agent dev portent `to: dev` ET " +
    "`from: dev` - la doublure se verrait ici et nulle part ailleurs. On " +
    "n'affiche donc pas une information qui aurait revele une confusion " +
    "d'acteur. A rouvrir le jour ou l'hebergement rend les deux distincts."
  ),
  depends_on: (
    "L'AMONT DECLARE, verbatim. Ecarte au profit de ce que le moteur en " +
    "CONCLUT : `amont_inconnu` (ce que le bus n'a jamais vu, donc bloquant) et " +
    "`cycle`, tous deux servis. Transporter en plus la liste brute ferait " +
    "afficher des identifiants d'ordres a cote de leur interpretation, sans " +
    "rien ajouter a la decision de celui qui regarde."
  ),
  aval_ids: (
    "LA LISTE des ordres qui attendent celui-ci. Ecartee explicitement alors " +
    "que son COMPTE est servi : le chiffre dit la consequence d'un geste, la " +
    "liste sert a piloter une file devant un grand ecran. Ce sont deux " +
    "informations differentes selon l'endroit ou elles apparaissent."
  ),
  artifacts: (
    "LES CHEMINS DE FICHIERS produits par une livraison. Ecartes depuis " +
    "l'origine de cette projection : ce sont des chemins du disque du poste, " +
    "inouvrables depuis un telephone. Les afficher proposerait une action " +
    "impossible. A noter, mesure du 01/08 : ce champ est produit par le moteur " +
    "et absent du type `OrderView` cote bureau (src/lib/agentHost.ts) - il " +
    "n'est donc transporte nulle part, et cette ligne est le seul endroit du " +
    "depot qui le dit."
  ),
  // ---- Lot C (26/08) : le BADGE "sur main" et le reset quotidien de Livree.
  // Quatre champs que le moteur pose desormais sur chaque ordre. Ecartes du
  // telephone tant que sa surface planning ne porte pas le badge : ce sont des
  // donnees du planning BUREAU (Lot D). A rouvrir - deplacer en SERVIS - le jour
  // ou le telephone affiche l'etat sur-main. Les taire sans les declarer serait
  // exactement le defaut du 01/08 (clos perdu en silence).
  merge_sha: (
    "LE SHA DU MERGE du livrable. Donnee de tracabilite du badge sur-main, " +
    "inouvrable et sans usage sur un telephone. Ecarte."
  ),
  merge_done_at: (
    "L'INSTANT DU MERGE. Sert au badge et au reset quotidien cote bureau ; le " +
    "telephone n'en fait rien tant qu'il ne montre pas le badge. Ecarte."
  ),
  head_sha: (
    "LA TETE DE BRANCHE au done (Form 2, 04/09). Source du badge sur-main derive " +
    "au bureau ; inutile au telephone tant qu'il ne montre pas ce badge. Ecarte."
  ),
  sur_main: (
    "LE BADGE 'sur main' (livrable ancestre d'origin/main), derive au bureau, " +
    "dev-only (null pour un projet sans depot). Ecarte tant que le telephone ne " +
    "porte pas ce badge. A rouvrir avec la surface mobile du planning."
  ),
  // ---- CONTRACT v0.5 (16/09) : PREUVE ET VERDICT. Quatre cles que le moteur pose
  // desormais sur chaque ordre. Ce lot livre la DONNEE de bout en bout, PAS l'UI :
  // l'affichage de la preuve et du verdict (bureau et telephone) est un 2e ordre.
  // Ecartees ici pour l'instant, a ROUVRIR - deplacer en SERVIS - avec la surface
  // mobile qui portera la preuve/le verdict. Les taire sans les declarer serait le
  // defaut du 01/08 (clos perdu en silence).
  preuve_attendue: (
    "LA PREUVE ATTENDUE de chaque critere de done, portee par l'ordre. Donnee du " +
    "planning de verification, sans surface mobile aujourd'hui. Ecarte tant que le " +
    "telephone n'affiche pas l'etat de verification d'un ordre."
  ),
  preuve_livree: (
    "LA PREUVE LIVREE, portee par l'order-done. Meme sort que preuve_attendue : " +
    "donnee de verification, ecarte tant que la surface mobile ne la montre pas."
  ),
  verdict: (
    "LE VERDICT de detclau (statut + preuves + perime), derive de la chronologie. " +
    "Donnee consultative posee a cote de l'ordre ; elle ne change pas son etat " +
    "d'ouverture. Ecarte tant que le telephone n'affiche pas le verdict."
  ),
  done_id: (
    "ID TECHNIQUE de la DERNIERE livraison. Sert au calcul du verdict perime " +
    "(un verdict qui ne vise pas cette livraison ne la juge plus), sans aucun " +
    "usage a l'ecran. Ecarte."
  ),
};

/** L'ordre tel que le telephone le recoit. Derive de la partition, jamais reecrit a cote. */
export function projeterOrdre(o) {
  let vue = {};
  for (const fragment of Object.values(SERVIS)) vue = { ...vue, ...fragment(o) };
  return vue;
}

/**
 * LA CLOTURE : toute cle produite est servie ou ecartee, et rien n'est declare
 * qui ne soit produit.
 *
 * `clesProduites` doit venir d'un ordre REELLEMENT produit par le moteur, lu
 * au runtime. Jamais d'une troisieme liste ecrite a la main : la partition se
 * comparerait alors a une copie d'elle-meme, et un champ neuf resterait vert
 * des deux cotes. C'est le piege que la cloture des routes nomme deja
 * (expose.mjs:338-343).
 *
 * Renvoie la liste des manques. Vide = clos.
 */
export function verifierProjectionOrdre(clesProduites) {
  const manques = [];
  const produites = [...new Set(clesProduites ?? [])];
  // sabotage partition-oublie-verdict : "verdict" quitte la partition declaree
  // -> une cle bien produite par le moteur n'est NI servie NI ecartee, et la
  // cloture doit la NOMMER (levier PARTITION-CLOSE).
  const ecartesDeclares = sabotaged("partition-oublie-verdict")
    ? Object.fromEntries(Object.entries(ECARTES).filter(([k]) => k !== "verdict"))
    : ECARTES;

  // UNE PREUVE PORTANT SUR ZERO ELEMENT DOIT ECHOUER.
  //
  // Sans cette branche, un appelant qui ne trouve aucun ordre - bus vide,
  // decor casse, mauvais workspace - obtiendrait exactement le meme vert que
  // « tous les champs sont declares ». Le bus de production etait vide six
  // heures avant l'ecriture de ce fichier : ce n'est pas un cas theorique.
  if (produites.length === 0) {
    manques.push(
      "AUCUNE cle produite : la cloture n'a rien mesure. Un vert ici dirait " +
        "« tous les champs sont declares » aussi bien que « je n'ai regarde " +
        "aucun ordre ». Fournir les cles d'un ordre reellement produit."
    );
    return manques;
  }

  for (const cle of produites) {
    const servie = Object.hasOwn(SERVIS, cle);
    const ecartee = Object.hasOwn(ecartesDeclares, cle);
    if (servie && ecartee) {
      manques.push(
        `"${cle}" est declaree SERVIE et ECARTEE a la fois : la partition ` +
          `n'en est plus une, et la contradiction dit qu'une des deux ` +
          `declarations n'a pas ete relue.`
      );
      continue;
    }
    if (!servie && !ecartee) {
      manques.push(
        `"${cle}" est produite par le moteur et n'est NI servie NI ecartee. ` +
          `C'est le defaut qui a perdu "clos" le 01/08 : ni erreur, ni rouge, ` +
          `rien. Soit on la transporte, soit on ecrit pourquoi on ne la ` +
          `transporte pas.`
      );
      continue;
    }
    if (ecartee && !ECARTES[cle]?.trim()) {
      manques.push(
        `"${cle}" est ecartee sans motif ecrit. Ecarter est une decision ; ` +
          `une decision qui ne s'ecrit pas est un oubli qui en a l'air.`
      );
    }
  }

  // L'AUTRE SENS, et il compte autant. Une declaration qui ne correspond a
  // aucune cle produite est morte : elle survit a un renommage cote moteur et
  // fait croire qu'un champ est couvert alors que plus rien ne le produit.
  const set = new Set(produites);
  for (const cle of [...Object.keys(SERVIS), ...Object.keys(ECARTES)]) {
    if (!set.has(cle))
      manques.push(
        `"${cle}" est declaree mais AUCUN ordre produit ne la porte : ` +
          `declaration morte, ou cle renommee cote moteur.`
      );
  }
  return manques;
}
