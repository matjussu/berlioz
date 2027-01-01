import { attendReprise, libelleEtat } from "./agents";
import type { EtatAgent, FicheAgent } from "./types";

const FORME: Record<EtatAgent, { variante: string; puce: "plein" | "creux" | null }> = {
  demarre: { variante: "", puce: "plein" },
  travaille: { variante: "rk-chip-etat--plein", puce: "plein" },
  "t-attend": { variante: "rk-chip-etat--alerte", puce: "plein" },
  libre: { variante: "", puce: "creux" },
  eteint: { variante: "rk-chip-etat--dodo", puce: null },
  interrompu: { variante: "", puce: null },
};

export function PuceEtat({ agent, enCloture, sEteint }: {
  agent: Pick<FicheAgent, "etat" | "interruption">;
  /** L'agent écrit le compte rendu de sa mission. */
  enCloture?: boolean;
  /** Il vient de s'éteindre, sa ligne se vide. */
  sEteint?: boolean;
}) {
  const pause = attendReprise(agent);
  const { variante, puce } = sEteint ? FORME.demarre : pause ? { variante: "", puce: null } : FORME[agent.etat];
  return (
    <span data-etat={sEteint ? "eteint" : agent.etat} data-pause={pause ? "" : undefined} className={`rk-chip-etat v2-puce ${variante}`}>
      {puce && <span aria-hidden className={puce === "plein" ? "rk-chip-sq" : "rk-chip-sqh"} />}
      <span>{sEteint ? "Turning off" : libelleEtat(agent, enCloture)}</span>
    </span>
  );
}
