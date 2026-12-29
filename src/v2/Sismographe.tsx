// Le sismographe d'un agent allumé : celui de Flotte.tsx, mêmes classes et même
// placement (lib/flotte.mjs). L'écriture monte, la lecture descend, un commit est
// une barre orange, sur dix minutes.

import { FENETRE_MIN, traitsSismo } from "@/lib/flotte.mjs";
import type { EtatAgent, Geste } from "./types";

const TRACEUR: Partial<Record<EtatAgent, "onde" | "pouls">> = { travaille: "onde", "t-attend": "pouls" };

export function Sismographe({ activite, etat, fin }: { activite: Geste[] | null | undefined; etat: EtatAgent; fin: number }) {
  const traits = traitsSismo(
    activite ? { mesure: true, entrees: activite.map((g) => ({ at: g.heure, sens: g.sens })) } : null,
    fin,
  );
  const traceur = TRACEUR[etat];
  const recit = !traits
    ? "activité non mesurée"
    : `${traits.length} geste${traits.length > 1 ? "s" : ""} sur les ${FENETRE_MIN} dernières minutes`;
  return (
    <span className={`rk-sismo v2-sismo${traceur ? ` rk-sismo--${traceur}` : ""}`} role="img" aria-label={recit} title={recit}>
      {!traits ? (
        <span aria-hidden className="rk-nm-creux rk-sismo-nm" />
      ) : (
        <>
          <span aria-hidden className="rk-sismo-axe" />
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i} aria-hidden className="rk-sismo-tic" style={{ left: `${i * 10}%` }} />
          ))}
          {traits.map((x, i) => (
            <span
              key={i}
              aria-hidden
              data-sens={x.sens}
              className={`rk-sismo-trait rk-sismo-trait--${x.sens}`}
              style={{ left: `${x.x}%` }}
            />
          ))}
        </>
      )}
      {traceur === "onde" && (
        <span aria-hidden className="rk-sismo-onde">
          <i /><i /><i /><i /><i />
        </span>
      )}
      {traceur === "pouls" && <span aria-hidden className="rk-sismo-pouls" />}
    </span>
  );
}
