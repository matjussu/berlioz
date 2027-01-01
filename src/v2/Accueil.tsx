// L'accueil : le ciel, les liens, et les agents allumés en trois groupes : ceux qui
// attendent un geste, ceux qui travaillent, ceux qui sont prêts.

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { depuisQuand, dernierGeste, estAllume, estPersistant, lignesAccueil, nomCourt, nomDe, nomParmi, phraseAgent, phraseInterruption, phraseReprise, tenirOrdre, type LigneAccueil } from "./agents";
import { Avatar } from "./Avatar";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import { CreerAgent, type Neuf } from "./CreerAgent";
import { Lancer } from "./Lancer";
import type { Service } from "./useService";
import { Ciel, type GestesNotes } from "./Ciel";
import { duree } from "./duree";
import { Liens } from "./Liens";
import { seTermine } from "./mission";
import { Nom } from "./Nom";
import { PuceEtat } from "./PuceEtat";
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
      className="rk-btn-2 v2-ligne-geste"
    >
      {enCours ? "Turning on…" : "Turn on"}
    </button>
  );
}

function Ligne({ agent, lue, enCloture, sous, tete, phrase, fin, t, onOuvrir, onRepondre, onRallumer, children }: {
  agent: FicheAgent;
  /** Vrai si sa fiche est ouverte. */
  lue: boolean;
  enCloture: boolean;
  /** Vrai pour un équipier rangé sous son agent. */
  sous?: boolean;
  /** Vrai pour la première ligne d'un groupe, sauf le premier. */
  tete?: boolean;
  phrase?: string | null;
  fin: number;
  t: number;
  onOuvrir: (nom: string) => void;
  onRepondre: (nom: string) => void;
  onRallumer: (nom: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  const depuis = depuisQuand(agent);
  const arret = phraseInterruption(agent.interruption, t);
  const reprise = phraseReprise(agent.interruption, t);
  return (
    <>
      <li
        data-agent={agent.nom}
        data-etat={agent.etat}
        data-lue={lue ? "" : undefined}
        data-sous={sous ? "" : undefined}
        data-tete={tete ? "" : undefined}
        className={`rk-flotte-ligne v2-ligne${sous ? " v2-ligne--sous" : ""}`}
      >
        <button type="button" aria-current={lue || undefined} aria-describedby={`etat-${agent.nom}`} onClick={() => onOuvrir(agent.nom)} className="rk-flotte-id rk-flotte-ouvrir">
          <Avatar nu nom={agent.nom} taille={sous ? 24 : 40} agent={agent} />
          <span className="min-w-0">
            <span className="v2-ligne-tete">
              <span className="rk-flotte-nom block uppercase" title={nomDe(agent)}>
                {sous ? nomCourt(agent) : <Nom>{nomDe(agent)}</Nom>}
              </span>
              {/* Un équipier sous son agent travaille au même projet : il ne le répète pas. */}
              {estPersistant(agent) ? (
                <span data-permanent="" title="Stays on this page, even when it is off" className="v2-ligne-projet v2-ligne-permanent">
                  permanent
                </span>
              ) : agent.projet && !sous && (
                <span data-projet="" title={`Project: ${agent.projet}`} className="v2-ligne-projet">
                  {agent.projet}
                </span>
              )}
            </span>
            {phrase && (
              <span className="v2-ligne-phrase" title={phrase}>
                {phrase}
              </span>
            )}
          </span>
        </button>
        <span id={`etat-${agent.nom}`} className="v2-ligne-etat">
          <PuceEtat agent={agent} enCloture={enCloture} />
        </span>
        <span className="v2-ligne-trace">
          {agent.etat === "t-attend" ? (
            <>
              <button type="button" data-action="repondre" aria-label={`Reply to ${nomDe(agent)}`} onClick={() => onRepondre(agent.nom)} className="rk-btn-2 v2-ligne-geste">
                Reply
              </button>
              <span className="v2-ligne-question" title={agent.question ?? undefined}>
                {agent.question}
              </span>
            </>
          ) : agent.etat === "interrompu" ? (
            <>
              <Rallumer nom={agent.nom} onRallumer={onRallumer} />
              {arret && <span className="v2-ligne-question v2-ligne-raison" title={arret}>{arret}</span>}
              {/* À l'étroit, la phrase s'efface : l'heure reste. */}
              {reprise && <span className="v2-ligne-reprise">{reprise}</span>}
            </>
          ) : (
            estAllume(agent) ? <Sismographe activite={agent.activite} etat={agent.etat} fin={fin} /> : <Rallumer nom={agent.nom} onRallumer={onRallumer} />
          )}
        </span>
        <span className="v2-ligne-duree">{depuis && duree(depuis, t)}</span>
      </li>
      {children}
    </>
  );
}

/** À la place de sa ligne, tant que l'agent principal n'existe pas. */
function SansPrincipal({ service, principal, onCreer }: { service: Service; principal: Reglages["principal"]; onCreer: (p: Neuf) => Promise<string | null> }) {
  const [choix, setChoix] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(choix);
  return (
    <section aria-label="Main agent" onKeyDown={choix ? surEchap(() => setChoix(false)) : undefined} data-sans-principal="" className="v2-sans-principal">
      <p>{choix ? "The main agent" : "No main agent yet. It keeps the shared memory and follows the missions of the others."}</p>
      {choix ? (
        <CreerAgent service={service} type="principal" depart={principal} onCreer={onCreer} onAnnuler={() => setChoix(false)} />
      ) : (
        <button ref={bouton} type="button" data-action="creer-principal" onClick={() => setChoix(true)} className="rk-btn-2">
          Create the main agent
        </button>
      )}
    </section>
  );
}

/** La souris bougée ou une touche tapée dans la liste en retient l'ordre ce temps-là. */
const RETENUE_MS = 5000;

/** L'ordre de l'accueil, qui ne change jamais sous la main : une ligne ne monte qu'une fois
 *  la souris sortie de la liste, ou immobile depuis un moment. Si elle portait le focus, elle le garde. */
function useOrdreTenu(lignes: LigneAccueil[]) {
  const [tenu, setTenu] = useState(false);
  const avant = useRef(lignes);
  const minuterie = useRef(0);
  const vise = useRef<HTMLElement | null>(null);
  const rendues = tenu ? tenirOrdre(avant.current, lignes) : lignes;
  useEffect(() => {
    avant.current = rendues;
  });
  useLayoutEffect(() => {
    if (focusPerdu() && vise.current?.isConnected) vise.current.focus({ preventScroll: true });
  }, [rendues.map((l) => l.agent.nom).join()]);
  useEffect(() => () => window.clearTimeout(minuterie.current), []);
  const lacher = () => {
    window.clearTimeout(minuterie.current);
    setTenu(false);
  };
  const retenir = () => {
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(lacher, RETENUE_MS);
    setTenu(true);
  };
  return {
    rendues,
    gestes: {
      onPointerMove: retenir,
      onPointerLeave: lacher,
      onKeyDown: retenir,
      onFocus: (e: FocusEvent<HTMLElement>) => {
        vise.current = e.target;
      },
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (e.relatedTarget) vise.current = null;
      },
    },
  };
}

/** Le grand ciel jusqu'à trois lignes, le bandeau à partir de cinq. À quatre, rien ne change :
 *  un équipier qui s'allume et s'éteint ne fait pas battre l'écran. */
function useGrandCiel(n: number): boolean {
  const grand = useRef(true);
  if (n <= 3) grand.current = true;
  else if (n >= 5) grand.current = false;
  return grand.current;
}

export function Accueil({ service, lue, agents, notes, reglages, gestesNotes, ouverture, onOuvrir, onRepondre, onRallumer, onMission, onCreer, onCreerPrincipal, onConnecter, onLien }: {
  /** L'agent dont la fiche est ouverte. */
  lue: string | null;
  agents: FicheAgent[];
  notes: Note[] | null;
  reglages: Reglages | null | undefined;
  service: Service;
  gestesNotes: GestesNotes;
  ouverture: boolean;
  onOuvrir: (nom: string) => void;
  /** Ouvre la fiche sur le terminal, où l'agent attend. */
  onRepondre: (nom: string) => void;
  onRallumer: (nom: string) => Promise<unknown>;
  /** Ouvre un agent pour une mission. */
  onMission: () => void;
  /** Crée un agent que l'utilisateur garde ; rend la raison d'un refus, ou null. */
  onCreer: (a: Neuf) => Promise<string | null>;
  onCreerPrincipal: (p: Neuf) => Promise<string | null>;
  /** Mène là où l'agenda et la boîte se branchent. */
  onConnecter: () => void;
  /** Mène là où un lien s'ajoute. */
  onLien: () => void;
}) {
  const [lancer, setLancer] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(lancer);
  const { hh, mm, t } = useHeureMinute();
  const visible = useFenetreVisible();
  const { valeur: aujourdhui, avis } = useLecture<Aujourdhui>(service, "aujourdhui.lire", "{}", "aujourdhui.change");
  const { rendues: lignes, gestes: gestesListe } = useOrdreTenu(lignesAccueil(agents));
  const grand = useGrandCiel(lignes.reduce((n, l) => n + 1 + l.equipiers.length, 0));
  // Service coupé : l'horloge continue, ce qu'on sait des agents s'arrête là.
  const tAgents = service.coupure?.depuis ?? t;
  // L'horloge avance toutes les 20 s : un geste plus récent qu'elle la devance, sinon
  // il n'apparaîtrait qu'au tour suivant. Une seule fin pour toutes les lignes.
  const fin = Math.max(tAgents, dernierGeste(agents));
  return (
    <main data-surface="accueil" className="v2-accueil flex min-w-0 flex-1 flex-col overflow-hidden">
      <h1 className="sr-only">Home</h1>
      <Ciel grand={grand} hh={hh} mm={mm} t={t} aujourdhui={aujourdhui} avis={avis} notes={notes} gestes={gestesNotes} onConnecter={onConnecter} onDemander={service.demanderEvenement} nomme={(nom) => nomParmi(agents, nom)} onOuvrir={onOuvrir} />
      <Liens liens={reglages && (reglages.liens ?? [])} onAjouter={onLien}>
        <button ref={bouton} type="button" data-action="ouvrir-agent" aria-expanded={lancer} disabled={ouverture} onClick={() => setLancer((v) => !v)} className="v2-ouvrir">
          {ouverture ? "Launching…" : "+ Launch an agent"}
        </button>
      </Liens>
      <div data-cache={visible ? undefined : ""} className="rk-flotte">
        {lancer && (
          <Lancer
            service={service}
            onFermer={() => setLancer(false)}
            onMission={() => {
              setLancer(false);
              onMission();
            }}
            onCreer={async (a) => {
              const refus = await onCreer(a);
              if (!refus) setLancer(false);
              return refus;
            }}
          />
        )}
        {reglages && !agents.some((a) => a.type === "principal") && <SansPrincipal service={service} principal={reglages.principal} onCreer={onCreerPrincipal} />}
        {lignes.length === 0 ? (
          <p className="v2-vide">No agent is on. “Launch an agent” starts one, ready for work.</p>
        ) : (
          <ul className="rk-flotte-lignes v2-lignes" {...gestesListe}>
            {lignes.map(({ agent, equipiers, groupe }, i) => {
              const communs = { fin, t: tAgents, onOuvrir, onRepondre, onRallumer };
              const etat = (a: FicheAgent) => ({ agent: a, lue: a.nom === lue, enCloture: seTermine(a.nom, service) });
              return (
                <Ligne key={agent.nom} {...communs} {...etat(agent)} tete={i > 0 && groupe !== lignes[i - 1].groupe} phrase={phraseAgent(agent, service.missions[agent.nom], agents)}>
                  {equipiers.map((e) => (
                    <Ligne key={e.nom} {...communs} {...etat(e)} sous />
                  ))}
                </Ligne>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
