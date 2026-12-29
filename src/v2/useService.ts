// L'état de la fenêtre : la liaison, les agents, le quota. Tout vient du service.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClientService, type Liaison, type Prise } from "./client";
import { adresseService } from "./connexion";
import { poserFiche, poserJauge } from "./agents";
import type { FicheAgent, Jauge, Quota, TypeAgent } from "./types";

export type Service = ReturnType<typeof useService>;

export function useService(creer?: (adresse: string) => Prise) {
  const [liaison, setLiaison] = useState<Liaison>("connexion");
  /** null tant que le service n'a jamais répondu : ni vide, ni plein. */
  const [agents, setAgents] = useState<FicheAgent[] | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const refCreer = useRef(creer);
  const client = useMemo(
    () =>
      new ClientService({
        adresse: adresseService,
        creer: refCreer.current ?? ((a) => new WebSocket(a) as unknown as Prise),
      }),
    [],
  );

  useEffect(() => {
    const lister = () =>
      client
        .demander<FicheAgent[]>("agents.lister")
        .then((l) => {
          setAgents(l);
          setErreur(null);
          const q = l.find((a) => a.jauge?.quota)?.jauge?.quota;
          if (q) setQuota((avant) => avant ?? q);
        })
        .catch((e: Error) => setErreur(e.message));
    const finLiaison = client.suivreLiaison((l) => {
      setLiaison(l);
      if (l === "branche") void lister();
    });
    const finEvenements = client.ecouter(({ event, params }) => {
      if (event === "agent.change") {
        const fiche = params.agent as FicheAgent;
        setAgents((l) => (l ? poserFiche(l, fiche) : l));
      } else if (event === "agent.jauge") {
        const { nom, ...jauge } = params as unknown as Jauge & { nom: string };
        setAgents((l) => (l ? poserJauge(l, nom, jauge) : l));
        if (jauge.quota) setQuota(jauge.quota);
      }
    });
    client.demarrer();
    return () => {
      finLiaison();
      finEvenements();
      client.arreter();
    };
  }, [client]);

  /** Demande un geste sur un agent et pose la fiche que le service rend. */
  const geste = useCallback(
    async (methode: string, params: Record<string, unknown>) => {
      try {
        const fiche = await client.demander<FicheAgent>(methode, params);
        setAgents((l) => poserFiche(l ?? [], fiche));
        setErreur(null);
        return fiche;
      } catch (e) {
        setErreur((e as Error).message);
        return null;
      }
    },
    [client],
  );

  return {
    client,
    liaison,
    agents,
    quota,
    erreur,
    oublierErreur: useCallback(() => setErreur(null), []),
    ouvrir: useCallback((type: TypeAgent = "travail") => geste("agent.ouvrir", { type }), [geste]),
    eteindre: useCallback((nom: string) => geste("agent.eteindre", { nom }), [geste]),
    rallumer: useCallback((nom: string) => geste("agent.rallumer", { nom }), [geste]),
  };
}
