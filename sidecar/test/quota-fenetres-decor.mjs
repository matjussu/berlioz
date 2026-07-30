// LE JEU DE FENETRES DU DECOR DE QUOTA - donnee pure, sans effet de bord.
//
// Il vit dans son propre fichier parce que DEUX parties doivent le connaitre
// et qu'aucune ne doit dependre de l'autre : la doublure d'enfant l'emet, et
// le vecteur s'en sert pour verifier que SON decor est bien celui qu'il croit.
//
// Pourquoi cette separation compte. La garde anti-tautologie du vecteur doit
// porter sur ce que le DECOR controle, jamais sur une surface du produit.
// Premiere version : elle lisait `quota.get`, c'est-a-dire la vue du moteur.
// Rejouee avec le defaut du 26/07 remis en place, elle rougissait donc en
// annoncant "decor insuffisant" alors que le decor etait parfait et que
// c'etait le produit qui jetait deux fenetres. Un rouge qui accuse le harnais
// envoie le prochain lecteur reparer le mauvais fichier.
//
// ORDRE DELIBERE : la fenetre contraignante est en DERNIER, donc ce n'est pas
// celle qu'un code "prends la premiere" sortirait. La generique `seven_day`
// est a 1 %, le chiffre exact qui s'affichait a Matteo le 26/07 pendant que
// son compte etait a 98 %.

/** @type {[string, number, number][]} type SDK, utilisation en %, heures avant reinitialisation */
export const FENETRES_DECOR = [
  ["five_hour", 43, 3],
  ["seven_day", 1, 96],
  ["seven_day_sonnet", 12, 96],
  ["seven_day_opus", 98, 96],
];

/** Ce que l'ecran DOIT retenir de ce jeu : la plus contraignante par horizon. */
export const ATTENDU = {
  cinqHeures: { type: "five_hour", utilisation: 43 },
  septJours: { type: "seven_day_opus", utilisation: 98, precision: "Opus" },
  /** Celles qui doivent rester invisibles, et le defaut qu'elles representent. */
  ecartees: [
    { utilisation: 1, motif: "la generique, c'est le chiffre affiche a tort le 26/07" },
    { utilisation: 12, motif: "Sonnet, moins contraignante que Opus sur le meme horizon" },
  ],
};
