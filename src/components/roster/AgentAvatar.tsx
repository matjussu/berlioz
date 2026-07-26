// Avatar d'un agent. Remplace la pastille de couleur unie.
//
// Le CADRE porte l'etat, et il suit la regle du vermillon : vermillon quand
// l'agent ATTEND une decision de l'utilisateur (il y a quelque chose a faire),
// encre quand il tourne, filet doux et matiere eteinte quand il est arrete.
// "Silencieux depuis 3 minutes" et "en pause" ne prennent PAS le vermillon,
// meme si les planches le font : ce sont des etats passifs, et la regle
// tranchee le 25/07 au soir prime sur le rendu des planches (ANALYSE 9.3).

import { useMemo } from "react";
import { avatarAgent } from "@/lib/agentAvatar";

export type EtatAvatar = "attente" | "actif" | "arrete";

export function AgentAvatar({
  slug,
  taille = 40,
  etat = "actif",
  className = "",
}: {
  slug: string;
  taille?: number;
  etat?: EtatAvatar;
  className?: string;
}) {
  const svg = useMemo(() => avatarAgent(slug), [slug]);
  const cadre =
    etat === "attente"
      ? "border-2 border-rk-accent"
      : etat === "arrete"
        ? "border border-rk-line opacity-45"
        : "border border-rk-rule";

  return (
    <span
      aria-hidden="true"
      className={`block flex-none overflow-hidden ${cadre} ${className}`}
      style={{ width: taille, height: taille }}
      // Le SVG est genere localement et deterministiquement a partir du slug
      // (agentAvatar.ts) : aucune donnee exterieure n'entre dans cette chaine,
      // et le seul fragment de texte interpole y est echappe a la source.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
