// Le planning : une ligne par agent de travail, ses tâches rangées par état. Il
// recopie les fiches de mission : rien ne s'y déplace à la main.

import { useHeureMinute } from "@/components/roster/Horloge";
import { nomDe } from "./agents";
import { neSeRelitPlus, type Missions } from "./mission";
import { Nom } from "./Nom";
import { enLecture, lignesPlanning } from "./planning-lignes";
import { Avatar } from "./Avatar";
import { PuceEtat } from "./PuceEtat";
import { EnLigne } from "./Texte";
import type { FicheAgent } from "./types";

const MONTREES = 6;

function Colonne({ titre, cle, taches, onOuvrir }: { titre: string; cle: string; taches: string[]; onOuvrir: () => void }) {
  return (
    <div role="cell" data-colonne={cle} data-titre={titre} data-vide={taches.length ? undefined : ""}>
      {taches.slice(0, MONTREES).map((t, i) => (
        <button key={i} type="button" onClick={onOuvrir} className="v2-carte-tache rk-ombre-dure">
          <EnLigne>{t}</EnLigne>
        </button>
      ))}
      {taches.length > MONTREES && (
        <button type="button" onClick={onOuvrir} className="v2-lien">
          {taches.length - MONTREES} more
        </button>
      )}
    </div>
  );
}

export function Planning({ agents, lue, missions, onOuvrir, onMission }: {
  agents: FicheAgent[];
  /** L'agent dont la fiche est ouverte. */
  lue: string | null;
  missions: Missions;
  onOuvrir: (nom: string) => void;
  onMission: (nom: string) => void;
}) {
  const { t } = useHeureMinute();
  const lignes = lignesPlanning(agents, missions);
  return (
    <main data-surface="planning" className="v2-planning">
      <h1 className="sr-only">Schedule</h1>
      {lignes.length === 0 ? (
        <p className="v2-vide">{enLecture(agents, missions) ? "Reading…" : "No open mission. Launch an agent from the home page and give it some work: its tasks will show up here."}</p>
      ) : (
        <div role="table" aria-label="Schedule" className="v2-planning-table">
          <div role="row" className="v2-planning-tete">
            <span role="columnheader" aria-label="Agent" />
            <span role="columnheader">To do</span>
            <span role="columnheader">In progress</span>
            <span role="columnheader">Waiting for you</span>
            <span role="columnheader">Done</span>
          </div>
          {lignes.map(({ agent, illisible, perimee, aFaire, enCours, attend, faites }) => (
            <div key={agent.nom} role="row" data-planning={agent.nom} className="v2-planning-ligne">
              <div role="rowheader" data-lue={agent.nom === lue ? "" : undefined}>
                <button type="button" aria-current={agent.nom === lue || undefined} onClick={() => onOuvrir(agent.nom)} className="v2-planning-agent">
                  <Avatar nom={agent.nom} taille={32} agent={agent} />
                  <span className="min-w-0">
                    <span className="v2-planning-nom"><Nom>{nomDe(agent)}</Nom></span>
                    {(agent.etat === "interrompu" || agent.etat === "eteint") && <PuceEtat agent={agent} />}
                    {perimee && <span className="v2-refus block">{neSeRelitPlus(perimee, t)}</span>}
                  </span>
                </button>
              </div>
              {illisible ? (
                <div role="cell" data-colonne="a-faire" data-titre="To do">
                  <span className="v2-refus">Unreadable file</span>
                </div>
              ) : aFaire.length + enCours.length + attend.length + faites === 0 ? (
                <div role="cell" data-colonne="a-faire" data-titre="To do">
                  <span className="v2-rien">No tasks yet</span>
                </div>
              ) : (
                <Colonne titre="To do" cle="a-faire" taches={aFaire} onOuvrir={() => onMission(agent.nom)} />
              )}
              <Colonne titre="In progress" cle="en-cours" taches={enCours} onOuvrir={() => onMission(agent.nom)} />
              <Colonne titre="Waiting for you" cle="t-attend" taches={attend} onOuvrir={() => onMission(agent.nom)} />
              <div role="cell" data-colonne="fait" data-titre="Done" data-vide={faites ? undefined : ""}>
                {faites > 0 && <span className="v2-rien">{`${faites} done`}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
