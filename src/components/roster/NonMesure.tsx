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
// un autre gris - mais sur une TEXTURE hachuree qu'aucune valeur reelle ne
// porte jamais. Elle se reconnait en clair comme en sombre, et sans distinguer
// les couleurs. Le `title` porte la meme information en toutes lettres, pour
// qui survole comme pour un lecteur d'ecran.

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
