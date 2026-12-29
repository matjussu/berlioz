// Le planning : une ligne par agent de travail, ses tâches rangées par état. Il
// recopie les fiches de mission : rien ne s'y déplace à la main.

import { AgentAvatar } from "@/components/roster/AgentAvatar";
import { useHeureMinute } from "@/components/roster/Horloge";
import { neSeRelitPlus, type Missions } from "./mission";
import { Nom } from "./Nom";
import { enLecture, lignesPlanning } from "./planning-lignes";
import { PuceEtat, cadreAvatar } from "./PuceEtat";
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
          {taches.length - MONTREES} de plus
        </button>
      )}
    </div>
  );
}

export function Planning({ agents, missions, onOuvrir, onMission }: {
  agents: FicheAgent[];
  missions: Missions;
  onOuvrir: (nom: string) => void;
  onMission: (nom: string) => void;
}) {
  const { t } = useHeureMinute();
  const lignes = lignesPlanning(agents, missions);
  return (
    <main data-surface="planning" className="v2-planning">
      <h1 className="sr-only">Planning</h1>
      {lignes.length === 0 ? (
        <p className="v2-vide">{enLecture(agents, missions) ? "Lecture en cours…" : "Aucune mission ouverte. Ouvre un agent depuis l'accueil et donne-lui un travail : ses tâches se rangeront ici."}</p>
      ) : (
        <div role="table" aria-label="Planning" className="v2-planning-table">
          <div role="row" className="v2-planning-tete">
            <span role="columnheader" aria-label="Agent" />
            <span role="columnheader">À faire</span>
            <span role="columnheader">En cours</span>
            <span role="columnheader">T'attend</span>
            <span role="columnheader">Fait</span>
          </div>
          {lignes.map(({ agent, illisible, perimee, aFaire, enCours, attend, faites }) => (
            <div key={agent.nom} role="row" data-planning={agent.nom} className="v2-planning-ligne">
              <div role="rowheader">
                <button type="button" onClick={() => onOuvrir(agent.nom)} className="v2-planning-agent">
                  <AgentAvatar slug={agent.nom} taille={32} etat={cadreAvatar(agent.etat)} />
                  <span className="min-w-0">
                    <span className="v2-planning-nom"><Nom>{agent.nom}</Nom></span>
                    {(agent.etat === "interrompu" || agent.etat === "eteint") && <PuceEtat etat={agent.etat} />}
                    {perimee && <span className="v2-refus block">{neSeRelitPlus(perimee, t)}</span>}
                  </span>
                </button>
              </div>
              {illisible ? (
                <div role="cell" data-colonne="a-faire" data-titre="À faire">
                  <span className="v2-refus">Fiche illisible</span>
                </div>
              ) : aFaire.length + enCours.length + attend.length + faites === 0 ? (
                <div role="cell" data-colonne="a-faire" data-titre="À faire">
                  <span className="v2-rien">Pas encore de tâche</span>
                </div>
              ) : (
                <Colonne titre="À faire" cle="a-faire" taches={aFaire} onOuvrir={() => onMission(agent.nom)} />
              )}
              <Colonne titre="En cours" cle="en-cours" taches={enCours} onOuvrir={() => onMission(agent.nom)} />
              <Colonne titre="T'attend" cle="t-attend" taches={attend} onOuvrir={() => onMission(agent.nom)} />
              <div role="cell" data-colonne="fait" data-titre="Fait" data-vide={faites ? undefined : ""}>
                {faites > 0 && <span className="v2-rien">{faites > 1 ? `${faites} faites` : "1 faite"}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
