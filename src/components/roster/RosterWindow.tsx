// FENETRE BERLIOZ - la coquille.
//
// Elle s'ouvrait sur une conversation. Elle s'ouvre maintenant sur ce qui
// attend une decision, ce qui est le produit en une phrase.
//
// QUATRE ONGLETS en barre haute. La colonne laterale a disparu : elle melait
// trois choses sans rapport - la liste des agents, la liste des projets, et
// les portes des surfaces rares. Chacune a retrouve sa place : les agents dans
// le registre de l'accueil, les projets dans leur onglet, les surfaces rares
// dans Reglages.
//
// ------------------------------------------------------------------------
// LA GARANTIE DE CE LOT : AUCUNE SURFACE NE DEVIENT INJOIGNABLE
//
// Le danger d'une refonte de navigation n'est pas de supprimer un ecran, c'est
// de DEPLACER SA PORTE sans s'en apercevoir. Le 22/07, le connecteur Telegram
// et les rituels etaient entiers, testes, et declenchables par aucun geste :
// le moteur repondait, personne ne pouvait lui parler.
//
// Table des portes APRES refonte. Chacune est parcourue par le vecteur
// verify/berlioz-surfaces.verif.mjs, qui rougit si l'une devient inatteignable.
//
//   accueil                onglet ACCUEIL (defaut au demarrage)
//   planning               onglet PLANNING
//   graphe                 onglet GRAPHE (canvas d'agents, Lot 1 du 08/09 ; sa
//                          porte est aussi parcourue par verify/graphe.verif.mjs)
//   tableau de bord projet onglet PROJETS, puis un projet
//   creation de projet     onglet PROJETS, carte « Importer ou creer » ; ou
//                          REGLAGES > Intendance (seconde porte, lot 6a)
//   reglages (hub)         onglet REGLAGES
//   creation d'agent       REGLAGES > Nouvel agent
//   import                 REGLAGES > Nouvel agent > importer un dossier
//   canaux                 REGLAGES > Canaux (l'assistant separe a ete fondu
//                          dans la surface le 28/08)
//   rituels                REGLAGES > Automatisations
//   vue mobile             REGLAGES > Vue mobile
//   actions machine        REGLAGES > Actions machine
//   theme                  barre haute, ou REGLAGES > Regie (meme mecanisme)
//   (les sept portes du hub sont parcourues par verify/reglages-hub.verif.mjs)
//   conversation agent     ACCUEIL > un agent du registre (dock des fiches,
//                          lot 2a ; aussi depuis le graphe et un projet)
//   reglages d'un agent    fiche d'agent > Reglages
//   fiche d'ordre          PLANNING > une carte, ou ACCUEIL vide > un ordre
//   premier lancement      etat REEL : aucun agent
//   moteur injoignable     etat REEL : le transport est tombe

import { useCallback, useEffect, useRef, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import type { OrderView } from "@/lib/agentHost";
import { useRoster, type ChannelView } from "@/hooks/useRoster";
import { STATUS } from "@/lib/status-agent.mjs";
import {
  LARGEUR_DEFAUT,
  cleDock,
  deplierFiche,
  dockVide,
  fermerFiche,
  lireDock,
  ouvrirFiche,
  restreindreDock,
  serialiserDock,
  type Dock,
} from "@/lib/dock-agents.mjs";
import { BarreHaute, type Onglet } from "./BarreHaute";
import { Accueil } from "./Accueil";
import { Planning } from "./Planning";
import { Graph } from "./Graph";
import { Projets } from "./Projets";
import { Reglages } from "./Reglages";
import { PanneauAgent } from "./PanneauAgent";
import { FicheOrdre } from "./FicheOrdre";
import { FirstLaunch } from "./FirstLaunch";
import { MobilePanel } from "./MobilePanel";
import { ChannelsPanel } from "./ChannelsPanel";
import { Intendance } from "./Intendance";
import { PosteJournal } from "./PosteJournal";
import { AutomationsPanel } from "./AutomationsPanel";
import { AgentSetup } from "./AgentSetup";
import { ConnectingState } from "./states";
import { RideauChargement } from "./RideauChargement";
import { ficheDeLaListe, avalDeLaFiche } from "@/lib/fiche-ordre.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

function channelForAgent(
  channels: Record<string, ChannelView>,
  slug: string,
): ChannelView | undefined {
  return Object.values(channels).find((c) => c.agent === slug);
}

export function RosterWindow() {
  const r = useRoster();
  const { state } = r;

  const [onglet, setOnglet] = useState<Onglet>("accueil");
  const [decision, setDecision] = useState<string | null>(null);
  // LA FICHE D'ORDRE OUVERTE : SON IDENTIFIANT, jamais une copie (lot 3b).
  // Elle tenait ici un `OrderView` copie au clic et jamais re-derive : l'ordre
  // pouvait etre clos, debloque ou livre pendant qu'elle etait ouverte, elle
  // continuait d'afficher l'etat d'avant. Le patron vient du telephone, qui a
  // ferme ce defaut avant nous et dont le vecteur nommait le bureau comme son
  // porteur.
  const [ficheId, setFicheId] = useState<string | null>(null);
  // La copie d'ouverture n'a qu'UN usage : rejouer le defaut sous le levier de
  // falsification. Hors levier elle n'est jamais lue, et le rendu ne la
  // regarde pas.
  const [ficheCopie, setFicheCopie] = useState<OrderView | null>(null);
  const ouvrirOrdre = useCallback((o: OrderView) => {
    setFicheId(o.order_id);
    setFicheCopie(o);
  }, []);
  const fermerFicheOrdre = useCallback(() => {
    setFicheId(null);
    setFicheCopie(null);
  }, []);

  // LE DOCK DES FICHES D'AGENT (lot 2a) remplace l'agent ouvert unique : les
  // fiches ouvertes, la fiche lue, et la largeur que la poignee a donnee a la
  // fiche lue. Les regles vivent dans le module pur dock-agents.mjs.
  const [dock, setDock] = useState<Dock>(dockVide);
  const [largeur, setLargeur] = useState(LARGEUR_DEFAUT);
  const [flash, setFlash] = useState<string | null>(null);
  const [restaure, setRestaure] = useState(false);
  const [immobile, setImmobile] = useState(false);

  const [setup, setSetup] = useState(false);
  // Les reglages d'UNE fiche : plusieurs peuvent etre ouvertes, il faut savoir
  // de laquelle on a pousse la porte.
  const [reglagesAgent, setReglagesAgent] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [canaux, setCanaux] = useState(false);
  const [rituels, setRituels] = useState(false);
  const [nouveauProjet, setNouveauProjet] = useState(false);
  const [poste, setPoste] = useState(false);

  const file = Object.values(state.approvals).flat();

  // OUVRIR UN AGENT, depuis n'importe quelle porte (accueil, graphe, projet,
  // creation, intendance). Une fiche deja ouverte est depliee et signalee au
  // lieu d'etre doublee. `dockRef` : certains appelants ouvrent apres un
  // `await`, et doivent lire le dock d'APRES, pas celui de leur rendu.
  const dockRef = useRef(dock);
  dockRef.current = dock;
  const ouvrirAgent = useCallback((slug: string) => {
    if (dockRef.current.ouverts.includes(slug)) setFlash(slug);
    setDock((d) => ouvrirFiche(d, slug).dock);
  }, []);
  const fermerAgent = useCallback((slug: string) => setDock((d) => fermerFiche(d, slug)), []);
  const deplierAgent = useCallback((slug: string) => setDock((d) => deplierFiche(d, slug)), []);
  const finImmobile = useCallback(() => setImmobile(false), []);
  // Le changement d'onglet FERME LE DOCK : les fiches sont une VUE SUR des
  // agents, pas des fenetres independantes, et les laisser ouvertes par-dessus
  // un autre onglet ferait deux navigations concurrentes (regle du 26/07,
  // gardee au lot 2a ; la maquette, faite de pages separees, les garde).
  const fermerDock = useCallback(() => setDock(dockVide()), []);

  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), 900);
    return () => window.clearTimeout(id);
  }, [flash]);

  // Les reglages suivent leur fiche : fermee, ils se ferment avec elle (Echap
  // les emportait deja ensemble avant le dock).
  useEffect(() => {
    if (reglagesAgent && !dock.ouverts.includes(reglagesAgent)) setReglagesAgent(null);
  }, [dock.ouverts, reglagesAgent]);

  // LA MEMOIRE DU DOCK, PAR ESPACE DE TRAVAIL (`berlioz.apanel`, maquette l.439).
  // Relue UNE fois, quand la liste des agents est la (sinon on ne saurait pas
  // quels slugs existent encore) ; ecrite a chaque changement ensuite. La
  // restauration est immobile : on retrouve ses fiches, on ne les regarde pas
  // arriver.
  useEffect(() => {
    if (restaure || state.phase !== "ready") return;
    let lu = { dock: dockVide(), largeur: LARGEUR_DEFAUT };
    try {
      lu = lireDock(localStorage.getItem(cleDock(state.workspace)), state.order);
    } catch {
      /* stockage indisponible : le dock marche, sans memoire */
    }
    if (lu.dock.ouverts.length) {
      setImmobile(true);
      setDock(lu.dock);
    }
    setLargeur(lu.largeur);
    setRestaure(true);
  }, [restaure, state.phase, state.order, state.workspace]);
  useEffect(() => {
    if (!restaure) return;
    try {
      localStorage.setItem(cleDock(state.workspace), serialiserDock(dock, largeur));
    } catch {
      /* stockage indisponible : rien a memoriser */
    }
  }, [restaure, dock, largeur, state.workspace]);
  // Un agent supprime perd sa fiche.
  useEffect(() => {
    if (state.phase === "ready") setDock((d) => restreindreDock(d, state.order));
  }, [state.phase, state.order]);

  // La decision depliee suit la file : si celle qu'on regardait vient d'etre
  // tranchee, on se rabat sur la suivante plutot que de laisser un panneau
  // vide. Sans cela, decider fait disparaitre l'ecran qu'on regardait.
  useEffect(() => {
    if (decision && !file.some((d) => d.approval_id === decision)) {
      setDecision(file[0]?.approval_id ?? null);
    }
  }, [file, decision]);

  // UNE OPERATION D'INTENDANCE QUI SE TERMINE A CREE DES PROJETS. Sans ce
  // rafraichissement, l'import reussit, le journal le dit, et la liste des
  // projets reste vide a cote - l'ecran contredit alors son propre compte
  // rendu, ce qui est pire que les deux versions separement.
  //
  // Declenche sur `close_a` et non sur l'objet : l'operation est reemise a
  // chaque ecriture, et recharger les listes a chaque ecriture ferait un appel
  // par chantier trouve.
  useEffect(() => {
    if (state.intendance?.close_a) r.refreshAgents();
  }, [state.intendance?.close_a]);

  // LA FLOTTE, COMPTEE DIRECTEMENT (lot 0b). La barre haute V7 annonce les
  // agents ACTIFS et non plus ceux a l'arret. Le compte est fait sur le statut
  // reel de chaque agent, PAS par soustraction `total - arretes` : un slug
  // present dans `order` mais absent de `agents` (une liste qui arrive avant
  // l'autre, le temps d'un rendu) compterait alors comme actif alors qu'on ne
  // sait rien de lui. Ici il n'est compte nulle part, ce qui est la verite.
  const actifs = state.order.filter((s) => {
    const st = state.agents[s]?.status;
    return st != null && st !== STATUS.STOPPED && st !== STATUS.ERROR;
  }).length;

  // LA FICHE, DERIVEE DE LA LISTE DU MOMENT (lot 3b, `lib/fiche-ordre.mjs`).
  //
  // Un identifiant qui ne resout plus rend `null`, donc la fiche se ferme
  // d'elle-meme : c'est la garantie "l'etat ne survit pas a son referent", et
  // elle tient SANS effet de nettoyage. On n'en ajoute pas : le bus est en
  // ajout seul, un ordre ne peut pas disparaitre puis revenir, donc remettre
  // `ficheId` a null n'aurait aucun effet observable. De la machinerie qu'on ne
  // peut pas exercer n'est pas une garantie de plus, c'est du code de plus.
  const fiche = ficheDeLaListe(state.ordres, ficheId, {
    ficheFigeeALOuverture: uiSabotaged("fiche-figee-a-l-ouverture") ? ficheCopie : null,
  });

  // LE RIDEAU DE CHARGEMENT (lot 0b-2). Il est rendu dans les DEUX branches
  // ci-dessous, et c'est le meme composant qui doit vivre de l'une a l'autre :
  // il couvre le demarrage et ne se retire qu'APRES le passage a "ready" (son
  // horloge vole vers la barre haute, qui n'existe que dans la seconde
  // branche). Les deux racines sont le meme `div` au meme rang, donc React les
  // reconcilie ; la cle fait le reste. Sans elle, le rideau changerait de rang
  // parmi les enfants, serait demonte puis remonte au passage, et rejouerait sa
  // sequence depuis zero. verify/rideau.verif.mjs le garde (`data-montage`).
  const rideau = (
    <RideauChargement
      key="rideau"
      jalons={{
        ...r.demarrage,
        // LE VERDICT DU QUOTA : le premier `quota.observed`, OU une reponse de
        // `quota.get` qui porte DEJA une mesure (ou un "sans objet"). Une
        // reponse "non mesure" de quota.get ne compte pas : elle tombe aussi
        // bien avant la premiere tentative de mesure qu'apres un echec.
        quota: r.demarrage.quota || (state.quota !== null && state.quota.etat !== "non-mesure"),
        inventaire: state.phase === "ready",
        hostDown: state.hostDown,
      }}
    />
  );

  // ECRAN DE SECOURS. Trois cas le declenchent : le moteur n'a pas encore
  // repondu (boot), il a REFUSE de demarrer (boot), ou il est TOMBE en cours de
  // session. `hostDown` porte sa raison, mot pour mot.
  //
  // Le troisieme cas etait le trou C6 (mesure 22/08) : `phase` ne passe "ready"
  // qu'une fois (action lists, useRoster.ts) et n'est JAMAIS remis non-ready ;
  // host.down remet chaque agent a "stopped" mais ne touche pas `phase`. Une
  // garde sur `phase !== "ready"` seule laissait donc, apres une mort en
  // session, le fil affiche avec tous les agents faussement "arretes" et le
  // bouton Redemarrer (seul dans ConnectingState) inatteignable - le mensonge
  // exact que useRoster interdit. On elargit donc a `hostDown`.
  //
  // enSession distingue le cadre affiche : mort en session (phase deja "ready")
  // vs refus au boot (phase "connecting"). Le levier de falsification retire la
  // branche hostDown -> la garde retombe a l'etat fautif, le vecteur rougit.
  const moteurMort = !!state.hostDown && !uiSabotaged("moteur-mort-session-muet");
  if (state.phase !== "ready" || moteurMort) {
    return (
      <div className="flex h-screen flex-col overflow-hidden bg-rk-bg text-rk-text">
        <main className="relative flex min-w-0 flex-1 flex-col">
          <ConnectingState
            blocage={state.hostDown}
            onRestart={r.restartHost}
            enSession={state.phase === "ready"}
          />
        </main>
        {rideau}
      </div>
    );
  }

  // Projet ou s'inscrit un chantier. Sans projet, le geste n'est pas offert :
  // ecrire dans un projet devine serait pire que ne pas ecrire.

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-rk-bg text-rk-text">
      <BarreHaute
        onglet={onglet}
        decisions={file.length}
        agentsActifs={actifs}
        agentsTotal={state.order.length}
        quota={state.quota}
        onOnglet={(o) => {
          setOnglet(o);
          fermerDock();
        }}
      />

      <div className="relative flex min-h-0 flex-1">
        {/* LE FOND (option 1w, lot 2a) : l'onglet ouvert. Quand une fiche est
            ouverte il glisse de 26 px et reste CLIQUABLE - pas de voile. */}
        <div
          data-fond
          data-decale={dock.ouverts.some((s) => state.agents[s]) ? "" : undefined}
          className="rk-fond flex min-h-0 min-w-0 flex-1"
        >
          {/* PREMIER LANCEMENT : etat REEL, `agent.list` a repondu et ne contient
              aucun agent. Il occupe l'onglet Accueil, PAS toute la fenetre.
              Premiere version de ce lot : il prenait la fenetre entiere, et la
              barre haute disparaissait avec elle - Canaux, Rituels, Regles et
              Vue mobile redevenaient injoignables tant qu'aucun agent n'existait.
              La colonne laterale d'avant, elle, restait la. C'etait donc bien
              une regression, et exactement celle contre laquelle ce lot se
              garde : pas une surface supprimee, une porte deplacee sans qu'on
              s'en apercoive. */}
          {onglet === "accueil" && state.order.length === 0 && (
            <FirstLaunch
              onCree={(slug) => {
                r.refreshAgents();
                ouvrirAgent(slug);
              }}
              onCanaux={() => setCanaux(true)}
            />
          )}
          {onglet === "accueil" && state.order.length > 0 && (
            <Accueil
              order={state.order}
              agents={state.agents}
              observed={state.observed}
              activite={state.activite}
              approvals={state.approvals}
              channels={state.channels}
              arbitrages={state.arbitrages}
              projets={state.projects}
              onRepondre={r.repondreArbitrage}
              ordres={state.ordres}
              selection={decision}
              onSelection={setDecision}
              onDecide={r.decideApproval}
              onOuvrirAgent={ouvrirAgent}
              onOuvrirOrdre={ouvrirOrdre}
              onReprendre={r.start}
            />
          )}
          {onglet === "planning" && (
            <Planning
              order={state.order}
              agents={state.agents}
              observed={state.observed}
              ordres={state.ordres}
              arbitrages={state.arbitrages}
              planning={state.planning}
              onOuvrirOrdre={ouvrirOrdre}
              onArchiver={r.clore}
            />
          )}
          {onglet === "graphe" && (
            <Graph
              order={state.order}
              agents={state.agents}
              observed={state.observed}
              approvals={state.approvals}
              graphe={state.graphe}
              busPulses={state.busPulses}
              workspace={state.workspace}
              onOuvrirAgent={ouvrirAgent}
            />
          )}
          {onglet === "projets" && (
            <Projets
              projects={state.projects}
              selected={state.selectedProject}
              digest={state.digest}
              /* `state.unclassified` et `state.rejets` ne sont plus passes : leur
                 seul lecteur au bureau, les blocs « Non classé » et « Non
                 rattaché » de la fiche, est retire le 15/09 (ordre
                 2026-09-15-1108). useRoster les charge TOUJOURS, sans
                 consommateur - le reducteur est un invariant de la refonte
                 (conception §2), et ce reste est nomme au BACKLOG pour le sweep. */
              agents={state.agents}
              onSelect={r.selectProject}
              onNouveauProjet={() => setNouveauProjet(true)}
              onDecide={r.decideApproval}
              onOpenAgent={ouvrirAgent}
              onRefresh={() => state.selectedProject && r.refreshProject(state.selectedProject)}
              onRetour={() => r.selectProject(null)}
            />
          )}
          {onglet === "reglages" && (
            <Reglages
              onNouvelAgent={() => setSetup(true)}
              onCanaux={() => setCanaux(true)}
              onIntendance={() => setNouveauProjet(true)}
              onRituels={() => setRituels(true)}
              onMobile={() => setMobile(true)}
              onActionsMachine={() => setPoste(true)}
            />
          )}
        </div>

        <PanneauAgent
          dock={dock}
          largeur={largeur}
          immobile={immobile}
          flash={flash}
          agents={state.agents}
          observed={state.observed}
          canalDe={(slug) => channelForAgent(state.channels, slug)}
          messages={state.messages}
          approvals={state.approvals}
          toolTrace={state.toolTrace}
          onDeplier={deplierAgent}
          onFermer={fermerAgent}
          onLargeur={setLargeur}
          onImmobileFini={finImmobile}
          onSend={r.send}
          onRestart={r.start}
          onEndormir={r.suspend}
          onArreter={r.stop}
          onReconnect={(slug) => {
            const ch = channelForAgent(state.channels, slug);
            if (ch) agentHost.request("channel.start", { connector: ch.connector }).catch(() => {});
          }}
          onDecide={r.decideApproval}
          onReglages={(slug) => setReglagesAgent((ouvert) => (ouvert === slug ? null : slug))}
          reglages={reglagesAgent}
          onFermerReglages={() => setReglagesAgent(null)}
          onReglagesChanges={r.refreshAgents}
        />
      </div>

      {fiche && (
        <FicheOrdre
          ordre={fiche}
          // L'AVAL SUIT LA FICHE FRAICHE. Il etait filtre sur la liste du
          // moment mais avec les `aval_ids` de la COPIE : un aval apparu
          // pendant l'ouverture n'y entrait jamais, et l'ecran etait a moitie
          // frais, ce qui est pire qu'entierement perime.
          aval={avalDeLaFiche(state.ordres, fiche)}
          onFermer={fermerFicheOrdre}
          onClore={(id) => {
            r.clore(id);
            fermerFicheOrdre();
          }}
          onRouvrir={(id) => {
            r.rouvrir(id);
            fermerFicheOrdre();
          }}
        />
      )}
      {mobile && <MobilePanel onClose={() => setMobile(false)} />}
      {poste && <PosteJournal lignes={state.posteJournal} onClose={() => setPoste(false)} />}
      {rituels && (
        <AutomationsPanel
          agents={Object.values(state.agents)}
          projects={state.projects}
          onClose={() => setRituels(false)}
        />
      )}
      {/* PROJET : le geste passe par un AGENT, plus par un formulaire.
          `ProjectSetup` demandait un slug, un nom et des chemins de depots,
          puis appelait `project.create` - c'est-a-dire qu'il faisait faire a
          l'humain le travail de reperage que le moteur ne savait pas faire.
          L'intendant lit le dossier et remplit lui-meme. */}
      {nouveauProjet && (
        <Intendance
          operation={state.intendance}
          onClose={() => setNouveauProjet(false)}
          onOuvrirIntendant={async (slug) => {
            // ON ATTEND le rafraichissement AVANT d'ouvrir. L'intendant vient
            // peut-etre d'etre cree : sans l'attente, la fiche designe un agent
            // que l'etat ne connait pas encore, et elle ne s'ouvre tout
            // simplement pas. Une porte qui ne s'ouvre qu'une fois sur deux est
            // pire qu'une porte absente - on la croit cassee au hasard.
            await r.refreshAgents();
            // ON NE FERME PAS l'ecran d'intendance : son journal dit ce que
            // l'agent a ecrit, et on veut pouvoir y revenir apres l'avoir
            // regarde travailler.
            ouvrirAgent(slug);
          }}
        />
      )}
      {canaux && (
        <ChannelsPanel
          canaux={Object.values(state.channels)}
          agents={Object.values(state.agents)}
          onClose={() => setCanaux(false)}
          onChanged={r.refreshAgents}
        />
      )}
      {setup && (
        <div className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-rk-voile p-8">
          <div className="rk-scale-in border border-rk-rule bg-rk-panel p-6">
            <AgentSetup
              onDone={(slug) => {
                setSetup(false);
                r.refreshAgents();
                ouvrirAgent(slug);
              }}
              onCancel={() => setSetup(false)}
            />
          </div>
        </div>
      )}
      {rideau}
    </div>
  );
}
