// La fenêtre est-elle visible ? Une animation que personne ne voit s'arrête.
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
