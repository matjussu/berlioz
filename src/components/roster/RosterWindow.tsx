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
//   creation de projet     onglet PROJETS, bouton
//   reglages (hub)         onglet REGLAGES
//   creation d'agent       REGLAGES > Nouvel agent
//   import                 REGLAGES > Nouvel agent > importer un dossier
//   canaux                 REGLAGES > Canaux
//   assistant de canal     REGLAGES > Canaux > Assistant pas a pas
//   rituels                REGLAGES > Rituels
//   vue mobile             REGLAGES > Vue mobile
//   conversation agent     ACCUEIL > un agent du registre (panneau coulissant)
//   reglages d'un agent    panneau agent > Reglages
//   fiche d'ordre          PLANNING > une carte, ou ACCUEIL vide > un ordre
//   premier lancement      etat REEL : aucun agent
//   moteur injoignable     etat REEL : le transport est tombe

import { useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import type { OrderView } from "@/lib/agentHost";
import { useRoster, type ChannelView } from "@/hooks/useRoster";
import { STATUS } from "@/lib/status-agent.mjs";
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
import { AgentSettings } from "./AgentSettings";
import { ConnectingState } from "./states";
import { RideauChargement } from "./RideauChargement";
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
  const [agentOuvert, setAgentOuvert] = useState<string | null>(null);
  const [decision, setDecision] = useState<string | null>(null);
  const [fiche, setFiche] = useState<OrderView | null>(null);

  const [setup, setSetup] = useState(false);
  const [reglagesAgent, setReglagesAgent] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [canaux, setCanaux] = useState(false);
  const [rituels, setRituels] = useState(false);
  const [nouveauProjet, setNouveauProjet] = useState(false);
  const [poste, setPoste] = useState(false);

  const agent = agentOuvert ? state.agents[agentOuvert] : null;
  const file = Object.values(state.approvals).flat();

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
          // Changer d'onglet ferme le panneau : le panneau est une VUE SUR un
          // agent, pas une fenetre independante. Le laisser ouvert par-dessus
          // un autre onglet ferait deux navigations concurrentes.
          setAgentOuvert(null);
        }}
      />

      <div className="relative flex min-h-0 flex-1">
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
              setAgentOuvert(slug);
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
            onOuvrirAgent={setAgentOuvert}
            onOuvrirOrdre={setFiche}
            onVoirPlanning={() => {
              setOnglet("planning");
              setAgentOuvert(null);
            }}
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
            onOuvrirOrdre={setFiche}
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
            onOuvrirAgent={setAgentOuvert}
          />
        )}
        {onglet === "projets" && (
          <Projets
            projects={state.projects}
            selected={state.selectedProject}
            digest={state.digest}
            unclassified={state.unclassified}
            rejets={state.rejets}
            agents={state.agents}
            onSelect={r.selectProject}
            onNouveauProjet={() => setNouveauProjet(true)}
            onDecide={r.decideApproval}
            onOpenAgent={setAgentOuvert}
            onRefresh={() => state.selectedProject && r.refreshProject(state.selectedProject)}
            onRetour={() => r.selectProject(null)}
          />
        )}
        {onglet === "reglages" && (
          <Reglages
            onNouvelAgent={() => setSetup(true)}
            onCanaux={() => setCanaux(true)}
            onRituels={() => setRituels(true)}
            onMobile={() => setMobile(true)}
            onActionsMachine={() => setPoste(true)}
          />
        )}

        {agent && (
          <PanneauAgent
            ouvert
            order={state.order}
            agents={state.agents}
            agent={agent}
            observed={state.observed[agent.slug]}
            channel={channelForAgent(state.channels, agent.slug)}
            messages={state.messages[agent.slug] ?? []}
            approvals={state.approvals}
            toolTrace={state.toolTrace[agent.slug] ?? []}
            onSelect={setAgentOuvert}
            onFermer={() => setAgentOuvert(null)}
            onDecide={r.decideApproval}
            onReglages={() => setReglagesAgent(true)}
            onSend={(text) => r.send(agent.slug, text)}
            onRestart={() => r.start(agent.slug)}
            onEndormir={() => r.suspend(agent.slug)}
            onReconnect={() => {
              const ch = channelForAgent(state.channels, agent.slug);
              if (ch) agentHost.request("channel.start", { connector: ch.connector }).catch(() => {});
            }}
          />
        )}
      </div>

      {fiche && (
        <FicheOrdre
          ordre={fiche}
          aval={state.ordres.filter((o) => fiche.aval_ids.includes(o.order_id))}
          onFermer={() => setFiche(null)}
          onClore={(id) => {
            r.clore(id);
            setFiche(null);
          }}
          onRouvrir={(id) => {
            r.rouvrir(id);
            setFiche(null);
          }}
        />
      )}

      {reglagesAgent && agent && (
        <AgentSettings
          agent={agent}
          agents={Object.values(state.agents)}
          observed={state.observed[agent.slug]}
          channel={channelForAgent(state.channels, agent.slug)}
          onClose={() => setReglagesAgent(false)}
          onChanged={r.refreshAgents}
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
            // peut-etre d'etre cree : sans l'attente, `setAgentOuvert` designe
            // un agent que l'etat ne connait pas encore, et le panneau ne
            // s'ouvre tout simplement pas. Une porte qui ne s'ouvre qu'une
            // fois sur deux est pire qu'une porte absente - on la croit
            // cassee au hasard.
            await r.refreshAgents();
            // ON NE FERME PAS l'ecran d'intendance : son journal dit ce que
            // l'agent a ecrit, et on veut pouvoir y revenir apres l'avoir
            // regarde travailler.
            setAgentOuvert(slug);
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
                setAgentOuvert(slug);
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
