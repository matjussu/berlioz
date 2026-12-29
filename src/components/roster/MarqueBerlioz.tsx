// La marque : la plaque orange et le nom dessiné, écrits une seule fois.
//
// La plaque est une image à palette fixe : elle ne suit pas le thème. Son arrondi (8 px pour 34) est dans
// le dessin, pas dans une feuille de style : la règle « aucun coin arrondi » de src/index.css reste entière.
//
// Le nom est tracé, pas écrit : les lettres sont celles d'Archivo Black, et le O est un carré arrondi creux
// posé sur la ligne de base, exactement à la hauteur des capitales. Il prend la couleur du texte.

import plaque from "@/assets/berlioz-orange.svg";

const [LARGEUR, CAPITALE] = [4846, 688];
const NOM =
  "M648 169Q648 296 533 329V333Q664 363 664 505Q664 559 638 600Q611 642 565 665Q519 688 464 688H0V0H458Q510 0 554 22Q597 43 622 82Q648 121 648 169ZM221 268H373Q395 268 410 252Q424 237 424 214V204Q424 182 409 166Q394 151 373 151H221ZM221 528H389Q411 528 426 512Q440 497 440 474V464Q440 441 426 426Q411 410 389 410H221ZM773 0H1368V165H994V260H1314V418H994V523H1375V688H773ZM2010 400 2163 688H1915L1793 437H1711V688H1490V0H1911Q1985 0 2038 28Q2090 57 2116 106Q2143 154 2143 211Q2143 274 2109 325Q2075 376 2010 400ZM1856 157H1711V284H1856Q1882 284 1900 266Q1918 247 1918 220Q1918 193 1900 175Q1882 157 1856 157ZM2263 0H2484V512H2837V688H2263ZM2935 688V0H3156V688ZM3560 0h280a270 270 0 0 1 270 270v148a270 270 0 0 1 -270 270h-280a270 270 0 0 1 -270 -270v-148a270 270 0 0 1 270 -270zM3560 200h280a70 70 0 0 1 70 70v148a70 70 0 0 1 -70 70h-280a70 70 0 0 1 -70 -70v-148a70 70 0 0 1 70 -70zM4519 523H4846V688H4179V617L4498 165H4203V0H4838V71Z";

export function MarqueBerlioz({
  taille = 34,
  capitale = 14,
  logotype = "toujours",
  className = "",
}: {
  /** Côté de la plaque, en pixels. */
  taille?: number;
  /** Hauteur des lettres, en pixels entiers pour des bords nets. 14 : un corps de 20 px. */
  capitale?: number;
  /** « auto » : le nom s'efface sous 1180 px de fenêtre, la plaque reste. */
  logotype?: "toujours" | "auto";
  className?: string;
}) {
  return (
    <span className={`flex flex-none items-center gap-[11px] ${className}`}>
      <img src={plaque} alt="" aria-hidden="true" width={taille} height={taille} className="block flex-none" />
      <svg
        role="img"
        aria-label="Berlioz"
        viewBox={`0 0 ${LARGEUR} ${CAPITALE}`}
        width={(capitale * LARGEUR) / CAPITALE}
        height={capitale}
        className={`flex-none text-rk-bright ${logotype === "auto" ? "hidden min-[1180px]:block" : "block"}`}
      >
        <path fill="currentColor" fillRule="evenodd" d={NOM} />
      </svg>
    </span>
  );
}
