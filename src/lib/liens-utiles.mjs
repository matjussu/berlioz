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
// CETTE LISTE EST CELLE DE MATTEO, donnee a la recette du 17/09 (vocal, ordre
// 2026-09-17-1700, sous-lot 1). Elle remplace les six exemples de la maquette : Notion et
// l'ENT Dauphine (adresse encore provisoire) sortent, WhatsApp, Telegram, Moodle PSL et
// Sports PSL entrent. Huit liens ne tiennent plus sur une seule rangee sous 1024 px de
// large : RegletteLiens.tsx les fait defiler par un controle a droite, sans en comprimer
// aucun (ordre de sacrifice, spec V7 §2). Les URL sont celles que Matteo ouvre (son
// espace GitHub, son equipe Vercel, ses cours Moodle, le portail sports de la PSL).
//
// Champs : `id` (porte `data-lien`), `nom` (le libelle affiche), `url` (ouverte DEHORS
// par ouvrirDehors), `icone` (cle du dictionnaire d'icones-provider.tsx ; une cle absente
// tombe sur le glyphe « non attribue »).
//
// Module PUR en .mjs : chargeable par node (le vecteur) comme par la webview.

export const LIENS_UTILES = Object.freeze([
  { id: "github", nom: "GitHub", url: "https://github.com/matjussu", icone: "github" },
  { id: "vercel", nom: "Vercel", url: "https://vercel.com/matteo-lepietre-s-projects", icone: "vercel" },
  { id: "claude", nom: "Claude", url: "https://claude.ai/new", icone: "claude" },
  { id: "drive", nom: "Drive", url: "https://drive.google.com/drive/home?dmr=1&ec=wgc-drive-%5Bmodule%5D-goto", icone: "googledrive" },
  { id: "whatsapp", nom: "WhatsApp", url: "https://web.whatsapp.com/", icone: "whatsapp" },
  { id: "telegram", nom: "Telegram", url: "https://web.telegram.org/k/", icone: "telegram" },
  { id: "moodle", nom: "Moodle PSL", url: "https://moodle.psl.eu/my/courses.php", icone: "moodle" },
  { id: "sports", nom: "Sports PSL", url: "https://sports.monportail.psl.eu/pegasus/index.php", icone: "monportail" },
]);
