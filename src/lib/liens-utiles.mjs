// LES LIENS UTILES DE L'ACCUEIL : la reglette posee juste au-dessus de la flotte.
//
// Decision de Matteo du 15/09 au soir (ordre 2026-09-15-2106, sous-lot 2), validee sur
// la maquette « accueil retenu » : une rangee de liens vers les services qu'il ouvre
// dans la journee, des logos a la place des fleches.
//
// UN SEUL ENDROIT A EDITER. La liste vit ici et nulle part ailleurs : le composant
// (RegletteLiens.tsx) la rend, le vecteur (verify/reglette-liens.verif.mjs) la LIT pour
// savoir quoi attendre. Changer la liste ne demande de toucher ni l'ecran ni le vecteur.
//
// CES SIX ENTREES SONT LES EXEMPLES VALIDES SUR LA MAQUETTE, pas encore la liste de
// Matteo : il la donne a la recette. L'adresse de l'ENT Dauphine est PROVISOIRE (le site
// de l'universite, pas l'ENT lui-meme) et marquee comme telle.
//
// Champs : `id` (porte `data-lien`), `nom` (le libelle affiche), `url` (ouverte DEHORS
// par ouvrirDehors), `icone` (cle du dictionnaire d'icones-provider.tsx ; une cle absente
// tombe sur le glyphe « non attribue »), `provisoire` (adresse a remplacer).
//
// Module PUR en .mjs : chargeable par node (le vecteur) comme par la webview.

export const LIENS_UTILES = Object.freeze([
  { id: "github", nom: "GitHub", url: "https://github.com", icone: "github" },
  { id: "vercel", nom: "Vercel", url: "https://vercel.com", icone: "vercel" },
  { id: "notion", nom: "Notion", url: "https://www.notion.so", icone: "notion" },
  { id: "claude", nom: "Claude", url: "https://claude.ai", icone: "claude" },
  { id: "drive", nom: "Drive", url: "https://drive.google.com", icone: "googledrive" },
  // PROVISOIRE : le site de l'universite, en attendant l'adresse de l'ENT que Matteo donnera.
  { id: "ent-dauphine", nom: "ENT Dauphine", url: "https://www.dauphine.psl.eu", icone: "ent-dauphine", provisoire: true },
]);
