// INTERRUPTEUR DE THEME - la porte visible du mode sombre.
//
// Jusqu'au 10/09, Berlioz suivait la preference du systeme et rien d'autre :
// une fonction sans porte, ce que le systeme visuel s'interdit. L'interrupteur
// vit ici, premiere cellule de la droite de la barre haute, comme le pose le
// design system V7 (section 5.1).
//
// CE QU'IL AFFICHE EST LE MODE VISE, PAS LE MODE COURANT. En clair il dit
// "Sombre" ; en sombre il dit "Clair". C'est le choix de la maquette
// (berlioz-theme.js, `sync()`), et c'est celui d'un interrupteur : on lit ou
// il mene, pas ou l'on est - ou l'on est, l'ecran entier le dit deja.
//
// Le carre plein est un APERCU : il est peint a l'encre, donc sombre en mode
// clair et clair en mode sombre. Il montre la couleur vers laquelle on va.

import { basculerMode } from "@/lib/mode";
import { useMode } from "@/hooks/useMode";

export function InterrupteurTheme() {
  const mode = useMode();
  const vise = mode === "sombre" ? "Clair" : "Sombre";
  const titre = `${mode === "sombre" ? "Repasser en mode clair" : "Passer en mode sombre"} - Alt+T`;

  return (
    <button
      type="button"
      onClick={() => basculerMode()}
      data-action="basculer-theme"
      data-mode={mode}
      // `aria-pressed` porte l'etat REEL (sommes-nous en sombre), pas le mode
      // vise : un lecteur d'ecran annonce un interrupteur enfonce ou relache,
      // il ne lit pas une destination.
      aria-pressed={mode === "sombre"}
      aria-label="Thème"
      title={titre}
      className="group flex flex-none items-center gap-2.5 self-stretch border-l border-rk-rule px-4 text-[10px] font-bold tracking-[0.14em] uppercase text-rk-text transition-colors duration-100 hover:bg-rk-act hover:text-rk-act-fg"
    >
      <span
        aria-hidden="true"
        className="block size-[10px] flex-none bg-rk-text transition-colors duration-100 group-hover:bg-rk-act-fg"
      />
      {/* A 1024 DE LARGE, LE LIBELLE PART ET LE CARRE RESTE. La barre haute doit
          tenir sans rien faire deborder (invariant de fenetre, 1024 a 2560) ;
          l'infobulle et le libelle a11y, eux, ne disparaissent jamais. */}
      <span className="hidden min-[1200px]:inline">{vise}</span>
    </button>
  );
}
