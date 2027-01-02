// L'état de la fenêtre : la liaison, les agents, le quota. Tout vient du service.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClientService, type Liaison, type Prise } from "./client";
import { adresseService, motifCoupure, type Motif } from "./connexion";
import { cleArete, type Pulse } from "./lib/pulse-graphe";
import { conclure, poserFiche, poserGeste, poserJauge } from "./agents";
import type { Alerte } from "./avis";
import type { Pos } from "./graphe-calcul";
import { suivreVersion } from "./reprise";
import { libelleTitre, type Missions } from "./mission";
import type { Abime, EtatService, FicheAgent, Geste, Harnais, Jauge, LigneCourrier, Mission, Note, Quota, Reglages } from "./types";

export type Service = ReturnType<typeof useService>;

/** Claude Code absent ou trop ancien : on redemande, il peut être installé pendant ce temps. */
const DELAI_HARNAIS = 10_000;

/** Au-delà, la seconde fiche d'un arrêt ne viendra plus. */
const DELAI_EXPLICATION = 5000;

/** La fiche rendue par `agent.ouvrir`, avec ce qu'il faut savoir d'un dossier partagé. */
type Ouvert = FicheAgent & { avertissement?: string | null };
/** Un message remis, pour relier au graphe deux agents qui se parlent. */
export type Echange = { de: string; vers: string; at: number };
export const JOUR_MS = 86_400_000;

export function useService(creer?: (adresse: string) => Prise) {
  const [liaison, setLiaison] = useState<Liaison>("connexion");
  /** `motif` : null tant qu'aucun essai de se rebrancher n'a échoué. */
  const [coupure, setCoupure] = useState<{ depuis: number; motif: Motif | null } | null>(null);
  /** Le harnais qui empêche les agents de s'allumer, ou null. */
  const [harnaisRefuse, setHarnaisRefuse] = useState<Harnais | null>(null);
  /** null tant que le service n'a jamais répondu : ni vide, ni plein. */
  const [agents, setAgents] = useState<FicheAgent[] | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  /** null : le service ne les a pas données. */
  const [notes, setNotes] = useState<Note[] | null>(null);
  /** null : ils ne se lisent pas. undefined : pas encore lus. */
  const [reglages, setReglages] = useState<Reglages | null | undefined>(undefined);
  /** Les fiches de mission lues, par nom d'agent. */
  const [missions, setMissions] = useState<Missions>({});
  /** Les clôtures demandées ici, le temps que la fiche de mission le dise elle-même. */
  const [clotures, setClotures] = useState<string[]>([]);
  /** Les cartes du graphe posées à la main. */
  const [posees, setPosees] = useState<Record<string, Pos>>({});
  /** Les derniers messages passés, pour les carrés et les traits pleins du graphe. */
  const [passages, setPassages] = useState<Pulse[]>([]);
  const refPassage = useRef(0);
  /** Les fichiers de Berlioz qu'il n'arrive plus à lire. */
  const [abimes, setAbimes] = useState<Abime[]>([]);
  /** Les fichiers abîmés dont on a demandé la réparation, et à qui. Demandée, pas faite. */
  const [reparations, setReparations] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [alerte, setAlerte] = useState<Alerte | null>(null);
  /** Le service a été mis à jour depuis que cette page est ouverte. */
  const [perimee, setPerimee] = useState(false);
  const refVersion = useRef(suivreVersion());
  const [echanges, setEchanges] = useState<Echange[]>([]);

  const refCreer = useRef(creer);
  const client = useMemo(
    () =>
      new ClientService({
        // Une prise fournie (données d'exemple) n'a pas d'adresse : on ne cherche pas le vrai service.
        adresse: refCreer.current ? async () => "" : adresseService,
        creer: refCreer.current ?? ((a) => new WebSocket(a) as unknown as Prise),
        surEchec: () => void motifCoupure().then((motif) => setCoupure((c) => c && { ...c, motif })),
      }),
    [],
  );

  const noterEchange = (neufs: Echange[]) =>
    setEchanges((l) => [...l.filter((x) => !neufs.some((n) => cleArete(n.de, n.vers) === cleArete(x.de, x.vers))), ...neufs]);
  /** Pose la fiche d'un agent qui vient de s'ouvrir, et dit s'il partage son dossier. */
  const accueillir = useCallback(({ avertissement, ...fiche }: Ouvert): FicheAgent => {
    setAgents((l) => poserFiche(l ?? [], fiche));
    if (avertissement) setAlerte({ type: "partage", agent: fiche.nom, texte: avertissement });
    return fiche;
  }, []);

  /** Lues, elles ne sont plus abîmées. */
  const lireNotes = useCallback(
    () =>
      void client.demander<Note[]>("notes.lister").then(
        (l) => {
          setNotes(l);
          setAbimes((a) => (a.some((x) => x.quoi === "notes") ? a.filter((x) => x.quoi !== "notes") : a));
        },
        () => setNotes(null),
      ),
    [client],
  );
  useEffect(() => {
    const finCloture = (nom: string) => setClotures((l) => l.filter((n) => n !== nom));
    const suivies = new Set<string>();
    // Une fiche déjà lue reste, et dit qu'elle date. Une coupure n'est pas une fiche illisible : elle se relira au retour.
    const illisible = (nom: string) => {
      if (client.liaison === "branche") setMissions((l) => ({ ...l, [nom]: l[nom] ? { ...l[nom], perimee: true } : null }));
    };
    const lireMission = (nom: string) => {
      suivies.add(nom);
      client.demander<Mission>("mission.lire", { agent: nom }).then(
        (m) => {
          if (!m?.sections) return illisible(nom);
          setMissions((l) => ({ ...l, [nom]: { ...m, lu: new Date().toISOString() } }));
          if (m.faits?.etat !== "ouverte") finCloture(nom);
        },
        () => illisible(nom),
      );
    };
    const minuteries = new Set<number>();
    const attendreSuite = ({ nom, interruption: i }: FicheAgent) => {
      if (i?.expliquee !== false) return;
      minuteries.add(window.setTimeout(() => setAgents((l) => l && conclure(l, nom, i)), DELAI_EXPLICATION));
    };
    const lister = () =>
      client
        .demander<FicheAgent[]>("agents.lister")
        .then((l) => {
          setAgents(l);
          l.forEach(attendreSuite);
          l.filter((a) => a.mission).forEach((a) => lireMission(a.nom));
          setErreur(null);
          const q = l.find((a) => a.jauge?.quota)?.jauge?.quota;
          if (q) setQuota((avant) => avant ?? q);
        })
        .catch((e: Error) => setErreur(e.message));
    const finLiaison = client.suivreLiaison((l) => {
      setLiaison(l);
      setCoupure(l === "coupe" ? { depuis: Date.now(), motif: null } : null);
      if (l !== "branche") return;
      // Un service redémarré abandonne les clôtures en route : les fiches de mission diront où elles en sont.
      setClotures([]);
      void lister();
      lireNotes();
      client.demander<Record<string, Pos>>("graphe.lire").then((p) => setPosees(p ?? {}), () => {});
      client.demander<LigneCourrier[]>("courrier.lister", { depuis: new Date(Date.now() - JOUR_MS).toISOString() }).then(
        (l) => noterEchange([...new Map((l ?? []).filter((x) => x.remis).map((x) => [cleArete(x.de, x.vers), { de: x.de, vers: x.vers, at: Date.parse(x.heure) }])).values()]),
        () => {},
      );
      client.demander<Reglages>("reglages.lire").then(setReglages, () => setReglages(null));
    });
    const finEvenements = client.ecouter(({ event, params }) => {
      if (event === "agent.change") {
        const fiche = params.agent as FicheAgent;
        setAgents((l) => (l ? poserFiche(l, fiche) : l));
        attendreSuite(fiche);
        if (fiche.mission && !suivies.has(fiche.nom)) lireMission(fiche.nom);
        if (fiche.etat === "interrompu") finCloture(fiche.nom);
        // L'alerte d'un agent reparti, ou qui a eu sa réponse, n'a plus d'objet.
        const regle = (a: Alerte) => a.agent === fiche.nom && ((a.type === "interrompu" && fiche.etat !== "interrompu") || (a.type === "bloque-au-depart" && !["demarre", "t-attend"].includes(fiche.etat)));
        setAlerte((a) => (a && regle(a) ? null : a));
      } else if (event === "agent.retire") {
        const nom = params.nom as string;
        setAgents((l) => l && l.filter((a) => a.nom !== nom));
        setAlerte((a) => (a?.agent === nom || (a?.type === "boucle" && a.avec === nom) ? null : a));
      } else if (event === "mission.change") {
        lireMission(params.agent as string);
      } else if (event === "courrier.nouveau") {
        const { de, vers, remis } = params.ligne as LigneCourrier;
        // Un carré est un message arrivé : ni un refusé, ni un accepté resté en route.
        if (remis) {
          const id = String((refPassage.current += 1));
          setPassages((l) => [...l.slice(-39), { id, from: de, to: vers, at: Date.now() }]);
          noterEchange([{ de, vers, at: Date.now() }]);
        }
      } else if (event === "alerte") {
        const agent = params.agent as FicheAgent;
        if (params.type === "compte-rendu-incomplet") finCloture(agent.nom);
        const type = params.type as Alerte["type"];
        if (type === "boucle") setAlerte({ type, agent: agent.nom, avec: (params.avec as FicheAgent).nom, reponses: Number(params.reponses) });
        else if (type === "compte-rendu-incomplet") setAlerte({ type, agent: agent.nom, manque: ((params.manque as string[] | undefined) ?? []).map(libelleTitre) });
        else if (type === "message-non-remis" || type === "bloque-au-depart") setAlerte({ type, agent: agent.nom });
        // Un arrêt se lit aussi sur la ligne de l'agent : il ne chasse pas une alerte qui n'est écrite qu'ici.
        else if (type === "interrompu") setAlerte((a) => (a && a.type !== "interrompu" ? a : { type, agent: agent.nom }));
      } else if (event === "agent.jauge") {
        const { nom, ...jauge } = params as unknown as Jauge & { nom: string };
        setAgents((l) => (l ? poserJauge(l, nom, jauge) : l));
        if (jauge.quota) setQuota(jauge.quota);
      } else if (event === "agent.activite") {
        const { nom, ...geste } = params as unknown as Geste & { nom: string };
        setAgents((l) => (l ? poserGeste(l, nom, geste) : l));
      } else if (event === "reglages.change") {
        setReglages(params.reglages as Reglages);
      } else if (event === "fichier.abime") {
        const neuf = params as unknown as Abime;
        setAbimes((l) => [...l.filter((a) => a.fichier !== neuf.fichier), neuf]);
        // Ce qui est à l'écran n'est plus ce que le service tient : rien ne s'y coche ni ne s'y ajoute.
        if (neuf.quoi === "notes") setNotes(null);
      } else if (event === "graphe.change") {
        setPosees((params.positions as Record<string, Pos> | undefined) ?? {});
      } else if (event === "notes.change") {
        setNotes(params.notes as Note[]);
      }
    });
    client.demarrer();
    return () => {
      finLiaison();
      finEvenements();
      minuteries.forEach((id) => window.clearTimeout(id));
      client.arreter();
    };
  }, [client]);

  /** Claude Code convient-il, et quels fichiers sont abîmés. */
  const lireEtat = useCallback(
    () =>
      client.demander<EtatService>("service.etat").then(
        (e) => {
          if (e) setPerimee(refVersion.current(e));
          setHarnaisRefuse(e?.harnais.find((h) => !h.convient) ?? null);
          setAbimes(e?.abimes ?? []);
        },
        () => {},
      ),
    [client],
  );
  const refuse = !!harnaisRefuse;
  useEffect(() => {
    if (liaison !== "branche") return;
    void lireEtat();
    if (!refuse) return;
    const id = window.setInterval(lireEtat, DELAI_HARNAIS);
    return () => window.clearInterval(id);
  }, [lireEtat, liaison, refuse]);

  /** Demande un geste sur un agent et pose la fiche que le service rend. */
  const geste = useCallback(
    async (methode: string, params: Record<string, unknown>) => {
      try {
        const fiche = accueillir(await client.demander<Ouvert>(methode, params));
        setErreur(null);
        return fiche;
      } catch (e) {
        setErreur((e as Error).message);
        return null;
      }
    },
    [client, accueillir],
  );

  /** Ouvre un agent que l'utilisateur garde, ou dit pourquoi non. Sans dossier, Berlioz lui en crée un. */
  const ouvrirPersistant = useCallback(
    (type: "principal" | "persistant", nom: string, dossier: string) =>
      client.demander<Ouvert>("agent.ouvrir", { type, ...(nom ? { nom_affiche: nom } : {}), ...(dossier ? { dossier } : {}) }).then(
        (o) => ({ fiche: accueillir(o) }),
        (e: Error) => ({ refus: e.message }),
      ),
    [client, accueillir],
  );

  /** Un geste dont le refus se lit là où il est fait ; null quand il est passé. */
  const essayer = useCallback(
    (methode: string, params: Record<string, unknown>) =>
      client.demander<FicheAgent | null>(methode, params).then(
        (fiche) => {
          if (fiche) setAgents((l) => poserFiche(l ?? [], fiche));
          return null;
        },
        (e: Error) => e.message,
      ),
    [client],
  );

  const terminer = useCallback(
    async (nom: string) => {
      setClotures((l) => (l.includes(nom) ? l : [...l, nom]));
      try {
        await client.demander("mission.terminer", { agent: nom });
      } catch (e) {
        setClotures((l) => l.filter((n) => n !== nom));
        setErreur((e as Error).message);
      }
    },
    [client],
  );

  const poserCarte = useCallback(
    (nom: string, { x, y }: Pos) => {
      setPosees((l) => ({ ...l, [nom]: { x, y } }));
      client.demander("graphe.placer", { nom, x, y }).catch((e: Error) => setErreur(e.message));
    },
    [client],
  );

  /** Écrit les clés données ; rend la raison d'un refus, ou null. Le refus se lit à côté du champ. */
  const ecrireReglages = useCallback(
    (cles: Partial<Reglages>) =>
      client.demander<Reglages>("reglages.ecrire", cles).then(
        (r) => {
          setReglages(r);
          return null;
        },
        (e: Error) => e.message,
      ),
    [client],
  );

  /** L'agent principal prend son nom et son dossier dans les réglages : on les écrit d'abord. */
  const creerPrincipal = useCallback(
    async ({ nom, dossier }: { nom: string; dossier: string }) => {
      const voulu = nom || dossier ? { ...(nom ? { nom } : {}), ...(dossier ? { dossier } : {}) } : null;
      const refus = await ecrireReglages({ principal: voulu });
      if (refus) return { refus };
      return ouvrirPersistant("principal", "", "");
    },
    [ouvrirPersistant, ecrireReglages],
  );

  /** Un geste sur les notes : la liste revient par `notes.change`. */
  const gesteNote = useCallback(
    (methode: string, params: Record<string, unknown>) =>
      client.demander(methode, params).then(
        () => true,
        (e: Error) => {
          setErreur(e.message);
          return false;
        },
      ),
    [client],
  );
  /** Fait demander un événement à l'agent principal : il a été demandé, rien ne dit qu'il est créé. */
  const demanderEvenement = useCallback(
    (texte: string) =>
      client.demander<{ agent: string }>("agenda.demander", { texte }).then(
        ({ agent }) => ({ agent }),
        (e: Error) => ({ refus: e.message }),
      ),
    [client],
  );
  /** Fait demander la réparation d'un fichier abîmé à l'agent principal ; rend la raison d'un refus, ou null. */
  const reparer = useCallback(
    (fichier: string) =>
      client.demander<{ agent: string }>("fichier.reparer", { fichier }).then(
        ({ agent }) => {
          setReparations((l) => ({ ...l, [fichier]: agent }));
          return null;
        },
        (e: Error) => e.message,
      ),
    [client],
  );
  /** Relit l'agenda ou les emails tout de suite. Raté ou refusé, la partie relue le dit. */
  const relireJour = useCallback((quoi: "agenda" | "emails") => client.demander("aujourdhui.relire", { quoi }).then(() => {}, () => {}), [client]);
  // Réparées, les notes ne s'annoncent pas : on les redemande quand l'agent principal a fini son tour.
  const principalAuTravail = agents?.some((a) => a.type === "principal" && a.etat === "travaille");
  const notesDemandees = abimes.some((a) => a.quoi === "notes" && a.fichier in reparations);
  useEffect(() => {
    if (notesDemandees && !principalAuTravail) lireNotes();
  }, [notesDemandees, principalAuTravail, lireNotes]);
  const gestesNotes = useMemo(
    () => ({
      ajouter: (texte: string) => gesteNote("notes.ajouter", { texte }),
      cocher: (id: string) => void gesteNote("notes.cocher", { id }),
      retirer: (id: string) => void gesteNote("notes.retirer", { id }),
    }),
    [gesteNote],
  );

  return {
    client,
    liaison,
    coupure,
    harnaisRefuse,
    abimes,
    agents,
    quota,
    notes,
    reglages,
    ecrireReglages,
    creerPrincipal,
    ouvrirPersistant,
    nommer: useCallback((nom: string, nom_affiche: string) => essayer("agent.nommer", { nom, nom_affiche: nom_affiche || null }), [essayer]),
    retirer: useCallback((nom: string) => essayer("agent.retirer", { nom }), [essayer]),
    echanges,
    gestesNotes,
    demanderEvenement,
    relireJour,
    reparer,
    reparations,
    relireEtat: lireEtat,
    posees,
    poserCarte,
    passages,
    missions,
    clotures,
    terminer,
    alerte,
    oublierAlerte: useCallback(() => setAlerte(null), []),
    /** Une alerte d'avant le rechargement ne remplace pas une plus récente. */
    rendreAlerte: useCallback((a: Alerte | null) => setAlerte((l) => l ?? a), []),
    perimee,
    allumerEquipier: useCallback(
      (parent: string, role: string) => geste("agent.ouvrir", { type: "equipier", parent, role }),
      [geste],
    ),
    erreur,
    oublierErreur: useCallback(() => setErreur(null), []),
    ouvrir: useCallback(
      (projet?: string) => geste("agent.ouvrir", { type: "travail", ...(projet ? { projet } : {}) }),
      [geste],
    ),
    eteindre: useCallback((nom: string) => geste("agent.eteindre", { nom }), [geste]),
    rallumer: useCallback((nom: string) => geste("agent.rallumer", { nom }), [geste]),
  };
}

/** Le courrier d'un agent, du plus ancien au plus récent. null : pas encore reçu. */
export function useCourrier({ client, liaison }: Pick<Service, "client" | "liaison">, agent: string) {
  const [lignes, setLignes] = useState<LigneCourrier[] | null>(null);
  useEffect(() => {
    if (liaison !== "branche") return;
    let ici = true;
    client.demander<LigneCourrier[]>("courrier.lister", { agent }).then(
      (l) => ici && setLignes(l ?? []),
      () => ici && setLignes(null),
    );
    const fin = client.ecouter(({ event, params }) => {
      if (event !== "courrier.nouveau") return;
      const ligne = params.ligne as LigneCourrier;
      if (ligne.de === agent || ligne.vers === agent) setLignes((l) => l && [...l, ligne]);
    });
    return () => {
      ici = false;
      fin();
    };
  }, [client, liaison, agent]);
  return lignes;
}
