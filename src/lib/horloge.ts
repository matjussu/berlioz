// HORLOGE EPINGLABLE - reservee au harnais de verification.
//
// POURQUOI. La bande d'activite place ses traits par le TEMPS, relativement a
// l'instant present. Chaque execution du vecteur de capture produisait donc
// des images differentes : onze fichiers bougeaient a chaque run. Ce n'est pas
// un faux positif de git, c'est un instrument qui se salit tout seul - et un
// jeu de pieces a conviction qui se salit apprend a ignorer `git status`. Or
// c'est exactement la que se cache une vraie modification, le jour ou il y en
// aura une.
//
// CE QU'ON EPINGLE, ET CE QU'ON N'EPINGLE PAS. On epingle l'horloge du TEST,
// jamais celle du PRODUIT. Un ecran qui affiche l'heure doit continuer
// d'afficher l'heure reelle : ce module n'est consulte que par les surfaces
// qui placent des evenements sur une frise, et il est INERTE si la cle du
// harnais est absente - c'est-a-dire toujours, en usage.
//
// Meme forme que uiSabotage.ts, et pour la meme raison : une cle de stockage
// local posee AVANT le chargement de la page, lue UNE FOIS. Un mecanisme qui
// pourrait s'activer en cours de vie rendrait le rendu non deterministe
// pendant un meme run, ce qui est precisement ce qu'on vient corriger.

import { sabotageHorlogeActif } from "./uiSabotage";

const CLE = "roster:horloge-epinglee";

/**
 * Instant epingle par le harnais, en millisecondes, ou `null` en usage normal.
 * Lu UNE FOIS au chargement du module.
 */
const epingle: number | null = (() => {
  try {
    if (typeof localStorage === "undefined") return null;
    const brut = localStorage.getItem(CLE);
    if (!brut) return null;
    const n = Number(brut);
    // Une valeur illisible ne devient PAS l'epoque zero : elle ne vaut rien,
    // et on retombe sur l'heure reelle. Epingler a 1970 aurait produit une
    // frise vide qu'on aurait pu prendre pour une absence d'activite.
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    // localStorage indisponible (sandbox) : comportement de production.
    return null;
  }
})();

/**
 * L'instant present, tel que les surfaces temporelles doivent le voir.
 *
 * En usage : `Date.now()`, sans condition. Sous harnais : l'instant epingle,
 * ce qui rend les captures identiques d'une execution a l'autre.
 */
export function maintenant(): number {
  // GARDE-FOU FALSIFIABLE. En production la cle n'existe pas, donc `epingle`
  // est nul et cette fonction rend l'heure reelle - c'est structurel. Le
  // levier retire ce caractere structurel pour prouver qu'un test SAIT voir la
  // difference : sous `horloge-epinglee-en-production`, une epoque fixe est
  // servie meme sans cle du harnais, et le vecteur doit rougir.
  if (sabotageHorlogeActif()) return EPOQUE_DE_SABOTAGE;
  return epingle ?? Date.now();
}

/** Vrai quand l'horloge est epinglee. Sert aux surfaces qui veulent le DIRE
 *  plutot que de laisser croire a une mesure temps reel. */
export function horlogeEpinglee(): boolean {
  return epingle !== null;
}

/** Epoque servie par le levier de falsification. Valeur arbitraire mais fixe :
 *  ce qui compte est qu'elle differe de l'heure reelle ET de toute epoque que
 *  le harnais epinglerait. */
const EPOQUE_DE_SABOTAGE = 1_000_000_000_000;
