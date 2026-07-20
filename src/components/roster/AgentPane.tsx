// Panneau principal : la fenetre d'un agent. Compose l'en-tete, l'eventuel
// bandeau de canal coupe, le corps (conversation ou etat degrade), le bandeau
// d'etat mesure et la zone de saisie. Le corps affiche est une pure fonction du
// STATUT REEL de l'agent - jamais un etat choisi a la main.

import type { CSSProperties } from "react";
import type { AgentStatus, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { Conversation } from "./Conversation";
import { StatusBar } from "./StatusBar";
import { Composer } from "./Composer";
import { ChannelBanner, StartingState, StoppedState } from "./states";

const STATUS_LABEL: Record<AgentStatus["status"], string> = {
  stopped: "Arrêté",
  starting: "Démarrage",
  idle: "Au repos",
  working: "En cours",
  error: "Erreur",
};

export function AgentPane({
  agent,
  observed,
  channel,
  messages,
  onSend,
  onRestart,
  onReconnect,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  messages: ChatMessage[];
  onSend: (text: string) => void;
  onRestart: () => void;
  onReconnect?: () => void;
}) {
  const stopped = agent.status === "stopped" || agent.status === "error";
  const starting = agent.status === "starting";
  const composerDisabled = stopped || starting;

  return (
    <main
      className="relative flex min-w-0 flex-1 flex-col"
      style={{ "--agent": agent.color } as CSSProperties}
    >
      {/* Liseret d'agent sur le bord gauche du panneau (identite couleur). */}
      <span
        className="absolute top-0 bottom-0 left-0 z-10 w-0.5"
        style={{
          background:
            "linear-gradient(to bottom, transparent, var(--agent) 12%, var(--agent) 88%, transparent)",
          opacity: stopped ? 0.35 : 0.8,
        }}
      />

      {/* En-tete */}
      <div className="flex h-[46px] flex-none items-center justify-between border-b border-rk-line bg-rk-header px-7">
        <div className="flex items-baseline gap-[9px]">
          <span className="text-[13px] font-semibold text-rk-strong">{agent.name}</span>
          {agent.description && (
            <span className="text-[12px] text-rk-ghost">{agent.description}</span>
          )}
        </div>
        <span className="text-[12px] text-rk-faint">{STATUS_LABEL[agent.status]}</span>
      </div>

      {/* Bandeau canal coupe (6e) */}
      {channel?.down && (
        <ChannelBanner
          connector={channel.connector}
          reason={channel.reason}
          onReconnect={onReconnect}
        />
      )}

      {/* Corps : fonction du statut reel */}
      {starting ? (
        <StartingState agent={agent} />
      ) : stopped ? (
        <StoppedState agent={agent} onRestart={onRestart} />
      ) : (
        <Conversation agentName={agent.name} messages={messages} />
      )}

      {/* Bandeau d'etat mesure */}
      <StatusBar agent={agent} observed={observed} channel={channel} />

      {/* Saisie */}
      <Composer
        agentName={agent.name}
        disabled={composerDisabled}
        placeholder={
          stopped
            ? `Relancez ${agent.name} pour lui écrire`
            : starting
              ? `${agent.name} démarre…`
              : undefined
        }
        onSend={onSend}
      />
    </main>
  );
}
