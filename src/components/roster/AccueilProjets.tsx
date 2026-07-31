// LA VITRINE DES PROJETS - une carte par projet, et RIEN D'AUTRE.
//
// L'ETAT PAR DEFAUT QUI MANQUAIT. Jusqu'ici, cliquer sur Projets ouvrait
// directement le premier projet trouve : il n'existait aucun ecran pour
// "retrouver un projet", seulement un pour "regarder celui qui est ouvert".
//
// ------------------------------------------------------------------------
// CE QUE CETTE PAGE NE PORTE PAS, ET C'EST LE POINT
//
// Pas d'ordres en cours, pas de blocages, pas de derniere livraison, pas de
// compteur. Jarvis avait propose des cartes portant ces informations ; Matteo
// a REFUSE, et sa raison est la bonne : entre le planning et l'accueil il y a
// deja enormement d'information, et cette page doit servir a retrouver un
// projet et a RESPIRER. Le detail appartient a l'interieur du projet, pas a sa
// vitrine.
//
// C'est une decision fermee (backlog, section 9). Si un jour quelqu'un veut
// ajouter "3 ordres en cours" sur ces cartes, la reponse est non, et la raison
// est ci-dessus.
//
// ------------------------------------------------------------------------
// L'ILLUSTRATION
//
// Son logo s'il en a un - repere parmi ses assets, pas saisi dans un champ.
// Sinon une illustration GENEREE, deterministe, de la meme grammaire que les
// avatars d'agents. Une vitrine sans image serait une grille de rectangles
// gris, ce qui est exactement le contraire de "respirer".
//
// La graine est prefixee `projet:` : sans ca, un projet et un agent portant le
// meme slug auraient la meme image, et on lirait une parente qui n'existe pas.
//
// EN COULEUR, SUR SES PROPRES PALETTES (demande de Matteo, 31/07).
//
// Historique en deux temps, parce qu'il explique la forme actuelle. Premiere
// version : les sept palettes saturees des avatars, qui rendaient une grille
// rose vif et bleu electrique - refusee, et c'etait le contraire de la
// fonction de la page. J'ai alors bascule en achromatique ; Matteo veut de la
// couleur. Entre les deux il y a de la place, et c'est la qu'on travaille.
//
// `PALETTES_PROJET` est donc un jeu SEPARE, desature et sombre : une teinte
// reconnaissable a distance, sans crier a cote d'une page ou la couleur est
// rare. Aucune ne contient de vermillon ni rien qui s'y confonde - il marque
// ce qui appelle un geste, et une carte qui tirerait un orange vif prendrait
// l'oeil comme une alerte.
//
// Separe et non ajoute a la table des avatars : y ajouter des entrees
// changerait TOUS les avatars d'agents existants, qui sont leur identite.

import { useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import { illustrationProjet } from "@/lib/agentAvatar";
import type { Project } from "@/hooks/useRoster";

/** Apercu du logo, charge a la demande. Absent = illustration generee. */
function Illustration({ projet }: { projet: Project }) {
  const [logo, setLogo] = useState<string | null>(null);
  const [echoue, setEchoue] = useState(false);

  useEffect(() => {
    if (!projet.logo) return;
    let vivant = true;
    agentHost
      .request<{ mode: string; data_url?: string }>("project.asset.preview", {
        slug: projet.slug,
        path: projet.logo,
      })
      .then((r) => {
        if (!vivant) return;
        if (r?.mode === "image" && r.data_url) setLogo(r.data_url);
        // Un apercu refuse ou trop lourd n'est PAS une erreur d'ecran : on
        // retombe sur l'illustration generee, la carte reste lisible.
        else setEchoue(true);
      })
      .catch(() => vivant && setEchoue(true));
    return () => {
      vivant = false;
    };
  }, [projet.slug, projet.logo]);

  if (projet.logo && logo && !echoue) {
    return (
      <div className="flex h-[132px] flex-none items-center justify-center overflow-hidden border-b border-rk-line bg-rk-papier p-6">
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
      </div>
    );
  }

  return (
    <div
      className="h-[132px] flex-none overflow-hidden border-b border-rk-line"
      // Decoratif : `alt` vide cote image, et ici pas de role. Le nom du
      // projet est juste en dessous, en texte - un lecteur d'ecran n'a rien a
      // gagner a entendre decrire une texture generee.
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: illustrationProjet(`projet:${projet.slug}`) }}
    />
  );
}

export function AccueilProjets({
  projects,
  onOuvrir,
  onNouveau,
}: {
  projects: Project[];
  onOuvrir: (slug: string) => void;
  onNouveau: () => void;
}) {
  return (
    <main
      data-surface="accueil-projets"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-10 py-8"
    >
      <div className="mb-6 flex flex-none items-baseline justify-between">
        <span className="rk-libelle">Projets</span>
        <button type="button" onClick={onNouveau} className="rk-btn-3">
          Importer ou créer
        </button>
      </div>

      {projects.length === 0 ? (
        // AUCUN PROJET est un etat legitime, pas une erreur. On le dit et on
        // montre la porte, plutot qu'une grille vide qui ressemblerait a un
        // chargement.
        <div className="flex flex-1 items-center justify-center">
          <p className="rk-prose max-w-[52ch] text-center">
            Aucun projet pour l’instant. Importez un dossier existant : un agent le lit et
            remplit le tableau de bord.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
          {projects.map((p) => (
            <button
              key={p.slug}
              type="button"
              data-projet={p.slug}
              onClick={() => onOuvrir(p.slug)}
              className="rk-rise flex flex-col overflow-hidden border border-rk-line bg-rk-panel text-left transition-colors duration-100 hover:border-rk-rule"
            >
              <Illustration projet={p} />
              <div className="flex flex-col gap-1.5 px-5 py-4">
                <span className="text-[12px] font-bold tracking-[0.1em] text-rk-bright uppercase">
                  {p.name}
                </span>
                {/* La description VIENT DU DOSSIER, ecrite par l'agent qui l'a
                    lu. Absente, on ne met rien : une phrase de remplissage
                    ("projet Berlioz") occuperait la place en ne disant rien,
                    et la charte se termine par "le reste est du decor". */}
                {p.description && (
                  <span className="rk-prose line-clamp-3">{p.description}</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
