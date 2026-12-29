// Un nom d'agent là où la place manque. Coupé, il l'est au milieu : sa fin (« -12 »,
// « .relecteur-1 ») est ce qui distingue deux agents d'un même projet. Entier au survol.

export function Nom({ children: nom }: { children: string }) {
  const fin = /(?:\.[^.]+|-\d+)$/.exec(nom)?.[0] ?? "";
  return (
    <span className="v2-nom-coupe" title={nom}>
      <span>{nom.slice(0, nom.length - fin.length)}</span>
      {fin && <span>{fin}</span>}
    </span>
  );
}
