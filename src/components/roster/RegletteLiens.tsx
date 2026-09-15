// LA REGLETTE DE LIENS DE L'ACCUEIL - ordre 2026-09-15-2106, sous-lot 2 (15/09).
//
// Une rangee de 44 px (40 sous 800 px de haut) posee JUSTE AU-DESSUS de la flotte, sous
// la charniere des decisions : quand rien n'attend, elle touche le ciel, et la flotte
// colle a elle (decision de Matteo sur la maquette « accueil retenu » : la flotte en
// contact direct avec la reglette). Son filet bas est la seule separation entre les
// deux ; la flotte a perdu sa marge et son filet haut au meme commit (index.css).
//
// CE QUI SE DIT vient de lib/liens-utiles.mjs, la seule liste a editer. Ce composant met
// en forme : une etiquette « Liens », puis une cellule par lien, logo de 14 px et nom en
// capitales. Pas de fleche : les logos l'ont remplacee (decision du 15/09).
//
// LE GESTE : ouvrirDehors, comme « Boite -> » du ciel et les liens du projet. Un lien
// s'ouvre dans le navigateur du systeme, jamais dans la webview. Ce sont des BOUTONS et
// pas des ancres, pour la raison ecrite dans ouvrir-dehors.ts.
//
// LES LOGOS viennent du dictionnaire d'icones-provider.tsx (quasi-noirs en currentColor,
// chromatiques a leur couleur officielle) : une seule source de traces pour l'application.
//
// PORTES : `data-surface="reglette-liens"` sur la rangee, `data-lien="<id>"` sur chaque
// lien, `data-etiquette` et `data-nom` pour le vecteur. Vecteur :
// verify/reglette-liens.verif.mjs (`pnpm verify:reglette`), levier `reglette-lien-inerte`.
//
// ORDRE DE SACRIFICE (invariant de fenetre, spec V7 §2) : rien ne se comprime. A 1024 de
// large, l'etiquette et les six liens de la maquette tiennent (le vecteur le mesure, F).
// Une liste plus longue que la fenetre serait coupee a droite par `overflow: hidden` :
// c'est la limite nommee, a revoir si la liste de Matteo est plus longue.

import { LIENS_UTILES } from "@/lib/liens-utiles.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { uiSabotaged } from "@/lib/uiSabotage";
import { IconeProvider } from "./icones-provider";

/** Lu une fois, comme tous les leviers (uiSabotage.ts). */
const INERTE = uiSabotaged("reglette-lien-inerte");

export function RegletteLiens() {
  return (
    <nav data-surface="reglette-liens" aria-label="Liens utiles" className="rk-reglette">
      <span data-etiquette className="rk-reglette-etiquette rk-libelle-fort">
        Liens
      </span>
      {LIENS_UTILES.map((l) => (
        <button
          key={l.id}
          type="button"
          data-lien={l.id}
          title={l.provisoire ? `${l.url} (adresse provisoire)` : l.url}
          onClick={INERTE ? undefined : () => void ouvrirDehors(l.url)}
          className="rk-reglette-lien"
        >
          <IconeProvider provider={l.icone} taille={14} />
          <span data-nom>{l.nom}</span>
        </button>
      ))}
    </nav>
  );
}
