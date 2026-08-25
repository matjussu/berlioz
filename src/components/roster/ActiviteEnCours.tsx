// Activité en cours de l'agent, en bas du fil (Lot 6). Quand l'agent travaille :
// "réfléchit" (busy sans outil) ou l'outil courant, la durée du tour EN DIRECT,
// et les commandes bash le temps qu'elles tournent. Rien quand il n'y a rien à
// montrer (pas busy et aucune commande) - on n'affiche pas un témoin vide.
//
// Ce composant ne mesure rien : la logique dérivable est dans le sélecteur pur
// activiteEnCours (fil-enrichi.mjs, testé et falsifiable) ; la mise à l'heure des
// durées passe par useMaintenant (horloge épinglable, déterministe en test).

import { activiteEnCours } from "@/lib/fil-enrichi.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatDuree } from "@/lib/format";
import { useMaintenant } from "@/hooks/useMaintenant";
import type { ObservedState } from "@/lib/agentHost";

export function ActiviteEnCours({
  observed,
  tourDebut,
}: {
  observed: ObservedState | undefined;
  /** Début ISO du tour courant, ou null (garde anti faux-vert : pas de durée
   *  périmée). Calculé par debutTourValide côté fil. */
  tourDebut: string | null;
}) {
  const now = useMaintenant(1000);
  const act = activiteEnCours(observed, { sabote: uiSabotaged("reflechit-ment") });

  // Rien à montrer : ni travail, ni commande en cours. On ne rend rien plutôt
  // qu'un bloc vide (NonMesure par l'absence).
  if (!act.busy && act.shells.length === 0) return null;

  const dureeDepuis = (iso: string | null | undefined) =>
    iso ? formatDuree(Math.max(0, now - Date.parse(iso))) : null;
  const dureeTour = dureeDepuis(tourDebut);

  return (
    <div
      data-surface="activite-en-cours"
      className="flex flex-col gap-2 border-l border-rk-line pl-4 text-[12px] text-rk-dim"
    >
      {act.busy && (
        <div className="flex items-baseline gap-2.5" data-etat={act.reflechit ? "reflechit" : "outil"}>
          {/* Carré qui bat : idiome monospace de "ça vit", comme le curseur de
              flux du fil. En encre, pas en vermillon : ça n'attend rien de moi. */}
          <span className="rk-blink inline-block size-[7px] flex-none translate-y-[1px] bg-rk-dim" />
          <span className="text-rk-text">{act.reflechit ? "réfléchit" : (act.outil?.name ?? "en cours")}</span>
          {dureeTour && <span className="rk-libelle-fin tabular-nums">{dureeTour}</span>}
        </div>
      )}
      {act.shells.map((s) => {
        const d = dureeDepuis(s.started_at);
        return (
          <div key={s.id} data-shell className="flex items-baseline gap-2.5">
            <span className="flex-none text-rk-mid">$</span>
            <span className="min-w-0 truncate text-rk-text">{s.command}</span>
            {d && <span className="rk-libelle-fin flex-none tabular-nums">{d}</span>}
          </div>
        );
      })}
    </div>
  );
}
