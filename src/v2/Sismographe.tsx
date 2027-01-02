// Le sismographe d'un agent allumé : celui de Flotte.tsx, mêmes classes et même
// placement (lib/flotte.mjs). L'écriture monte, la lecture descend, un commit est
// une barre orange, sur dix minutes.

import { FENETRE_MIN, traitsSismo } from "@/lib/flotte.mjs";
import type { Courant } from "./courant";
import type { EtatAgent, Geste } from "./types";

const TRACEUR: Partial<Record<EtatAgent, "onde" | "pouls">> = { travaille: "onde", "t-attend": "pouls" };

const Graduations = () => Array.from({ length: 11 }, (_, i) => <span key={i} aria-hidden className="rk-sismo-tic" style={{ left: `${i * 10}%` }} />);

export function Sismographe({ activite, etat, fin, courant }: {
  activite: Geste[] | null | undefined;
  etat: EtatAgent;
  fin: number;
  /** Ce que fait la ligne d'un agent éteint, ou qui change d'état (courant.ts). */
  courant?: Courant;
}) {
  const lus = traitsSismo(
    activite ? { mesure: true, entrees: activite.map((g) => ({ at: g.heure, sens: g.sens })) } : null,
    fin,
  );
  const gestes = (lus ?? []).map((x, i) => (
    <span key={i} aria-hidden data-sens={x.sens} className={`rk-sismo-trait rk-sismo-trait--${x.sens}`} style={{ left: `${x.x}%` }} />
  ));
  // L'état se lit déjà à côté.
  if (courant === "eteint" || courant === "demarre")
    return (
      <span aria-hidden className="rk-sismo v2-sismo">
        <span className="rk-sismo-axe" />
        {courant === "demarre" && <Graduations />}
        {courant === "demarre" && <span className="v2-segment" />}
      </span>
    );
  const traceur = courant === "extinction" ? undefined : TRACEUR[etat];
  const recit = !lus
    ? "activity not known"
    : `${lus.length} action${lus.length === 1 ? "" : "s"} in the last ${FENETRE_MIN} minutes`;
  return (
    <span className={`rk-sismo v2-sismo${traceur ? ` rk-sismo--${traceur}` : ""}`} role="img" aria-label={recit} title={recit}>
      {courant ? (
        <>
          <span aria-hidden className="rk-sismo-axe" />
          <Graduations />
          <span aria-hidden className="v2-plein">
            <span className="rk-sismo-axe" />
            {gestes}
          </span>
          {courant === "arrive" && !traceur && (
            <span aria-hidden className="v2-essai">
              <i /><i /><i /><i /><i />
            </span>
          )}
        </>
      ) : !lus ? (
        <span aria-hidden className="rk-nm-creux rk-sismo-nm" />
      ) : (
        <>
          <span aria-hidden className="rk-sismo-axe" />
          <Graduations />
          {gestes}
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
