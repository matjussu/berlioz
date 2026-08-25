import { useEffect, useState } from "react";
import { maintenant } from "@/lib/horloge";

/**
 * L'heure courante (ms), relue à intervalle régulier pour animer les durées "en
 * direct" (fil enrichi, Lot 6 : durée du tour, âge d'une commande bash qui
 * tourne). Passe par `maintenant()` (horloge épinglable) : sous le harnais de
 * vérification l'heure est figée, donc le rendu reste déterministe ; en usage
 * réel, `maintenant()` rend Date.now() et le compteur avance.
 *
 * L'intervalle par défaut d'une seconde suffit à un affichage de durée à la
 * seconde ; le timer est nettoyé au démontage (pas de fuite).
 */
export function useMaintenant(intervalMs = 1000): number {
  const [now, setNow] = useState(() => maintenant());
  useEffect(() => {
    const id = setInterval(() => setNow(maintenant()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
