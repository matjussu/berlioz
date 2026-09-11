// Activité en cours de l'agent, en bas du fil (Lot 6). Quand l'agent travaille :
// "réfléchit" (busy sans outil) ou l'outil courant, la durée du tour EN DIRECT,
// et les commandes bash le temps qu'elles tournent. Rien quand il n'y a rien à
// montrer (pas busy et aucune commande) - on n'affiche pas un témoin vide.
//
// Ce composant ne mesure rien : la logique dérivable est dans le sélecteur pur
// activiteEnCours (fil-enrichi.mjs, testé et falsifiable) ; la mise à l'heure des
// durées passe par useMaintenant (horloge épinglable, déterministe en test).
//
// FORME 1a (refonte V7, lot 2b, maquette `.ap-think` et `.bash`) : une ligne
// "AGENT · RÉFLÉCHIT" avec un trait qui passe et la durée du tour, et chaque
// commande en bloc d'encre avec sa durée en orange. Une commande dont le texte
// n'est pas connu le dit (non mesuré) au lieu d'afficher un "$" nu.

import { activiteEnCours } from "@/lib/fil-enrichi.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatDuree } from "@/lib/format";
import { useMaintenant } from "@/hooks/useMaintenant";
import type { ObservedState } from "@/lib/agentHost";
import { NonMesure } from "./NonMesure";

export function ActiviteEnCours({
  observed,
  tourDebut,
  agentName,
}: {
  observed: ObservedState | undefined;
  /** Début ISO du tour courant, ou null (garde anti faux-vert : pas de durée
   *  périmée). Calculé par debutTourValide côté fil. */
  tourDebut: string | null;
  /** Nom de l'agent, en tête de la ligne d'activité (maquette "CLAUDETTE · RÉFLÉCHIT"). */
  agentName?: string;
}) {
  const now = useMaintenant(1000);
  const act = activiteEnCours(observed, { sabote: uiSabotaged("reflechit-ment") });

  // Rien à montrer : ni travail, ni commande en cours. On ne rend rien plutôt
  // qu'un bloc vide (NonMesure par l'absence).
  if (!act.busy && act.shells.length === 0) return null;

  const dureeDepuis = (iso: string | null | undefined) =>
    iso ? formatDuree(Math.max(0, now - Date.parse(iso))) : null;
  const dureeTour = dureeDepuis(tourDebut);
  const qui = agentName ? `${agentName} · ` : "";

  return (
    <div data-surface="activite-en-cours" className="flex flex-col gap-2">
      {act.busy && (
        <div className="rk-reflechit" data-etat={act.reflechit ? "reflechit" : "outil"}>
          {/* Le carré hachuré qui bat : "ça vit". Il n'attend rien de moi. */}
          <span aria-hidden="true" className="rk-carre-cours" />
          <span>{act.reflechit ? `${qui}réfléchit` : `${qui}${act.outil?.name ?? "en cours"}`}</span>
          <span aria-hidden="true" className="rk-reflechit-trait" />
          {dureeTour ? (
            <span className="tabular-nums">{dureeTour}</span>
          ) : (
            // Garde anti faux-vert : un tour qu'on ne sait pas dater n'a pas de durée.
            <NonMesure quoi="Durée du tour" />
          )}
        </div>
      )}
      {act.shells.map((s) => {
        const d = dureeDepuis(s.started_at);
        return (
          <div key={s.id} data-shell className="rk-bash">
            <span aria-hidden="true" className="flex-none">$</span>
            {s.command ? (
              <span className="min-w-0 truncate">{s.command}</span>
            ) : (
              <NonMesure quoi="Texte de la commande" />
            )}
            {d && <span className="rk-bash-duree tabular-nums">{d}</span>}
          </div>
        );
      })}
    </div>
  );
}
