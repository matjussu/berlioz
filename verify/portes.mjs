// LES PORTES DES SURFACES - une seule carte, partagee par tous les vecteurs.
//
// POURQUOI CE FICHIER EXISTE. Avant la refonte de navigation du 26/07, quinze
// vecteurs savaient chacun de leur cote comment atteindre les canaux, les
// regles ou les rituels : un clic sur un bouton de la colonne laterale. Quand
// la colonne a disparu et que ces portes ont demenage dans l'onglet Reglages,
// il a fallu corriger quinze fichiers pour un seul changement.
//
// Ce n'est pas seulement penible, c'est DANGEREUX : a la quinzieme correction
// on ne verifie plus, on applique. Et le jour ou une porte disparait vraiment,
// le reflexe acquis est de reparer le vecteur plutot que de remarquer que la
// surface est devenue injoignable. C'est exactement l'incident du 22/07 - le
// connecteur Telegram et les rituels entiers, testes, et declenchables par
// aucun geste.
//
// Le savoir "comment on atteint X" vit donc ICI, une fois. Un vecteur qui
// rougit parce qu'une porte a bouge n'oblige plus qu'a corriger un endroit,
// et ce qui reste rouge apres cette correction est un vrai probleme.

/** Onglet de la barre haute. */
export async function ongletHaut(page, libelle) {
  await page.click(`[data-surface="barre-haute"] button:text-is('${libelle}')`);
  await page.waitForTimeout(120);
}

/**
 * Ouvre une surface rare depuis l'onglet Reglages.
 *
 * Sept tuiles depuis le lot 6a (15/09) : agent | canaux | intendance | rituels |
 * mobile | poste | regie. La regie n'ouvre aucune surface, elle bascule le theme.
 * L'intendance a une seconde porte, la vitrine (`ouvrirCreationProjet`).
 * @param id  identifiant `data-porte` de la tuile
 */
export async function ouvrirReglage(page, id) {
  await ongletHaut(page, "Réglages");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="reglages"]') !== null,
    null,
    { timeout: 15_000 },
  );
  await page.click(`[data-surface="reglages"] button[data-porte="${id}"]`);
}

/** L'application est montee et le moteur a repondu (au moins un agent). */
export const appMontee = () =>
  document.querySelector('[data-surface="barre-haute"]') !== null;

/** Ouvre le panneau d'un agent depuis le registre de l'accueil. */
export async function ouvrirAgent(page, nom) {
  await ongletHaut(page, "Accueil");
  await page.click(`[data-surface="accueil"] button:has-text('${nom}')`);
  await page.waitForFunction(
    () => document.querySelector('[data-surface="panneau-agent"]') !== null,
    null,
    { timeout: 15_000 },
  );
}

/**
 * Ouvre le TIROIR FICHIERS d'un projet depuis sa fiche.
 *
 * UNE PORTE NEUVE, apparue le 13/09 avec le lot 4c. Elle vit ici et pas dans
 * chaque vecteur pour la raison qui a fait ce fichier : la recherche d'assets a
 * DEMENAGE de la fiche vers le tiroir, et le jour ou elle rebougera, un seul
 * endroit devra suivre.
 *
 * Le raccourci Ctrl+K ouvre le meme tiroir, mais ce n'est PAS lui qu'on
 * emprunte ici : un vecteur qui passerait par le raccourci mesurerait
 * l'accelerateur et laisserait la porte visible sans surveillance - or c'est la
 * porte qui porte l'invariant (« tout geste a une porte visible », §2).
 */
export async function ouvrirTiroirFichiers(page) {
  await page.click("[data-surface='tableau-bord-projet'] [data-testid='assets-tout-voir']");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="tiroir-fichiers"]') !== null,
    null,
    { timeout: 10_000 },
  );
}

/**
 * Ouvre le panneau des LIENS d'un projet depuis sa fiche.
 *
 * UNE PORTE NEUVE, 15/09 (recette de Matteo, ordre 2026-09-15-1108) : le bloc
 * « Liens utiles » a quitte le corps de la fiche pour un bouton deroulant du
 * hero. Ses portes internes (`data-bloc="liens-utiles"`, `data-liens-*`) n'ont
 * pas change, mais elles n'existent dans le DOM qu'une fois le panneau ouvert :
 * c'est ce geste-ci qui les rend atteignables.
 *
 * IDEMPOTENTE : le bouton BASCULE. Un vecteur qui l'appellerait sur un panneau
 * deja ouvert le refermerait, et chercherait ensuite des portes disparues.
 */
export async function ouvrirLiens(page) {
  const bouton = "[data-surface='tableau-bord-projet'] [data-testid='fiche-liens']";
  await page.waitForSelector(bouton, { timeout: 15_000 });
  if ((await page.getAttribute(bouton, "aria-expanded")) !== "true") await page.click(bouton);
  await page.waitForFunction(
    () => document.querySelector('[data-bloc="liens-utiles"]') !== null,
    null,
    { timeout: 10_000 },
  );
}

/**
 * Ouvre la fiche d'un projet depuis la VITRINE, par sa carte.
 *
 * UNE PORTE NEUVE, apparue le 15/09 avec le retrait de la colonne laterale.
 * Avant, sept clics de cinq vecteurs visaient
 * `[data-surface='projets'] button:has-text('<nom>')`. Sur la vitrine ce
 * selecteur trouvait DEUX boutons - l'entree de colonne et la carte - et le
 * harnais non strict cliquait le premier du DOM, c'est-a-dire la COLONNE (sonde
 * DOM du 15/09, deux controles positifs dans le meme run ; mesure sur la forme
 * du selecteur, pas rejouee vecteur par vecteur). Ces vecteurs mesuraient donc
 * l'ouverture par une porte qui n'existe plus, et les repointer sur la carte
 * CHANGE ce qu'ils mesurent : ce n'est pas un renommage.
 *
 * La porte est le `data-projet` de la carte, pas son texte : un nom se lit, un
 * slug designe. Le clic seulement - chaque vecteur attend deja ce qu'il juge, et
 * une attente ici changerait en levee un rouge qu'il a choisi de nommer.
 */
export async function ouvrirProjet(page, slug) {
  await page.click(`[data-surface="accueil-projets"] [data-projet="${slug}"]`);
}

/**
 * Ouvre l'intendance de projet (importer ou creer) depuis la vitrine.
 *
 * UNE PORTE NEUVE, 15/09. `projets-ui` et `intendance-partielle` cliquaient
 * « + Nouveau projet », qui vivait dans la colonne laterale ; la seule porte de
 * creation de la surface est desormais la carte de la grille.
 */
export async function ouvrirCreationProjet(page) {
  await page.click('[data-surface="accueil-projets"] button:has-text("Importer ou créer")');
}

/** Ferme ce qui est ouvert par-dessus, quel que soit le libelle du bouton. */
export async function fermer(page, surface) {
  if (!(await page.$(`[data-surface="${surface}"]`))) return;
  await page.click(`[data-surface="${surface}"] button[aria-label^="Fermer"]`).catch(() => {});
  await page
    .waitForFunction(
      (s) => document.querySelector(`[data-surface="${s}"]`) === null,
      surface,
      { timeout: 10_000 },
    )
    .catch(() => {});
}

/**
 * Choisit un onglet des reglages d'un agent.
 *
 * UNE PORTE NEUVE, apparue le 11/09 avec le lot 2d : les reglages sont passes de
 * la modale a la fiche, en quatre onglets. Les sections restent dans le DOM (un
 * onglet inactif est cache, pas demonte : ses brouillons survivent), mais
 * CACHEES : un vecteur qui clique dans les droits sans ouvrir leur onglet attend
 * un element invisible et expire au lieu d'accuser, et un `innerText` lu sur un
 * element cache rend son `textContent`, details replies compris. Meme patron que
 * `deplierCartesProvider` : c'est le geste de l'utilisateur, pas un contournement.
 *
 * @param page
 * @param onglet identite | moteur | capacites | reseau
 */
export async function ongletReglagesAgent(page, onglet) {
  await page.click(`[data-surface="reglages-agent"] [role="tab"][data-onglet="${onglet}"]`);
  await page.waitForFunction(
    (o) =>
      document.querySelector(`[data-surface="reglages-agent"] [role="tabpanel"][data-onglet="${o}"]:not([hidden])`) !== null,
    onglet,
    { timeout: 10_000 },
  );
}

/**
 * DEPLIE toutes les cartes provider d'une surface des Reglages.
 *
 * UNE PORTE NEUVE, apparue le 09/09 avec le groupement par marque. Avant, les
 * items des trois sections (MCP, connecteurs, plugins) etaient tous dans le DOM
 * en permanence. Depuis, un groupe REPLIE ne rend pas ses items du tout : un
 * vecteur qui cherche `[data-connecteur="gmail"]` sans deplier attend un
 * element qui n'existe pas, et il expire au lieu d'accuser.
 *
 * C'est le geste que fait l'utilisateur, pas un contournement : ce qui n'est
 * pas attribue a l'agent est derriere un depli, et ce depli se clique.
 *
 * A n'appeler QU'APRES avoir constate l'etat initial des cartes - sinon le
 * vecteur ne peut plus rien dire de ce qui etait ouvert a l'arrivee.
 *
 * @param page
 * @param surface valeur de data-surface (ex: "connecteurs-agent")
 * @returns le nombre de cartes ouvertes par cet appel
 */
export async function deplierCartesProvider(page, surface) {
  const fermees = page.locator(
    `[data-surface="${surface}"] [data-carte-provider][data-ouvert="non"] button[aria-expanded="false"]`,
  );
  let ouvertes = 0;
  // On reprend la premiere carte fermee tant qu'il en reste : cliquer change le
  // DOM, donc une liste capturee d'avance serait perimee des le premier clic.
  for (let garde = 0; garde < 40; garde++) {
    if ((await fermees.count()) === 0) break;
    await fermees.first().click();
    ouvertes += 1;
    await page.waitForTimeout(40);
  }
  return ouvertes;
}

/**
 * L'etat d'ouverture des cartes d'une surface, tel qu'il est A L'ECRAN.
 * @returns [{provider, ouvert, actifs}]
 */
export async function etatCartesProvider(page, surface) {
  return page.$$eval(`[data-surface="${surface}"] [data-carte-provider]`, (els) =>
    els.map((e) => ({
      provider: e.getAttribute("data-carte-provider"),
      ouvert: e.getAttribute("data-ouvert") === "oui",
      actifs: Number(e.getAttribute("data-actifs") ?? 0),
    })),
  );
}
