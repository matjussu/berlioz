// L'icône d'un agent. Son cadre dit la même chose que la puce ; l'accueil s'en passe,
// l'état y est déjà écrit sur la ligne.

import { iconeAgent } from "./icone";
import type { EtatAgent } from "./types";

const CADRE = (etat: EtatAgent) => (etat === "t-attend" || etat === "interrompu" ? "border-2 border-rk-accent" : etat === "eteint" ? "border border-rk-line" : "border border-rk-rule");

export function Avatar({ nom, taille, etat, nu }: { nom: string; taille: number; etat: EtatAgent; /** Sans cadre. */ nu?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-avatar=""
      className={`block flex-none overflow-hidden ${nu ? "" : CADRE(etat)} ${etat === "eteint" ? "opacity-50" : ""}`}
      style={{ width: taille, height: taille }}
      // Dessiné ici, à partir du seul nom, que agentAvatar.ts échappe.
      dangerouslySetInnerHTML={{ __html: iconeAgent(nom) }}
    />
  );
}
