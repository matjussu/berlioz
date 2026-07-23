// Panneau principal : la fenetre d'un agent. Compose l'en-tete, l'eventuel
// bandeau de canal coupe, le corps (conversation ou etat degrade), le bandeau
// d'etat mesure et la zone de saisie. Le corps affiche est une pure fonction du
// STATUT REEL de l'agent - jamais un etat choisi a la main.

import type { CSSProperties } from "react";
import { ShieldCheck } from "lucide-react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { Conversation } from "./Conversation";
import { StatusBar } from "./StatusBar";
import { Composer } from "./Composer";
import { ApprovalCard } from "./ApprovalCard";
import { ChannelBanner, StartingState, StoppedState } from "./states";
import { STATUS } from "@/lib/status-agent.mjs";

// Clefs calculees depuis le contrat : `Record<AgentState, string>` force tsc a
// exiger les CINQ valeurs. Ajouter une valeur au contrat sans l'etiqueter ici
// casse la compilation - le bureau est verrouille par le type (le mobile l'est
// par le vecteur runtime).
const STATUS_LABEL: Record<AgentStatus["status"], string> = {
  [STATUS.STOPPED]: "Arrêté",
  [STATUS.STARTING]: "Démarrage",
  [STATUS.IDLE]: "Au repos",
  [STATUS.WORKING]: "En cours",
  [STATUS.ERROR]: "Erreur",
};

export function AgentPane({
  agent,
  observed,
  channel,
  messages,
  approvals,
  toolTrace,
  onSend,
  onRestart,
  onReconnect,
  onDecide,
  onReglages,
  onConformite,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  messages: ChatMessage[];
  approvals: ApprovalEntry[];
  toolTrace: { id: string; name: string; done: boolean }[];
  onSend: (text: string) => void;
  onRestart: () => void;
  onReconnect?: () => void;
  onDecide: (id: string, decision: "approved" | "denied") => void;
  onReglages: () => void;
  onConformite: () => void;
}) {
  // Une demande en attente = le tour de l'agent est REELLEMENT suspendu sur
  // le gate. L'ecran entier le reflete : en-tete, saisie, bandeau d'etat.
  const pending = approvals[0] ?? null;
  const stopped = agent.status === STATUS.STOPPED || agent.status === STATUS.ERROR;
  const starting = agent.status === STATUS.STARTING;
  // On ne laisse pas ecrire pendant qu'une decision est attendue : le tour
  // est suspendu, le message partirait dans le vide.
  const composerDisabled = stopped || starting || Boolean(pending);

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
        <div className="flex items-center gap-[9px]">
          <span className="text-[13px] font-semibold text-rk-strong">{agent.name}</span>
          {agent.description && (
            <span className="text-[12px] text-rk-ghost">{agent.description}</span>
          )}
          <button
            type="button"
            onClick={onConformite}
            aria-label={`Conformité de ${agent.name}`}
            title="Conformité — déclaré vs réel"
            className="ml-1 flex size-[22px] items-center justify-center rounded-md border border-rk-line-soft bg-rk-chip text-rk-mid transition-colors hover:text-rk-bright"
          >
            <ShieldCheck size={13} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onReglages}
            aria-label={`Réglages de ${agent.name}`}
            className="flex size-[22px] items-center justify-center rounded-md border border-rk-line-soft bg-rk-chip text-[12px] text-rk-mid transition-colors hover:text-rk-bright"
          >
            ⚙
          </button>
        </div>
        {pending ? (
          <span className="flex items-center gap-[7px] text-[12px] text-rk-accent">
            <span className="size-1.5 rounded-full bg-rk-accent" />
            Approbation requise
          </span>
        ) : (
          <span className="text-[12px] text-rk-faint">{STATUS_LABEL[agent.status]}</span>
        )}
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
        <StoppedState agent={agent} onRestart={onRestart} approbationEnAttente={Boolean(pending)} />
      ) : (
        <Conversation
          agentName={agent.name}
          messages={messages}
          toolTrace={toolTrace}
          approvalCard={
            pending && (
              <ApprovalCard
                approval={pending}
                color={agent.color}
                channel={channel}
                onDecide={onDecide}
              />
            )
          }
        />
      )}

      {/* Bandeau d'etat mesure */}
      <StatusBar agent={agent} observed={observed} channel={channel} pending={pending} />

      {/* Saisie */}
      <Composer
        agentName={agent.name}
        disabled={composerDisabled}
        placeholder={
          stopped
            ? `Relancez ${agent.name} pour lui écrire`
            : starting
              ? `${agent.name} démarre…`
              : pending
                ? "En attente de votre décision…"
                : undefined
        }
        onSend={onSend}
        commandes={observed?.tooling?.slash_commands_names ?? []}
        mesureAbsente={!observed?.tooling?.slash_commands_names?.length}
      />
    </main>
  );
}
