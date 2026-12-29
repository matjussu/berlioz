// Le ciel en bandes, comme lib/ciel.mjs, mais tramées en pixels : à chaque changement de
// couleur, trois rangées de carreaux passent de l'une à l'autre.

import { PALETTES_CIEL, etatCiel, variablesCiel } from "../lib/ciel.mjs";

type EtatCiel = ReturnType<typeof etatCiel>;
type Bande = [couleur: string, fin: number];

/** Le jour, une fois la fenêtre en sombre : les mêmes bandes en bleu nuit. */
const JOUR_SOMBRE: Bande[] = [["#0F1E3A", 30], ["#142849", 60], ["#1A3359", 85], ["#213F6B", 100]];

/** Le côté d'un motif, en pixels : deux carreaux. */
const M = 8;

export function fondTrame(bandes: Bande[]): string {
  const rangees = bandes.slice(0, -1).flatMap(([haut, fin], i) => {
    const bas = bandes[i + 1][0];
    // Un pourcentage de position se compte sur la hauteur moins le motif : on rajoute sa part.
    const y = (rang: number) => `0 calc(${fin}% + ${Math.round((rang * M + (fin / 100) * M) * 10) / 10}px) / ${M}px ${M}px repeat-x`;
    return [
      `conic-gradient(from 90deg at 50% 50%, ${bas} 0 25%, transparent 0) ${y(-2)}`,
      `repeating-conic-gradient(${bas} 0 25%, transparent 0 50%) ${y(-1)}`,
      `conic-gradient(from 270deg at 50% 50%, ${haut} 0 25%, transparent 0) ${y(0)}`,
    ];
  });
  const franches = bandes.map(([couleur, fin], i) => `${couleur} ${i ? bandes[i - 1][1] : 0}% ${fin}%`);
  return [...rangees, `linear-gradient(180deg, ${franches.join(", ")})`].join(", ");
}

/** Ce que le ciel pose sur lui-même : un fond pour le clair, un pour le sombre, que v2.css choisit. */
export const styleCiel = (etat: EtatCiel): Record<string, string> => {
  const bandes = PALETTES_CIEL[etat].bandes as Bande[];
  return {
    ...variablesCiel(etat),
    "--ciel-fond": fondTrame(bandes),
    "--ciel-fond-sombre": fondTrame(etat === "jour" ? JOUR_SOMBRE : bandes),
  };
};
