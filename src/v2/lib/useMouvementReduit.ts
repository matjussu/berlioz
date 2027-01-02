// Le poste demande-t-il moins de mouvement ? Suivi en direct : le réglage peut changer fenêtre ouverte.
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
