// BANDE D'ACTIVITE D'UN AGENT.
//
// Ce n'est PAS un chronometre (intention de Matteo, 25/07). Le but est de voir
// d'un coup d'oeil quel agent tourne, depuis quand, et ce qu'il fait. Aucune
// duree n'est calculee, aucun taux, aucune moyenne : on place des instants
// mesures sur une fenetre.
//
// TROIS MOTIFS, et le troisieme n'est pas un ornement :
//   vers le HAUT, plein    il ecrit
//   vers le BAS, fin       il lit
//   A CHEVAL, creux        il delegue
//
// Le motif de delegation existe parce que les outils d'un sous-agent ne
// remontent pas un par un : le moteur ne voit qu'un compteur. Sans lui, la
// bande serait PLATE pendant qu'un agent fait travailler un sous-agent a plein
// regime - et une bande plate veut dire "arrete" dans ce langage. Ce serait le
// faux vert que le projet traque depuis une semaine. Le creux dit "il se passe
// quelque chose que je ne peux pas detailler", ce qui est vrai.
//
// QUATRIEME ETAT, hors motifs : AUCUN JOURNAL. Un agent dont on n'a jamais
// rien observe ne se rend pas comme un agent au repos - il prend la hachure du
// non-mesure, la meme que partout ailleurs dans l'application.

import { useMemo } from "react";
import type { ActiviteView } from "@/lib/agentHost";
import { maintenant as horlogeMaintenant } from "@/lib/horloge";

/** Fenetre montree, en minutes. Le reste du journal existe, il n'est pas ici. */
const FENETRE_MIN = 10;

export function BandeActivite({
  activite,
  hauteur = 26,
  maintenant,
}: {
  activite: ActiviteView | undefined;
  hauteur?: number;
  /** Injectable pour que les captures soient deterministes. */
  maintenant?: number;
}) {
  // L'horloge du TEST, pas celle du produit : `horlogeMaintenant()` rend
  // `Date.now()` en usage et l'instant epingle sous harnais. Sans cela, cette
  // frise faisait bouger onze captures a chaque execution.
  const fin = maintenant ?? horlogeMaintenant();
  const debut = fin - FENETRE_MIN * 60_000;

  const traits = useMemo(() => {
    if (!activite?.mesure) return [];
    return activite.entrees
      .map((e) => ({ t: Date.parse(e.at), sens: e.sens }))
      .filter((e) => Number.isFinite(e.t) && e.t >= debut)
      .map((e) => ({ ...e, x: Math.min(100, Math.max(0, ((e.t - debut) / (fin - debut)) * 100)) }));
  }, [activite, debut, fin]);

  // AUCUNE MESURE. Pas une bande vide : une bande vide se lit "il n'a rien
  // fait", ce qu'on ne sait pas. La hachure dit qu'on ne sait pas.
  if (!activite?.mesure) {
    return (
      <span
        className="rk-nm-creux block w-full"
        style={{ height: hauteur }}
        title="Activité : non mesurée"
        aria-label="Activité : non mesurée"
      />
    );
  }

  return (
    <span
      className="relative block w-full"
      style={{ height: hauteur }}
      role="img"
      aria-label={
        traits.length
          ? `Activité des ${FENETRE_MIN} dernières minutes : ${traits.length} appel(s) d'outil`
          : `Aucune activité mesurée sur les ${FENETRE_MIN} dernières minutes`
      }
    >
      {/* Ligne de base : le present est a droite. */}
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-rk-line" />
      {traits.map((t, i) =>
        t.sens === "delegation" ? (
          // A cheval sur la ligne, CREUX : quelque chose se passe et on ne
          // peut pas le detailler. Volontairement different d'un plein comme
          // d'un vide.
          <span
            key={i}
            className="absolute w-[5px] border border-rk-rule bg-transparent"
            style={{ left: `${t.x}%`, top: "50%", height: hauteur * 0.62, transform: "translate(-50%,-50%)" }}
          />
        ) : t.sens === "ecriture" ? (
          <span
            key={i}
            className="absolute w-[3px] bg-rk-rule"
            style={{ left: `${t.x}%`, bottom: "50%", height: hauteur * 0.4, transform: "translateX(-50%)" }}
          />
        ) : (
          <span
            key={i}
            className="absolute w-[2px] bg-rk-dim"
            style={{ left: `${t.x}%`, top: "50%", height: hauteur * 0.3, transform: "translateX(-50%)" }}
          />
        ),
      )}
    </span>
  );
}
