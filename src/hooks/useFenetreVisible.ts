// LA FENETRE EST-ELLE VISIBLE ?
//
// Une animation que personne ne voit est un cout sans information : la spec de
// la refonte V7 (§2, fluidite) arrete les animations continues quand la fenetre
// est cachee (`visibilitychange`), sur toutes les surfaces. Premier consommateur :
// le rideau de chargement (lot 0b-2). Second : le ciel de l'accueil (lot 1a).
// Le hook est sorti du rideau au second : deux copies auraient diverge.

import { useEffect, useState } from "react";

export function useFenetreVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== "hidden");
  useEffect(() => {
    const suivre = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", suivre);
    return () => document.removeEventListener("visibilitychange", suivre);
  }, []);
  return visible;
}
