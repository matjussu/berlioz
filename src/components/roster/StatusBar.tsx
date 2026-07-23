// Bandeau d'etat bas. REGLE : afficher, ne pas decider. Chaque metrique vient
// d'une mesure (observabilite du moteur) ou s'affiche comme indisponible ("—").
// Aucune valeur n'est inventee, aucune n'infule sur le comportement d'un agent.

import type { ReactNode } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { contextRatio, formatContext, formatTokens } from "@/lib/format";
import { STATUS } from "@/lib/status-agent.mjs";

function Cell({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-2 border-r border-rk-line px-[18px] first:pr-[18px] first:pl-0 ${className}`}>
      <span className="text-rk-faint">{label}</span>
      {children}
    </div>
  );
}

export function StatusBar({
  agent,
  observed,
  channel,
  pending = null,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  pending?: ApprovalEntry | null;
}) {
  const stopped = agent.status === STATUS.STOPPED;
  const ctx = observed?.context;
  const ratio = contextRatio(ctx?.last_turn_tokens, ctx?.window);
  const tool = observed?.current_tool?.name ?? null;
  const subagents = observed?.subagents.running.length ?? 0;
  const model = observed?.model ?? null;

  return (
    <div className="flex h-10 flex-none items-center border-t border-rk-line bg-rk-footer px-7 text-[12px] text-rk-mid">
      {/* Contexte : mesure (context.window vient du SDK). Sur agent arrete, la
          derniere valeur connue est CONSERVEE et libellee comme telle. */}
      <Cell label="Contexte">
        {stopped ? (
          <span className="text-rk-faint">
            conservé{ctx?.last_turn_tokens != null ? ` · ${formatTokens(ctx.last_turn_tokens)}` : ""}
          </span>
        ) : ctx?.window ? (
          <>
            <span className="inline-block h-1 w-[72px] overflow-hidden rounded-full bg-[#242424]">
              <span
                className="block h-full bg-rk-mute transition-[width] duration-500"
                style={{ width: `${Math.max(2, (ratio ?? 0) * 100)}%` }}
              />
            </span>
            <span className="tabular-nums text-rk-strong">
              {formatContext(ctx.last_turn_tokens, ctx.window)}
            </span>
            {/* Le tour est reellement suspendu sur le gate d'approbation. */}
            {pending && <span className="text-rk-ghost">en pause</span>}
          </>
        ) : (
          <span className="text-rk-ghost">en attente</span>
        )}
      </Cell>

      <Cell label="Outil">
        {pending ? (
          <>
            <span className="size-1.5 rounded-full bg-rk-accent" />
            <span className="font-mono text-[11.5px] text-rk-accent">
              {pending.tool} · en attente
            </span>
          </>
        ) : (
          <span className={tool ? "text-rk-strong" : "text-rk-ghost"}>{tool ?? "—"}</span>
        )}
      </Cell>

      <Cell label="Sous-agents">
        <span className={subagents ? "text-rk-strong" : "text-rk-ghost"}>{subagents || "—"}</span>
      </Cell>

      <Cell label="Telegram">
        {channel ? (
          channel.down ? (
            <>
              <span className="text-rk-accent">
                {channel.connector.replace(/^tg:/, "@")} · déconnecté
              </span>
              <span className="rk-pulse inline-block size-[5px] rounded-full bg-rk-accent" />
            </>
          ) : (
            <>
              <span className="text-rk-strong">{channel.connector.replace(/^tg:/, "@")}</span>
              <span className="inline-block size-[5px] rounded-full bg-[#58a86f]" />
            </>
          )
        ) : (
          <span className="text-rk-ghost">{stopped ? "en veille" : "—"}</span>
        )}
      </Cell>

      <div className="ml-auto flex items-center gap-2">
        <span className="text-rk-faint">Modèle</span>
        <span className={model ? "text-rk-strong" : "text-rk-ghost"}>{model ?? "—"}</span>
      </div>
    </div>
  );
}
