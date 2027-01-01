// La ligne du sismographe est la ligne de courant de l'agent : en tirets quand il est éteint, parcourue
// quand il démarre, elle se remplit quand il est prêt et se vide quand il s'éteint.

import { useEffect, useState } from "react";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { estAllume } from "./agents";
import type { EtatAgent, FicheAgent } from "./types";

export type Courant = "eteint" | "demarre" | "arrive" | "extinction";

const EXTINCTION_MS = 600;
/** La ligne qui se remplit, puis l'essai des cinq barres (v2.css). */
const ARRIVEE_MS = 1400;

/** Les agents, ceux qui viennent de s'éteindre tels qu'ils étaient : ils gardent leur place le temps que
 *  leur ligne se vide, puis prennent celle d'un éteint, ou quittent la liste. */
export function useExtinctions(agents: FicheAgent[]): { vus: FicheAgent[]; partants: ReadonlySet<string> } {
  const reduit = useMouvementReduit();
  const [avant, setAvant] = useState(agents);
  const [partants, setPartants] = useState<FicheAgent[]>([]);
  if (agents !== avant) {
    setAvant(agents);
    const neufs = agents.flatMap((a) => (a.etat === "eteint" ? avant.filter((b) => b.nom === a.nom && estAllume(b) && b.etat !== "demarre") : []));
    if (neufs.length && !reduit) setPartants([...partants.filter((p) => !neufs.some((n) => n.nom === p.nom)), ...neufs]);
  }
  useEffect(() => {
    if (!partants.length) return;
    const id = window.setTimeout(() => setPartants([]), EXTINCTION_MS);
    return () => window.clearTimeout(id);
  }, [partants]);
  // Rallumé entre-temps, il n'est plus partant.
  const encore = partants.filter((p) => agents.some((a) => a.nom === p.nom && a.etat === "eteint"));
  return {
    vus: encore.length ? agents.map((a) => encore.find((p) => p.nom === a.nom) ?? a) : agents,
    partants: new Set(encore.map((p) => p.nom)),
  };
}

/** Vrai un instant, quand un agent qu'on a vu démarrer devient prêt. Jamais au premier rendu. */
export function useArrivee(etat: EtatAgent): boolean {
  const [avant, setAvant] = useState(etat);
  const [arrive, setArrive] = useState(false);
  if (etat !== avant) {
    setAvant(etat);
    const pret = etat === "libre" || etat === "travaille";
    // Il peut se mettre au travail avant la fin : la ligne finit de se remplir.
    setArrive(pret && (arrive || avant === "demarre"));
  }
  useEffect(() => {
    if (!arrive) return;
    const id = window.setTimeout(() => setArrive(false), ARRIVEE_MS);
    return () => window.clearTimeout(id);
  }, [arrive]);
  return arrive;
}
