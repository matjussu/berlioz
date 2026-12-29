// Les messages d'un agent : ce qu'il envoie, ce qu'il reçoit, ce que Berlioz a refusé,
// et ce qui n'est pas arrivé.

import { useLayoutEffect, useRef } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { nomParmi } from "./agents";
import { entre, moment, nomCourrier } from "./mission";
import type { FicheAgent, LigneCourrier } from "./types";

export function ListeCourrier({ lignes, agents }: { lignes: LigneCourrier[]; agents: FicheAgent[] }) {
  const { t } = useHeureMinute();
  return (
    <ul className="v2-datees">
      {lignes.map((l, i) => (
        <li key={i} data-courrier data-refuse={l.refuse ? "" : undefined} data-pas-parti={!l.refuse && !l.remis ? "" : undefined}>
          <span className="v2-quand">{moment(l.heure, t)}</span>
          <span className="min-w-0">
            <span className="v2-courrier-tete">
              {nomCourrier(l.de, agents)} <span aria-hidden>→</span><span className="sr-only">to</span> {nomCourrier(l.vers, agents)}
              {l.refuse ? (
                <span className="v2-refuse">Refused by Berlioz</span>
              ) : (
                !l.remis && <span className="v2-pas-parti">Not delivered</span>
              )}
            </span>
            <span className="v2-courrier-texte">{l.debut}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Courrier({ agent, agents, lignes: toutes, avec, onTous }: {
  agent: string;
  agents: FicheAgent[];
  lignes: LigneCourrier[] | null;
  /** Ne montrer que l'échange avec cet agent. */
  avec: string | null;
  onTous: () => void;
}) {
  const lignes = avec && toutes ? toutes.filter((l) => entre(l, agent, avec)) : toutes;
  const ref = useRef<HTMLDivElement>(null);
  const n = lignes?.length ?? 0;
  // Le dernier message est en bas, comme dans une conversation : on s'y tient, sauf
  // si l'utilisateur est remonté lire.
  const colle = useRef(true);
  useLayoutEffect(() => {
    if (ref.current && colle.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [n]);
  const filtre = avec && (
    <p className="v2-filtre">
      <span>Between {nomParmi(agents, agent)} and {nomParmi(agents, avec)}</span>
      <button type="button" onClick={onTous} className="v2-lien">
        all messages
      </button>
    </p>
  );
  if (!lignes || n === 0) {
    return (
      <>
        {filtre}
        <div className="v2-bientot">
          {lignes ? "No messages yet." : "Messages aren't available."}
        </div>
      </>
    );
  }
  return (
    <>
    {filtre}
    <div
      ref={ref}
      role="region"
      aria-label="Messages"
      tabIndex={0}
      className="v2-panneau v2-courrier"
      onScroll={(e) => {
        const d = e.currentTarget;
        colle.current = d.scrollHeight - d.scrollTop - d.clientHeight < 24;
      }}
    >
      <ListeCourrier lignes={lignes} agents={agents} />
    </div>
    </>
  );
}
