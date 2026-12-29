// La fenêtre : la barre haute, l'accueil, et les fiches ouvertes à droite.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { InterrupteurTheme } from "@/components/roster/InterrupteurTheme";
import { MarqueBerlioz } from "@/components/roster/MarqueBerlioz";
import { dockVide, fermerFiche, lireDock, ouvrirFiche, serialiserDock, type Dock as EtatDock } from "@/lib/dock-agents.mjs";
import { Accueil } from "./Accueil";
import { estAllume } from "./agents";
import type { Prise } from "./client";
import { connexionDeLaPage, type Motif } from "./connexion";
import { Dock } from "./Dock";
import type { Demande } from "./FicheAgent";
import { Graphe } from "./Graphe";
import type { Pos } from "./graphe-calcul";
import { Planning } from "./Planning";
import { Projets } from "./Projets";
import { jour } from "./projets-lecture";
import type { Principal } from "./CreerPrincipal";
import { Reglages } from "./Reglages";
import type { Quota } from "./types";
import { useService } from "./useService";

const CLE_DOCK = "berlioz.v2.dock";
/** Une fiche porte un terminal : à 860, il offre une centaine de colonnes. */
const LARGEUR_FICHE = 860;

const PAGES = [
  { id: "accueil", libelle: "Accueil" },
  { id: "planning", libelle: "Planning" },
  { id: "graphe", libelle: "Graphe" },
  { id: "projets", libelle: "Projets" },
  { id: "reglages", libelle: "Réglages" },
] as const;
type Page = (typeof PAGES)[number]["id"];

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
    <div className="flex flex-none items-center gap-2.5 border-l border-rk-line px-3 first:border-l-0">
      <span className="rk-libelle-fin whitespace-nowrap">{libelle}</span>
      <span aria-hidden className="v2-jauge v2-jauge--hachure">
        <i style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }} />
      </span>
      <span className="text-[12px] font-bold text-rk-bright">{Math.round(pct)} %</span>
    </div>
  );
}

function BarreHaute({ page, onPage, allumes, quota, exemple }: { page: Page; onPage: (p: Page) => void; allumes: number | null; quota: Quota | null; exemple: boolean }) {
  return (
    <header className="flex h-[72px] flex-none items-stretch overflow-hidden border-b border-rk-rule bg-rk-header">
      <div className="flex flex-none items-center border-r border-rk-line px-4 min-[1180px]:px-6">
        <MarqueBerlioz taille={40} logotype="auto" />
      </div>
      <nav className="flex flex-none items-stretch" aria-label="Navigation principale">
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
      <div className="flex min-w-0 flex-1 items-stretch justify-end overflow-hidden">
        {exemple && <span title="Données d'exemple" className="v2-exemple">Exemple</span>}
        {quota && (
          <>
            <JaugeQuota libelle="5 H" pct={quota.cinq_heures_pct} />
            <JaugeQuota libelle="Semaine" pct={quota.semaine_pct} />
          </>
        )}
      </div>
      <InterrupteurTheme />
      {allumes !== null && (
        <div className="flex flex-none items-center border-l border-rk-line px-4 min-[1280px]:px-5">
          <span className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-[17px] font-bold tracking-[-0.03em] text-rk-bright">{allumes}</span>
            <span className="rk-libelle-fin">{allumes > 1 ? "allumés" : "allumé"}</span>
          </span>
        </div>
      )}
    </header>
  );
}

const SANS_LIAISON: Record<Motif, { titre: string; phrase: string }> = {
  absent: {
    titre: "Le service ne répond pas",
    phrase: "Tes agents vivent dans le service, pas dans cette fenêtre. Elle se branchera seule dès qu'il répondra.",
  },
  refuse: {
    titre: "Le service refuse cette fenêtre",
    phrase: "Il répond, mais le jeton de cette adresse n'est pas le sien. Ferme cette fenêtre et rouvre Berlioz, ou colle ici le jeton écrit dans service.json, dans le dossier de Berlioz.",
  },
  "sans-jeton": {
    titre: "Il manque le jeton",
    phrase: "Le service répond, mais cette adresse a été ouverte sans son jeton. Ferme cette fenêtre et rouvre Berlioz, ou colle ici le jeton écrit dans service.json, dans le dossier de Berlioz.",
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
            <span className="v2-etiquette">Jeton</span>
            <input name="jeton" type="password" autoComplete="off" defaultValue={page.jeton ?? ""} className="rk-champ" />
          </label>
          <button type="submit" className="rk-btn-2">
            Essayer
          </button>
        </div>
      </form>
    </main>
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
  const [ouverture, setOuverture] = useState(false);

  // Les fiches ouvertes reviennent avec la fenêtre, une fois les agents connus.
  useEffect(() => {
    if (restaure || !agents) return;
    const brut = localStorage.getItem(CLE_DOCK);
    if (brut) {
      const lu = lireDock(brut, agents.filter((a) => a.etat !== "eteint").map((a) => a.nom));
      setDock(lu.dock);
      setLargeur(lu.largeur);
    }
    setRestaure(true);
  }, [restaure, agents]);
  useEffect(() => {
    if (restaure) localStorage.setItem(CLE_DOCK, serialiserDock(dock, largeur));
  }, [restaure, dock, largeur]);

  // Une demande ne vaut que pour l'ouverture qui la porte.
  const ouvrirSur = useCallback((nom: string, d: Demande | null) => {
    setDemande(d);
    setDock((l) => ouvrirFiche(l, nom).dock);
  }, []);
  const ouvrirLaFiche = useCallback((nom: string) => ouvrirSur(nom, null), [ouvrirSur]);
  const fermerLaFiche = useCallback((nom: string) => setDock((d) => fermerFiche(d, nom)), []);

  const allerA = (p: Page, d: string | null = null) => {
    window.history.replaceState(null, "", d ? `#${p}/${encodeURIComponent(d)}` : `#${p}`);
    setLieu({ page: p, detail: d });
  };
  const ouvrirUnAgent = async (projet?: string) => {
    setOuverture(true);
    const fiche = await service.ouvrir(projet);
    setOuverture(false);
    if (fiche) ouvrirLaFiche(fiche.nom);
  };
  const creerPrincipal = async (p: Principal) => {
    const r = await service.creerPrincipal(p);
    if ("refus" in r) return r.refus ?? null;
    ouvrirLaFiche(r.fiche.nom);
    return null;
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-rk-bg text-rk-text">
      <BarreHaute page={page} onPage={(p) => allerA(p)} allumes={agents && agents.filter(estAllume).length} quota={quota} exemple={!!prise} />
      {agents && coupure && (
        <p role="status" data-coupure={coupure.motif ?? "absent"} className="v2-bandeau">
          {coupure.motif === "refuse" || coupure.motif === "sans-jeton"
            ? "Le service est revenu mais refuse cette fenêtre : ferme-la et rouvre Berlioz."
            : `Le service ne répond plus : tout est figé à ${jour(new Date(coupure.depuis).toISOString(), coupure.depuis)}. La fenêtre se rebranchera seule.`}
        </p>
      )}
      {service.sansClaude && !coupure && (
        <p role="status" data-sans-claude="" className="v2-bandeau">
          Claude Code ne répond pas sur cet ordinateur, aucun agent ne peut s'allumer. Installe-le, puis redémarre le service de Berlioz.
        </p>
      )}
      {erreur && liaison === "branche" && (
        <p role="alert" className="v2-bandeau">
          {erreur}
          <button type="button" onClick={service.oublierErreur} className="v2-lien">
            fermer
          </button>
        </p>
      )}
      {service.alerte && (
        <p role="alert" className="v2-bandeau">
          {service.alerte}
          <button type="button" onClick={service.oublierAlerte} className="v2-lien">
            fermer
          </button>
        </p>
      )}
      {agents ? (
        <div data-fige={coupure ? "" : undefined} className="relative flex min-h-0 flex-1">
          {page === "planning" ? (
            <Planning
              agents={agents}
              missions={service.missions}
              onOuvrir={ouvrirLaFiche}
              onMission={(nom) => ouvrirSur(nom, { nom, onglet: "mission" })}
            />
          ) : page === "graphe" ? (
            <Graphe
              agents={agents}
              lue={dock.lue}
              passages={service.passages}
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
            agents={agents}
            notes={service.notes}
            reglages={service.reglages}
            onCreerPrincipal={creerPrincipal}
            gestesNotes={service.gestesNotes}
            ouverture={ouverture}
            onOuvrir={ouvrirLaFiche}
            onRallumer={service.rallumer}
            onNouveau={() => void ouvrirUnAgent()}
            onConnecter={() => allerA("reglages", "comptes")}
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
          />
        </div>
      ) : coupure?.motif ? (
        <Injoignable motif={coupure.motif} />
      ) : (
        <main className="flex-1">
          <p className="v2-vide v2-tardif">Branchement au service…</p>
        </main>
      )}
    </div>
  );
}
