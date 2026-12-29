// Ce qu'un écran lit du service, et relit quand un événement dit que ça a changé.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Service } from "./useService";

const REPIT = 300;

/** `params` et `evenements` en texte, pour qu'un rendu ne relance pas la lecture. Une autre
 *  cible demande une autre `key` : rien ici ne s'efface de l'une à l'autre. */
export function useLecture<T>(
  { client, liaison }: Pick<Service, "client" | "liaison">,
  methode: string,
  params = "{}",
  evenements = "",
) {
  /** undefined : pas encore de réponse. */
  const [valeur, setValeur] = useState<T | undefined>(undefined);
  const [erreur, setErreur] = useState<string | null>(null);
  const tour = useRef(0);
  const relire = useCallback(() => {
    const ici = (tour.current += 1);
    return client.demander<T>(methode, JSON.parse(params)).then(
      (v) => {
        if (ici !== tour.current) return;
        setValeur(v);
        setErreur(null);
      },
      (e: Error) => ici === tour.current && setErreur(e.message),
    );
  }, [client, methode, params]);
  useEffect(() => {
    if (liaison !== "branche") return;
    void relire();
    // Une clôture envoie une rafale d'événements : une seule relecture, après le dernier.
    let attente: ReturnType<typeof setTimeout> | undefined;
    const suivis = evenements.split(" ");
    const fin = client.ecouter(({ event }) => {
      if (!suivis.includes(event)) return;
      clearTimeout(attente);
      attente = setTimeout(() => void relire(), REPIT);
    });
    return () => {
      clearTimeout(attente);
      fin();
      tour.current += 1;
    };
  }, [client, liaison, relire, evenements]);
  return { valeur, erreur, relire };
}
