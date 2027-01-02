// L'icône d'un agent. Son cadre dit la même chose que la puce ; l'accueil s'en passe,
// l'état y est déjà écrit sur la ligne.

import { iconeAgent } from "./iconeAgent";
import { attendReprise } from "./agents";
import type { EtatAgent, FicheAgent } from "./types";

const CADRE = (etat: EtatAgent, pause: boolean) => (etat === "t-attend" || (etat === "interrompu" && !pause) ? "border-2 border-rk-accent" : etat === "eteint" ? "border border-rk-line" : "border border-rk-rule");

export function Avatar({ nom, taille, agent, nu }: {
  nom: string;
  taille: number;
  /** Absent : l'agent n'est plus dans la liste, il se dessine éteint. */
  agent: Pick<FicheAgent, "etat" | "interruption"> | undefined;
  /** Sans cadre. */
  nu?: boolean;
}) {
  const etat = agent?.etat ?? "eteint";
  return (
    <span
      aria-hidden="true"
      data-avatar=""
      className={`block flex-none overflow-hidden ${nu ? "" : CADRE(etat, !!agent && attendReprise(agent))} ${etat === "eteint" ? "opacity-50" : ""}`}
      style={{ width: taille, height: taille }}
      // Dessiné ici, à partir du seul nom, que agentAvatar.ts échappe.
      dangerouslySetInnerHTML={{ __html: iconeAgent(nom) }}
    />
  );
}
