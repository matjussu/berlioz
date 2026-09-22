// REGLAGES - la porte des surfaces rares, au style V7 (lot 6a 15/09 ; menage
// 7 -> 4 tuiles le 22/09, ordre 2026-09-22-0945).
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
// vivante a donc sa tuile ici, et verify/reglages-hub.verif.mjs les ouvre
// toutes : surface absente avant le clic, presente apres.
//
// ------------------------------------------------------------------------
// LE DAMIER (maquette docs/conception/maquette-v7/berlioz-reglages.html)
//
// La maquette pose QUATRE tuiles en 2 x 2, papier et encre alternes, un
// pictogramme pixel et un nom : Nouvel agent (papier) et Canaux (« Messages »,
// encre) en haut, Automatisations (« Rituels », encre) et Vue mobile (papier)
// en bas. C'est exactement ce que le hub montre depuis le menage du 22/09.
//
// CE QUE LE MENAGE DU 22/09 RETIRE, et pourquoi (decision Matteo) :
// - INTENDANCE : sa premiere porte, la carte « Importer ou créer » de la
//   vitrine des projets, reste ; sa seconde porte ici est retiree.
// - ACTIONS MACHINE : la surface de LECTURE du journal du poste est retiree
//   ENTIEREMENT (front). La capacite poste du moteur - les agents qui agissent
//   sur la machine et journalisent - n'est pas touchee (paquet moteur separe).
// - REGIE : le theme reste bascule par la barre haute (Alt+T, `basculerMode`),
//   sa tuile ici est retiree. Un seul mecanisme, comme avant.
//
// Avec quatre tuiles egales, le damier 2 x 2 alterne les teintes de lui-meme :
// le FILET (`.rk-reglages-damier` dans index.css, gouttiere de 1 px) separe
// toujours deux tuiles voisines, jamais de meme teinte.
//
// UNE LIGNE SOUS CHAQUE NOM. La maquette n'avait que des noms ; la ligne dit ce
// que fait la surface, et elle est donnee a l'accessibilite comme DESCRIPTION
// de la porte (`aria-describedby`), pas comme partie de son nom.

import type { ReactNode } from "react";
import { uiSabotaged } from "@/lib/uiSabotage";

interface Tuile {
  id: string;
  titre: string;
  quoi: string;
  encre: boolean;
  picto: ReactNode;
  onOuvrir: () => void;
}

export function Reglages({
  onNouvelAgent,
  onCanaux,
  onRituels,
  onMobile,
}: {
  onNouvelAgent: () => void;
  onCanaux: () => void;
  onRituels: () => void;
  onMobile: () => void;
}) {
  // L'ORDRE DU TABLEAU EST L'ORDRE DE LECTURE ET CELUI DU CLAVIER, et l'ordre
  // exact de la maquette (agent, canaux, rituels, mobile) : le DOM, l'ecran et
  // le Tab disent la meme suite.
  const tuiles: Tuile[] = [
    {
      id: "agent",
      titre: "Nouvel agent",
      quoi: "Créer un agent avec l'intendant, ou importer un dossier Claude Code.",
      encre: false,
      picto: <PictoNouvelAgent />,
      onOuvrir: onNouvelAgent,
    },
    {
      // PORTE MUETTE DU HUB (levier `reglages-porte-muette`). Canaux a DEUX
      // portes (l'accueil et ce hub) : une surface laissee ouverte par l'autre
      // ferait passer une tuile muette pour une tuile qui marche. Le levier
      // coupe l'ouverture ICI pour que verify/reglages-hub.verif.mjs le voie
      // rougir - et lui seul. (Il portait la tuile Intendance jusqu'au 22/09,
      // re-pointe sur Canaux avec le retrait d'Intendance.)
      id: "canaux",
      titre: "Canaux",
      quoi: "Telegram : créer un canal, appairer une conversation, désigner un approbateur.",
      encre: true,
      picto: <PictoCanaux />,
      onOuvrir: uiSabotaged("reglages-porte-muette") ? () => {} : onCanaux,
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
  ];

  return (
    <main data-surface="reglages" aria-label="Réglages" className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="rk-reglages-damier">
        {tuiles.map((t) => {
          const idQuoi = `reglages-quoi-${t.id}`;
          return (
            <button
              key={t.id}
              type="button"
              onClick={t.onOuvrir}
              data-porte={t.id}
              data-teinte={t.encre ? "encre" : "papier"}
              aria-describedby={idQuoi}
              className={["rk-tuile", t.encre && "rk-tuile--encre"].filter(Boolean).join(" ")}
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
// reprend son fond pour les decoupes. Les quatre sont ceux de la maquette
// (berlioz-reglages.html l.80-130).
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
