// L'accueil : le ciel, les liens, et les agents allumés en trois groupes : ceux qui
// attendent un geste, ceux qui travaillent, ceux qui sont prêts.

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { dernierGeste, lignesAccueil, nomParmi, phraseAgent, tenirOrdre, type LigneAccueil } from "./agents";
import { useBord } from "./bord";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import { useExtinctions } from "./courant";
import { CreerAgent, type Neuf } from "./CreerAgent";
import { Lancer } from "./Lancer";
import type { Service } from "./useService";
import { Ciel, type GestesNotes } from "./Ciel";
import { Liens } from "./Liens";
import { Equipe, useReplies, type Commun } from "./Ligne";
import { seTermine } from "./mission";
import type { Aujourdhui, FicheAgent, Note, Reglages } from "./types";
import { useLecture } from "./useLecture";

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
  // Une ligne qui s'allume ne bouge pas : l'œil la suit. Celle d'un interrompu garde ainsi son groupe.
  const sAllume = lignes.some(({ agent: a }) => a.etat === "demarre" && avant.current.some((l) => l.agent.nom === a.nom));
  const rendues = tenu || sAllume ? tenirOrdre(avant.current, lignes) : lignes;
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

export function Accueil({ service, lue, cache, agents, notes, reglages, gestesNotes, ouverture, onOuvrir, onRepondre, onRallumer, onMission, onCreer, onCreerPrincipal, onConnecter, onLien }: {
  /** L'agent dont la fiche est ouverte. */
  lue: string | null;
  /** Ce que les fiches ouvertes couvrent à droite, dans une page large de `dispo`. */
  cache: (dispo: number) => number;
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
  const page = useBord(cache);
  const bouton = useRetour<HTMLButtonElement>(lancer);
  const { hh, mm, t } = useHeureMinute();
  const visible = useFenetreVisible();
  const { valeur: aujourdhui, erreur, lu, relire } = useLecture<Aujourdhui>(service, "aujourdhui.lire", "{}", "aujourdhui.change");
  const { vus, partants } = useExtinctions(agents);
  const { rendues: lignes, gestes: gestesListe } = useOrdreTenu(lignesAccueil(vus));
  const [replies, plier] = useReplies();
  // Repliés ou non, le ciel garde sa taille : plier ne fait pas bouger ce qui est au-dessus.
  const grand = useGrandCiel(lignes.reduce((n, l) => n + 1 + l.equipiers.length, 0));
  // Service coupé : l'horloge continue, ce qu'on sait des agents s'arrête là.
  const tAgents = service.coupure?.depuis ?? t;
  // L'horloge avance toutes les 20 s : un geste plus récent qu'elle la devance, sinon
  // il n'apparaîtrait qu'au tour suivant. Une seule fin pour toutes les lignes.
  const fin = Math.max(tAgents, dernierGeste(agents));
  const commun: Commun = { lue, partants, enCloture: (nom) => seTermine(nom, service), fin, t: tAgents, onOuvrir, onRepondre, onRallumer };
  return (
    <main ref={page} data-surface="accueil" className="v2-accueil flex min-w-0 flex-1 flex-col overflow-hidden">
      <h1 className="sr-only">Home</h1>
      <Ciel service={service} grand={grand} hh={hh} mm={mm} t={t} aujourdhui={aujourdhui} lecture={{ erreur, lu, relire }} notes={notes} gestes={gestesNotes} onConnecter={onConnecter} nomme={(nom) => nomParmi(agents, nom)} onOuvrir={onOuvrir} />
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
            {lignes.map((l, i) => (
              <Equipe
                key={l.agent.nom}
                {...commun}
                ligne={l}
                plie={replies.includes(l.agent.nom)}
                onPlier={() => plier(l.agent.nom)}
                tete={i > 0 && l.groupe !== lignes[i - 1].groupe}
                phrase={phraseAgent(l.agent, service.missions[l.agent.nom], agents)}
              />
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
