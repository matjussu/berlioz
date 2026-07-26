// Fenetre Roster : assemble la sidebar et le panneau de droite au-dessus de la
// couche d'etat truthful (useRoster). Le panneau montre soit la conversation
// d'un agent, soit le tableau de bord d'un projet, selon la selection. Aucun
// mode d'affichage n'est force ici : tout decoule de l'etat reel du moteur.

import { useState } from "react";
import { agentHost } from "@/lib/agentHost";
import { useRoster, type ChannelView } from "@/hooks/useRoster";
import { Sidebar } from "./Sidebar";
import { AgentPane } from "./AgentPane";
import { ProjectDashboard } from "./dashboard/ProjectDashboard";
import { FirstLaunch } from "./FirstLaunch";
import { MobilePanel } from "./MobilePanel";
import { CanalWizard } from "./CanalWizard";
import { ChannelsPanel } from "./ChannelsPanel";
import { ProjectSetup } from "./ProjectSetup";
import { RitualsPanel } from "./RitualsPanel";
import { RulesPanel } from "./RulesPanel";
import { AgentSetup } from "./AgentSetup";
import { AgentSettings } from "./AgentSettings";
import { ConformitePanel } from "./ConformitePanel";
import { ConnectingState } from "./states";

function channelForAgent(
  channels: Record<string, ChannelView>,
  slug: string,
): ChannelView | undefined {
  return Object.values(channels).find((c) => c.agent === slug);
}

export function RosterWindow() {
  const { state, select, selectProject, send, start, decideApproval, refreshAgents, refreshProject } =
    useRoster();
  const [setup, setSetup] = useState(false);
  const [reglages, setReglages] = useState(false);
  const [conformite, setConformite] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [canaux, setCanaux] = useState(false);
  const [rituels, setRituels] = useState(false);
  const [regles, setRegles] = useState(false);
  const [nouveauProjet, setNouveauProjet] = useState(false);
  const [wizardCanal, setWizardCanal] = useState(false);
  const agent = state.selected ? state.agents[state.selected] : null;

  // Pastille de blocages par projet : connue pour le projet ouvert (son digest
  // est charge). Les autres n'affichent rien plutot qu'un zero qui affirmerait
  // "aucun blocage" sans l'avoir mesure.
  const projectBlockers: Record<string, number> =
    state.selectedProject && state.digest
      ? { [state.selectedProject]: state.digest.counts.blockers }
      : {};

  return (
    <div className="flex h-screen overflow-hidden bg-rk-bg text-rk-text">
      <Sidebar
        order={state.order}
        agents={state.agents}
        selected={state.selectedProject ? null : state.selected}
        approvals={state.approvals}
        channels={state.channels}
        projects={state.projects}
        selectedProject={state.selectedProject}
        projectBlockers={projectBlockers}
        observed={state.observed}
        activite={state.activite}
        quota={state.quota}
        onSelect={select}
        onSelectProject={selectProject}
        onNouvelAgent={() => setSetup(true)}
        onNouveauProjet={() => setNouveauProjet(true)}
        onMobile={() => setMobile(true)}
        onCanaux={() => setCanaux(true)}
        onRituels={() => setRituels(true)}
        onRegles={() => setRegles(true)}
      />

      {state.phase === "ready" && state.order.length === 0 && !state.selectedProject ? (
        // Espace vide : premier lancement (2d). Etat REEL - agent.list a
        // repondu et ne contient aucun agent. La selection d'un PROJET prime :
        // sans cette condition, adopter un projet dans un espace sans agent
        // menait a un tableau de bord inatteignable (trouve par le vecteur
        // projets-ui P1 : l'ecran 2d recouvrait le dashboard selectionne).
        <FirstLaunch
          onCree={(slug) => {
            refreshAgents();
            select(slug);
          }}
          onCanalWizard={() => setWizardCanal(true)}
        />
      ) : state.selectedProject ? (
        <ProjectDashboard
          key={state.selectedProject}
          slug={state.selectedProject}
          digest={state.digest}
          unclassified={state.unclassified}
          agents={state.agents}
          onDecide={decideApproval}
          onOpenAgent={select}
          onRefresh={() => refreshProject(state.selectedProject!)}
        />
      ) : agent ? (
        <AgentPane
          key={agent.slug}
          agent={agent}
          observed={state.observed[agent.slug]}
          channel={channelForAgent(state.channels, agent.slug)}
          messages={state.messages[agent.slug] ?? []}
          approvals={state.approvals[agent.slug] ?? []}
          toolTrace={state.toolTrace[agent.slug] ?? []}
          onDecide={decideApproval}
          onReglages={() => setReglages(true)}
          onConformite={() => setConformite(true)}
          onSend={(text) => send(agent.slug, text)}
          onRestart={() => start(agent.slug)}
          onReconnect={() => {
            const ch = channelForAgent(state.channels, agent.slug);
            if (ch) agentHost.request("channel.start", { connector: ch.connector }).catch(() => {});
          }}
        />
      ) : (
        <main className="relative flex min-w-0 flex-1 flex-col">
          {/* `hostDown` porte la raison REELLE remontee par le moteur. Tant
              qu'elle est nulle, on attend vraiment - et le spinner est vrai. */}
          <ConnectingState blocage={state.hostDown} />
        </main>
      )}
      {reglages && agent && (
        <AgentSettings
          agent={agent}
          observed={state.observed[agent.slug]}
          channel={channelForAgent(state.channels, agent.slug)}
          onClose={() => setReglages(false)}
          onChanged={refreshAgents}
        />
      )}
      {conformite && agent && (
        <ConformitePanel
          agent={agent}
          observed={state.observed[agent.slug]}
          onClose={() => setConformite(false)}
        />
      )}
      {mobile && <MobilePanel onClose={() => setMobile(false)} />}
      {regles && (
        <RulesPanel agents={Object.values(state.agents)} onClose={() => setRegles(false)} />
      )}
      {rituels && <RitualsPanel projects={state.projects} onClose={() => setRituels(false)} />}
      {nouveauProjet && (
        <ProjectSetup
          onClose={() => setNouveauProjet(false)}
          onDone={(slug) => {
            setNouveauProjet(false);
            refreshAgents();
            selectProject(slug);
          }}
        />
      )}
      {canaux && (
        <ChannelsPanel
          canaux={Object.values(state.channels)}
          agents={Object.values(state.agents)}
          onClose={() => setCanaux(false)}
          onChanged={refreshAgents}
          onOuvrirAssistant={() => {
            setCanaux(false);
            setWizardCanal(true);
          }}
        />
      )}
      {wizardCanal && (
        <CanalWizard
          agents={Object.values(state.agents)}
          onClose={() => setWizardCanal(false)}
          onChanged={refreshAgents}
        />
      )}
      {setup && (
        <div className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-rk-voile p-8">
          <div className="rk-scale-in border border-rk-rule bg-rk-panel p-6">
            <AgentSetup
              onDone={(slug) => {
                setSetup(false);
                refreshAgents();
                select(slug);
              }}
              onCancel={() => setSetup(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
