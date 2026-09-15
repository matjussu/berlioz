// REGLAGES - la porte des surfaces rares, au style V7 (lot 6a, 15/09).
//
// Elles vivaient au bas de la colonne laterale, sous la liste des agents, avec
// laquelle elles n'avaient aucun rapport. L'arbitrage du 25/07 les regroupe
// ici : ce sont des surfaces qu'on ouvre rarement, et les ranger ensemble les
// rend TROUVABLES au lieu de les rendre discretes.
//
// LE RISQUE DE CE LOT EST ICI. Le 22/07, le connecteur Telegram et les rituels
// etaient entiers, testes, et declenchables par aucun geste : le moteur
// repondait, personne ne pouvait lui parler. Une refonte de navigation est
// exactement le moment ou ca se reproduit, et le danger n'est pas de supprimer
// une surface mais de DEPLACER SA PORTE sans s'en apercevoir. Chaque porte
// d'origine a donc sa tuile ici, et verify/reglages-hub.verif.mjs les ouvre
// toutes : surface absente avant le clic, presente apres.
//
// ------------------------------------------------------------------------
// LE DAMIER (maquette docs/conception/maquette-v7/berlioz-reglages.html)
//
// La maquette pose quatre tuiles INERTES en 2 x 2, papier et encre alternes,
// un pictogramme pixel et un nom. L'app a SEPT sujets reels (mesure du 15/09
// sur main 3d07ce3, cadrage accepte par Jarvis a 17h32) : les cinq portes
// d'origine, l'intendance de projet et la regie. Ils tiennent en 4 colonnes
// sur 2 rangees, la creation d'agent - premiere tuile de la maquette - sur les
// deux rangees. Les quatre sujets de la maquette gardent leur teinte : Nouvel
// agent et Vue mobile sur papier, Canaux (ses « Messages ») et Automatisations
// (ses « Rituels ») a l'encre.
//
// UN DAMIER STRICT EST IMPOSSIBLE avec une tuile sur deux rangees : elle borde
// deux tuiles de teintes opposees. L'alternance vaut donc dans la grille 3 x 2,
// et c'est le FILET (la gouttiere de 1 px, `.rk-reglages-damier` dans index.css) qui
// separe toujours deux tuiles, y compris la grande et la Vue mobile, toutes deux
// sur papier.
//
// UNE LIGNE SOUS CHAQUE NOM. La maquette n'avait que des noms, pour quatre
// sujets evidents ; « Actions machine » ou « Intendance » ne se devinent pas. La
// ligne dit ce que fait la surface, et elle est donnee a l'accessibilite comme
// DESCRIPTION de la porte, pas comme partie de son nom.
//
// ------------------------------------------------------------------------
// CE QUI N'A PAS DE TUILE (inventaire D7)
//
// - REGLES : surface retiree le 04/09 par decision de Matteo (option B, commit
//   7b89008, puis le moteur des regles durables en 4388e58).
// - VERSION SERVIE : elle ne vit que dans la coquille du telephone ; le bureau
//   ne la recoit par aucun verbe ni evenement (`supervisor.ready` porte
//   `{workspace, pid}`, agentHost.ts). Matteo a tranche le 15/09 a 17h40 : pas
//   de chantier moteur pour elle. La Regie porte le theme seul.
//
// LA REGIE N'OUVRE RIEN, ELLE BASCULE. C'est la seconde porte du theme, sur le
// meme mecanisme que l'interrupteur de la barre haute (`basculerMode`) : deux
// mecanismes finiraient par se contredire. Comme lui, elle annonce le mode VISE,
// et `aria-pressed` porte l'etat reel.

import type { ReactNode } from "react";
import { basculerMode } from "@/lib/mode";
import { useMode } from "@/hooks/useMode";
import { uiSabotaged } from "@/lib/uiSabotage";

interface Tuile {
  id: string;
  titre: string;
  quoi: string;
  encre: boolean;
  grande?: boolean;
  picto: ReactNode;
  onOuvrir: () => void;
}

export function Reglages({
  onNouvelAgent,
  onCanaux,
  onIntendance,
  onRituels,
  onMobile,
  onActionsMachine,
}: {
  onNouvelAgent: () => void;
  onCanaux: () => void;
  onIntendance: () => void;
  onRituels: () => void;
  onMobile: () => void;
  onActionsMachine: () => void;
}) {
  const mode = useMode();
  const sombre = mode === "sombre";

  // L'ORDRE DU TABLEAU EST L'ORDRE DE LECTURE ET CELUI DU CLAVIER. La grille
  // place la grande tuile en colonne 1 sur deux rangees, puis remplit la
  // premiere rangee, puis la seconde : le DOM et l'ecran disent la meme suite.
  const tuiles: Tuile[] = [
    {
      id: "agent",
      titre: "Nouvel agent",
      quoi: "Créer un agent avec l'intendant, ou importer un dossier Claude Code.",
      encre: false,
      grande: true,
      picto: <PictoNouvelAgent />,
      onOuvrir: onNouvelAgent,
    },
    {
      id: "canaux",
      titre: "Canaux",
      quoi: "Telegram : créer un canal, appairer une conversation, désigner un approbateur.",
      encre: true,
      picto: <PictoCanaux />,
      onOuvrir: onCanaux,
    },
    {
      // SECONDE PORTE de l'intendance de projet. La premiere, la carte
      // « Importer ou créer » de la vitrine, reste ou elle est.
      id: "intendance",
      titre: "Intendance",
      quoi: "Importer ou créer un projet : l'intendant lit le dossier, son journal suit en direct.",
      encre: false,
      picto: <PictoIntendance />,
      onOuvrir: uiSabotaged("reglages-porte-muette") ? () => {} : onIntendance,
    },
    {
      // id interne conserve (« rituels ») : la navigation et les vecteurs s'y
      // appuient. Seul le libelle affiche a change (refonte 30/08).
      id: "rituels",
      titre: "Automatisations",
      quoi: "Confier une mission programmée à un ou plusieurs agents.",
      encre: true,
      picto: <PictoAutomatisations />,
      onOuvrir: onRituels,
    },
    {
      id: "mobile",
      titre: "Vue mobile",
      quoi: "Appairer un téléphone, l'exposer sur le tailnet, accorder le droit d'agir.",
      encre: false,
      picto: <PictoVueMobile />,
      onOuvrir: onMobile,
    },
    {
      id: "poste",
      titre: "Actions machine",
      quoi: "Le journal des actions des agents sur le poste : web, fenêtres, saisie, shell.",
      encre: true,
      picto: <PictoActionsMachine />,
      onOuvrir: onActionsMachine,
    },
    {
      id: "regie",
      titre: "Régie",
      quoi: sombre
        ? "Thème : repasser en clair. Aussi dans la barre haute, Alt+T."
        : "Thème : passer en sombre. Aussi dans la barre haute, Alt+T.",
      encre: false,
      picto: <PictoRegie />,
      onOuvrir: () => basculerMode(),
    },
  ];

  return (
    <main data-surface="reglages" aria-label="Réglages" className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="rk-reglages-damier">
        {tuiles.map((t) => {
          const idQuoi = `reglages-quoi-${t.id}`;
          const regie = t.id === "regie";
          return (
            <button
              key={t.id}
              type="button"
              onClick={t.onOuvrir}
              data-porte={t.id}
              data-teinte={t.encre ? "encre" : "papier"}
              aria-describedby={idQuoi}
              {...(regie ? { "data-action": "basculer-theme", "data-mode": mode, "aria-pressed": sombre } : {})}
              className={["rk-tuile", t.encre && "rk-tuile--encre", t.grande && "rk-tuile--grande"]
                .filter(Boolean)
                .join(" ")}
            >
              <svg className="rk-tuile-picto" viewBox="0 0 96 96" shapeRendering="crispEdges" aria-hidden="true">
                {t.picto}
              </svg>
              <span className="rk-tuile-nom">{t.titre}</span>
              <span id={idQuoi} className="rk-tuile-quoi">
                {t.quoi}
              </span>
            </button>
          );
        })}
      </div>
    </main>
  );
}

// ------------------------------------------------------------------------
// LES PICTOGRAMMES. Grille de 96, pixels francs (`crispEdges`), la grammaire de
// la maquette : un contour de 2, des carres pleins, des carres a 35 %, un seul
// accent orange. `currentColor` suit la teinte de la tuile ; `.rk-picto-fond`
// reprend son fond pour les decoupes. Les quatre premiers sont ceux de la
// maquette (l.80-130) ; Intendance, Actions machine et Regie sont derives.
// ------------------------------------------------------------------------

function PictoNouvelAgent() {
  return (
    <>
      <rect x="8" y="8" width="58" height="58" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="12" y="12" width="12" height="12" fill="currentColor" />
      <rect x="40" y="12" width="12" height="12" fill="currentColor" opacity={0.35} />
      <rect x="26" y="26" width="12" height="12" fill="currentColor" />
      <rect x="12" y="40" width="12" height="12" fill="currentColor" opacity={0.35} />
      <rect x="40" y="40" width="12" height="12" fill="currentColor" />
      <rect x="56" y="68" width="32" height="12" className="rk-picto-accent" />
      <rect x="66" y="58" width="12" height="32" className="rk-picto-accent" />
    </>
  );
}

function PictoCanaux() {
  return (
    <>
      <rect x="8" y="10" width="52" height="34" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="16" y="18" width="32" height="5" fill="currentColor" />
      <rect x="16" y="28" width="22" height="5" fill="currentColor" />
      <rect x="36" y="52" width="52" height="34" fill="currentColor" />
      <rect x="44" y="60" width="32" height="5" className="rk-picto-fond" />
      <rect x="44" y="70" width="18" height="5" className="rk-picto-fond" />
      <rect x="68" y="70" width="6" height="5" className="rk-picto-accent" />
    </>
  );
}

/** Un dossier et le journal de l'intendant, dont la derniere ligne s'ecrit. */
function PictoIntendance() {
  return (
    <>
      <rect x="8" y="14" width="32" height="12" fill="currentColor" />
      <rect x="8" y="24" width="80" height="62" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="18" y="36" width="46" height="5" fill="currentColor" />
      <rect x="18" y="48" width="58" height="5" fill="currentColor" opacity={0.35} />
      <rect x="18" y="60" width="36" height="5" fill="currentColor" />
      <rect x="58" y="60" width="8" height="5" className="rk-picto-accent" />
      <rect x="18" y="72" width="24" height="5" fill="currentColor" opacity={0.35} />
    </>
  );
}

function PictoAutomatisations() {
  return (
    <>
      <rect x="10" y="10" width="76" height="76" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="16" y="16" width="12" height="12" className="rk-picto-accent" />
      <rect x="30" y="30" width="12" height="12" className="rk-picto-accent" />
      <rect x="44" y="44" width="12" height="12" className="rk-picto-accent" />
      <rect x="58" y="58" width="12" height="12" className="rk-picto-accent" />
      <rect x="72" y="72" width="8" height="8" className="rk-picto-accent" />
      <rect x="58" y="16" width="12" height="12" fill="currentColor" opacity={0.35} />
      <rect x="16" y="58" width="12" height="12" fill="currentColor" opacity={0.35} />
      <rect x="72" y="30" width="12" height="12" fill="currentColor" />
      <rect x="30" y="72" width="12" height="12" fill="currentColor" />
    </>
  );
}

function PictoVueMobile() {
  return (
    <>
      <rect x="30" y="8" width="36" height="80" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="32" y="10" width="32" height="6" className="rk-picto-ciel-1" />
      <rect x="32" y="16" width="32" height="6" className="rk-picto-ciel-2" />
      <rect x="32" y="22" width="32" height="6" className="rk-picto-ciel-3" />
      <rect x="32" y="28" width="32" height="6" className="rk-picto-ciel-4" />
      <rect x="32" y="34" width="32" height="6" className="rk-picto-ciel-5" />
      <rect x="36" y="48" width="24" height="4" fill="currentColor" />
      <rect x="36" y="56" width="16" height="4" fill="currentColor" />
      <rect x="42" y="78" width="12" height="3" fill="currentColor" />
    </>
  );
}

/** Une fenetre du poste, une invite de shell, le curseur qui attend. */
function PictoActionsMachine() {
  return (
    <>
      <rect x="8" y="12" width="80" height="68" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="8" y="12" width="80" height="10" fill="currentColor" />
      <rect x="76" y="15" width="6" height="4" className="rk-picto-fond" />
      <rect x="16" y="32" width="6" height="6" fill="currentColor" />
      <rect x="22" y="38" width="6" height="6" fill="currentColor" />
      <rect x="16" y="44" width="6" height="6" fill="currentColor" />
      <rect x="34" y="44" width="34" height="6" fill="currentColor" opacity={0.35} />
      <rect x="16" y="60" width="12" height="8" className="rk-picto-accent" />
    </>
  );
}

/** Le theme : une moitie d'encre, une moitie de papier, la bascule sur la couture. */
function PictoRegie() {
  return (
    <>
      <rect x="12" y="12" width="72" height="72" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="12" y="12" width="36" height="72" fill="currentColor" />
      <rect x="20" y="42" width="12" height="12" className="rk-picto-fond" />
      <rect x="64" y="42" width="12" height="12" fill="currentColor" />
      <rect x="42" y="42" width="12" height="12" className="rk-picto-accent" />
    </>
  );
}
