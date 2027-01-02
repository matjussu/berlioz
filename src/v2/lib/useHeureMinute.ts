// L'heure du poste, la même partout : le ciel, la date et les créneaux lisent `t`, jamais une autre horloge.
import { useEffect, useState } from "react";

/** Heures et minutes, remises à l'heure toutes les 20 s. */
export function useHeureMinute(): { hh: string; mm: string; t: number } {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);
  const d = new Date(t);
  return {
    hh: String(d.getHours()).padStart(2, "0"),
    mm: String(d.getMinutes()).padStart(2, "0"),
    t,
  };
}
