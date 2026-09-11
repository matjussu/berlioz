// LE POSTE DEMANDE-T-IL MOINS DE MOUVEMENT ?
//
// `prefers-reduced-motion`, suivi en direct : le reglage du poste peut changer
// pendant qu'une transition est a l'ecran. La spec de la refonte V7 (§2,
// fluidite) coupe franc toute animation sous ce reglage. Premier consommateur :
// le rideau de chargement (lot 0b-2). Second : le bandeau d'accord de l'accueil
// (lot 1b). Le hook est sorti du rideau au second, comme `useFenetreVisible` au
// lot 1a : deux copies auraient diverge.

import { useEffect, useState } from "react";

export function useMouvementReduit(): boolean {
  const [reduit, setReduit] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const suivre = () => setReduit(mq.matches);
    mq.addEventListener("change", suivre);
    return () => mq.removeEventListener("change", suivre);
  }, []);
  return reduit;
}
