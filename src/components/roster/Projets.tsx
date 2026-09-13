// PROJETS - la liste, et le tableau de bord du projet ouvert.
//
// Le tableau de bord EXISTE et il est verifie : c'est `ProjectDashboard`. Ce
// composant ne le reecrit pas, il lui donne une porte. La liste des projets
// vivait dans la colonne laterale, au milieu des agents ; elle a maintenant
// son onglet, ou elle est chez elle.
//
// AUCUN PROJET est un etat legitime, pas une erreur : on le dit et on montre
// la porte de creation, plutot que d'afficher un tableau de bord vide qui
// ressemblerait a un chargement.

import type { AgentStatus, ProjectDigest, Unclassified, Rejets } from "@/lib/agentHost";
import type { Project } from "@/hooks/useRoster";
import { ProjectDashboard } from "./dashboard/ProjectDashboard";
import { AccueilProjets } from "./AccueilProjets";

export function Projets({
  projects,
  selected,
  digest,
  unclassified,
  rejets,
  agents,
  onSelect,
  onNouveauProjet,
  onDecide,
  onOpenAgent,
  onRefresh,
  onRetour,
}: {
  projects: Project[];
  selected: string | null;
  digest: ProjectDigest | null;
  unclassified: Unclassified | null;
  rejets: Rejets | null;
  agents: Record<string, AgentStatus>;
  onSelect: (slug: string) => void;
  onNouveauProjet: () => void;
  onDecide: (id: string, d: "approved" | "denied") => void;
  onOpenAgent: (slug: string) => void;
  onRefresh: () => void;
  /** Revenir a la vitrine. Une page d'accueil sans porte de retour n'est
   *  atteignable qu'au demarrage, c'est-a-dire presque jamais. */
  onRetour: () => void;
}) {
  return (
    <div data-surface="projets" className="flex min-w-0 flex-1 overflow-hidden">
      <div className="flex w-[240px] flex-none flex-col border-r border-rk-rule bg-rk-sidebar">
        <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-4 py-2.5">
          <button
            type="button"
            onClick={onRetour}
            aria-label="Revenir à tous les projets"
            className="rk-libelle transition-colors hover:text-rk-bright"
          >
            Projets
          </button>
          <span className="rk-libelle">{projects.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {projects.map((p) => (
            <button
              key={p.slug}
              type="button"
              onClick={() => onSelect(p.slug)}
              className={[
                "relative flex w-full items-center border-b border-rk-line px-4 py-3 text-left text-[11px] tracking-[0.09em] uppercase transition-colors duration-100",
                p.slug === selected
                  ? "bg-rk-sel font-bold text-rk-bright"
                  : "text-rk-dim hover:bg-rk-sel hover:text-rk-bright",
              ].join(" ")}
            >
              {p.slug === selected && (
                <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-rk-rule" />
              )}
              <span className="truncate">{p.name}</span>
            </button>
          ))}
          {projects.length === 0 && (
            <p className="rk-prose px-4 py-4 text-[12px]">
              Aucun projet. Un projet rassemble des ordres, des dépôts et des livrables.
            </p>
          )}
        </div>
        {/* La porte de creation ne depend PAS de l'existence d'un projet :
            c'etait le motif de l'ecran inatteignable du 21/07. */}
        <button
          type="button"
          onClick={onNouveauProjet}
          className="flex-none border-t border-rk-line px-4 py-3 text-left text-[11px] tracking-[0.12em] text-rk-dim uppercase transition-colors hover:bg-rk-sel hover:text-rk-bright"
        >
          + Nouveau projet
        </button>
      </div>

      {selected ? (
        <ProjectDashboard
          key={selected}
          slug={selected}
          digest={digest}
          unclassified={unclassified}
          rejets={rejets}
          agents={agents}
          onDecide={onDecide}
          onOpenAgent={onOpenAgent}
          onRefresh={onRefresh}
          /* Le retour DESCEND dans la fiche (lot 4b) : la plaque du hero V7
             le porte, la ou l'oeil arrive en haut de la page. Le meme geste
             existe deja dans la colonne laterale ; les deux appellent la
             MEME fonction, et c'est voulu - ce qui ne doit pas etre double,
             c'est le libelle qui sert de porte aux vecteurs, pas le geste
             lui-meme. */
          onRetour={onRetour}
        />
      ) : (
        // L'ETAT PAR DEFAUT. Il ne disait rien ("Choisissez un projet") ; il
        // montre maintenant les projets, avec de quoi les reconnaitre.
        <AccueilProjets
          projects={projects}
          onOuvrir={onSelect}
          onNouveau={onNouveauProjet}
        />
      )}
    </div>
  );
}
