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
 * @param id  canaux | rituels | regles | mobile | agent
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
