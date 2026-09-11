// Bandeau d'etat bas. REGLE : afficher, ne pas decider. Chaque metrique vient
// d'une mesure (observabilite du moteur) ou se rend comme NON MESUREE. Aucune
// valeur n'est inventee, aucune n'influe sur le comportement d'un agent.
//
// FORME 1n SEGMENTEE (refonte V7, lot 2c ; maquette berlioz-panneaux.js
// `sbarHTML`, canva 1n). Une cellule par donnee, l'intitule au-dessus de sa
// valeur, des filets entre elles, et la barre tient sur UNE ligne a 480 px : celle
// de juillet en demandait ~700 et passait sur deux ou trois lignes (interim du
// 2a). Six cellules, dans l'ordre de la maquette : contexte (la seule cliquable,
// elle ouvre le detail 1q + 1r), modele, plan, sous-agents, canal, tour.
//
// L'OUTIL COURANT N'Y EST PLUS, et ce n'est pas une perte : le fil le dit (ligne
// "AGENT · outil" et trace d'outils, lot 2b), et la barre 1n retenue par la
// maquette n'a pas de cellule OUTIL. La demande en attente, elle, a la carte
// d'autorisation et la ligne "attend votre accord" du fil.
//
// Ce que dit chaque cellule, et son ETAT (mesure, non mesure, conserve, sans
// objet), vient du selecteur pur barre-etat.mjs : c'est l'etat qui choisit le
// rendu, jamais la valeur. Le non mesure est le creux du systeme, jamais 0 ni
// vide.

import { useEffect, useRef, useState } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { formatTokens } from "@/lib/format";
import { STATUS } from "@/lib/status-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { cellulesBarre, chronometre, type Cellule } from "@/lib/barre-etat.mjs";
import { debutTourValide } from "@/lib/fil-enrichi.mjs";
import { useMaintenant } from "@/hooks/useMaintenant";
import { ContexteDetail } from "./ContexteDetail";
import { NonMesure } from "./NonMesure";

/** Levier regle 9 (lot 2c) : le non mesure se rend 0, comme une mesure. */
const SABOTE_ZERO = uiSabotaged("barre-non-mesure-comme-zero");

function Valeur({ c, enPause }: { c: Cellule; enPause: boolean }) {
  if (c.etat === "non-mesure") return <NonMesure quoi={c.libelle} />;
  if (c.etat === "sans-objet") return <span className="rk-cellule-attenue">{String(c.valeur)}</span>;
  if (c.etat === "conserve") {
    // Agent arrete : la derniere valeur connue, dite comme telle - le flux a
    // disparu, on ne re-mesure plus.
    return <span className="rk-cellule-attenue">conservé · {formatTokens(Number(c.valeur))}</span>;
  }
  switch (c.cle) {
    case "contexte":
      return (
        <>
          <span aria-hidden="true" className="rk-jauge-ctx">
            <i style={{ transform: `scaleX(${c.ratio ?? 0})` }} />
          </span>
          <span className="tabular-nums">{c.valeur} %</span>
          {/* Le tour est reellement suspendu sur le gate d'approbation. */}
          {enPause && <span className="rk-cellule-attenue">pause</span>}
        </>
      );
    case "modele":
      // L'identifiant MESURE, en entier dans le texte (le vecteur des faux verts
      // le cherche) et tronque a l'oeil : le raccourcir en "OPUS 4.1" comme la
      // maquette serait une regle de nommage de plus a tenir juste.
      return (
        <span className="rk-tronque" title={String(c.valeur)}>
          {c.valeur}
        </span>
      );
    case "plan":
      // Le libelle de l'etape est ECRIT PAR L'AGENT : on ne le reformule pas, il
      // tient dans l'infobulle. Un sous-agent tient son propre plan : "+".
      return (
        <span className="tabular-nums" title={c.enCours ?? undefined}>
          {c.valeur}
          {c.sousAgentMasque ? " +" : ""}
        </span>
      );
    case "canal":
      return (
        <span className={c.coupe ? "rk-cellule-alerte rk-tronque" : "rk-tronque"} title={String(c.valeur)}>
          {c.valeur}
          {c.coupe ? " · coupé" : ""}
        </span>
      );
    case "tour":
      return <span className="rk-cellule-direct tabular-nums">{c.direct ? chronometre(Number(c.valeur)) : String(c.valeur)}</span>;
    default:
      return <span className="tabular-nums">{String(c.valeur)}</span>;
  }
}

export function StatusBar({
  agent,
  observed,
  channel,
  pending = null,
  messages = [],
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  pending?: ApprovalEntry | null;
  /** Le fil, pour dater le tour en cours (debutTourValide, garde anti faux-vert). */
  messages?: ChatMessage[];
}) {
  const stopped = agent.status === STATUS.STOPPED;
  const maintenant = useMaintenant(1000);
  const cellules = cellulesBarre(
    {
      arrete: stopped,
      // Le tour est EN COURS selon le statut du moteur (celui de la puce d'en-tete
      // et de la flotte), pas selon `observed.busy` : ce dernier reste vrai apres
      // une salve d'outils sans `result` (vecteur de la barre, 11/09), et la barre
      // disait "tour non mesure" a cote d'une puce "au repos".
      enCours: agent.status === STATUS.WORKING,
      observed: observed ?? null,
      canal: channel ?? null,
      tourDebut: debutTourValide(messages),
      maintenant,
    },
    // MODELE REELLEMENT MONTE, pas l'echo de la requete : la barre est la seule
    // surface qui tienne cette distinction (retrait de Conformite, 10/09). Le
    // levier "barre-modele-echo" (31/07) fait retomber sur l'echo.
    { sabote: SABOTE_ZERO, modeleEcho: uiSabotaged("barre-modele-echo") },
  );

  // LE DETAIL AU CLIC (Lot 4, forme 1q + 1r au lot 2c). Il s'ouvre DANS la fiche,
  // au-dessus de la barre (maquette `.ap-detail`) ; il se ferme au meme geste, a
  // Echap (qui ne ferme pas la fiche : capture et annulation, comme la palette),
  // au clic ailleurs, et des que le contexte cesse d'etre mesurable (agent
  // arrete) : un detail ouvert sur une jauge disparue n'aurait plus d'ancre.
  const cliquable = cellules[0]?.etat === "mesure";
  const [ouvert, setOuvert] = useState(false);
  const refBloc = useRef<HTMLDivElement>(null);
  const refBouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    if (!cliquable) {
      setOuvert(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOuvert(false);
    };
    const onDown = (e: PointerEvent) => {
      const cible = e.target as Node;
      if (refBloc.current?.contains(cible) || refBouton.current?.contains(cible)) return;
      setOuvert(false);
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [ouvert, cliquable]);

  return (
    <>
      {ouvert && <ContexteDetail refBloc={refBloc} context={observed?.context} usage={observed?.usage} />}
      <div data-barre-etat className="rk-barre">
        {cellules.map((c) => {
          const classes = `rk-cellule rk-cellule--${c.cle}`;
          const contenu = (
            <>
              <span className="rk-cellule-k">{c.libelle}</span>
              <span className="rk-cellule-v">
                <Valeur c={c} enPause={!!pending} />
              </span>
            </>
          );
          if (c.cle === "contexte" && c.etat === "mesure") {
            return (
              <button
                key={c.cle}
                ref={refBouton}
                type="button"
                data-cellule={c.cle}
                data-etat={c.etat}
                data-action="contexte-detail"
                aria-expanded={ouvert}
                aria-label={`Détail du contexte, ${c.valeur} %`}
                title="Répartition du contexte"
                onClick={() => setOuvert((v) => !v)}
                className={`${classes} rk-cellule--bouton`}
              >
                {contenu}
              </button>
            );
          }
          return (
            <div key={c.cle} data-cellule={c.cle} data-etat={c.etat} className={classes}>
              {contenu}
            </div>
          );
        })}
      </div>
    </>
  );
}
