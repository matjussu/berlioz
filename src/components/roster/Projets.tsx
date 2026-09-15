// PROJETS - la vitrine, et le tableau de bord du projet ouvert.
//
// Le tableau de bord EXISTE et il est verifie : c'est `ProjectDashboard`. Ce
// composant ne le reecrit pas, il lui donne une porte.
//
// IL N'Y A PLUS DE COLONNE LATERALE (15/09, arbitrage D1 de Matteo : « on retire
// la colonne »). La maquette V7 n'en a pas sur Projets (INVENTAIRE A.4 : la
// liste est une grille, la fiche revient a la liste par sa plaque). Sur la
// vitrine, elle doublait le libelle, le compte et la porte de creation de la
// grille, et portait un retour qui ramenait la ou l'on etait deja. Deux gestes
// sont retires et nommes (D7) : passer d'un projet a l'autre depuis une fiche, et
// creer un projet depuis une fiche - deux clics desormais, la plaque puis la
// carte. Ce que le retrait rend, mesure a 1024 x 700 par la sonde DOM du 15/09
// (colonne masquee par style, BACKLOG « Lot 4, retrait de la colonne
// laterale ») : la fiche passe de 784 a 1024 px, sa colonne de gauche de 404 a
// 644 px.
//
// AUCUN PROJET est un etat legitime, pas une erreur : la vitrine le dit et garde
// sa porte de creation (AccueilProjets).
//
// LES PROPS `unclassified` ET `rejets` SONT RETIREES le 15/09 avec les blocs
// « Non classé » et « Non rattaché » de la fiche, leur seul lecteur au bureau
// (recette de Matteo, ordre 2026-09-15-1108). Voir le commentaire laisse a leur
// place dans ProjectDashboard.

import type { AgentStatus, ProjectDigest } from "@/lib/agentHost";
import type { Project } from "@/hooks/useRoster";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { uiSabotaged } from "@/lib/uiSabotage";
import { ProjectDashboard } from "./dashboard/ProjectDashboard";
import { AccueilProjets } from "./AccueilProjets";

export function Projets({
  projects,
  selected,
  digest,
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
  // LEVIER `projets-retour-double` : la forme retiree le 15/09, rejouee sans la
  // colonne qui la portait - un retour au libelle canonique pose HORS de la
  // fiche, donc present sur les deux surfaces. Jamais rendu hors levier.
  const retourDouble = uiSabotaged("projets-retour-double");

  // LA VEILLE DES ANIMATIONS CONTINUES (lot 4e, conception §2). Une pulsation que
  // personne ne voit est un cout sans information : quand la fenetre est cachee,
  // la racine porte `data-cache`, et index.css met en pause les `rk-pulse-slow`
  // de la surface. Une seule racine suffit : AssetCard, DocumentView, ApercuView
  // et le tiroir sont tous montes sous elle, et `src` n'a aucun portail (mesure
  // du 15/09). Meme patron que le rideau, le ciel, la flotte et le dock.
  //
  // LEVIER `projets-animations-sans-veille` : la racine oublie `data-cache`,
  // l'oubli le plus probable le jour ou cette racine sera reecrite.
  const visible = useFenetreVisible();
  const sansVeille = uiSabotaged("projets-animations-sans-veille");
  return (
    <div
      data-surface="projets"
      data-cache={visible || sansVeille ? undefined : ""}
      className="flex min-w-0 flex-1 overflow-hidden"
    >
      {retourDouble && (
        <button
          type="button"
          onClick={onRetour}
          aria-label="Revenir à tous les projets"
          className="rk-libelle flex-none self-start px-4 py-2.5"
        >
          Projets
        </button>
      )}

      {selected ? (
        <ProjectDashboard
          key={selected}
          slug={selected}
          digest={digest}
          agents={agents}
          onDecide={onDecide}
          onOpenAgent={onOpenAgent}
          onRefresh={onRefresh}
          /* LA SEULE PORTE DE RETOUR DE LA SURFACE est la plaque du hero V7, la
             ou l'oeil arrive en haut de la page (lot 4b). Elle porte le libelle
             canonique, et accueil-projets.verif.mjs compte qu'elle est seule
             (R1 sur la vitrine, R2 sur la fiche). */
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
