import { attendSaLimite, libelleEtat } from "./agents";
import type { EtatAgent, FicheAgent } from "./types";

const FORME: Record<EtatAgent, { variante: string; puce: "plein" | "creux" | null }> = {
  demarre: { variante: "", puce: "plein" },
  travaille: { variante: "rk-chip-etat--plein", puce: "plein" },
  "t-attend": { variante: "rk-chip-etat--alerte", puce: "plein" },
  libre: { variante: "", puce: "creux" },
  eteint: { variante: "rk-chip-etat--dodo", puce: null },
  interrompu: { variante: "rk-chip-etat--alerte", puce: null },
};

export function PuceEtat({ agent }: { agent: Pick<FicheAgent, "etat" | "interruption"> }) {
  const pause = attendSaLimite(agent);
  const { variante, puce } = pause ? { variante: "", puce: null } : FORME[agent.etat];
  return (
    <span data-etat={agent.etat} data-pause={pause ? "" : undefined} className={`rk-chip-etat v2-puce ${variante}`}>
      {puce && <span aria-hidden className={puce === "plein" ? "rk-chip-sq" : "rk-chip-sqh"} />}
      <span>{libelleEtat(agent)}</span>
    </span>
  );
}
