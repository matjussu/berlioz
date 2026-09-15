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
      // MEME DEFAUT QUE `.rk-plaque`, autre chemin : `bg-rk-papier` ne produit
      // AUCUNE classe, parce que `--color-rk-papier` est absent de la liste des
      // couleurs du theme (index.css l.115-141) - seul `--color-rk-bg` existe.
      // Ce cadre de logo n'a donc jamais eu son fond papier. Plus discret que
      // la plaque puisqu'il n'apparait que sur les projets AYANT un logo, ce
      // qui explique qu'il ait traverse le lot 4a sans etre vu - j'ai edite
      // cette ligne meme pour passer la couverture de 132 a 150 px.
      <div className="flex h-[150px] flex-none items-center justify-center overflow-hidden border-b border-rk-rule bg-rk-bg p-6">
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
      </div>
    );
  }

  return (
    <div
      className="h-[150px] flex-none overflow-hidden border-b border-rk-rule"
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
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
    >
      {/* La barre de liste de V7 (.list-bar) : le libelle et le compte, sans
          geste. La porte de creation en est PARTIE pour rejoindre la grille,
          juste en dessous - voir le commentaire de `porteCreation`. */}
      <div className="flex flex-none items-center justify-between border-b border-rk-rule bg-rk-panel px-6 py-3.5">
        <span className="rk-libelle font-bold">Projets</span>
        <span className="rk-libelle">{projects.length}</span>
      </div>

      {projects.length === 0 && (
        // AUCUN PROJET est un etat legitime, pas une erreur. On le DIT, et la
        // porte reste dans la grille juste en dessous : elle n'est plus dans
        // une branche `else`, donc elle ne peut plus disparaitre avec le
        // contenu. C'est le motif de l'ecran inatteignable du 21/07, et la
        // forme d'avant le rejouait a moitie - la porte ne survivait au vide
        // que parce qu'un SECOND exemplaire vivait dans l'en-tete.
        <p className="rk-prose max-w-[52ch] px-6 pt-6">
          Aucun projet pour l’instant. Importez un dossier existant : un agent le lit et
          remplit le tableau de bord.
        </p>
      )}

      <div className="rk-vitrine">
        {projects.map((p) => (
          <button
            key={p.slug}
            type="button"
            data-projet={p.slug}
            onClick={() => onOuvrir(p.slug)}
            className="rk-rise rk-carte rk-carte-projet rk-ombre-dure flex flex-col overflow-hidden text-left"
          >
            <Illustration projet={p} />
            <div className="flex flex-col gap-1.5 px-3.5 py-3">
              <span className="text-[12px] font-bold tracking-[0.1em] text-rk-bright uppercase">
                {p.name}
              </span>
              {/* La description VIENT DU DOSSIER, ecrite par l'agent qui l'a
                  lu. Absente, on ne met rien : une phrase de remplissage
                  ("projet Berlioz") occuperait la place en ne disant rien,
                  et la charte se termine par "le reste est du decor".

                  ET RIEN D'AUTRE NE S'AJOUTE ICI. Le vecteur de la vitrine
                  retire le nom et la description du texte de la carte et
                  EXIGE que le reste soit vide (accueil-projets.verif.mjs
                  l.243-259) : c'est lui qui tient la decision fermee de
                  Matteo, et il est structurel, pas lexical. Le libelle
                  d'etat "Actif / En veille" de la maquette (.pname .on) n'est
                  donc PAS porte - il le ferait rougir a juste titre, et il
                  n'a de toute facon aucune source : `Project` n'a pas de
                  statut, celui-ci vit dans `Metadonnees`, cote digest.

                  CE N'EST PLUS UNE DEDUCTION, C'EST UNE DECISION. Arbitrage C
                  du lot 4, tranche par Matteo et relaye par Jarvis le
                  13/09/2026 : chip de statut ABANDONNE sur la vitrine et
                  nomme retire au titre de D7 ; il reste sur la FICHE, ou il a
                  sa donnee (ProjectDashboard.tsx, `Metadonnees.statut`).
                  Rouvrir cette decision demanderait TROIS gestes et pas un :
                  un champ statut sur `project.list` cote moteur, la
                  reouverture de la decision produit, et la reecriture de
                  l'assertion de garde citee ci-dessus. Aucun des trois ne se
                  fait en passant. */}
              {p.description && (
                <span className="rk-prose line-clamp-3">{p.description}</span>
              )}
            </div>
          </button>
        ))}

        {/* LA PORTE DE CREATION EST UNE CARTE DE LA GRILLE (V7 .pcard--new),
            et elle n'existe QU'ICI. Elle vivait dans l'en-tete ; l'y laisser
            en plus de celle-ci ferait deux boutons portant le meme libelle,
            et le harnais de verification n'active pas `strictSelectors`
            (verify-kit/harness.mjs l.175-181 : `newContext` ne le passe pas,
            et le defaut Playwright est `false`). Un selecteur ambigu ne
            leverait donc pas : il prendrait silencieusement le premier du
            DOM, et un vecteur resterait VERT en cliquant l'autre bouton que
            celui qu'il croit viser. Un seul exemplaire est ce qui rend
            l'assertion honnete.

            « ELLE N'EXISTE QU'ICI » N'EST VRAI QUE DEPUIS LE 15/09. Avant, la
            phrase etait fausse pour le GESTE et vraie pour le seul libelle : la
            colonne laterale de Projets.tsx portait « + Nouveau projet », meme
            fonction `onNouveauProjet`, visible en meme temps que cette carte.
            C'est le retrait de la colonne (arbitrage D1) qui l'a rendue vraie, et
            les deux vecteurs qui cliquaient la porte de la colonne (`projets-ui`,
            `intendance-partielle`) passent desormais par `ouvrirCreationProjet`
            (verify/portes.mjs). */}
        <button
          type="button"
          onClick={onNouveau}
          className="rk-carte rk-carte-projet--neuve flex items-center justify-center text-[10px] font-bold tracking-[0.12em] text-rk-dim uppercase transition-colors hover:text-rk-bright"
        >
          + Importer ou créer
        </button>
      </div>
    </main>
  );
}
