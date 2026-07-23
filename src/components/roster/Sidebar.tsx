// Colonne laterale : equipe d'agents + projets. Chaque ligne reflete l'etat
// REEL de l'agent (statut, approbation en attente, canal coupe). Rien de fige :
// tout vient du store useRoster, lui-meme aliment par les evenements moteur.

import type { CSSProperties } from "react";
import type { AgentStatus } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { STATUS } from "@/lib/status-agent.mjs";

interface SidebarProps {
  order: string[];
  agents: Record<string, AgentStatus>;
  selected: string | null;
  approvals: Record<string, { approval_id: string }[]>;
  channels: Record<string, ChannelView>;
  projects: { slug: string; name: string }[];
  selectedProject: string | null;
  projectBlockers: Record<string, number>;
  onSelect: (slug: string) => void;
  onSelectProject: (slug: string) => void;
  onNouvelAgent: () => void;
  onNouveauProjet: () => void;
  onMobile: () => void;
  onCanaux: () => void;
  onRituels: () => void;
  onRegles: () => void;
}

function channelDownFor(channels: Record<string, ChannelView>, slug: string): boolean {
  return Object.values(channels).some((c) => c.agent === slug && c.down);
}

function AgentRow({
  agent,
  selected,
  approvalCount,
  channelDown,
  onSelect,
}: {
  agent: AgentStatus;
  selected: boolean;
  approvalCount: number;
  channelDown: boolean;
  onSelect: () => void;
}) {
  const stopped = agent.status === STATUS.STOPPED;
  const working = agent.status === STATUS.WORKING;
  const starting = agent.status === STATUS.STARTING;
  const errored = agent.status === STATUS.ERROR;

  // Sous-ligne : la priorite dit ce qui compte le plus a montrer.
  let sub = agent.description ?? "";
  let subTone = "text-rk-faint";
  if (approvalCount > 0) {
    sub = "Attend votre accord";
    subTone = "text-rk-accent";
  } else if (channelDown) {
    sub = "Canal déconnecté";
    subTone = "text-rk-accent";
  } else if (errored) {
    sub = "Erreur";
    subTone = "text-rk-accent";
  } else if (stopped) {
    sub = "Arrêté";
    subTone = "text-rk-ghost";
  } else if (starting) {
    sub = "Démarrage…";
    subTone = "text-rk-accent";
  } else if (!sub) {
    sub = agent.status === STATUS.WORKING ? "En cours" : "Prêt";
    subTone = "text-rk-faint";
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      style={{ "--agent": agent.color } as CSSProperties}
      className={[
        "group relative flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors duration-150",
        selected ? "bg-rk-sel" : "hover:bg-white/[0.03]",
      ].join(" ")}
    >
      {selected && (
        <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-[var(--agent)]" />
      )}
      {/* Pastille : anneau si arrete, pleine sinon. */}
      <span
        className={[
          "size-2 flex-none rounded-full box-border",
          stopped
            ? "border-[1.5px] border-[var(--agent)] bg-transparent"
            : "bg-[var(--agent)]",
        ].join(" ")}
      />
      <span className="min-w-0 flex-1">
        <span
          className={[
            "block truncate text-[13px] leading-tight",
            selected || approvalCount > 0
              ? "font-semibold text-rk-bright"
              : stopped
                ? "font-medium text-rk-dim"
                : "font-medium text-rk-mid",
          ].join(" ")}
        >
          {agent.name}
        </span>
        <span className={`block truncate text-[11px] leading-tight ${subTone}`}>{sub}</span>
      </span>
      {/* Indicateur droit : badge approbation > alerte canal > pouls travail. */}
      {approvalCount > 0 ? (
        <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center rounded-[9px] bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
          {approvalCount}
        </span>
      ) : channelDown ? (
        <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center rounded-[9px] bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
          !
        </span>
      ) : working ? (
        <span className="rk-pulse size-1.5 flex-none rounded-full bg-rk-accent" />
      ) : null}
    </button>
  );
}

export function Sidebar({
  order,
  agents,
  selected,
  approvals,
  channels,
  projects,
  selectedProject,
  projectBlockers,
  onSelect,
  onSelectProject,
  onNouvelAgent,
  onNouveauProjet,
  onMobile,
  onCanaux,
  onRituels,
  onRegles,
}: SidebarProps) {
  return (
    <aside className="flex w-60 flex-none flex-col border-r border-rk-line-faint bg-rk-sidebar">
      {/* Barre de fenetre : feux macOS (decoratifs, la vraie barre est Tauri). */}
      <div className="flex h-[46px] flex-none items-center gap-2 px-4">
        <span className="size-3 rounded-full bg-[#333]" />
        <span className="size-3 rounded-full bg-[#333]" />
        <span className="size-3 rounded-full bg-[#333]" />
      </div>
      <div className="flex items-baseline gap-2 px-4 pt-1 pb-5">
        <span className="text-sm font-bold text-rk-bright">Roster</span>
        <span className="text-[11px] text-rk-ghost">local</span>
      </div>

      {/* AGENTS */}
      <div className="flex flex-col gap-0.5 px-2.5">
        <div className="px-2 pb-2 text-[10px] tracking-[0.09em] text-rk-ghost">AGENTS</div>
        {order.length === 0 && (
          <div className="px-2 py-1 text-[12.5px] text-rk-mute">Aucun agent pour l'instant</div>
        )}
        {order.map((slug) => {
          const agent = agents[slug];
          if (!agent) return null;
          return (
            <AgentRow
              key={slug}
              agent={agent}
              selected={slug === selected}
              approvalCount={(approvals[slug] ?? []).length}
              channelDown={channelDownFor(channels, slug)}
              onSelect={() => onSelect(slug)}
            />
          );
        })}
      </div>

      {/* PROJETS - le bloc est TOUJOURS present : la porte de creation d'un
          projet ne peut pas dependre de l'existence d'un projet (c'etait le
          motif de l'ecran 2d inatteignable ; project.create sans geste est
          au registre depuis le 21/07). */}
      <div className="flex flex-col gap-0.5 px-2.5 pt-6">
          <div className="px-2 pb-2 text-[10px] tracking-[0.09em] text-rk-ghost">PROJETS</div>
          {projects.map((p) => {
            const active = p.slug === selectedProject;
            const blockers = projectBlockers[p.slug] ?? 0;
            return (
              <button
                type="button"
                key={p.slug}
                onClick={() => onSelectProject(p.slug)}
                className={[
                  "relative flex w-full items-center gap-2.5 rounded-lg px-2 py-[7px] text-left transition-colors duration-150",
                  active ? "bg-rk-sel" : "hover:bg-white/[0.03]",
                ].join(" ")}
              >
                {active && (
                  <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-rk-ghost" />
                )}
                <span
                  className={[
                    "size-2 flex-none rounded-[2px] border",
                    active ? "border-rk-dim" : "border-rk-mute",
                  ].join(" ")}
                />
                <span
                  className={[
                    "flex-1 truncate text-[12.5px]",
                    active ? "font-semibold text-rk-bright" : "text-rk-dim",
                  ].join(" ")}
                >
                  {p.name}
                </span>
                {blockers > 0 && (
                  <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center rounded-[9px] bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
                    {blockers}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onNouveauProjet}
            className={[
              "flex w-full items-center gap-2.5 rounded-lg px-2 py-[7px] text-left text-[12.5px] transition-colors duration-150 hover:bg-white/[0.03]",
              projects.length === 0 ? "text-rk-faint hover:text-rk-dim" : "text-rk-ghost hover:text-rk-dim",
            ].join(" ")}
          >
            + Nouveau projet
          </button>
      </div>

      {/* Lueur d'agent en bas, comme le design (radial teinte agent). */}
      <div className="flex-1" />
      {/* Porte de creation/import, presente sur TOUTES les planches du
          design - et seule porte reellement atteignable tant que le moteur
          recree un agent par defaut a chaque demarrage. */}
      <button
        type="button"
        onClick={onNouvelAgent}
        className={[
          "flex-none border-t border-rk-line-ghost px-[18px] py-[13px] text-left text-[12.5px] transition-colors",
          order.length === 0 ? "text-rk-accent" : "text-rk-faint hover:text-rk-dim",
        ].join(" ")}
      >
        + Nouvel agent
      </button>
      {/* Vue mobile : porte du chemin humain (appairage + ecoute). Le moteur
          existait deja ; sans ce geste, aucun code ne pouvait etre affiche a
          un telephone. */}
      <button
        type="button"
        onClick={onMobile}
        className="flex-none border-t border-rk-line-ghost px-[18px] py-[11px] text-left text-[12.5px] text-rk-faint transition-colors hover:text-rk-dim"
      >
        Vue mobile
      </button>
      {/* Canaux : sans ce geste, l'ecran d'accueil promettait d'etre joignable
          depuis Telegram et rien ne permettait de creer le canal. Le moteur
          repondait ; personne ne pouvait le declencher (audit du 22/07). */}
      <button
        type="button"
        onClick={onCanaux}
        className="flex-none border-t border-rk-line-ghost px-[18px] py-[11px] text-left text-[12.5px] text-rk-faint transition-colors hover:text-rk-dim"
      >
        Canaux
      </button>
      {/* Rituels : brief/digest a la demande. Le moteur etait entier et
          teste, aucun geste ne le declenchait (audit du 22/07). */}
      <button
        type="button"
        onClick={onRituels}
        className="flex-none border-t border-rk-line-ghost px-[18px] py-[11px] text-left text-[12.5px] text-rk-faint transition-colors hover:text-rk-dim"
      >
        Rituels
      </button>
      {/* Regles : le gouvernail de "toujours autoriser". Offrir la regle
          durable sans pouvoir la retrouver ni la retirer serait distribuer
          des permissions qu'on ne saurait plus reprendre. */}
      <button
        type="button"
        onClick={onRegles}
        className="flex-none border-t border-rk-line-ghost px-[18px] py-[11px] text-left text-[12.5px] text-rk-faint transition-colors hover:text-rk-dim"
      >
        Règles
      </button>
    </aside>
  );
}
