// La ligne d'un agent à l'accueil, et ses équipiers rangés dessous, qui se replient en une seule.

import { useEffect, useRef, useState } from "react";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { attendGeste, depuisQuand, estAllume, estPersistant, nomCourt, nomDe, phraseInterruption, phraseReprise, type LigneAccueil } from "./agents";
import { Avatar } from "./Avatar";
import { focusPerdu } from "./clavier";
import { useArrivee, type Courant } from "./courant";
import { duree } from "./duree";
import { Nom } from "./Nom";
import { PuceEtat } from "./PuceEtat";
import { Sismographe } from "./Sismographe";
import type { FicheAgent } from "./types";

/** Ce que toutes les lignes partagent. */
export type Commun = {
  /** L'agent dont la fiche est ouverte. */
  lue: string | null;
  /** Les agents en train de s'éteindre. */
  partants: ReadonlySet<string>;
  enCloture: (nom: string) => boolean;
  fin: number;
  t: number;
  onOuvrir: (nom: string) => void;
  onRepondre: (nom: string) => void;
  onRallumer: (nom: string) => Promise<unknown>;
};

/** Le temps qu'un équipier met à se ranger (v2.css). */
const PLI_MS = 280;
type Mouvement = "ferme" | "ouvre" | undefined;

function Ligne({ agent: fiche, sous, tete, phrase, mouvement, pli, lue, partants, enCloture, fin, t, onOuvrir, onRepondre, onRallumer }: Commun & {
  agent: FicheAgent;
  /** Vrai pour un équipier rangé sous son agent. */
  sous?: boolean;
  /** Vrai pour la première ligne d'un groupe, sauf le premier. */
  tete?: boolean;
  phrase?: string | null;
  mouvement?: Mouvement;
  /** La case qui range ses équipiers. */
  pli?: { plie: boolean; onPlier: () => void };
}) {
  const li = useRef<HTMLLIElement>(null);
  // Dès l'appui sur « Turn on », la ligne démarre : le service le confirme un peu après, ou refuse.
  const [appuye, setAppuye] = useState(false);
  const demande = appuye && !estAllume(fiche);
  const agent: FicheAgent = demande ? { ...fiche, etat: "demarre", interruption: null } : fiche;
  const sEteint = partants.has(agent.nom);
  const arrive = useArrivee(agent.etat);
  const courant: Courant | undefined = sEteint ? "extinction" : agent.etat === "eteint" || agent.etat === "demarre" ? agent.etat : arrive ? "arrive" : undefined;
  // Le bouton pressé est parti : le focus passe au nom de l'agent.
  useEffect(() => {
    if (appuye && focusPerdu()) li.current?.querySelector("button")?.focus();
  }, [appuye]);

  const depuis = demande ? null : depuisQuand(agent);
  const arret = phraseInterruption(agent.interruption, t);
  const reprise = phraseReprise(agent.interruption, t);
  const rallumer = (
    <button type="button" data-action="rallumer" onClick={() => { setAppuye(true); void onRallumer(agent.nom).finally(() => setAppuye(false)); }} className="rk-btn-2 v2-ligne-geste">
      Turn on
    </button>
  );
  return (
    <li
      ref={li}
      data-agent={agent.nom}
      data-etat={sEteint ? "eteint" : agent.etat}
      data-courant={courant}
      data-lue={agent.nom === lue ? "" : undefined}
      data-sous={sous ? "" : undefined}
      data-tete={tete ? "" : undefined}
      data-pli={mouvement}
      data-equipe={pli ? "" : undefined}
      className={`rk-flotte-ligne v2-ligne${sous ? " v2-ligne--sous" : ""}`}
    >
      <button type="button" aria-current={agent.nom === lue || undefined} aria-describedby={`etat-${agent.nom}`} onClick={() => onOuvrir(agent.nom)} className="rk-flotte-id rk-flotte-ouvrir">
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
      {pli && (
        // Posée au niveau du premier équipier, sur l'arbre : à cette place dans la page, elle garde le focus
        // quand les lignes changent, et se lit juste après le nom de l'agent.
        <button type="button" data-action="plier" aria-expanded={!pli.plie} aria-label={`${pli.plie ? "Show" : "Hide"} the teammates of ${nomDe(agent)}`} onClick={pli.onPlier} className="v2-pli">
          {pli.plie ? "+" : "−"}
        </button>
      )}
      <span id={`etat-${agent.nom}`} className="v2-ligne-etat">
        <PuceEtat agent={agent} enCloture={enCloture(agent.nom)} sEteint={sEteint} />
      </span>
      <span className="v2-ligne-trace">
        {courant ? (
          <>
            {courant === "eteint" && rallumer}
            <Sismographe activite={agent.activite} etat={agent.etat} fin={fin} courant={courant} />
          </>
        ) : agent.etat === "t-attend" ? (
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
            {rallumer}
            {arret && <span className="v2-ligne-question v2-ligne-raison" title={arret}>{arret}</span>}
            {/* À l'étroit, la phrase s'efface : l'heure reste. */}
            {reprise && <span className="v2-ligne-reprise">{reprise}</span>}
          </>
        ) : (
          <Sismographe activite={agent.activite} etat={agent.etat} fin={fin} />
        )}
      </span>
      <span className="v2-ligne-duree">{depuis && duree(depuis, t)}</span>
    </li>
  );
}

const AVATARS = 5;

/** Les équipiers repliés : qui ils sont, combien, et ce qui travaille encore. */
function Resume({ parent, equipiers, partants, mouvement }: { parent: string; equipiers: FicheAgent[]; partants: ReadonlySet<string>; mouvement: Mouvement }) {
  const auTravail = equipiers.filter((e) => !partants.has(e.nom) && (e.etat === "travaille" || e.etat === "demarre")).length;
  return (
    <li data-resume={parent} data-pli={mouvement} className="rk-flotte-ligne v2-ligne v2-ligne--sous">
      <span className="rk-flotte-id v2-resume">
        {equipiers.slice(0, AVATARS).map((e) => (
          <Avatar key={e.nom} nu nom={e.nom} taille={24} agent={e} />
        ))}
        {equipiers.length > AVATARS && <span>+{equipiers.length - AVATARS}</span>}
        <span>
          {equipiers.length} teammate{equipiers.length === 1 ? "" : "s"}
        </span>
      </span>
      <span className="v2-ligne-etat">
        {auTravail > 0 && (
          <span data-etat="travaille" className="rk-chip-etat v2-puce">
            <span aria-hidden className="rk-chip-sq" />
            <span>{auTravail} working</span>
          </span>
        )}
      </span>
    </li>
  );
}

/** Un agent et ses équipiers. Repliés, celui qui attend l'utilisateur reste visible. */
export function Equipe({ ligne: { agent, equipiers }, plie, onPlier, tete, phrase, ...commun }: Commun & {
  ligne: LigneAccueil;
  plie: boolean;
  onPlier: () => void;
  tete: boolean;
  phrase: string | null;
}) {
  const reduit = useMouvementReduit();
  const [bouge, setBouge] = useState(false);
  useEffect(() => {
    if (!bouge) return;
    const id = window.setTimeout(() => setBouge(false), PLI_MS);
    return () => window.clearTimeout(id);
  }, [bouge, plie]);
  const rangeables = equipiers.filter((e) => !attendGeste(e));
  const ferme = plie && rangeables.length > 0;
  const plier = () => {
    setBouge(!reduit);
    onPlier();
  };
  return (
    <>
      <Ligne {...commun} agent={agent} tete={tete} phrase={phrase} pli={rangeables.length ? { plie: ferme, onPlier: plier } : undefined} />
      {(ferme || bouge) && rangeables.length > 0 && <Resume parent={agent.nom} equipiers={rangeables} partants={commun.partants} mouvement={bouge ? (ferme ? "ouvre" : "ferme") : undefined} />}
      {equipiers.map((e) => {
        const range = rangeables.includes(e);
        if (range && ferme && !bouge) return null;
        return <Ligne key={e.nom} {...commun} agent={e} sous mouvement={range && bouge ? (ferme ? "ferme" : "ouvre") : undefined} />;
      })}
    </>
  );
}

const CLE = "berlioz.v2.replies";

/** Les agents dont les équipiers sont repliés : l'affaire de cette fenêtre, pas du service. */
export function useReplies(): [string[], (nom: string) => void] {
  const [replies, setReplies] = useState<string[]>(() => {
    try {
      const lus: unknown = JSON.parse(localStorage.getItem(CLE) ?? "[]");
      return Array.isArray(lus) ? lus.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const basculer = (nom: string) => {
    const suite = replies.includes(nom) ? replies.filter((x) => x !== nom) : [...replies, nom];
    setReplies(suite);
    localStorage.setItem(CLE, JSON.stringify(suite));
  };
  return [replies, basculer];
}
