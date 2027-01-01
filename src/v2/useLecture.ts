// Ce qu'un écran lit du service, et relit quand un événement dit que ça a changé.

import { useCallback, useEffect, useRef, useState } from "react";
import { neSeRelitPlus } from "./mission";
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
  const [lu, setLu] = useState("");
  const tour = useRef(0);
  const relire = useCallback(() => {
    const ici = (tour.current += 1);
    return client.demander<T>(methode, JSON.parse(params)).then(
      (v) => {
        if (ici !== tour.current) return;
        setValeur(v);
        setErreur(null);
        setLu(new Date().toISOString());
      },
      // Une coupure n'est pas une erreur de l'écran : il garde ce qu'il montrait.
      (e: Error) => ici === tour.current && client.liaison === "branche" && setErreur(e.message),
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
  const jamaisLu = liaison === "coupe" && valeur === undefined;
  const raison = jamaisLu ? "Not read yet. It will be once Berlioz is back." : erreur;
  /** Ce qu'un écran dit de l'échec : s'il montre encore la dernière lecture, il dit aussi son heure. */
  const avis = raison && valeur !== undefined ? neSeRelitPlus(lu, Date.now(), raison) : raison;
  return { valeur, erreur: raison, avis, lu, relire };
}
