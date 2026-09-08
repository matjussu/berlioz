// BARRE HAUTE : les quatre onglets, le quota, l'heure.
//
// C'est la seule navigation de premier rang. Les planches en montrent deux
// onglets ; l'arbitrage du 25/07 en pose quatre, REGLAGES absorbant les
// surfaces rares (canaux, assistant, rituels, regles, vue mobile, import,
// creation d'agent) plutot que de les laisser dans une colonne laterale ou
// elles n'avaient aucun rapport avec les agents qu'elle listait.
//
// LE COMPTEUR DE DECISIONS EST EN VERMILLON, et c'est le seul de cette barre :
// c'est la seule chose ici sur laquelle on peut agir. Le quota informe, l'heure
// informe, les onglets se parcourent. Une decision attend.
//
// L'HEURE EST LA VRAIE HEURE. Elle passe par l'horloge epinglable pour que les
// captures soient comparables, mais ce mecanisme est inerte hors harnais : en
// usage, cet affichage est celui de la pendule du poste.

import { useEffect, useState } from "react";
import type { QuotaView } from "@/lib/agentHost";
import { maintenant } from "@/lib/horloge";
import { JaugeQuota } from "./JaugeQuota";

export type Onglet = "accueil" | "planning" | "graphe" | "projets" | "reglages";

const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: "accueil", libelle: "Accueil" },
  { id: "planning", libelle: "Planning" },
  { id: "graphe", libelle: "Graphe" },
  { id: "projets", libelle: "Projets" },
  { id: "reglages", libelle: "Réglages" },
];

function Horloge() {
  const [t, setT] = useState(() => maintenant());
  useEffect(() => {
    // Une pendule se remet a l'heure a la minute, pas a la seconde : afficher
    // les secondes obligerait a repeindre soixante fois plus souvent pour une
    // information que personne ne lit sur cet ecran.
    const id = setInterval(() => setT(maintenant()), 20_000);
    return () => clearInterval(id);
  }, []);
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return (
    // `data-horloge` : le SEUL element non deterministe de cette barre. Il
    // porte une marque pour qu'une capture de reference puisse le masquer -
    // sans elle, toute baseline incluant la barre haute echouerait a la minute
    // suivante, et on prendrait l'habitude de la regenerer sans la lire. C'est
    // le defaut mesure le 01/08 sur la baseline du panneau « vue mobile ».
    <span
      data-horloge
      className="text-[17px] font-bold tracking-[-0.03em] text-rk-bright tabular-nums"
    >
      {hh}
      {/* Le deux-points en vermillon vient des planches : c'est la seule
          etincelle de couleur de la barre. Il passe par le vermillon de TEXTE
          (assombri pour le papier clair) et non par l'aplat : mesure du 26/07,
          le vermillon d'aplat en texte donne 2,92:1, sous le seuil AA. Garder
          l'intention de la planche sans garder son illisibilite. */}
      <span className="text-rk-accent-txt">:</span>
      {mm}
    </span>
  );
}

export function BarreHaute({
  onglet,
  decisions,
  agentsArretes,
  agentsTotal,
  quota,
  onOnglet,
}: {
  onglet: Onglet;
  /** Nombre de decisions en attente. Zero est une MESURE : la file est vide. */
  decisions: number;
  agentsArretes: number;
  agentsTotal: number;
  quota: QuotaView | null;
  onOnglet: (o: Onglet) => void;
}) {
  return (
    // `data-surface="barre-haute"` remplace `data-surface="colonne"` comme
    // prise de verification "l'application est montee et le moteur a repondu".
    // La colonne laterale a disparu avec ce lot ; quinze vecteurs l'attendaient.
    // La barre haute est son equivalent EXACT sur ce point : elle ne se rend
    // que lorsque le moteur a repondu et qu'au moins un agent existe.
    <header
      data-surface="barre-haute"
      className="flex h-[52px] flex-none items-stretch border-b border-rk-rule bg-rk-header"
    >
      <div className="flex items-center px-5">
        <span className="rk-libelle-fort">Berlioz</span>
      </div>

      <nav className="flex items-stretch" aria-label="Navigation principale">
        {ONGLETS.map((o) => {
          const actif = o.id === onglet;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onOnglet(o.id)}
              aria-current={actif ? "page" : undefined}
              className={[
                "flex items-center gap-2.5 border-l border-rk-line px-4 text-[10px] tracking-[0.14em] uppercase transition-colors duration-100",
                actif
                  ? "bg-rk-act text-rk-act-fg"
                  : "text-rk-dim hover:bg-rk-sel hover:text-rk-bright",
                o.id === "reglages" ? "border-r" : "",
              ].join(" ")}
            >
              {o.libelle}
              {/* Le compteur n'apparait QUE s'il y a quelque chose a decider.
                  Un "0" en vermillon permanent finirait par ne plus rien dire,
                  et un badge gris dirait "il n'y a rien" avec l'insistance de
                  quelque chose qui compte. */}
              {o.id === "accueil" && decisions > 0 && (
                <span className="bg-rk-accent px-1.5 text-[10px] font-bold text-rk-accent-fg">
                  {decisions}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* QUOTA : indicateur GLOBAL, a sa place en barre haute comme dans les
          planches. Il descend de la colonne laterale, ou il faisait croire a
          une valeur par agent. */}
      <div className="flex flex-1 items-center justify-center px-6">
        <JaugeQuota quota={quota} />
      </div>

      <div className="flex items-center gap-6 px-5">
        <span className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="text-[17px] font-bold tracking-[-0.03em] text-rk-bright tabular-nums">
            {agentsArretes}/{agentsTotal}
          </span>
          <span className="rk-libelle-fin">à l'arrêt</span>
        </span>
        <Horloge />
      </div>
    </header>
  );
}
