// QUELLE FENETRE DE QUOTA MONTRER - source unique, moteur et interface.
//
// LE DEFAUT QUE CE MODULE EXISTE POUR EMPECHER. Le 26/07, l'ecran affichait
// 1 % de consommation sur la semaine alors que Matteo etait a 98 %. L'ecran ne
// mentait pas : il affichait fidelement un indicateur qui ne le concernait
// pas. Le SDK expose QUATRE fenetres (`five_hour`, `seven_day`,
// `seven_day_opus`, `seven_day_sonnet`) et le moteur en retenait DEUX,
// choisies d'avance. Matteo travaille en Opus, donc la limite qui le contraint
// est `seven_day_opus` a 98 %, tandis que la fenetre generique `seven_day` est
// effectivement a 1 %.
//
// Un chiffre juste sur une grandeur qui n'est pas la bonne est plus dangereux
// qu'une absence de chiffre : il inspire confiance. Matteo a decide le 26/07
// qu'on affiche LA PLUS CONTRAIGNANTE, c'est-a-dire la plus proche de sa
// limite, CALCULEE et non choisie d'avance. L'ecran suit alors le changement
// de modele sans qu'on y retouche - c'est la propriete qui compte, pas le fait
// d'avoir ajoute `seven_day_opus` a une liste.
//
// POURQUOI DEUX GROUPES ET PAS UN SEUL MAXIMUM. Les quatre fenetres ne
// mesurent pas la meme chose : `five_hour` est un rythme de travail
// immediat, les trois `seven_day_*` sont une enveloppe hebdomadaire. Prendre
// le maximum des quatre ferait disparaitre l'un des deux horizons des que
// l'autre monte, et on perdrait justement l'information qu'on regarde le
// matin : "est-ce que je peux travailler maintenant" n'est pas "est-ce que je
// peux travailler jusqu'a lundi". On choisit donc la plus contraignante DANS
// CHAQUE horizon, ce qui donne les deux jauges de la barre haute.
//
// LE CLASSEMENT EST TOTAL, jamais laisse a l'ordre d'arrivee. Deux fenetres a
// egalite doivent sortir la meme gagnante a chaque execution : un depart
// decide par l'ordre des clefs d'un objet produit un chiffre stable en
// apparence et different selon la machine.

/** Horizon d'une fenetre SDK. Une fenetre inconnue tombe dans son propre
 *  horizon plutot que d'etre jetee : le jour ou le SDK en ajoute une, elle
 *  doit apparaitre a l'ecran, pas disparaitre en silence. */
export const HORIZONS = [
  {
    id: "cinq-heures",
    libelle: "Quota 5 h",
    // Ordre de DEPARTAGE a egalite, du plus specifique au plus generique.
    types: ["five_hour"],
  },
  {
    id: "sept-jours",
    libelle: "Quota semaine",
    types: ["seven_day_opus", "seven_day_sonnet", "seven_day"],
  },
];

/** Precision a accoler au libelle quand la fenetre retenue n'est pas la
 *  generique. Sans elle, "Quota semaine 98 %" ne dit pas DE QUOI, et on ne
 *  peut pas comprendre pourquoi le chiffre change en changeant de modele. */
export const PRECISION = {
  seven_day_opus: "Opus",
  seven_day_sonnet: "Sonnet",
};

/** Horizon auquel appartient un type, ou un horizon propre s'il est inconnu. */
export function horizonDe(type) {
  const connu = HORIZONS.find((h) => h.types.includes(type));
  if (connu) return connu;
  return { id: `autre:${type}`, libelle: type, types: [type] };
}

/**
 * LA PLUS CONTRAIGNANTE PAR HORIZON.
 *
 * Contraignante = la plus proche de sa limite, donc la plus haute utilisation.
 *
 * Une fenetre sans `utilisation` (le champ est OPTIONNEL au contrat SDK) ne
 * participe PAS a la comparaison : on ne peut pas dire qu'un inconnu est plus
 * ou moins contraignant qu'un 98 %. Elle reste retenue par defaut si son
 * horizon n'a rien de mesure, pour se rendre en hachure - la fenetre existe,
 * son remplissage n'est pas connu, et c'est encore une information.
 *
 * Une fenetre d'AMORCAGE (`amorce:true`, valeur issue de l'API instable
 * usage_EXPERIMENTAL) est traitee ICI comme non mesuree : une vraie mesure
 * prime toujours, l'amorce n'est retenue que si son horizon n'a aucune mesure
 * reelle, et se rend alors en non-mesure (JaugeQuota lit `amorce`). Sans cette
 * exclusion, une amorce plus haute pourrait masquer un vrai % mesure.
 *
 * @param {Array<{type:string, utilisation:number|null}>} fenetres
 * @returns {Array} une entree par horizon present, dans l'ordre de HORIZONS,
 *   enrichie de `libelle`, `precision` et `concurrentes`.
 */
export function plusContraignantes(fenetres) {
  const parHorizon = new Map();
  for (const f of fenetres ?? []) {
    if (!f?.type) continue;
    const h = horizonDe(f.type);
    if (!parHorizon.has(h.id)) parHorizon.set(h.id, { horizon: h, membres: [] });
    parHorizon.get(h.id).membres.push(f);
  }

  const ordreHorizon = (id) => {
    const i = HORIZONS.findIndex((h) => h.id === id);
    // Les horizons inconnus passent APRES les deux connus, et entre eux dans
    // l'ordre alphabetique - deterministe, faute de mieux.
    return i === -1 ? HORIZONS.length : i;
  };

  return [...parHorizon.values()]
    .sort((a, b) => {
      const d = ordreHorizon(a.horizon.id) - ordreHorizon(b.horizon.id);
      return d !== 0 ? d : a.horizon.id.localeCompare(b.horizon.id);
    })
    .map(({ horizon, membres }) => {
      const mesurees = membres.filter((f) => typeof f.utilisation === "number" && !f.amorce);
      const rang = (f) => {
        const i = horizon.types.indexOf(f.type);
        return i === -1 ? horizon.types.length : i;
      };
      // DEPARTAGE TOTAL : utilisation decroissante, puis ordre declare de
      // l'horizon, puis nom du type. Aucun de ces trois criteres ne depend de
      // l'ordre dans lequel les fenetres sont arrivees.
      const retenue =
        mesurees.length > 0
          ? mesurees.sort(
              (a, b) =>
                b.utilisation - a.utilisation || rang(a) - rang(b) || a.type.localeCompare(b.type),
            )[0]
          : [...membres].sort((a, b) => rang(a) - rang(b) || a.type.localeCompare(b.type))[0];

      return {
        ...retenue,
        horizon: horizon.id,
        libelle: horizon.libelle,
        precision: PRECISION[retenue.type] ?? null,
        // Ce que la selection a ECARTE. L'ecran n'en fait rien aujourd'hui,
        // mais une enquete sur un chiffre surprenant doit pouvoir voir les
        // concurrentes sans relire ce code.
        concurrentes: membres.filter((f) => f.type !== retenue.type).map((f) => f.type),
      };
    });
}
