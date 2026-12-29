import { LIBELLE_ETAT } from "./agents";
import type { EtatAgent } from "./types";

const FORME: Record<EtatAgent, { variante: string; puce: "plein" | "creux" | null }> = {
  demarre: { variante: "", puce: "plein" },
  travaille: { variante: "rk-chip-etat--plein", puce: "plein" },
  "t-attend": { variante: "rk-chip-etat--alerte", puce: "plein" },
  libre: { variante: "", puce: "creux" },
  eteint: { variante: "rk-chip-etat--dodo", puce: null },
  interrompu: { variante: "rk-chip-etat--alerte", puce: null },
};

export function PuceEtat({ etat }: { etat: EtatAgent }) {
  const { variante, puce } = FORME[etat];
  return (
    <span data-etat={etat} className={`rk-chip-etat v2-puce ${variante}`}>
      {puce && <span aria-hidden className={puce === "plein" ? "rk-chip-sq" : "rk-chip-sqh"} />}
      <span>{LIBELLE_ETAT[etat]}</span>
    </span>
  );
}

/** Le cadre de l'avatar dit la même chose que la puce. */
export const cadreAvatar = (etat: EtatAgent) =>
  etat === "t-attend" || etat === "interrompu"
    ? ("attente" as const)
    : etat === "eteint"
      ? ("pause" as const)
      : ("actif" as const);
