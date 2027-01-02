// La fenêtre : la barre haute, la page, et les fiches ouvertes par-dessus, à droite.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { dockVide, fermerFiche, lireDock, ouvrirFiche, serialiserDock, type Dock as EtatDock } from "./lib/dock-agents";
import { Accueil } from "./Accueil";
import { BasculeTheme } from "./BasculeTheme";
import { ouvrirDehors } from "./lib/ouvrir-dehors";
import { estAllume } from "./agents";
import { nouvelles } from "./annonces";
import { direAlerte, phraseAbime, phraseHarnais, type Geste } from "./avis";
import { Bandeau, Regler, Reparer } from "./Bandeau";
import { focusPerdu, passerLeCache } from "./clavier";
import type { Prise } from "./client";
import { connexionDeLaPage, type Motif } from "./connexion";
import { Dock, places } from "./Dock";
import type { Demande } from "./FicheAgent";
import { Graphe } from "./Graphe";
import { Lecture } from "./Lecture";
import type { Pos } from "./graphe-calcul";
import { seTermine } from "./mission";
import { NomBerlioz } from "./NomBerlioz";
import { Planning } from "./Planning";
import { Projets } from "./Projets";
import { jour } from "./projets-lecture";
import type { Neuf } from "./CreerAgent";
import { Reglages } from "./Reglages";
import { CALME_MS, enCours, recharger, reprendre } from "./reprise";
import type { Abime as AbimeLu, FicheAgent, Quota } from "./types";
import { useService, type Service } from "./useService";

const CLE_DOCK = "berlioz.v2.dock";
/** Une fiche porte un terminal : à 860, il offre une centaine de colonnes. */
const LARGEUR_FICHE = 860;

const PAGES = [
  { id: "accueil", libelle: "Home" },
  { id: "planning", libelle: "Schedule" },
  { id: "graphe", libelle: "Graph" },
  { id: "projets", libelle: "Projects" },
  { id: "reglages", libelle: "Settings" },
] as const;
type Page = (typeof PAGES)[number]["id"];
/** On y va pour lire ou écrire sur toute la largeur : les fiches ouvertes se ferment en arrivant. */
const SANS_FICHE: readonly Page[] = ["projets", "reglages"];

/** Une page, et ce qu'on y lit : le projet ouvert. */
type Lieu = { page: Page; detail: string | null };

/** La page vit dans l'adresse : recharger la fenêtre y revient. */
function lieuDeLAdresse(): Lieu {
  const [id, detail] = window.location.hash.slice(1).split("/");
  const page = PAGES.find((p) => p.id === id)?.id ?? "accueil";
  try {
    return { page, detail: detail ? decodeURIComponent(detail) : null };
  } catch {
    return { page, detail: null };
  }
}

function JaugeQuota({ libelle, pct }: { libelle: string; pct: number | null }) {
  if (pct == null) return null;
  return (
    <div className="v2-quota">
      <span className="rk-libelle-fin whitespace-nowrap">{libelle}</span>
      <span aria-hidden className="v2-jauge v2-jauge--hachure">
        <i style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }} />
      </span>
      <span className="text-[12px] font-bold text-rk-bright">{Math.round(pct)}%</span>
    </div>
  );
}

function BarreHaute({ page, onPage, allumes, quota, exemple }: { page: Page; onPage: (p: Page) => void; allumes: number | null; quota: Quota | null; exemple: boolean }) {
  return (
    <header className="flex h-14 flex-none items-stretch overflow-hidden border-b border-rk-rule bg-rk-header">
      {/* Un pixel en haut : sous le filet, la hauteur est impaire et le nom tomberait entre deux pixels. */}
      <div className="flex flex-none items-center border-r border-rk-line px-4 pt-px min-[1180px]:px-6">
        <NomBerlioz />
      </div>
      <nav className="flex flex-none items-stretch" aria-label="Main navigation">
        {PAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            data-page={p.id}
            aria-current={p.id === page ? "page" : undefined}
            onClick={() => onPage(p.id)}
            className="v2-page"
          >
            {p.libelle}
          </button>
        ))}
      </nav>
      <div className="v2-quotas">
        {exemple && <span title="Example data" className="v2-exemple">Example</span>}
        {quota && (
          <>
            <JaugeQuota libelle="5 H" pct={quota.cinq_heures_pct} />
            <JaugeQuota libelle="Week" pct={quota.semaine_pct} />
          </>
        )}
      </div>
      <BasculeTheme />
      {allumes !== null && (
        <div className="flex flex-none items-center border-l border-rk-line px-4 min-[1280px]:px-5">
          <span className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-[17px] font-bold tracking-[-0.03em] text-rk-bright">{allumes}</span>
            <span className="rk-libelle-fin">{"on"}</span>
          </span>
        </div>
      )}
    </header>
  );
}

const SANS_LIAISON: Record<Motif, { titre: string; phrase: string }> = {
  absent: {
    titre: "Berlioz isn't answering",
    phrase: "Your agents live in the Berlioz service, not in this window. The window will connect on its own as soon as the service answers.",
  },
  refuse: {
    titre: "Berlioz refuses this window",
    phrase: "The token in this address is not the right one. Close this window and open Berlioz again, or paste the token written in service.json, in the Berlioz folder.",
  },
  "sans-jeton": {
    titre: "The token is missing",
    phrase: "This address was opened without its token. Close this window and open Berlioz again, or paste the token written in service.json, in the Berlioz folder.",
  },
};

/** La fenêtre n'a jamais été branchée : on dit pourquoi, et on laisse régler la prise. */
function Injoignable({ motif }: { motif: Motif }) {
  const page = connexionDeLaPage();
  const regler = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const q = new URLSearchParams();
    for (const cle of ["port", "jeton"]) {
      const v = String(f.get(cle) ?? "").trim();
      if (v) q.set(cle, v);
    }
    window.location.search = q.toString();
  };
  return (
    <main data-surface="injoignable" data-motif={motif} className="rk-fade flex flex-1 items-center justify-center px-10">
      <form onSubmit={regler} className="rk-carte rk-ombre-dure flex w-full max-w-[56ch] flex-col">
        <div className="flex items-center gap-3 border-b border-rk-rule px-5 py-3">
          <span aria-hidden className="size-[10px] flex-none bg-rk-accent" />
          <h1 className="rk-libelle-fort">{SANS_LIAISON[motif].titre}</h1>
        </div>
        <p className="rk-prose rk-prose-fort px-5 pt-4">
          {SANS_LIAISON[motif].phrase}
        </p>
        <div className="flex items-end gap-3 px-5 py-4">
          <label className="v2-reglage w-[110px]">
            <span className="v2-etiquette">Port</span>
            <input name="port" inputMode="numeric" defaultValue={page.port ?? ""} placeholder="8791" className="rk-champ" />
          </label>
          <label className="v2-reglage flex-1">
            <span className="v2-etiquette">Token</span>
            <input name="jeton" type="password" autoComplete="off" defaultValue={page.jeton ?? ""} className="rk-champ" />
          </label>
          <button type="submit" className="rk-btn-2">
            Try
          </button>
        </div>
      </form>
    </main>
  );
}

const INSTALLER = "https://code.claude.com/docs/en/setup";

/** Un fichier abîmé : ce qui manque, et les deux gestes. */
function Abime({ abime, service, onVoir }: { abime: AbimeLu; service: Service; onVoir: (fichier: string) => void }) {
  return (
    <>
      <Reparer fichier={abime.fichier} service={service} />
      <Regler data-action="voir-fichier" title={abime.fichier} onRegler={() => onVoir(abime.fichier)}>
        Show the file
      </Regler>
    </>
  );
}

/** Les fichiers abîmés, tant que le service les annonce. Un seul se lit tout de suite ; plusieurs se déplient. */
function Abimes({ abimes, service }: { abimes: AbimeLu[]; service: Service }) {
  const [deplie, setDeplie] = useState(false);
  const [lu, setLu] = useState<string | null>(null);
  const agents = service.agents ?? [];
  if (abimes.length === 0) return null;
  return (
    <>
      {abimes.length === 1 ? (
        <Bandeau calme data-abimes="1" phrase={phraseAbime(abimes[0], agents)}>
          <Abime abime={abimes[0]} service={service} onVoir={setLu} />
        </Bandeau>
      ) : (
        <Bandeau calme data-abimes={abimes.length} phrase={phraseAbimes(abimes, agents)}>
          <Regler data-action="deplier" aria-expanded={deplie} onRegler={() => setDeplie((v) => !v)}>
            {deplie ? "Hide them" : "Show them"}
          </Regler>
          {deplie && (
            <ul tabIndex={0} aria-label="Damaged files">
              {abimes.map((a) => (
                <li key={a.fichier}>
                  <p>{phraseAbime(a, agents)}</p>
                  <Abime abime={a} service={service} onVoir={setLu} />
                </li>
              ))}
            </ul>
          )}
        </Bandeau>
      )}
      {lu && <Lecture chemin={lu} service={service} onFermer={() => setLu(null)} />}
    </>
  );
}
const phraseAbimes = (l: AbimeLu[], agents: FicheAgent[]): string => (l.length === 1 ? phraseAbime(l[0], agents) : `${l.length} files of Berlioz are damaged.`);

/** Lu par un lecteur d'écran, jamais affiché : l'écran le montre déjà. */
function Annonces({ agents, coupee, harnais, abimes }: { agents: FicheAgent[] | null; coupee: boolean; abimes: AbimeLu[]; harnais: Service["harnaisRefuse"] }) {
  const [dit, setDit] = useState("");
  const vus = useRef<FicheAgent[] | null>(null);
  const etaitCoupee = useRef(false);
  useEffect(() => {
    if (!agents) return;
    const l = nouvelles(vus.current, agents, Date.now());
    vus.current = agents;
    if (l.length) setDit(l.join(" "));
  }, [agents]);
  useEffect(() => {
    if (coupee !== etaitCoupee.current) setDit(coupee ? "Berlioz stopped answering." : "Berlioz is back.");
    etaitCoupee.current = coupee;
  }, [coupee]);
  useEffect(() => {
    if (harnais) setDit(phraseHarnais(harnais));
  }, [harnais?.version, !harnais]);
  useEffect(() => {
    if (abimes.length) setDit(phraseAbimes(abimes, agents ?? []));
  }, [abimes.length]);
  return (
    <p role="status" data-annonce="" className="sr-only">
      {dit}
    </p>
  );
}

export function Fenetre({ prise }: { prise?: (adresse: string) => Prise }) {
  const service = useService(prise);
  const { agents, liaison, coupure, quota, erreur } = service;
  const [dock, setDock] = useState<EtatDock>(dockVide);
  const [largeur, setLargeur] = useState(LARGEUR_FICHE);
  const [restaure, setRestaure] = useState(false);
  const [{ page, detail }, setLieu] = useState<Lieu>(lieuDeLAdresse);
  const [demande, setDemande] = useState<Demande | null>(null);
  const cases = useRef(new Map<string, Pos>());
  /** Ce qui a ouvert chaque fiche, pour lui rendre le focus. */
  const origines = useRef(new Map<string, HTMLElement>());
  const fermee = useRef<string | null>(null);
  /** Où va le focus une fois la page changée, si le bouton pressé est parti avec elle. */
  const change = useRef<string | null>(null);
  const [ouverture, setOuverture] = useState(false);

  // Les fiches ouvertes reviennent avec la fenêtre, une fois les agents connus.
  useEffect(() => {
    if (restaure || !agents) return;
    const reprise = reprendre();
    const brut = localStorage.getItem(CLE_DOCK);
    if (brut) {
      // Rechargée par une mise à jour, la fenêtre ne s'est pas fermée : la fiche d'un agent éteint reste ouverte.
      const lu = lireDock(brut, agents.filter((a) => reprise || a.etat !== "eteint").map((a) => a.nom));
      setDock(lu.dock);
      setLargeur(lu.largeur);
      if (reprise?.lue?.nom === lu.dock.lue) setDemande(reprise.lue);
    }
    if (reprise?.alerte) service.rendreAlerte(reprise.alerte);
    setRestaure(true);
  }, [restaure, agents]);
  useEffect(() => {
    if (restaure) localStorage.setItem(CLE_DOCK, serialiserDock(dock, largeur));
  }, [restaure, dock, largeur]);

  // Berlioz mis à jour : la page se recharge dès qu'elle ne fait plus rien perdre.
  const lue = useRef<Demande | null>(null);
  const refAlerte = useRef(service.alerte);
  refAlerte.current = service.alerte;
  useEffect(() => {
    if (!service.perimee || liaison !== "branche") return;
    let geste = Date.now();
    const noter = () => void (geste = Date.now());
    const gestes = ["keydown", "pointerdown", "paste"];
    gestes.forEach((g) => window.addEventListener(g, noter, true));
    const id = window.setInterval(() => {
      if (Date.now() - geste < CALME_MS || service.client.occupe || enCours()) return;
      window.clearInterval(id);
      recharger({ lue: lue.current, alerte: refAlerte.current });
    }, 500);
    return () => {
      window.clearInterval(id);
      gestes.forEach((g) => window.removeEventListener(g, noter, true));
    };
  }, [service.perimee, liaison, service.client]);

  /** Ce que les fiches ouvertes couvrent à droite, dans une page large de `dispo`. */
  const cache = (dispo: number) => places(dock.ouverts.length, largeur, dispo).total;

  // Un agent retiré de Berlioz emporte sa fiche, et rend le focus.
  const partis = restaure && agents ? dock.ouverts.filter((nom) => !agents.some((a) => a.nom === nom)).join() : "";
  useEffect(() => {
    if (partis) partis.split(",").forEach(fermerLaFiche);
  }, [partis]);

  // Une demande ne vaut que pour l'ouverture qui la porte.
  const ouvrirSur = useCallback((nom: string, d: Demande | null, depuis: Element | null = document.activeElement) => {
    if (depuis && depuis !== document.body) origines.current.set(nom, depuis as HTMLElement);
    setDemande(d);
    setDock((l) => ouvrirFiche(l, nom));
  }, []);
  const ouvrirLaFiche = useCallback((nom: string) => ouvrirSur(nom, null), [ouvrirSur]);
  const fermerLaFiche = useCallback((nom: string) => {
    fermee.current = nom;
    setDock((d) => fermerFiche(d, nom));
  }, []);
  // Une fiche fermée rend le focus à ce qui l'avait ouverte ; à défaut, à la ligne ou la carte de son agent.
  useEffect(() => {
    const nom = fermee.current;
    fermee.current = null;
    if (!nom || !focusPerdu()) return;
    const origine = origines.current.get(nom);
    origines.current.delete(nom);
    const la = CSS.escape(nom);
    const replis = [`[data-agent="${la}"] button`, `[data-planning="${la}"] button`, `[data-carte="${la}"]`, "[data-bande] button", 'nav [aria-current="page"]'];
    const cible = origine?.isConnected ? origine : replis.map((q) => document.querySelector<HTMLElement>(q)).find(Boolean);
    cible?.focus();
  }, [dock]);
  // Changer de page peut emporter le bouton qu'on vient de presser.
  useEffect(() => {
    if (focusPerdu() && change.current) document.querySelector<HTMLElement>(change.current)?.focus();
    change.current = null;
  }, [page, detail]);

  const allerA = (p: Page, d: string | null = null, cible = 'main [data-action="liste-projets"], main [aria-current="page"]') => {
    window.history.replaceState(null, "", d ? `#${p}/${encodeURIComponent(d)}` : `#${p}`);
    change.current = cible;
    // Une fiche demandée depuis la page d'un projet y reste ; revenir à la liste des projets la ferme.
    if (SANS_FICHE.includes(p) && (p !== page || !d)) setDock(dockVide);
    setLieu({ page: p, detail: d });
  };
  const ouvrirUnAgent = async (projet?: string) => {
    const bouton = document.activeElement;
    setOuverture(true);
    const fiche = await service.ouvrir(projet);
    setOuverture(false);
    if (fiche) ouvrirSur(fiche.nom, null, bouton);
  };
  /** Pose un agent que l'utilisateur garde et ouvre sa fiche ; rend la raison d'un refus, ou null. */
  const creer = async (naissance: ReturnType<Service["ouvrirPersistant"]>) => {
    const r = await naissance;
    if ("refus" in r) return r.refus;
    ouvrirLaFiche(r.fiche.nom);
    return null;
  };
  /** Les notes disent elles-mêmes qu'elles ne se lisent pas. */
  const abimes = service.abimes.filter((a) => a.quoi !== "notes");
  const { alerte } = service;
  // À l'accueil, la ligne de l'agent arrêté le dit déjà. Lu par `Annonces`.
  const avis = alerte && !(alerte.type === "interrompu" && page === "accueil") ? direAlerte(alerte, agents ?? [], Date.now()) : null;
  const suivre = ({ vers, onglet, avec }: Geste) => {
    service.oublierAlerte();
    ouvrirSur(vers, onglet ? { nom: vers, onglet, avec } : null);
  };
  const creerPrincipal = (a: Neuf) => creer(service.creerPrincipal(a));

  return (
    <div onKeyDown={passerLeCache} className="flex h-screen flex-col overflow-hidden bg-rk-bg text-rk-text">
      <BarreHaute page={page} onPage={(p) => allerA(p)} allumes={agents && agents.filter(estAllume).length} quota={quota} exemple={!!prise} />
      <Annonces agents={agents} coupee={!!agents && !!coupure} harnais={service.harnaisRefuse} abimes={abimes} />
      {agents && coupure && (
        <Bandeau
          data-coupure={coupure.motif ?? "absent"}
          // Recharger garderait l'adresse, et le jeton refusé qu'elle porte.
          phrase={coupure.motif === "refuse" || coupure.motif === "sans-jeton"
            ? "Berlioz refuses this window. Close it and open Berlioz again."
            : `Berlioz stopped answering at ${jour(new Date(coupure.depuis).toISOString(), coupure.depuis)}. Reconnecting…`}
        />
      )}
      {service.harnaisRefuse && !coupure && (
        <Bandeau data-harnais={service.harnaisRefuse.version ? "ancien" : "absent"} phrase={phraseHarnais(service.harnaisRefuse)}>
          <Regler data-action="installer" onRegler={() => ouvrirDehors(`${INSTALLER}#${service.harnaisRefuse?.version ? "update" : "install"}-claude-code`)}>
            {service.harnaisRefuse.version ? "How to update" : "How to install"}
          </Regler>
          <Regler data-action="revoir" enCours="Checking…" onRegler={service.relireEtat}>
            Check again
          </Regler>
        </Bandeau>
      )}
      <Abimes abimes={abimes} service={service} />
      {erreur && liaison === "branche" && <Bandeau role="alert" phrase={erreur} onFermer={service.oublierErreur} />}
      {alerte && avis && (
        <Bandeau
          role="alert"
          data-alerte={alerte.type}
          data-agent-vise={alerte.agent}
          calme={alerte.type === "interrompu"}
          phrase={avis.phrase}
          detail={avis.detail}
          onFermer={service.oublierAlerte}
        >
          {avis.geste && (
            <Regler data-action="suivre-alerte" onRegler={() => suivre(avis.geste!)}>
              {avis.geste.libelle}
            </Regler>
          )}
        </Bandeau>
      )}
      {agents ? (
        <div data-fige={coupure ? "" : undefined} className="relative flex min-h-0 flex-1">
          {page === "planning" ? (
            <Planning
              agents={agents}
              lue={dock.lue}
              missions={service.missions}
              onOuvrir={ouvrirLaFiche}
              onMission={(nom) => ouvrirSur(nom, { nom, onglet: "mission" })}
            />
          ) : page === "graphe" ? (
            <Graphe
              agents={agents}
              lue={dock.lue}
              enCloture={(nom) => seTermine(nom, service)}
              cache={cache}
              passages={service.passages}
              echanges={service.echanges}
              posees={service.posees}
              cases={cases}
              onPoser={service.poserCarte}
              onOuvrir={ouvrirLaFiche}
              onCourrier={(nom, avec) => ouvrirSur(nom, { nom, onglet: "courrier", avec })}
            />
          ) : page === "projets" ? (
            <Projets
              projet={detail}
              onProjet={(nom) => allerA("projets", nom)}
              agents={agents}
              service={service}
              onOuvrir={ouvrirLaFiche}
              onMission={(nom) => ouvrirSur(nom, { nom, onglet: "mission" })}
              onNouveau={ouvrirUnAgent}
            />
          ) : page === "reglages" ? (
            <Reglages onglet={detail} onOnglet={(o) => allerA("reglages", o)} service={service} reglages={service.reglages} agents={agents} onEcrire={service.ecrireReglages} onCreerPrincipal={creerPrincipal} />
          ) : <Accueil
            service={service}
            lue={dock.lue}
            cache={cache}
            agents={agents}
            notes={service.notes}
            reglages={service.reglages}
            onCreerPrincipal={creerPrincipal}
            gestesNotes={service.gestesNotes}
            ouverture={ouverture}
            onOuvrir={ouvrirLaFiche}
            onRepondre={(nom) => ouvrirSur(nom, { nom, onglet: "terminal" })}
            onRallumer={service.rallumer}
            onMission={() => void ouvrirUnAgent()}
            onCreer={(a) => creer(service.ouvrirPersistant("persistant", a.nom, a.dossier))}
            onConnecter={() => allerA("reglages", "comptes")}
            onLien={() => allerA("reglages", null, '[data-champ="nom-lien"]')}
          />}
          <Dock
            dock={dock}
            largeur={largeur}
            agents={agents}
            service={service}
            demande={demande}
            onOuvrir={ouvrirLaFiche}
            onFermer={fermerLaFiche}
            onLargeur={setLargeur}
            onLue={(d) => void (lue.current = d)}
          />
        </div>
      ) : coupure?.motif ? (
        <Injoignable motif={coupure.motif} />
      ) : (
        <main className="flex-1">
          <p className="v2-vide v2-tardif">Connecting to Berlioz…</p>
        </main>
      )}
    </div>
  );
}
