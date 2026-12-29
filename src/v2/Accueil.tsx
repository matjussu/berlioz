// L'accueil : le ciel, les liens, et les agents allumés, celui qui t'attend en
// premier. Les équipiers se rangent sous leur agent.

import { useState, type ReactNode } from "react";
import { AgentAvatar } from "@/components/roster/AgentAvatar";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { LIBELLE_TYPE, dernierGeste, estAllume, lignesAccueil, nomCourt } from "./agents";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import { CreerPrincipal, type Principal } from "./CreerPrincipal";
import type { Service } from "./useService";
import { Ciel, type GestesNotes } from "./Ciel";
import { duree } from "./duree";
import { Liens } from "./Liens";
import { Nom } from "./Nom";
import { PuceEtat, cadreAvatar } from "./PuceEtat";
import { Sismographe } from "./Sismographe";
import type { Aujourdhui, FicheAgent, Note, Reglages } from "./types";
import { useLecture } from "./useLecture";

function Rallumer({ nom, onRallumer }: { nom: string; onRallumer: (nom: string) => Promise<unknown> }) {
  const [enCours, setEnCours] = useState(false);
  return (
    <button
      type="button"
      data-action="rallumer"
      disabled={enCours}
      onClick={(e) => {
        const ligne = e.currentTarget.closest("li");
        setEnCours(true);
        void onRallumer(nom).finally(() => {
          setEnCours(false);
          // Rallumé, l'agent n'a plus ce bouton : le focus passe à son nom.
          if (focusPerdu()) ligne?.querySelector("button")?.focus();
        });
      }}
      className="rk-btn-2 v2-rallumer"
    >
      {enCours ? "Rallumage…" : "Rallumer"}
    </button>
  );
}

function Ligne({ agent, sous, fin, t, onOuvrir, onRallumer, children }: {
  agent: FicheAgent;
  /** Vrai pour un équipier rangé sous son agent. */
  sous?: boolean;
  fin: number;
  t: number;
  onOuvrir: (nom: string) => void;
  onRallumer: (nom: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  const question = agent.etat === "t-attend" ? agent.question : null;
  return (
    <>
      <li
        data-agent={agent.nom}
        data-etat={agent.etat}
        data-sous={sous ? "" : undefined}
        className={`rk-flotte-ligne v2-ligne${sous ? " v2-ligne--sous" : ""}`}
      >
        <button type="button" aria-describedby={`etat-${agent.nom}`} onClick={() => onOuvrir(agent.nom)} className="rk-flotte-id rk-flotte-ouvrir">
          <AgentAvatar slug={agent.nom} taille={sous ? 24 : 40} etat={cadreAvatar(agent.etat)} />
          <span className="min-w-0">
            <span className="rk-flotte-nom block uppercase" title={agent.nom}>
              {sous ? nomCourt(agent) : <Nom>{agent.nom}</Nom>}
            </span>
            {!sous && (
              <span className="rk-flotte-role">
                <span className="v2-role-type">
                  {agent.type === "equipier" && agent.parent ? `Équipier de ${agent.parent}` : LIBELLE_TYPE[agent.type]}
                </span>
                <span className="v2-role-projet">{agent.type === "principal" ? LIBELLE_TYPE.principal : (agent.projet ?? "Sans projet")}</span>
              </span>
            )}
          </span>
        </button>
        <span className="v2-ligne-projet" title={agent.projet ?? undefined}>{!sous && agent.type !== "principal" && (agent.projet ?? <span className="v2-rien">Sans projet</span>)}</span>
        <span id={`etat-${agent.nom}`} className="v2-ligne-etat">
          <PuceEtat etat={agent.etat} />
        </span>
        <span className="v2-ligne-trace">
          {question && (
            <span className="v2-ligne-question" title={question}>
              {question}
            </span>
          )}
          {estAllume(agent) && <Sismographe activite={agent.activite} etat={agent.etat} fin={fin} />}
          {agent.etat === "interrompu" && <Rallumer nom={agent.nom} onRallumer={onRallumer} />}
        </span>
        <span className="v2-ligne-duree">{duree(agent.depuis, t)}</span>
      </li>
      {children}
    </>
  );
}

/** À la place de sa ligne, tant que l'agent principal n'existe pas. */
function SansPrincipal({ service, principal, onCreer }: { service: Service; principal: Reglages["principal"]; onCreer: (p: Principal) => Promise<string | null> }) {
  const [choix, setChoix] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(choix);
  return (
    <section aria-label="Agent principal" onKeyDown={choix ? surEchap(() => setChoix(false)) : undefined} data-sans-principal="" className="v2-sans-principal">
      <p>Pas encore d'agent principal</p>
      {choix ? (
        <CreerPrincipal service={service} principal={principal} onCreer={onCreer} onAnnuler={() => setChoix(false)} />
      ) : (
        <button ref={bouton} type="button" data-action="creer-principal" onClick={() => setChoix(true)} className="rk-btn-2">
          Créer l'agent principal
        </button>
      )}
    </section>
  );
}

export function Accueil({ service, agents, notes, reglages, gestesNotes, ouverture, onOuvrir, onRallumer, onNouveau, onCreerPrincipal, onConnecter }: {
  agents: FicheAgent[];
  notes: Note[] | null;
  reglages: Reglages | null | undefined;
  service: Service;
  gestesNotes: GestesNotes;
  ouverture: boolean;
  onOuvrir: (nom: string) => void;
  onRallumer: (nom: string) => Promise<unknown>;
  onNouveau: () => void;
  onCreerPrincipal: (p: Principal) => Promise<string | null>;
  /** Mène là où l'agenda et la boîte se branchent. */
  onConnecter: () => void;
}) {
  const { hh, mm, t } = useHeureMinute();
  const visible = useFenetreVisible();
  const { valeur: aujourdhui, avis } = useLecture<Aujourdhui>(service, "aujourdhui.lire", "{}", "aujourdhui.change");
  const lignes = lignesAccueil(agents);
  // Service coupé : l'horloge continue, ce qu'on sait des agents s'arrête là.
  const tAgents = service.coupure?.depuis ?? t;
  // L'horloge avance toutes les 20 s : un geste plus récent qu'elle la devance, sinon
  // il n'apparaîtrait qu'au tour suivant. Une seule fin pour toutes les lignes.
  const fin = Math.max(tAgents, dernierGeste(agents));
  return (
    <main data-surface="accueil" className="v2-accueil flex min-w-0 flex-1 flex-col overflow-hidden">
      <h1 className="sr-only">Accueil</h1>
      <Ciel hh={hh} mm={mm} t={t} aujourdhui={aujourdhui} avis={avis} notes={notes} gestes={gestesNotes} onConnecter={onConnecter} />
      <Liens liens={reglages && (reglages.liens ?? [])}>
        <button type="button" data-action="ouvrir-agent" disabled={ouverture} onClick={onNouveau} className="v2-ouvrir">
          {ouverture ? "Ouverture…" : "+ Ouvrir un agent"}
        </button>
      </Liens>
      <div data-cache={visible ? undefined : ""} className="rk-flotte">
        {reglages && !agents.some((a) => a.type === "principal") && <SansPrincipal service={service} principal={reglages.principal} onCreer={onCreerPrincipal} />}
        {lignes.length === 0 ? (
          <p className="v2-vide">Aucun agent allumé. « Ouvrir un agent » en lance un, prêt à recevoir un travail.</p>
        ) : (
          <ul className="rk-flotte-lignes v2-lignes">
            {lignes.map(({ agent, equipiers }) => (
              <Ligne key={agent.nom} agent={agent} fin={fin} t={tAgents} onOuvrir={onOuvrir} onRallumer={onRallumer}>
                {equipiers.map((e) => (
                  <Ligne key={e.nom} sous agent={e} fin={fin} t={tAgents} onOuvrir={onOuvrir} onRallumer={onRallumer} />
                ))}
              </Ligne>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
