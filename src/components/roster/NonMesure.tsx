// NON MESURE - le rendu, une fois, pour toute l'application.
//
// Regle de non-mensonge : une valeur qui n'a pas ete mesuree se rend comme
// non mesuree, DISTINCTE de zero et DISTINCTE d'un etat sain. Jusqu'ici chaque
// ecran s'en tirait avec un tiret "—", ce qui pose deux problemes : un tiret
// ressemble a un champ vide, et il ressemble surtout a un autre tiret rendu
// pour une raison differente. Le tiret ne disait pas "je n'ai pas mesure", il
// disait "il n'y a rien", ce qui n'est pas la meme affirmation.
//
// Ici la distinction ne repose pas sur une couleur - un gris peut passer pour
// un autre gris - mais sur une FORME : un creux etroit, sans niveau et sans
// chiffre, texture de la hachure du systeme. Il se reconnait en clair comme en
// sombre, et sans distinguer les couleurs. Le `title` porte la meme information
// en toutes lettres, pour qui survole comme pour un lecteur d'ecran.
//
// CE COMMENTAIRE DISAIT JUSQU'AU 2026-09-11 : "une TEXTURE hachuree qu'aucune
// valeur reelle ne porte jamais". Cette phrase n'est plus vraie, et une
// justification fausse est plus dangereuse qu'une absence de justification :
// elle attend d'etre citee. Depuis le lot 0b, la jauge de quota MESUREE est
// elle aussi remplie de `--rk-hachure` - c'est ce que fait la maquette V7
// (`.quota-bar i`, design system 2.2 : "les hachures servent de gris : jauges
// de quota, vignette album, zones neutres"). La texture ne suffit donc plus
// seule ; ce qui distingue reste franc, mais c'est la forme : une valeur
// mesuree porte un NIVEAU et un CHIFFRE, le creux n'en porte jamais. L'ecart
// est nomme et argumente en tete de JaugeQuota.tsx, avec la mesure qui a fait
// ecarter l'alternative (remplir en orange : 2,85:1, sous le seuil de 3:1 de
// WCAG 1.4.11 pour un graphique porteur d'information).

export function NonMesure({
  quoi,
  className = "",
}: {
  /** Ce qui n'a pas ete mesure, en clair. Sert d'infobulle et de libelle a11y. */
  quoi?: string;
  className?: string;
}) {
  const phrase = quoi ? `${quoi} : non mesuré` : "non mesuré";
  return (
    <span className={`rk-nm-creux ${className}`} title={phrase} aria-label={phrase}>
      <span aria-hidden="true">&nbsp;</span>
    </span>
  );
}

/** Variante lisible en toutes lettres, quand la place le permet. */
export function NonMesureTexte({ className = "" }: { className?: string }) {
  return <span className={`rk-nm text-[11px] tracking-[0.12em] uppercase ${className}`}>non mesuré</span>;
}
