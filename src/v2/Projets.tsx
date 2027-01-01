// Les projets : la liste, puis la page de l'un d'eux, d'après la planche validée. Un
// projet est un dossier. Rien ne s'y range à la main : tout vient des fiches de mission.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { illustrationProjet } from "@/lib/agentAvatar";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { adresse } from "./adresse";
import { pasRelu } from "./avis";
import { Regler } from "./Bandeau";
import { ChampDossier } from "./ChampDossier";
import { court } from "./chemin";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import { duree } from "./duree";
import { agentDe, dureeMission, jour, jourEcrit, ranger } from "./projets-lecture";
import { nomDe, nomParmi } from "./agents";
import { Avatar } from "./Avatar";
import { seTermine } from "./mission";
import { Icone } from "./Icone";
import { logoDe } from "./logos";
import { PuceEtat } from "./PuceEtat";
import { IMAGE, Lecture } from "./Lecture";
import { EnLigne, Lignes } from "./Texte";
import type { FicheAgent, MissionProjet, Projet, ResumeProjet } from "./types";
import { rendezVous } from "./horaire";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

const SUIVIS = "mission.change projets.change agent.change reglages.change";
const MONTREES = 3;

function Illustration({ nom, className }: { nom: string; className: string }) {
  return <div aria-hidden className={className} dangerouslySetInnerHTML={{ __html: illustrationProjet(`projet:${nom}`) }} />;
}

function Ajouter({ service, onAjoute, onAnnuler }: { service: Service; onAjoute: (nom: string) => void; onAnnuler: () => void }) {
  const [dossier, setDossier] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    if (!dossier.trim() || enCours) return;
    setEnCours(true);
    setErreur(null);
    try {
      const projet = await service.client.demander<ResumeProjet>("projet.creer", { dossier: dossier.trim() });
      onAjoute(projet.nom);
    } catch (e2) {
      setErreur((e2 as Error).message);
      setEnCours(false);
    }
  };
  return (
    <form onSubmit={(e) => void ajouter(e)} onKeyDown={surEchap(onAnnuler)} className="v2-ajouter">
      <ChampDossier service={service} libelle="Folder of the project" valeur={dossier} onValeur={setDossier} exemple="/home/you/projects/my-project" autoFocus>
        <button type="submit" disabled={enCours || !dossier.trim()} className="rk-btn-2 v2-btn-plein">
          Add
        </button>
        <button type="button" onClick={onAnnuler} className="rk-btn-2">
          Cancel
        </button>
      </ChampDossier>
      <p role={erreur ? "alert" : undefined} data-erreur={erreur ? "" : undefined}>
        {erreur ?? "A folder that already exists. Berlioz keeps its files there in .berlioz, and touches nothing else."}
      </p>
    </form>
  );
}

function Liste({ service, quitte, onProjet }: {
  service: Service;
  /** Le projet dont on revient : le focus lui revient. */
  quitte: { current: string | null };
  onProjet: (nom: string) => void;
}) {
  const { t } = useHeureMinute();
  const { valeur: projets, erreur, lu, relire } = useLecture<ResumeProjet[]>(service, "projets.lister", "{}", SUIVIS);
  const [ajout, setAjout] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(ajout);
  useEffect(() => {
    if (!projets || !quitte.current) return;
    if (focusPerdu()) document.querySelector<HTMLElement>(`button[data-projet="${CSS.escape(quitte.current)}"]`)?.focus();
    quitte.current = null;
  }, [projets, quitte]);
  return (
    <main data-surface="projets" className="v2-ecran">
      <header className="v2-ecran-tete">
        <h1 className="rk-libelle-fort">Projects{projets ? ` · ${projets.length}` : ""}</h1>
        {!ajout && (
          <button ref={bouton} type="button" data-action="ajouter-projet" onClick={() => setAjout(true)} className="v2-ouvrir">
            + Add a project
          </button>
        )}
      </header>
      {ajout && <Ajouter service={service} onAjoute={onProjet} onAnnuler={() => setAjout(false)} />}
      {erreur && <Illisible phrase={projets ? pasRelu(jour(lu, t)) : "Your projects can't be read."} raison={erreur} service={service} onRelire={relire} />}
      {projets?.length === 0 && <p className="v2-vide">No projects. Add the folder of a project to start.</p>}
      <ul className="v2-projets">
        {projets?.map((p) => (
          <li key={p.nom}>
            <button type="button" data-projet={p.nom} onClick={() => onProjet(p.nom)} className="v2-projet">
              <Illustration nom={p.nom} className="v2-projet-image" />
              <span className="min-w-0">
                <span className="v2-projet-nom" title={p.nom}>{p.nom}</span>
                <span className="v2-projet-dossier" title={p.dossier}>
                  {court(p.dossier)}
                </span>
              </span>
              <span className={p.missions_ouvertes ? "v2-projet-ouvertes" : "v2-projet-ouvertes v2-rien"}>
                {p.missions_ouvertes === 0
                  ? "No open mission"
                  : p.missions_ouvertes === 1
                    ? "1 open mission"
                    : `${p.missions_ouvertes} open missions`}
              </span>
              <span className="v2-projet-quand">{p.derniere_activite ? duree(p.derniere_activite, t) : "never"}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** Trois lignes, le reste à un clic. */
function Bloc<T>({ titre, lignes, vide, liste, children }: {
  titre: string;
  lignes: T[];
  vide?: string;
  liste: string;
  children: (l: T, i: number) => ReactNode;
}) {
  const [toutes, setToutes] = useState(false);
  return (
    <section className="v2-bloc" aria-label={titre}>
      <header>
        <h3>{titre}</h3>
        {lignes.length > MONTREES && (
          <button type="button" aria-expanded={toutes} aria-label={`${toutes ? "show less" : `all ${lignes.length}`}, ${titre}`} onClick={() => setToutes((v) => !v)} className="v2-lien">
            {toutes ? "show less" : `all ${lignes.length}`}
          </button>
        )}
      </header>
      {lignes.length === 0 ? (
        <p className="v2-rien">{vide}</p>
      ) : (
        <ul className={liste}>{(toutes ? lignes : lignes.slice(0, MONTREES)).map(children)}</ul>
      )}
    </section>
  );
}

/** Ce que la fenêtre sait montrer d'un fichier : son texte. */
const LISIBLE = /\.(?:md|txt|csv|json)$/i;

function Document({ nom, chemin, image, onLire }: { nom: string; chemin: string; image?: boolean; onLire: (chemin: string) => void }) {
  return (
    <li>
      <button type="button" data-document={nom} title={chemin} disabled={!LISIBLE.test(nom) && !(image && IMAGE.test(nom))} onClick={() => onLire(chemin)}>
        <span className="v2-extension">{/\.([^.]+)$/.exec(nom)?.[1] ?? "doc"}</span>
        <span className="truncate">{nom.replace(/\.[^.]+$/, "")}</span>
      </button>
    </li>
  );
}

const SANS_TITRE = <span className="v2-rien">No goal yet</span>;

function Ouverte({ mission, agent, enCloture, onOuvrir }: { mission: MissionProjet; agent: FicheAgent | undefined; enCloture: boolean; onOuvrir: (nom: string) => void }) {
  const nom = agent ? nomDe(agent) : mission.agent;
  return (
    <li>
      <button type="button" data-mission={mission.agent} disabled={!agent} onClick={() => agent && onOuvrir(agent.nom)} className="v2-mission-ouverte">
        <Avatar nom={mission.agent} taille={24} agent={agent} />
        <span className="v2-mission-titre">
          <strong title={nom}>{nom}</strong>
          <span title={mission.titre ?? undefined}>{mission.titre ? <EnLigne>{mission.titre}</EnLigne> : SANS_TITRE}</span>
        </span>
        {agent && <PuceEtat agent={agent} enCloture={enCloture} />}
      </button>
    </li>
  );
}

/** Une lecture ratée : ce qui s'est passé, et la relancer. Service coupé, le bandeau le dit déjà. */
function Illisible({ phrase, raison, service, onRelire }: { phrase: string; raison: string; service: Service; onRelire: () => Promise<unknown> }) {
  return (
    <p role="alert" className="v2-vide v2-illisible">
      <span title={raison}>{phrase}</span>
      {service.liaison === "branche" && <Regler data-action="reessayer" enCours="Retrying…" onRegler={onRelire}>Try again</Regler>}
    </p>
  );
}

function Page({ nom, agents, service, onListe, onOuvrir, onMission, onNouveau }: {
  nom: string;
  agents: FicheAgent[];
  service: Service;
  onListe: () => void;
  onOuvrir: (nom: string) => void;
  onMission: (nom: string) => void;
  onNouveau: (projet: string) => Promise<unknown>;
}) {
  const { t } = useHeureMinute();
  const { valeur: projet, erreur, lu: depuis, relire } = useLecture<Projet>(service, "projet.lire", JSON.stringify({ nom }), SUIVIS);
  const [ouverture, setOuverture] = useState(false);
  const [lu, setLu] = useState<string | null>(null);
  const { ouvertes, passees } = ranger(projet?.missions ?? []);
  const liens = (projet?.liens ?? []).filter((l) => adresse(l.url));
  const ouvrir = async () => {
    setOuverture(true);
    await onNouveau(nom);
    setOuverture(false);
  };
  return (
    <main data-surface="projet" data-projet={nom} className="v2-ecran">
      <Illustration nom={nom} className="v2-projet-bandeau" />
      <header className="v2-projet-tete">
        <div className="min-w-0 flex-1">
          <button type="button" data-action="liste-projets" onClick={onListe} className="v2-lien v2-projet-retour">
            All projects
          </button>
          <h1 className="v2-projet-titre">
            {nom}
            {projet?.etat && <span className="v2-projet-etat">{projet.etat === "actif" ? "Active" : projet.etat}</span>}
          </h1>
          {projet?.description && <p className="v2-projet-description">{projet.description}</p>}
          {projet && (
            <p className="v2-projet-dossier" title={projet.dossier}>
              {court(projet.dossier)}
            </p>
          )}
        </div>
        <button type="button" data-action="ouvrir-ici" disabled={!projet || ouverture} onClick={() => void ouvrir()} className="v2-ouvrir">
          {ouverture ? "Launching…" : "+ Launch an agent"}
        </button>
      </header>
      {erreur && <Illisible phrase={projet ? pasRelu(jour(depuis, t)) : erreur} raison={erreur} service={service} onRelire={relire} />}
      {projet && (
        <>
          {lu && <Lecture key={lu} chemin={lu} service={service} onFermer={() => setLu(null)} />}
          {projet.ou_en_est_on && (
            <section className="v2-bloc v2-ou-en-est-on" aria-label="Where things stand">
              <header>
                <h3>Where things stand</h3>
                <span className="v2-auteur">written {rendezVous(projet.ou_en_est_on.heure, t)}</span>
              </header>
              <Lignes>{projet.ou_en_est_on.texte}</Lignes>
            </section>
          )}
          <section className="v2-bloc" aria-label="Open missions">
            <header>
              <h3>Open missions{ouvertes.length > 0 && ` · ${ouvertes.length}`}</h3>
            </header>
            {ouvertes.length === 0 ? (
              <p className="v2-rien">None. Launch an agent to start one.</p>
            ) : (
              <ul className="v2-missions-ouvertes">
                {ouvertes.map((m) => (
                  <Ouverte key={m.fiche} mission={m} agent={agentDe(agents, m)} enCloture={seTermine(m.agent, service)} onOuvrir={onOuvrir} />
                ))}
              </ul>
            )}
          </section>
          <div className="v2-projet-colonnes">
            <div>
              <Bloc
                titre={projet.reste ? `Still to do, from ${nomParmi(agents, projet.reste.agent)}` : "Still to do"}
                lignes={projet.reste?.lignes ?? []}
                vide={projet.reste ? "The last mission left nothing." : "Fills up when a mission finishes."}
                liste="v2-restes"
              >
                {(l, i) => (
                  <li key={i}>
                    <span>{i + 1}</span>
                    <span className="min-w-0">
                      <EnLigne>{l}</EnLigne>
                    </span>
                  </li>
                )}
              </Bloc>
              {projet.decisions.length > 0 && (
                <Bloc titre="Decisions" lignes={projet.decisions} liste="v2-datees">
                  {(d, i) => (
                    <li key={i}>
                      <span className="v2-quand">{jourEcrit(d.date)}</span>
                      <span className="min-w-0 break-words">
                        <EnLigne>{d.texte}</EnLigne>
                      </span>
                    </li>
                  )}
                </Bloc>
              )}
              <Bloc titre="Past missions" lignes={passees} vide="None." liste="v2-datees v2-passees">
                {(m) => {
                  const agent = agentDe(agents, m);
                  const fin = m.close ?? m.ouverte;
                  return (
                    <li key={m.fiche}>
                      <button type="button" data-passee={m.agent} onClick={() => (agent ? onMission(agent.nom) : setLu(m.fiche))}>
                        <span className="v2-quand">{jour(fin, t)}</span>
                        <span className="min-w-0">
                          <span className="v2-passee-titre" title={m.titre ?? undefined}>{m.titre ? <EnLigne>{m.titre}</EnLigne> : <span className="v2-rien">No goal written</span>}</span>
                          <span className="v2-passee-detail">
                            {agent ? nomDe(agent) : m.agent} · {dureeMission(m.ouverte, fin)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                }}
              </Bloc>
            </div>
            <div>
              {liens.length > 0 && (
                <Bloc titre="Links" lignes={liens} liste="v2-projet-liens">
                  {(l) => (
                    <li key={l.url}>
                      <button type="button" title={l.url} onClick={() => void ouvrirDehors(l.url)}>
                        <span className="v2-cadre-icone"><Icone nom={logoDe(l.url) ?? "lien"} taille={15} /></span>
                        <span className="truncate">{l.nom}</span>
                        <span aria-hidden>↗</span>
                      </button>
                    </li>
                  )}
                </Bloc>
              )}
              <Bloc titre="Key documents" lignes={projet.documents} vide="No README or CLAUDE.md in this folder." liste="v2-documents">
                {(d) => <Document key={d.chemin} {...d} onLire={setLu} />}
              </Bloc>
              {projet.artefacts.length > 0 && (
                <Bloc titre="Artifacts" lignes={projet.artefacts} liste="v2-documents">
                  {(d) => <Document key={d.chemin} image nom={d.nom} chemin={d.chemin} onLire={setLu} />}
                </Bloc>
              )}
              {projet.git && (
                <div className="v2-projet-git">
                  <Bloc titre="Latest commits" lignes={projet.git.commits} vide="No commits." liste="v2-datees">
                    {(c) => (
                      <li key={c.sha} title={`${c.sha}, ${c.auteur}`}>
                        <span className="v2-quand">{jour(c.heure, t)}</span>
                        <span className="v2-commit">{c.sujet}</span>
                      </li>
                    )}
                  </Bloc>
                  {projet.git.langages.length > 0 && (
                    <section className="v2-bloc" aria-label="Languages">
                      <header>
                        <h3>Languages</h3>
                      </header>
                      <p>{projet.git.langages.map((l) => `${l.nom} ${l.pct}%`).join(" · ")}</p>
                    </section>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

export function Projets({ projet, onProjet, ...reste }: {
  /** Le projet lu ; null pour la liste. */
  projet: string | null;
  onProjet: (nom: string | null) => void;
} & Omit<Parameters<typeof Page>[0], "nom" | "onListe">) {
  const quitte = useRef<string | null>(null);
  return projet ? (
    <Page
      key={projet}
      nom={projet}
      onListe={() => {
        quitte.current = projet;
        onProjet(null);
      }}
      {...reste}
    />
  ) : (
    <Liste service={reste.service} quitte={quitte} onProjet={onProjet} />
  );
}
