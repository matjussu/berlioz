// La fiche d'un agent : qui il est, où il en est, et son terminal.

import { useHeureMinute } from "./lib/useHeureMinute";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { NonMesure } from "./NonMesure";
import { LIBELLE_TYPE, attendReprise, coupeParClaude, estPersistant, equipiersDe, libelleModele, lignesAccueil, nomCourt, nomDe, nomParmi, phraseInterruption } from "./agents";
import { Capot } from "./Capot";
import { court } from "./chemin";
import { surEchap, useRetour } from "./clavier";
import { Courrier } from "./Courrier";
import { Icone } from "./Icone";
import { LIBELLE_TACHE, bande, luA, missionsOuvertes, neSeRelitPlus, type MissionLue, type MissionOuverte, seTermine } from "./mission";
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
              <Avatar nom={e.nom} taille={24} agent={e} />
              <span className="v2-equipier-nom" title={nomDe(e)}>{nomCourt(e)}</span>
              <PuceEtat agent={e} />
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

/** Le nom, et de quoi le changer. Vide : il redevient celui que Berlioz a donné. */
function NomModifiable({ agent, onNommer }: { agent: Agent; onNommer: (nom: string) => Promise<string | null> }) {
  /** null : on ne le change pas. */
  const [ecrit, setEcrit] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(ecrit !== null);
  const renoncer = () => {
    setEcrit(null);
    setRefus(null);
  };
  if (ecrit === null) {
    return (
      <div className="v2-nom-ligne">
        <h2 className="rk-fiche-nom v2-nom"><Nom>{nomDe(agent)}</Nom></h2>
        <button ref={bouton} type="button" data-action="renommer" aria-label={`Rename ${nomDe(agent)}`} onClick={() => setEcrit(nomDe(agent))} className="v2-lien">
          rename
        </button>
      </div>
    );
  }
  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (enCours) return;
    setEnCours(true);
    const non = await onNommer(ecrit.trim());
    setEnCours(false);
    if (non) setRefus(non);
    else renoncer();
  };
  return (
    <form onSubmit={(e) => void enregistrer(e)} onKeyDown={surEchap(renoncer)} data-renommer="" className="v2-renommer">
      <h2 className="sr-only">{nomDe(agent)}</h2>
      <input autoFocus onFocus={(e) => e.currentTarget.select()} value={ecrit} onChange={(e) => setEcrit(e.target.value)} aria-label="Name" spellCheck={false} placeholder={agent.nom} className="rk-champ" />
      <button type="submit" disabled={enCours} className="v2-lien">{enCours ? "saving…" : "save"}</button>
      <button type="button" onClick={renoncer} className="v2-lien">cancel</button>
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
    </form>
  );
}

/** Projet, en cours, ensuite. Un équipier n'a pas de mission à lui : son rôle suffit. Un persistant a un dossier. */
function Bande({ agent, mission, role }: { agent: Agent; mission: MissionLue | null | undefined; role: string | null }) {
  const { t } = useHeureMinute();
  if (estPersistant(agent)) {
    return (
      <dl className="v2-bande" data-cases="1">
        <div>
          <dt className="v2-etiquette">Folder</dt>
          <dd title={agent.dossier}>{court(agent.dossier)}</dd>
        </div>
      </dl>
    );
  }
  const b = mission && bande(mission);
  const titre = `${b?.titre ?? LIBELLE_TACHE["en-cours"]}${b?.autres ? ` · ${b.autres + 1}` : ""}`;
  return (
    <dl className="v2-bande" data-cases={agent.type === "equipier" ? 2 : undefined}>
      <Case titre="Project" texte={agent.projet}>
        <span className="v2-rien">No project</span>
      </Case>
      {agent.type === "equipier" ? (
        <Case titre="Role" texte={role} />
      ) : (
        <>
          <Case titre={mission?.perimee ? `${titre} · ${luA(mission.lu, t)}` : titre} texte={b?.actuelle}>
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
function MissionsOuvertes({ missions, enCloture, onOuvrir }: { missions: MissionOuverte[]; enCloture: (nom: string) => boolean; onOuvrir: (nom: string) => void }) {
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
                <Avatar nom={agent.nom} taille={24} agent={agent} />
                <span className="v2-ouverte-nom"><Nom>{nomDe(agent)}</Nom></span>
                <span className="v2-equipier-nom" title={mission?.sections.objectif}>
                  {mission?.perimee && <span className="v2-refus">{neSeRelitPlus(mission.lu, t)} · </span>}
                  {!mission ? (
                    <span className="v2-refus">Unreadable file</span>
                  ) : (
                    mission.sections.objectif || <span className="v2-rien">No goal yet</span>
                  )}
                </span>
                <PuceEtat agent={agent} enCloture={enCloture(agent.nom)} />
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
  onLue,
}: {
  agent: Agent;
  demande: Demande | null;
  agents: Agent[];
  service: Service;
  onOuvrir: (nom: string) => void;
  onFermer: () => void;
  /** Ce que la fiche montre, à chaque changement. */
  onLue: (d: Demande) => void;
}) {
  const [onglet, setOnglet] = useState<Onglet>("terminal");
  const [avec, setAvec] = useState<string | null>(null);
  useEffect(() => {
    if (demande?.nom !== agent.nom) return;
    setOnglet(demande.onglet);
    setAvec(demande.avec ?? null);
  }, [demande, agent.nom]);
  useEffect(() => onLue({ nom: agent.nom, onglet, ...(avec ? { avec } : {}) }), [agent.nom, onglet, avec]);
  const [voirEquipiers, setVoirEquipiers] = useState(false);
  const [geste, setGeste] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  const refTerminal = useRef<PriseTerminal>(null);

  const [aConfirmer, setAConfirmer] = useState(false);
  const [retrait, setRetrait] = useState<{ enCours?: boolean; refus?: string } | null>(null);
  const boutonRetrait = useRetour<HTMLButtonElement>(!!retrait);
  const extinction = useRetour<HTMLButtonElement>(aConfirmer);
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
  const pause = attendReprise(agent);
  const arret = phraseInterruption(agent.interruption, Date.now());
  const enCloture = seTermine(agent.nom, service);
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

  const agir = async (action: Service["rallumer"]) => {
    setAConfirmer(false);
    setGeste(true);
    await action(agent.nom);
    setGeste(false);
  };
  // Le principal tient la mémoire des autres : on ne l'éteint pas d'un clic perdu.
  const eteindre = () => (agent.type === "principal" && !aConfirmer ? setAConfirmer(true) : void agir(service.eteindre));

  const commander = async (commande: string) => {
    setAvis(null);
    const fait = await refTerminal.current?.commander(commande).catch(() => false);
    if (!fait) setAvis(`${commande} was not sent. The terminal is waiting for something else, or your line isn't empty.`);
  };

  return (
    <div className="v2-fiche">
      <header className="rk-fiche-tete">
        <div className="v2-tete-ligne">
          <Avatar nom={agent.nom} taille={40} agent={agent} />
          <div className="v2-tete-nom">
            <NomModifiable key={agent.nom} agent={agent} onNommer={(nom) => service.nommer(agent.nom, nom)} />
            <div className="v2-sous-nom">
              <span className="rk-fiche-desc v2-type" title={agent.type === "equipier" ? `Teammate of ${nomParmi(agents, agent.parent ?? "")}` : undefined}>
                {agent.type === "equipier" && agent.parent ? `Teammate of ${nomParmi(agents, agent.parent ?? "")}` : LIBELLE_TYPE[agent.type]}
              </span>
              {attend && (
                <p className="v2-attend" data-attend={attend.nom}>
                  <span>Waiting for </span>
                  <button type="button" onClick={() => onOuvrir(attend.nom)} className="v2-lien">
                    <Nom>{attend.parent === agent.nom ? nomCourt(attend) : nomDe(attend)}</Nom>
                  </button>
                </p>
              )}
            </div>
          </div>
          <PuceEtat agent={agent} enCloture={enCloture} />
          <div className="v2-gestes" onKeyDown={aConfirmer ? surEchap(() => setAConfirmer(false)) : undefined}>
            {/* Mission close : un projet se reprend avec un agent neuf (contrat, section 8). */}
            {arrete && mission?.faits?.etat !== "close" && (
              <button
                ref={bascule}
                type="button"
                data-action="basculer"
                disabled={geste}
                onClick={() => void agir(service.rallumer)}
                className={agent.etat === "interrompu" && !pause && !aConfirmer ? "rk-btn-2 v2-btn-plein" : "rk-btn-2"}
              >
                Turn on
              </button>
            )}
            {/* Coupé par Claude, il s'éteint aussi : c'est ce qui annule sa relance. */}
            {(!arrete || coupeParClaude(agent)) && (
              <button
                ref={arrete ? extinction : bascule}
                type="button"
                data-action={arrete ? "eteindre" : "basculer"}
                disabled={geste}
                title={aConfirmer ? "Turn off the main agent?" : agent.interruption?.reprise_prevue ? "It won't start again by itself" : undefined}
                onClick={eteindre}
                className={aConfirmer ? "rk-btn-2 v2-btn-plein" : "rk-btn-2"}
              >
                {aConfirmer ? "Turn off?" : "Turn off"}
              </button>
            )}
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
            {agent.type === "persistant" && (
              <button ref={boutonRetrait} type="button" data-action="retirer" aria-expanded={!!retrait} onClick={() => setRetrait((r) => (r ? null : {}))} className="rk-btn-2">
                Remove
              </button>
            )}
            <button type="button" data-fermer aria-label="Close" title="Close" onClick={onFermer} className="rk-btn-2">
              <Icone nom="croix" taille={12} />
            </button>
          </div>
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
        {retrait && (
          <div role="group" aria-label="Remove from Berlioz" onKeyDown={surEchap(() => setRetrait(null))} className="v2-retrait">
            <p>
              <strong>Remove {nomDe(agent)} from Berlioz?</strong> It turns off and leaves every list. Its folder is not touched: <span title={agent.dossier}>{court(agent.dossier)}</span>
            </p>
            {retrait.refus && <p role="alert" className="v2-refus">{retrait.refus}</p>}
            <div>
              <button
                type="button"
                data-action="confirmer-retrait"
                disabled={retrait.enCours}
                onClick={async () => {
                  setRetrait({ enCours: true });
                  const refus = await service.retirer(agent.nom);
                  if (refus) setRetrait({ refus });
                }}
                className="rk-btn-2 v2-btn-plein"
              >
                {retrait.enCours ? "Removing…" : "Remove from Berlioz"}
              </button>
              <button type="button" autoFocus onClick={() => setRetrait(null)} className="rk-btn-2">
                Cancel
              </button>
            </div>
          </div>
        )}
      </header>
      {agent.etat === "interrompu" && (arret || agent.interruption?.detail) && (
        <div role="alert" className={pause ? "v2-avis v2-avis--calme" : "v2-avis"}>
          {arret && <p>{arret}</p>}
          {agent.interruption?.detail && <p data-detail="" title={agent.interruption.detail}>Claude Code says: {agent.interruption.detail}</p>}
        </div>
      )}

      {agent.type === "principal" ? (
        <MissionsOuvertes
          missions={missionsOuvertes(lignesAccueil(agents, true).map((l) => l.agent), service.missions)}
          enCloture={(nom) => seTermine(nom, service)}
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
          {/* Le terminal s'attache un peu après la fiche : un nom qu'on est en train d'écrire garde le clavier. */}
          <Terminal ref={refTerminal} nom={agent.nom} client={service.client} liaison={service.liaison} prendre={() => !auClavier.current && document.activeElement?.tagName !== "INPUT"} onAvis={setAvis} />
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
          enCloture={enCloture}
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
