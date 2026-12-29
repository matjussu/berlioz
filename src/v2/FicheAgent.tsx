// La fiche d'un agent : qui il est, où il en est, et son terminal.

import { useHeureMinute } from "@/components/roster/Horloge";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { NonMesure } from "./NonMesure";
import { LIBELLE_TYPE, equipiersDe, libelleModele, lignesAccueil, nomCourt, nomDe, nomParmi, phraseInterruption } from "./agents";
import { Capot } from "./Capot";
import { surEchap, useRetour } from "./clavier";
import { Courrier } from "./Courrier";
import { bande, luA, missionsOuvertes, neSeRelitPlus, type MissionLue, type MissionOuverte } from "./mission";
import { Nom } from "./Nom";
import { OngletMission } from "./OngletMission";
import { Avatar } from "./Avatar";
import { PuceEtat } from "./PuceEtat";
import { Terminal, type PriseTerminal } from "./Terminal";
import { EnLigne } from "./Texte";
import { useCourrier, type Service } from "./useService";
import type { FicheAgent as Agent, Jauge } from "./types";

export type Onglet = "terminal" | "mission" | "courrier" | "capot";

/** Ce qu'un autre écran demande à la fiche : un onglet, ou l'échange avec un agent.
 *  Un objet neuf à chaque demande, pour que la redemander la rejoue. */
export type Demande = { nom: string; onglet: Onglet; avec?: string };

const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: "terminal", libelle: "Terminal" },
  { id: "mission", libelle: "Mission" },
  { id: "courrier", libelle: "Messages" },
  { id: "capot", libelle: "Under the hood" },
];

function Equipiers({ equipiers, allumable, onOuvrir, onAllumer }: {
  equipiers: Agent[];
  allumable: boolean;
  onOuvrir: (nom: string) => void;
  onAllumer: (role: string) => Promise<unknown>;
}) {
  const [role, setRole] = useState("");
  const [enCours, setEnCours] = useState(false);
  const champ = useRetour<HTMLInputElement>(enCours);
  const allumer = async (e: FormEvent) => {
    e.preventDefault();
    if (!role.trim() || enCours) return;
    setEnCours(true);
    const fiche = await onAllumer(role.trim());
    setEnCours(false);
    if (fiche) setRole("");
  };
  return (
    <>
      <ul>
        {equipiers.map((e) => (
          <li key={e.nom}>
            <button type="button" onClick={() => onOuvrir(e.nom)} className="v2-equipier">
              <Avatar nom={e.nom} taille={24} etat={e.etat} />
              <span className="v2-equipier-nom" title={nomDe(e)}>{nomCourt(e)}</span>
              <PuceEtat etat={e.etat} />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void allumer(e)} className="v2-allumer">
        <input
          ref={champ}
          value={role}
          onChange={(e) => setRole(e.target.value)}
          disabled={!allumable || enCours}
          aria-label="Role of the teammate"
          placeholder="Its role: reviewer, tester…"
          className="rk-champ"
        />
        <button type="submit" disabled={!allumable || enCours || !role.trim()} className="rk-btn-2">
          {enCours ? "Turning on…" : "Add a teammate"}
        </button>
      </form>
    </>
  );
}

function Case({ titre, texte, children }: { titre: string; texte?: string | null; children?: ReactNode }) {
  return (
    <div>
      <dt className="v2-etiquette">{titre}</dt>
      <dd title={texte ?? undefined}>{texte ? <EnLigne>{texte}</EnLigne> : children}</dd>
    </div>
  );
}

/** Projet, en cours, ensuite. Un équipier n'a pas de mission à lui : son rôle suffit. */
function Bande({ agent, mission, role }: { agent: Agent; mission: MissionLue | null | undefined; role: string | null }) {
  const { t } = useHeureMinute();
  const b = mission && bande(mission);
  const enCours = b?.autres ? `In progress · ${b.autres + 1}` : "In progress";
  return (
    <dl className="v2-bande" data-cases={agent.type === "equipier" ? 2 : undefined}>
      <Case titre="Project" texte={agent.projet}>
        <span className="v2-rien">No project</span>
      </Case>
      {agent.type === "equipier" ? (
        <Case titre="Role" texte={role} />
      ) : (
        <>
          <Case titre={mission?.perimee ? `${enCours} · ${luA(mission.lu, t)}` : enCours} texte={b?.enCours}>
            {mission === null && <span className="v2-refus">Unreadable file</span>}
          </Case>
          <Case titre="Next" texte={b?.ensuite} />
        </>
      )}
    </dl>
  );
}

const MONTREES = 3;

/** À la place de la bande, chez l'agent principal : tout ce qui est ouvert. Trois
 *  lignes, puis le reste à la demande : le terminal garde sa place. */
function MissionsOuvertes({ missions, onOuvrir }: { missions: MissionOuverte[]; onOuvrir: (nom: string) => void }) {
  const { t } = useHeureMinute();
  const [toutes, setToutes] = useState(false);
  const caches = missions.length - MONTREES;
  return (
    <section className="v2-ouvertes" aria-label="Open missions">
      <h3 className="v2-etiquette">Open missions · {missions.length}</h3>
      {missions.length > 0 && (
        <ul>
          {(toutes ? missions : missions.slice(0, MONTREES)).map(({ agent, mission }) => (
            <li key={agent.nom}>
              <button type="button" data-ouverte={agent.nom} onClick={() => onOuvrir(agent.nom)} className="v2-equipier">
                <Avatar nom={agent.nom} taille={24} etat={agent.etat} />
                <span className="v2-ouverte-nom"><Nom>{nomDe(agent)}</Nom></span>
                <span className="v2-equipier-nom" title={mission?.sections.objectif}>
                  {mission?.perimee && <span className="v2-refus">{neSeRelitPlus(mission.lu, t)} · </span>}
                  {!mission ? (
                    <span className="v2-refus">Unreadable file</span>
                  ) : (
                    mission.sections.objectif || <span className="v2-rien">No goal yet</span>
                  )}
                </span>
                <PuceEtat etat={agent.etat} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {caches > 0 && (
        <button type="button" aria-expanded={toutes} onClick={() => setToutes((v) => !v)} className="v2-lien v2-replier">
          {toutes ? "Show less" : `${caches} more`}
        </button>
      )}
    </section>
  );
}

function Pied({
  jauge,
  actif,
  onCommande,
}: {
  jauge: Jauge | null | undefined;
  actif: boolean;
  onCommande: (c: string) => void;
}) {
  const pct = jauge?.contexte_pct;
  const modele = libelleModele(jauge);
  return (
    <div className="v2-pied">
      <div>
        <span className="v2-etiquette">Context</span>
        <span className="v2-pied-valeur">
          {pct == null ? (
            <NonMesure quoi="Context" />
          ) : (
            <>
              <span aria-hidden className="v2-jauge">
                <i style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }} />
              </span>
              <span data-chiffre="contexte">{Math.round(pct)}%</span>
            </>
          )}
          <button type="button" disabled={!actif} aria-label="context details" onClick={() => onCommande("/context")} className="v2-lien">
            details
          </button>
        </span>
      </div>
      <div>
        <span className="v2-etiquette">Model</span>
        <span className="v2-pied-valeur">
          <span data-chiffre="modele" className="truncate">
            {modele ?? <NonMesure quoi="Model" />}
          </span>
          <button type="button" disabled={!actif} aria-label="change the model" onClick={() => onCommande("/model")} className="v2-lien">
            change
          </button>
        </span>
      </div>
    </div>
  );
}

export function FicheAgent({
  agent,
  agents,
  service,
  demande,
  onOuvrir,
  onFermer,
}: {
  agent: Agent;
  demande: Demande | null;
  agents: Agent[];
  service: Service;
  onOuvrir: (nom: string) => void;
  onFermer: () => void;
}) {
  const [onglet, setOnglet] = useState<Onglet>("terminal");
  const [avec, setAvec] = useState<string | null>(null);
  useEffect(() => {
    if (demande?.nom !== agent.nom) return;
    setOnglet(demande.onglet);
    setAvec(demande.avec ?? null);
  }, [demande, agent.nom]);
  const [voirEquipiers, setVoirEquipiers] = useState(false);
  const [geste, setGeste] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  const refTerminal = useRef<PriseTerminal>(null);

  const [aConfirmer, setAConfirmer] = useState(false);
  const bascule = useRetour<HTMLButtonElement>(geste || aConfirmer);
  const boutonEquipiers = useRetour<HTMLButtonElement>(voirEquipiers);
  const refOnglets = useRef<HTMLDivElement>(null);
  const auClavier = useRef(false);
  const ongletLu = () => refOnglets.current?.querySelector<HTMLElement>('[aria-selected="true"]');

  // Ouverte sur le courrier ou la mission, la fiche n'a pas de terminal pour prendre le focus.
  useEffect(() => {
    if (demande?.nom === agent.nom && demande.onglet !== "terminal") refOnglets.current?.querySelector<HTMLElement>(`#onglet-${demande.onglet}`)?.focus();
  }, [demande, agent.nom]);

  // F6 passe du terminal aux onglets, et y ramène d'où que l'on soit dans la fenêtre.
  useEffect(() => {
    const touche = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "F6" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (onglet !== "terminal" || document.activeElement?.closest(".v2-terminal")) ongletLu()?.focus();
      else refTerminal.current?.prendreLaMain();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onglet]);

  const equipiers = equipiersDe(agents, agent.nom);
  const mission = service.missions[agent.nom];
  const courrier = useCourrier(service, agent.nom);
  const attend = agents.find((a) => a.nom === agent.attend) ?? null;
  const role = service.missions[agent.parent ?? ""]?.faits?.equipiers.find((e) => e.nom === agent.nom)?.role ?? null;
  // Seul un agent de travail a une fiche de mission (contrat, section 3).
  const onglets = ONGLETS.filter((o) => o.id !== "mission" || agent.type === "travail");
  const arrete = agent.etat === "eteint" || agent.etat === "interrompu";

  const lire = (o: Onglet) => {
    setOnglet(o);
    setAvec(null);
  };
  const auxFleches = (e: KeyboardEvent) => {
    const i = onglets.findIndex((o) => o.id === onglet);
    const vers = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: onglets.length - 1 }[e.key];
    if (vers === undefined) return;
    e.preventDefault();
    auClavier.current = true;
    const o = onglets[(vers + onglets.length) % onglets.length];
    lire(o.id);
    refOnglets.current?.querySelector<HTMLElement>(`#onglet-${o.id}`)?.focus();
  };

  const basculer = async () => {
    // Le principal tient la mémoire des autres : on ne l'éteint pas d'un clic perdu.
    if (agent.type === "principal" && !arrete && !aConfirmer) return setAConfirmer(true);
    setAConfirmer(false);
    setGeste(true);
    await (arrete ? service.rallumer(agent.nom) : service.eteindre(agent.nom));
    setGeste(false);
  };

  const commander = async (commande: string) => {
    setAvis(null);
    const fait = await refTerminal.current?.commander(commande).catch(() => false);
    if (!fait) setAvis(`${commande} was not sent. The terminal is waiting for something else, or your line isn't empty.`);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="rk-fiche-tete">
        <div className="rk-fiche-ligne v2-tete-ligne">
          <Avatar nom={agent.nom} taille={40} etat={agent.etat} />
          <div className="min-w-0 flex-1">
            <h2 className="rk-fiche-nom v2-nom"><Nom>{nomDe(agent)}</Nom></h2>
            <div className="rk-fiche-desc v2-type" title={agent.type === "equipier" ? `Teammate of ${nomParmi(agents, agent.parent ?? "")}` : undefined}>
              {agent.type === "equipier" && agent.parent ? `Teammate of ${nomParmi(agents, agent.parent ?? "")}` : LIBELLE_TYPE[agent.type]}
            </div>
            {attend && (
              <p className="v2-attend" data-attend={attend.nom}>
                Waiting for{" "}
                <button type="button" onClick={() => onOuvrir(attend.nom)} className="v2-lien">
                  {attend.parent === agent.nom ? nomCourt(attend) : nomDe(attend)}
                </button>
              </p>
            )}
          </div>
          <PuceEtat etat={agent.etat} />
        </div>
        <div className="rk-fiche-actions v2-gestes" onKeyDown={aConfirmer ? surEchap(() => setAConfirmer(false)) : undefined}>
          {/* Mission close : un projet se reprend avec un agent neuf (contrat, section 8). */}
          {!(arrete && mission?.faits?.etat === "close") && <button
            ref={bascule}
            type="button"
            data-action="basculer"
            disabled={geste}
            title={aConfirmer ? "Turn off the main agent?" : undefined}
            onClick={() => void basculer()}
            className={aConfirmer || agent.etat === "interrompu" ? "rk-btn-2 v2-btn-plein" : "rk-btn-2"}
          >
            {arrete ? "Turn on" : aConfirmer ? "Turn off?" : "Turn off"}
          </button>}
          {aConfirmer && (
            <button type="button" autoFocus aria-label="Cancel, leave the main agent on" onClick={() => setAConfirmer(false)} className="rk-btn-2">
              Cancel
            </button>
          )}
          {agent.type === "travail" && mission?.faits?.etat !== "close" && (
            <button
              ref={boutonEquipiers}
              type="button"
              aria-expanded={voirEquipiers}
              onClick={() => setVoirEquipiers((v) => !v)}
              className="rk-btn-2"
            >
              Teammates · {equipiers.length}
            </button>
          )}
          <button type="button" data-fermer onClick={onFermer} className="rk-btn-2">
            Close
          </button>
        </div>
        {voirEquipiers && (
          <div className="v2-equipiers" onKeyDown={surEchap(() => setVoirEquipiers(false))}>
            <Equipiers
              equipiers={equipiers}
              allumable={!arrete && service.liaison === "branche"}
              onOuvrir={onOuvrir}
              onAllumer={(r) => service.allumerEquipier(agent.nom, r)}
            />
          </div>
        )}
      </header>
      {agent.etat === "interrompu" && (
        <p role="alert" className="v2-avis">
          {phraseInterruption(agent.interruption, Date.now())} {!agent.interruption?.erreur && "Turn it on, and it picks up its conversation."}
        </p>
      )}

      {agent.type === "principal" ? (
        <MissionsOuvertes
          missions={missionsOuvertes(lignesAccueil(agents, true).map((l) => l.agent), service.missions)}
          onOuvrir={onOuvrir}
        />
      ) : (
        <Bande agent={agent} mission={mission} role={role} />
      )}

      <div ref={refOnglets} role="tablist" aria-label={`Panel of ${nomDe(agent)}`} onKeyDown={auxFleches} className="v2-onglets">
        {onglets.map((o) => (
          <button
            key={o.id}
            id={`onglet-${o.id}`}
            type="button"
            role="tab"
            aria-selected={o.id === onglet}
            aria-controls="panneau-fiche"
            tabIndex={o.id === onglet ? 0 : -1}
            title={o.id === "terminal" ? "F6: enter the terminal, and leave it" : undefined}
            onClick={() => {
              auClavier.current = false;
              lire(o.id);
              // Déjà là : le presser y fait entrer.
              if (o.id === "terminal") refTerminal.current?.prendreLaMain();
            }}
          >
            {o.libelle}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="panneau-fiche" aria-labelledby={`onglet-${onglet}`} className="v2-panneau-fiche">
      {onglet === "terminal" ? (
        <>
          <Terminal ref={refTerminal} nom={agent.nom} client={service.client} liaison={service.liaison} prendre={() => !auClavier.current} onAvis={setAvis} />
          {avis && (
            <p role="status" className="v2-avis">
              {avis}
              <button type="button" onClick={() => { refTerminal.current?.prendreLaMain(); setAvis(null); }} className="v2-lien">
                close
              </button>
            </p>
          )}
        </>
      ) : onglet === "mission" ? (
        <OngletMission
          agent={agent}
          mission={mission}
          courrier={courrier}
          enCloture={service.clotures.includes(agent.nom)}
          onTerminer={() => {
            ongletLu()?.focus();
            void service.terminer(agent.nom);
          }}
          onCourrier={() => setOnglet("courrier")}
          onOuvrir={onOuvrir}
          ouvrables={agents}
        />
      ) : onglet === "courrier" ? (
        <Courrier agent={agent.nom} agents={agents} lignes={courrier} avec={avec} onTous={() => setAvec(null)} />
      ) : (
        <Capot key={agent.nom} agent={agent} service={service} />
      )}
      </div>

      <Pied
        jauge={agent.jauge}
        actif={onglet === "terminal" && !arrete && service.liaison === "branche"}
        onCommande={(c) => void commander(c)}
      />
    </div>
  );
}
