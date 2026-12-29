// Ce qu'un lecteur d'écran doit entendre sans aller le chercher : un agent qui t'attend ou
// qui s'est arrêté, le service coupé puis revenu. Une seule zone, toujours là : une zone
// posée avec son texte n'est pas lue partout.

import { nomDe, phraseReprise } from "./agents.ts";
import type { FicheAgent } from "./types";

type Vu = Pick<FicheAgent, "nom" | "nom_affiche" | "etat" | "question" | "interruption">;

/** Ce qui vient de changer d'important, en phrases. Rien au premier regard. */
export function nouvelles(avant: Vu[] | null, apres: Vu[], maintenant: number): string[] {
  if (!avant) return [];
  return apres.flatMap((a) => {
    const b = avant.find((x) => x.nom === a.nom);
    if (a.etat === "t-attend" && (b?.etat !== "t-attend" || b.question !== a.question)) return [`${nomDe(a)} is waiting for you.${a.question ? ` ${a.question}` : ""}`];
    if (a.etat !== "interrompu" || a.interruption?.expliquee === false) return [];
    const reprise = phraseReprise(a.interruption, maintenant);
    if (b?.etat !== "interrompu" || b.interruption?.expliquee === false)
      // Un essai raté n'est pas un arrêt neuf : le premier a été dit, le renoncement le sera.
      return (a.interruption?.essai ?? 0) > 1 ? [] : [[`${nomDe(a)} stopped.`, a.interruption?.erreur, reprise && `${reprise}.`].filter(Boolean).join(" ")];
    // Le réglage remis en marche.
    if (reprise && !b.interruption?.reprise_prevue) return [`${nomDe(a)}: ${reprise}.`];
    return [];
  });
}
