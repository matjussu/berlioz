// LA MARQUE - la rosace et le logotype, ecrits UNE fois.
//
// La maquette V7 inline le meme SVG dans chacune de ses six pages (mesure du
// 2026-09-11 : `berlioz-home.html` porte a la ligne 760 exactement le corps de
// `berlioz-logo-condense.svg`, au recadrage du viewBox pres - comparaison
// programmatique des deux corps, identiques). Six copies d'un dessin, c'est
// six endroits ou il peut diverger. Ici il vit dans `src/assets/`, un seul
// fichier, importe comme asset : Vite l'emet hashe et local, donc lisible hors
// ligne, ce que la CSP de Tauri exige.
//
// POURQUOI UN `<img>` ET PAS UN SVG INLINE. Le dessin est une IMAGE a palette
// fixe, pas du chrome : il ne lit aucun jeton, ne suit pas le theme, n'herite
// d'aucun `currentColor`. C'est exactement ce que tranche le design system V7
// section 2.3 - "les visuels generes sont des images, pas du chrome :
// intouches" - et c'est ce que fait la maquette elle-meme, dont le theme
// sombre (`berlioz-theme.js`) ne touche pas au SVG. Le garder en asset evite
// d'embarquer 19,5 ko de balises dans le bundle JS pour un dessin de 40 px.
//
// CE QUI EN DECOULE, ET QUI EST ASSUME : la plaque du logo porte le papier
// CLAIR (#ECECE8) en fond et en filets, dans les deux modes. En mode sombre
// elle reste donc une vignette claire, cerclee du filet de la barre. C'est le
// rendu de la maquette, pas un oubli - une marque qui change de couleur avec
// le theme n'est plus une marque.
//
// PREMIER CONSOMMATEUR D'ARCHIVO BLACK. Le lot 0a a pose la fonte sans aucun
// consommateur, et l'a ecrit noir sur blanc. C'est ce logotype qui l'ouvre :
// design system V7 section 3, "Display : Archivo Black - logo, horloge geante,
// titres. Jamais en petit corps." A 16 px, il est a la limite basse de ce que
// cette fonte accepte, et c'est la taille de la maquette (`.brand-name`).

import marque from "@/assets/berlioz-marque.svg";

export function MarqueBerlioz({
  taille = 40,
  logotype = "toujours",
  className = "",
}: {
  /** Cote de la plaque, en pixels. 40 dans la barre haute (maquette). */
  taille?: number;
  /** `auto` : le logotype s'efface sous 1180 px de fenetre, la plaque reste.
   *  C'est le 4e rang de l'ordre de sacrifice declare en tete de BarreHaute -
   *  un logotype absent se remarque moins qu'un onglet qui deborde, et la
   *  plaque suffit a dire de quelle application il s'agit. */
  logotype?: "toujours" | "auto";
  className?: string;
}) {
  return (
    <span className={`flex flex-none items-center gap-2.5 ${className}`}>
      <img
        src={marque}
        alt=""
        aria-hidden="true"
        width={taille}
        height={taille}
        // Le filet appartient a la BARRE, pas au dessin : la maquette le pose
        // en CSS (`.brand svg{border:1px solid var(--line)}`) et non dans le
        // SVG, ce qui permet au cadre de suivre le theme pendant que la plaque
        // ne le suit pas.
        className="block flex-none border border-rk-line"
        style={{ width: taille, height: taille }}
      />
      {/* Le nom est un MOT, pas un libelle d'interface : ni majuscules
          forcees, ni interlettrage large. Archivo Black porte deja la
          presence ; l'espacer en plus le ferait passer pour un titre de
          section. `.brand-name` de la maquette : 16 px, .02em. */}
      <span
        className={`whitespace-nowrap text-[16px] leading-none tracking-[0.02em] text-rk-bright ${
          logotype === "auto" ? "hidden min-[1180px]:inline" : ""
        }`}
        style={{ fontFamily: "var(--rk-display)" }}
      >
        BERLIOZ
      </span>
    </span>
  );
}
