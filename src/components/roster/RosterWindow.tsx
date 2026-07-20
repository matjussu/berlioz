// Fenetre Roster : assemble la sidebar et le panneau d'agent au-dessus de la
// couche d'etat truthful (useRoster). L'ecran entier decoule de l'etat reel du
// moteur ; il n'y a aucun mode d'affichage force ici.

import { agentHost } from "@/lib/agentHost";
import { useRoster, type ChannelView } from "@/hooks/useRoster";
import { Sidebar } from "./Sidebar";
import { AgentPane } from "./AgentPane";
import { ConnectingState } from "./states";

function channelForAgent(
  channels: Record<string, ChannelView>,
  slug: string,
): ChannelView | undefined {
  return Object.values(channels).find((c) => c.agent === slug);
}

export function RosterWindow() {
  const { state, select, send, start } = useRoster();
  const agent = state.selected ? state.agents[state.selected] : null;

  return (
    <div className="flex h-screen overflow-hidden bg-rk-bg text-rk-text">
      <Sidebar
        order={state.order}
        agents={state.agents}
        selected={state.selected}
        approvals={state.approvals}
        channels={state.channels}
        projects={state.projects}
        onSelect={select}
      />
      {agent ? (
        <AgentPane
          key={agent.slug}
          agent={agent}
          observed={state.observed[agent.slug]}
          channel={channelForAgent(state.channels, agent.slug)}
          messages={state.messages[agent.slug] ?? []}
          onSend={(text) => send(agent.slug, text)}
          onRestart={() => start(agent.slug)}
          onReconnect={() => {
            const ch = channelForAgent(state.channels, agent.slug);
            if (ch) agentHost.request("channel.start", { connector: ch.connector }).catch(() => {});
          }}
        />
      ) : (
        <main className="relative flex min-w-0 flex-1 flex-col">
          <ConnectingState />
        </main>
      )}
    </div>
  );
}
