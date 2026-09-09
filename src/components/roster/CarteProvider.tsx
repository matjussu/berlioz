// UNE CARTE PROVIDER - le dépliant partagé par les trois sections des Réglages.
//
// L'écran range MCP, connecteurs et plugins en cartes par marque. Cette carte
// est la même partout : sans ça, trois listes voisines auraient trois façons de
// se replier, et le geste ne serait plus le même d'une section à l'autre.
//
// DEUX CHOIX QUI NE SONT PAS DE STYLE :
//
// 1. L'OUVERTURE EST UN ÉTAT LOCAL, FIGÉ AU MONTAGE. `ouvertParDefaut` n'est lu
//    qu'à l'initialisation du useState. S'il était relu à chaque rendu, décocher
//    le dernier item d'un groupe le replierait pendant qu'on le regarde - le
//    panneau bougerait tout seul en réponse à un geste qui ne le demandait pas.
//
// 2. PAS DE <details>. C'eût été plus court, mais React re-synchronise
//    l'attribut `open` à chaque rendu : après une bascule (qui provoque un
//    rendu), le dépliant serait ramené à son état de départ. Un bouton avec
//    aria-expanded coûte quelques lignes de plus et se comporte, lui, comme
//    l'utilisateur l'a laissé.
//
// Le compte est TOUJOURS visible, replié comme déplié : la première chose qu'on
// veut savoir d'une carte fermée est si elle contient quelque chose d'attribué à
// cet agent. Le cacher derrière le dépli obligerait à ouvrir chaque carte pour
// répondre à la question que l'écran est censé rendre évidente.

import { useId, useState } from "react";
import { IconeProvider } from "./icones-provider";

export function CarteProvider({
  provider,
  nom,
  nbItems,
  nbActifs,
  ouvertParDefaut,
  children,
}: {
  provider: string;
  nom: string;
  nbItems: number;
  nbActifs: number;
  ouvertParDefaut: boolean;
  children: React.ReactNode;
}) {
  // Figé au montage : voir (1) ci-dessus.
  const [ouvert, setOuvert] = useState(ouvertParDefaut);
  const idContenu = useId();

  return (
    <div
      data-carte-provider={provider}
      data-ouvert={ouvert ? "oui" : "non"}
      data-actifs={nbActifs}
      className="border border-rk-line"
    >
      <button
        type="button"
        aria-expanded={ouvert}
        aria-controls={idContenu}
        onClick={() => setOuvert((o) => !o)}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-rk-sel"
      >
        {/* Chevron en CSS pur : une rotation, pas deux glyphes a maintenir. */}
        <span
          aria-hidden="true"
          className={[
            "flex-none text-[10px] leading-none text-rk-faint transition-transform duration-150",
            ouvert ? "rotate-90" : "",
          ].join(" ")}
        >
          ▶
        </span>
        <IconeProvider
          provider={provider}
          taille={15}
          className={nbActifs > 0 ? "text-rk-bright" : "text-rk-faint"}
        />
        <span className={`flex-1 text-[12.5px] ${nbActifs > 0 ? "text-rk-bright" : "text-rk-mid"}`}>
          {nom}
        </span>
        {/* Le compte, lisible carte fermee : c'est la question qu'on se pose
            avant d'ouvrir. La fraction n'apparait que lorsqu'une PARTIE du
            groupe est attribuee - le seul cas ou deux nombres disent quelque
            chose. "0 / 3" mettrait un zero en avant sur toutes les cartes non
            attribuees, qui sont la majorite ; "3 / 3" repeterait le meme
            nombre deux fois. */}
        <span className="flex-none text-[11px] text-rk-ghost">
          {nbActifs > 0 && nbActifs < nbItems ? `${nbActifs} / ${nbItems}` : nbItems}
        </span>
      </button>

      {ouvert && (
        <div id={idContenu} className="border-t border-rk-line">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * L'en-tête d'une section de l'écran (MCP, Connecteurs, Plugins, Skills).
 * Rendue ici et non dans chaque composant : quatre sections voisines doivent
 * porter le même titre, le même compte et le même espacement, sinon la page se
 * lit comme quatre écrans empilés - ce qu'elle était avant cette refonte.
 */
export function SectionReglage({
  titre,
  compte,
  enTete,
  children,
}: {
  titre: string;
  compte?: string | null;
  enTete?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline gap-3">
        <span className="rk-libelle">{titre}</span>
        {compte && <span className="rk-libelle-fin">{compte}</span>}
      </div>
      {enTete}
      <div className="flex flex-col gap-1.5">{children}</div>
    </section>
  );
}
