// CHIP D'ETAT - le langage 1l du canva, cable aux etats REELS de l'application.
//
// Le canva (`docs/conception/maquette-v7/berlioz-panneau-agent-canva.html`,
// figure 1l) montre neuf badges. Ce ne sont pas neuf decorations : ce sont les
// neuf situations qu'un agent peut occuper, et la maquette les nomme
// exactement comme le moteur - "9 etats : demarrage, au repos, en cours,
// erreur, arrete, moteur non demarre, quota, endormi (≠ arrete), en file
// (plafond d'agents eveilles)".
//
// SIX VIENNENT DU CONTRAT DE STATUT (`status-agent.mjs`, source unique, sous
// contrat d'exhaustivite) et de l'etat fin derive (`etat-agent.mjs`) :
// demarrage, au repos, en cours, erreur, arrete, endormi, en file. Les deux
// derniers - moteur non demarre, quota atteint - ne sont PAS des etats d'agent :
// ce sont des etats de la FENETRE, portes par `states.tsx`. Ils vivent quand
// meme dans ce vocabulaire parce que le canva les met dans la meme rangee, et
// parce qu'un ecran qui les dessinerait autrement les ferait passer pour autre
// chose.
//
// LE TYPAGE EST LE VERROU. `ETATS` est un `Record<CleEtat, ...>` : ajouter un
// etat au vocabulaire sans lui donner une forme fait rougir tsc. C'est le meme
// patron que `STATUS_LABEL` dans AgentPane - le seul qui tienne sans vecteur.
//
// LA COULEUR N'EST JAMAIS SEULE (regle a11y du systeme, et regle de lecture a
// 16 px). Chaque etat se distingue aussi au TRAIT (plein / tirets), a la
// TEXTURE (unie / hachuree) et a la PUCE (carre plein / carre creux) - les
// classes vivent dans `@layer components` de index.css, pas ici.
//
// LA PAUSE (ordre 2026-09-15-2053, decision de Matteo). Le canva distinguait
// "endormi (≠ arrete)". Les deux se lisent desormais "En pause", sous UNE forme :
// la hachure, l'entre-deux, qui etait celle de l'endormi. Garder deux textures
// sous un meme mot aurait conserve une distinction que plus rien n'explique. Les
// CLES restent separees (la donnee l'est). Et un crash ne se lit pas "En pause" :
// une sortie en echec prend la forme de l'erreur (ChipEtatAgent, `sante`).

import { STATUS } from "@/lib/status-agent.mjs";
import type { AgentStatus } from "@/lib/agentHost";
import { statutAffiche } from "@/lib/etat-agent.mjs";

/** Le vocabulaire, ferme. Les cinq statuts du contrat, les deux etats fins,
 *  et les deux etats de fenetre que le canva range dans la meme famille. */
export type CleEtat =
  | "starting"
  | "idle"
  | "working"
  | "stopped"
  | "error"
  | "endormi"
  | "en-file"
  | "moteur-eteint"
  | "quota-atteint";

type Forme = {
  libelle: string;
  /** Classe de variante ; vide = le rang ordinaire (cadre plein, fond papier). */
  variante: string;
  /** `plein` = ca vit, `creux` = ca ne vit pas, `aucune` = la texture parle. */
  puce: "plein" | "creux" | "aucune";
};

const ETATS: Record<CleEtat, Forme> = {
  // DEMARRAGE : la puce est pleine (le processus existe deja) mais le badge
  // reste au rang ordinaire - il n'a pas encore de quoi travailler.
  [STATUS.STARTING]: { libelle: "Démarrage", variante: "", puce: "plein" },
  // AU REPOS : vivant et disponible. Estompe, parce qu'il n'y a rien a
  // regarder - c'est la difference entre "disponible" et "en train de".
  [STATUS.IDLE]: { libelle: "Au repos", variante: "opacity-70", puce: "creux" },
  // EN COURS : le seul plein d'encre. C'est ce qui doit sauter aux yeux dans
  // une colonne de huit agents.
  [STATUS.WORKING]: { libelle: "En cours", variante: "rk-chip-etat--plein", puce: "plein" },
  // EN PAUSE (un arret ordinaire) : meme forme que l'endormi, ci-dessous. Il
  // portait le cadre en TIRETS de la prise debranchee jusqu'a la fusion.
  [STATUS.STOPPED]: { libelle: "En pause", variante: "rk-chip-etat--dodo", puce: "aucune" },
  // ERREUR : plein d'orange. L'orange marque ce sur quoi on peut agir, et une
  // erreur appelle un geste - c'est le seul etat d'agent qui y a droit.
  [STATUS.ERROR]: { libelle: "Erreur", variante: "rk-chip-etat--alerte", puce: "plein" },
  // EN PAUSE (un endormi) : hachure. Il a rendu sa RAM et se reveille au premier
  // message - ni un arret franc ni une activite, et la texture dit cet entre-deux
  // mieux qu'un troisieme gris.
  endormi: { libelle: "En pause", variante: "rk-chip-etat--dodo", puce: "aucune" },
  // EN FILE : vivant en intention, arrete en fait. Cadre ordinaire, puce
  // creuse ; la position est ajoutee par l'appelant au libelle.
  "en-file": { libelle: "En file", variante: "", puce: "creux" },
  "moteur-eteint": { libelle: "Moteur non démarré", variante: "rk-chip-etat--coupe", puce: "creux" },
  "quota-atteint": { libelle: "Quota atteint", variante: "rk-chip-etat--quota", puce: "aucune" },
};

export function ChipEtat({
  etat,
  suffixe,
  titre,
  className = "",
}: {
  etat: CleEtat;
  /** Precision collee au libelle ("· 2e" pour une position de file). */
  suffixe?: string | null;
  titre?: string;
  className?: string;
}) {
  const f = ETATS[etat];
  const texte = suffixe ? `${f.libelle} · ${suffixe}` : f.libelle;
  return (
    <span
      data-etat={etat}
      className={`rk-chip-etat ${f.variante} ${className}`}
      title={titre ?? texte}
    >
      {f.puce !== "aucune" && (
        <span aria-hidden="true" className={f.puce === "plein" ? "rk-chip-sq" : "rk-chip-sqh"} />
      )}
      {/* Le libelle est le DERNIER enfant : les deux variantes texturees
          (quota, endormi) lui posent un fond de papier pour qu'il reste lisible
          par-dessus la hachure, et elles le ciblent par `> span:last-child`. */}
      <span>{texte}</span>
    </span>
  );
}

/**
 * L'etat d'un agent, derive de la MEME source que partout ailleurs :
 * `statutAffiche` (etat-agent.mjs, module pur et teste). Ce composant ne
 * re-derive rien - il ne fait que choisir la forme du badge. `sante` est
 * `observed.health.state` : sans elle, un crash se lirait "En pause".
 */
export function ChipEtatAgent({
  agent,
  sante = null,
  className = "",
}: {
  agent: AgentStatus;
  sante?: string | null;
  className?: string;
}) {
  const e = statutAffiche(agent, { sante });
  if (e.sortie) return <ChipEtat etat={STATUS.ERROR} className={className} />;
  if (e.cle === "en-file") {
    return (
      <ChipEtat
        etat="en-file"
        suffixe={e.position != null ? `${e.position}e` : null}
        className={className}
      />
    );
  }
  if (e.cle === "endormi") return <ChipEtat etat="endormi" className={className} />;
  return <ChipEtat etat={agent.status} className={className} />;
}
