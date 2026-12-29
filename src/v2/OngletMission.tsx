// La fiche de mission, d'après la planche validée : l'agent écrit le sens, Berlioz
// écrit les faits, et chaque bloc dit lequel des deux.

import { useState, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { LIBELLE_ETAT, nomCourt, nomDe } from "./agents";
import { court } from "./chemin";
import { surEchap, useRetour } from "./clavier";
import { ListeCourrier } from "./Courrier";
import { LIBELLE_TACHE, TITRES_COMPTE_RENDU, direCoupure, libelleTitre, ligneJournal, moment, neSeRelitPlus, type MissionLue } from "./mission";
import { EnLigne, Lignes } from "./Texte";
import type { FicheAgent, LigneCourrier, Mission } from "./types";

function Bloc({ titre, auteur, children }: { titre: string; auteur: "agent" | "berlioz"; children: ReactNode }) {
  return (
    <section className="v2-bloc" aria-label={titre}>
      <header>
        <h3>{titre}</h3>
        <span className="v2-auteur" data-auteur={auteur}>
          {auteur === "agent" ? "written by the agent" : "written by Berlioz"}
        </span>
      </header>
      {children}
    </section>
  );
}

const Rien = ({ children }: { children: ReactNode }) => <p className="v2-rien">{children}</p>;

const ETAT_EQUIPIER: Record<string, string> = { allume: "on", rendu: "done", interrompu: "interrupted" };

function Terminer({ agent, mission, enCloture, onTerminer }: {
  agent: FicheAgent;
  mission: Mission;
  enCloture: boolean;
  onTerminer: () => void;
}) {
  const [demande, setDemande] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(demande);
  const { t } = useHeureMinute();
  const faits = mission.faits;
  if (faits?.etat === "close") {
    return <p className="v2-terminer">Mission finished{faits.close ? `, ${moment(faits.close, t)}` : ""}.</p>;
  }
  if (enCloture || faits?.etat === "en-cloture") {
    return (
      <p role="status" className="v2-terminer">
        {nomDe(agent)} is writing its report. Berlioz will turn it off after that.
      </p>
    );
  }
  if (!demande) {
    return (
      <div className="v2-terminer">
        <button ref={bouton} type="button" data-action="terminer" onClick={() => setDemande(true)} className="rk-btn-2">
          Finish the mission
        </button>
      </div>
    );
  }
  return (
    <div className="v2-terminer" role="group" aria-label="Finish the mission" onKeyDown={surEchap(() => setDemande(false))}>
      <p id="terminer-dit">
        The agent writes its report, then turns off with its teammates.
      </p>
      <button
        type="button"
        data-action="confirmer-fin"
        onClick={() => {
          onTerminer();
          setDemande(false);
        }}
        className="rk-btn-2 v2-btn-plein"
      >
        Finish
      </button>
      <button type="button" autoFocus aria-describedby="terminer-dit" onClick={() => setDemande(false)} className="rk-btn-2">
        Cancel
      </button>
    </div>
  );
}

export function OngletMission({ agent, mission, courrier, enCloture, onTerminer, onCourrier, onOuvrir, ouvrables }: {
  agent: FicheAgent;
  /** null : elle ne se lit pas. undefined : pas encore lue, ou l'agent n'en a pas. */
  mission: MissionLue | null | undefined;
  courrier: LigneCourrier[] | null;
  enCloture: boolean;
  onTerminer: () => void;
  onCourrier: () => void;
  onOuvrir: (nom: string) => void;
  /** Les équipiers dont la fiche peut encore s'ouvrir. */
  ouvrables: FicheAgent[];
}) {
  const { t } = useHeureMinute();
  if (!mission) {
    return (
      <div className="v2-bientot">
        {mission === null ? (
          <p role="alert" className="v2-refus text-center">The mission file can't be read.</p>
        ) : agent.mission ? "Reading…" : "This agent has no mission file."}
      </div>
    );
  }
  const { faits, sections } = mission;
  const rendus = TITRES_COMPTE_RENDU.filter((titre) => sections.compte_rendu[titre]);
  const equipiers = faits?.equipiers ?? [];
  const coupures = faits?.coupures ?? [];
  return (
    <>
      <div role="region" aria-label="Mission file" tabIndex={0} className="v2-panneau">
        {mission.perimee && <p role="alert" className="v2-capot-attente v2-refus">{neSeRelitPlus(mission.lu, t)}</p>}
        {agent.etat === "t-attend" && agent.question && (
          <p className="v2-question">
            <strong>Waiting for you</strong>
            <span>
              <EnLigne>{agent.question}</EnLigne>
            </span>
          </p>
        )}
        <Bloc titre="Goal" auteur="agent">
          {sections.objectif ? (
            <p>
              <EnLigne>{sections.objectif}</EnLigne>
            </p>
          ) : (
            <Rien>The agent will write it from your first message.</Rien>
          )}
        </Bloc>
        {faits && (
          <Bloc titre="Facts" auteur="berlioz">
            <dl className="v2-reperes">
              <div data-redit="">
                <dt>Project</dt>
                <dd>{faits.projet ?? "No project"}</dd>
              </div>
              <div>
                <dt>Opened</dt>
                <dd>
                  {moment(faits.ouverte, t)}
                  {faits.ouverte_par === "utilisateur" ? ", by you" : `, by ${faits.ouverte_par}`}
                </dd>
              </div>
              <div>
                <dt>Folder</dt>
                <dd title={faits.dossier}>{court(faits.dossier)}</dd>
              </div>
              <div data-redit="">
                <dt>State</dt>
                <dd>{faits.etat === "close" ? "finished" : LIBELLE_ETAT[agent.etat].toLowerCase()}</dd>
              </div>
            </dl>
          </Bloc>
        )}
        <Bloc titre="Tasks" auteur="agent">
          {sections.taches.length === 0 ? (
            <Rien>No tasks written.</Rien>
          ) : (
            <ul className="v2-taches">
              {sections.taches.map((tache, i) => (
                <li key={i} data-tache={tache.etat}>
                  <span aria-hidden className="v2-case" />
                  <span className="min-w-0">
                    <EnLigne>{tache.texte}</EnLigne>
                  </span>
                  <span className="v2-tache-etat">{LIBELLE_TACHE[tache.etat]}</span>
                </li>
              ))}
            </ul>
          )}
        </Bloc>
        <Bloc titre="Teammates" auteur="berlioz">
          {equipiers.length === 0 ? (
            <Rien>None.</Rien>
          ) : (
            <ul className="v2-datees">
              {equipiers.map((e) => {
                const fiche = ouvrables.find((a) => a.nom === e.nom);
                const nom = nomCourt({ nom: e.nom, nom_affiche: fiche?.nom_affiche, parent: agent.nom });
                return (
                  <li key={e.nom}>
                    <span className="v2-quand">{ETAT_EQUIPIER[e.etat] ?? e.etat}</span>
                    <span>
                      {fiche ? (
                        <button type="button" onClick={() => onOuvrir(e.nom)} className="v2-lien font-bold">
                          {nom}
                        </button>
                      ) : (
                        <strong>{nom}</strong>
                      )}
                      {e.role && ` · ${e.role}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Bloc>
        <Bloc titre="Log" auteur="agent">
          {sections.journal.length === 0 ? (
            <Rien>Nothing noted.</Rien>
          ) : (
            <ul className="v2-datees">
              {sections.journal.map((l, i) => {
                const { quand, texte } = ligneJournal(l, t);
                return (
                  <li key={i}>
                    <span className="v2-quand">{quand}</span>
                    <span className="min-w-0">
                      <EnLigne>{texte}</EnLigne>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Bloc>
        {coupures.length > 0 && (
          <Bloc titre="Interruptions" auteur="berlioz">
            <ul className="v2-coupures">
              {coupures.map((c, i) => (
                <li key={i}>{direCoupure(c, t)}</li>
              ))}
            </ul>
          </Bloc>
        )}
        <Bloc titre="Messages" auteur="berlioz">
          {courrier?.length ? (
            <>
              <ListeCourrier lignes={courrier.slice(-3)} agents={ouvrables} />
              {courrier.length > 3 && (
                <button type="button" onClick={onCourrier} className="v2-lien v2-tout">
                  All {courrier.length} messages
                </button>
              )}
            </>
          ) : (
            <Rien>{courrier ? "No messages." : "Messages aren't available."}</Rien>
          )}
        </Bloc>
        <Bloc titre="Final report" auteur="agent">
          {rendus.length === 0 ? (
            <p className="v2-a-venir">
              Empty while the mission is open.
            </p>
          ) : (
            <dl className="v2-rendu">
              {rendus.map((titre) => (
                <div key={titre}>
                  <dt>{libelleTitre(titre)}</dt>
                  <dd>
                    <Lignes>{sections.compte_rendu[titre]}</Lignes>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Bloc>
      </div>
      <Terminer agent={agent} mission={mission} enCloture={enCloture} onTerminer={onTerminer} />
    </>
  );
}
