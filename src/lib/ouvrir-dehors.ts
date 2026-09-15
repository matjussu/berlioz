// OUVRIR UNE ADRESSE DEHORS : dans le navigateur du systeme, jamais dans la
// fenetre de Berlioz.
//
// UNE SEULE ECRITURE, DEUX APPELANTS. Cette fonction vivait en local dans
// `TableauDeBord.tsx` (« Boîte → » et « Planning → » de l'accueil). Les liens du
// projet en ont eu besoin le 15/09 (recette de Matteo : « cliquer un lien ne fait
// rien »), et la recopier aurait fait deux exemplaires a tenir d'accord - le jour
// ou l'un change de repli, l'autre continue d'ouvrir autrement sans que rien ne
// le signale.
//
// POURQUOI PAS UNE ANCRE `target="_blank"`. C'etait la forme des liens du projet
// avant ce commit, et ils ne s'ouvraient pas au bureau. La cause retenue - la
// webview Tauri ne suit pas une ancre qui vise un nouvel onglet - est une
// LECTURE, pas une mesure : aucun vecteur headless ne peut la reproduire, un
// navigateur ordinaire ouvre l'onglet. Ce qui est mesure, c'est que ce chemin-ci
// marche deja au bureau pour « Boîte → ».

/** Ouvre une adresse dans le navigateur du systeme (bureau) ; hors bureau
 *  (navigateur de dev, verification), un nouvel onglet. */
export async function ouvrirDehors(url: string): Promise<void> {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}
