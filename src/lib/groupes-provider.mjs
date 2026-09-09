// GROUPEMENT PAR PROVIDER - la logique de l'écran Réglages, pure et node-testable.
//
// L'écran range les items de chaque section (MCP, connecteurs, plugins) en
// cartes par provider. Deux propriétés portent tout, et aucune des deux n'est
// décorative :
//
// 1. L'ORDRE DES GROUPES NE DÉPEND PAS DE L'ÉTAT DES CASES. C'est contre-intuitif
//    - on aimerait remonter ce qui est attribué - et c'est justement le piège :
//    un tri qui dépend de `actif` fait SAUTER la carte sous le curseur au moment
//    où on décoche, et le clic suivant tombe sur une autre carte. Le tri est donc
//    alphabétique, stable, indifférent aux bascules. Seuls "Maison" et
//    "Non attribué" sont épinglés en bas : ce sont des fourre-tout, pas des marques.
//
// 2. `ouvertParDefaut` EST UN ÉTAT INITIAL, PAS UN ÉTAT DÉRIVÉ. Un groupe qui
//    porte au moins un item attribué s'ouvre à l'arrivée. Mais si l'ouverture
//    restait dérivée de `actif`, décocher le dernier item d'un groupe le
//    replierait pendant qu'on le regarde. Le composant fige donc cette valeur au
//    montage - ce module ne fait que la calculer.
//
// Leviers règle 9 (injectés par le composant, inertes sous node) :
//   groupes-tri-suit-actifs : l'ordre se met à dépendre des cases cochées
//   groupes-tout-replie     : plus aucun groupe ne s'ouvre, même attribué

/** Les fourre-tout, toujours en fin de liste, dans cet ordre. */
const EN_DERNIER = ["maison", "non-attribue"];

/**
 * Range des items en groupes par provider.
 *
 * @param {Array<{id:string, nom?:string, provider?:string, actif?:boolean}>} items
 * @param {Record<string,{nom:string}>} nomsProviders registre servi par le moteur
 * @param {{triSuitActifs?:boolean, toutReplie?:boolean}} [leviers]
 */
export function grouperParProvider(items, nomsProviders = {}, leviers = {}) {
  const parProvider = new Map();

  for (const item of items ?? []) {
    // Un item sans provider n'est pas jeté et n'est pas deviné : il tombe dans
    // le fourre-tout, qui est un groupe vrai. Le laisser hors de tout groupe
    // le ferait disparaître de l'écran sans que rien ne le signale.
    const provider = item?.provider || "non-attribue";
    if (!parProvider.has(provider)) parProvider.set(provider, []);
    parProvider.get(provider).push(item);
  }

  const groupes = [...parProvider.entries()].map(([provider, membres]) => {
    const nbActifs = membres.filter((m) => m.actif).length;
    return {
      provider,
      // Un provider absent du registre garde son id plutôt qu'une case vide :
      // un groupe sans nom serait illisible, et l'id est au moins vrai.
      nom: nomsProviders?.[provider]?.nom ?? provider,
      items: membres,
      nbItems: membres.length,
      nbActifs,
      ouvertParDefaut: leviers.toutReplie ? false : nbActifs > 0,
    };
  });

  groupes.sort((a, b) => {
    // SABOTAGE : l'ordre se met à suivre les cases. La carte saute alors sous
    // le curseur dès qu'on décoche - le défaut exact que le tri alphabétique
    // évite.
    if (leviers.triSuitActifs && a.nbActifs !== b.nbActifs) return b.nbActifs - a.nbActifs;

    const rangA = EN_DERNIER.indexOf(a.provider);
    const rangB = EN_DERNIER.indexOf(b.provider);
    if (rangA !== rangB) {
      if (rangA === -1) return -1;
      if (rangB === -1) return 1;
      return rangA - rangB;
    }
    return a.nom.localeCompare(b.nom, "fr");
  });

  return groupes;
}

/** Le compte d'une section : "3 attribués sur 7". Rendu ici pour être testé. */
export function compterGroupes(groupes) {
  return (groupes ?? []).reduce(
    (acc, g) => ({ items: acc.items + g.nbItems, actifs: acc.actifs + g.nbActifs }),
    { items: 0, actifs: 0 },
  );
}
