// Une valeur pas encore connue : un creux, jamais un zéro. Le dessin est celui de l'app actuelle.

export function NonMesure({ quoi }: { quoi: string }) {
  const phrase = `${quoi}: not known yet`;
  return (
    <span className="rk-nm-creux" title={phrase} aria-label={phrase}>
      <span aria-hidden>&nbsp;</span>
    </span>
  );
}
