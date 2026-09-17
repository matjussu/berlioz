// LA REGLETTE DE LIENS DE L'ACCUEIL - ordre 2026-09-15-2106, sous-lot 2 (15/09),
// puis liste et debordement de l'ordre 2026-09-17-1700, sous-lot 1 (17/09).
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
// LE DEBORDEMENT (ordre 2026-09-17-1700, demande de Matteo a la recette du 17/09). La
// liste est passee a huit liens : etiquette + huit liens ne tiennent plus sur une seule
// rangee sous 1024 px de large. INVARIANT ORDRE DE SACRIFICE (spec V7 §2) : rien ne se
// comprime. Les liens gardent leur largeur naturelle (flex: none, white-space: nowrap) ;
// c'est la PISTE (.rk-reglette-piste) qui defile, et deux chevrons a DROITE la font pager.
// Ceux qui ne tiennent pas sont hors-champ, pas ecrases, et un clic a droite les revele
// (« cliquer a droite pour faire apparaitre les autres liens », mot de Matteo). Le chevron
// « suivant » ne s'affiche que s'il reste a reveler a droite, le « precedent » que si on a
// deja page ; quand tout tient (fenetre large), aucun des deux n'apparait et la reglette
// se comporte comme avant. La piste defile aussi a la molette (overflow-x: auto, barre
// masquee) ; le pas respecte prefers-reduced-motion (instantane pour le vecteur).
//
// PORTES : `data-surface="reglette-liens"` sur la rangee, `data-lien="<id>"` sur chaque
// lien, `data-etiquette` et `data-nom` pour le vecteur, `data-reglette-piste` sur la
// piste, `data-reglette-precedent` / `data-reglette-suivant` sur les chevrons. Vecteur :
// verify/reglette-liens.verif.mjs (`pnpm verify:reglette`), levier `reglette-lien-inerte`.

import { useCallback, useEffect, useRef, useState } from "react";

import { LIENS_UTILES } from "@/lib/liens-utiles.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { uiSabotaged } from "@/lib/uiSabotage";
import { IconeProvider } from "./icones-provider";

/** Lu une fois, comme tous les leviers (uiSabotage.ts). Ne touche QUE le geste des liens :
 *  les chevrons de defilement restent vivants sous ce levier (le vecteur le mesure). */
const INERTE = uiSabotaged("reglette-lien-inerte");

const CHEVRON_GAUCHE = (
  <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" focusable="false" className="flex-none">
    <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const CHEVRON_DROIT = (
  <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" focusable="false" className="flex-none">
    <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function RegletteLiens() {
  const piste = useRef<HTMLDivElement>(null);
  const [peutReculer, setPeutReculer] = useState(false);
  const [peutAvancer, setPeutAvancer] = useState(false);

  // Ce qui reste a reveler de chaque cote. `scrollLeft` a 0 au repos ; `max` vaut
  // scrollWidth - clientWidth (0 quand tout tient). La tolerance de 1 px absorbe les
  // arrondis sous-pixel du navigateur.
  const mesurer = useCallback(() => {
    const el = piste.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setPeutReculer(el.scrollLeft > 1);
    setPeutAvancer(el.scrollLeft < max - 1);
  }, []);

  useEffect(() => {
    const el = piste.current;
    if (!el) return;
    mesurer();
    el.addEventListener("scroll", mesurer, { passive: true });
    // La largeur disponible change avec la fenetre : ResizeObserver rejuge le debordement.
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", mesurer);
      ro.disconnect();
    };
  }, [mesurer]);

  const pager = (sens: 1 | -1) => {
    const el = piste.current;
    if (!el) return;
    const pas = Math.max(el.clientWidth * 0.85, 160);
    const doux = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: sens * pas, behavior: doux ? "smooth" : "auto" });
  };

  return (
    <nav data-surface="reglette-liens" aria-label="Liens utiles" className="rk-reglette">
      <span data-etiquette className="rk-reglette-etiquette rk-libelle-fort">
        Liens
      </span>
      <div ref={piste} data-reglette-piste className="rk-reglette-piste">
        {LIENS_UTILES.map((l) => (
          <button
            key={l.id}
            type="button"
            data-lien={l.id}
            title={l.url}
            onClick={INERTE ? undefined : () => void ouvrirDehors(l.url)}
            className="rk-reglette-lien"
          >
            <IconeProvider provider={l.icone} taille={14} />
            <span data-nom>{l.nom}</span>
          </button>
        ))}
      </div>
      <div className="rk-reglette-controles">
        <button
          type="button"
          data-reglette-precedent
          aria-label="Voir les liens précédents"
          className="rk-reglette-chevron"
          hidden={!peutReculer}
          onClick={() => pager(-1)}
        >
          {CHEVRON_GAUCHE}
        </button>
        <button
          type="button"
          data-reglette-suivant
          aria-label="Voir les autres liens"
          className="rk-reglette-chevron"
          hidden={!peutAvancer}
          onClick={() => pager(1)}
        >
          {CHEVRON_DROIT}
        </button>
      </div>
    </nav>
  );
}
