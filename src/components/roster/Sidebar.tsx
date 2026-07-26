// Colonne laterale : equipe d'agents + projets. Chaque ligne reflete l'etat
// REEL de l'agent (statut, approbation en attente, canal coupe). Rien de fige :
// tout vient du store useRoster, lui-meme alimente par les evenements moteur.
//
// Langage Berlioz : la pastille de couleur a cede la place a l'avatar
// deterministe, les intitules de section sont des libelles en majuscules, et
// le vermillon ne sert qu'a ce qui attend un geste (compteur de decisions,
// canal rompu, erreur). Un agent arrete ou au repos reste en encre attenuee.

import type { ActiviteView, AgentStatus, ObservedState, QuotaView } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { STATUS } from "@/lib/status-agent.mjs";
import { AgentAvatar } from "./AgentAvatar";
import { BandeActivite } from "./BandeActivite";
import { JaugeQuota } from "./JaugeQuota";
import { Progression } from "./Progression";

interface SidebarProps {
  order: string[];
  agents: Record<string, AgentStatus>;
  selected: string | null;
  approvals: Record<string, { approval_id: string }[]>;
  channels: Record<string, ChannelView>;
  projects: { slug: string; name: string }[];
  selectedProject: string | null;
  projectBlockers: Record<string, number>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  quota: QuotaView | null;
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
  observed,
  activite,
  onSelect,
}: {
  agent: AgentStatus;
  selected: boolean;
  approvalCount: number;
  channelDown: boolean;
  observed: ObservedState | undefined;
  activite: ActiviteView | undefined;
  onSelect: () => void;
}) {
  const stopped = agent.status === STATUS.STOPPED;
  const working = agent.status === STATUS.WORKING;
  const starting = agent.status === STATUS.STARTING;
  const errored = agent.status === STATUS.ERROR;

  // Sous-ligne : la priorite dit ce qui compte le plus a montrer. Le ton
  // vermillon est reserve a ce qui appelle un geste de l'utilisateur.
  let sub = agent.description ?? "";
  let subTone = "text-rk-dim";
  if (approvalCount > 0) {
    sub = "Attend votre accord";
    subTone = "text-rk-accent-txt";
  } else if (channelDown) {
    sub = "Canal déconnecté";
    subTone = "text-rk-accent-txt";
  } else if (errored) {
    sub = "Erreur";
    subTone = "text-rk-accent-txt";
  } else if (stopped) {
    sub = "Arrêté";
    subTone = "text-rk-ghost";
  } else if (starting) {
    sub = "Démarrage…";
    subTone = "text-rk-dim";
  } else if (!sub) {
    sub = working ? "En cours" : "Prêt";
    subTone = "text-rk-dim";
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      className={[
        "group relative flex w-full flex-col gap-1.5 border-b border-rk-line px-3 py-2.5 text-left transition-colors duration-100",
        selected ? "bg-rk-sel" : "hover:bg-rk-sel",
      ].join(" ")}
    >
      {/* Marque de selection : un filet fort, pas une teinte. */}
      {selected && <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-rk-rule" />}
      <span className="flex w-full items-center gap-3">
      <AgentAvatar
        slug={agent.slug}
        taille={30}
        etat={approvalCount > 0 ? "attente" : stopped ? "arrete" : "actif"}
      />
      <span className="min-w-0 flex-1">
        <span
          className={[
            "block truncate text-[11px] font-bold tracking-[0.09em] uppercase",
            stopped && !approvalCount ? "text-rk-dim" : "text-rk-bright",
          ].join(" ")}
        >
          {agent.name}
        </span>
        {/* Quand un plan est MESURE, il remplace le libelle generique : "en
            cours" ne dit rien que "Cablage du connecteur, etape 4 sur 9" ne
            dise mieux. Sans plan mesure, on garde la sous-ligne d'etat - on ne
            met pas de hachure ici, elle est deja sur la bande juste en dessous
            et deux hachures cote a cote ne diraient pas deux ignorances. */}
        {observed?.plan?.total != null && !approvalCount ? (
          <span className="block truncate text-[11px] leading-tight text-rk-dim">
            <Progression plan={observed.plan} compact />
          </span>
        ) : (
          <span className={`block truncate text-[11px] leading-tight ${subTone}`}>{sub}</span>
        )}
      </span>
      {/* Indicateur droit : badge approbation > alerte canal > pouls travail. */}
      {approvalCount > 0 ? (
        <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
          {approvalCount}
        </span>
      ) : channelDown ? (
        <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
          !
        </span>
      ) : working ? (
        // Pouls d'activite : un point, seule forme ronde toleree du systeme
        // (d'ou `rk-rond`, qui la dispense de la regle de rayon zero). Il est
        // en encre, pas en vermillon : un agent qui travaille n'attend rien.
        <span className="rk-rond rk-pulse size-1.5 flex-none bg-rk-rule" />
      ) : null}
      </span>
      {/* BANDE D'ACTIVITE, sous la ligne : c'est une frise, elle a besoin de la
          largeur. Elle dit ce que le pouls ne dit pas - depuis quand, et quoi.
          Sans journal, elle prend la hachure du non-mesure : une bande plate
          se lirait "il n'a rien fait", ce qu'on ne sait pas. */}
      <BandeActivite activite={activite} hauteur={22} />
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
  observed,
  activite,
  quota,
  onSelect,
  onSelectProject,
  onNouvelAgent,
  onNouveauProjet,
  onMobile,
  onCanaux,
  onRituels,
  onRegles,
}: SidebarProps) {
  const enBas =
    "flex-none border-t border-rk-line px-[18px] py-[11px] text-left text-[11px] tracking-[0.14em] uppercase text-rk-dim transition-colors hover:bg-rk-sel hover:text-rk-bright";

  return (
    <aside
      data-surface="colonne"
      className="flex w-[248px] flex-none flex-col border-r border-rk-rule bg-rk-sidebar"
    >
      {/* Bandeau de titre. Le filet est FORT : il separe l'identite du produit
          du registre des agents, pas deux blocs de meme rang. */}
      <div className="flex h-[52px] flex-none items-baseline gap-2 border-b border-rk-line px-4">
        <span className="rk-libelle-fort">Berlioz</span>
        <span className="rk-libelle-fin">local</span>
      </div>
      {/* QUOTA : indicateur GLOBAL, donc en barre haute et jamais sur une ligne
          d'agent. C'est le quota de l'abonnement, partage par tous. */}
      <div className="flex flex-none flex-col gap-2 border-b border-rk-rule px-4 py-3">
        <JaugeQuota quota={quota} />
      </div>

      {/* AGENTS */}
      <div className="flex flex-col">
        <div className="flex items-baseline justify-between border-b border-rk-line px-4 py-2.5">
          <span className="rk-libelle">Agents</span>
          <span className="rk-libelle">{order.length}</span>
        </div>
        {order.length === 0 && (
          <div className="border-b border-rk-line px-4 py-3 text-[12px] text-rk-ghost">
            Aucun agent pour l'instant
          </div>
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
              observed={observed[slug]}
              activite={activite[slug]}
              onSelect={() => onSelect(slug)}
            />
          );
        })}
      </div>

      {/* PROJETS - le bloc est TOUJOURS present : la porte de creation d'un
          projet ne peut pas dependre de l'existence d'un projet (c'etait le
          motif de l'ecran 2d inatteignable ; project.create sans geste est
          au registre depuis le 21/07). */}
      <div className="flex flex-col pt-5">
        <div className="border-b border-rk-line px-4 py-2.5">
          <span className="rk-libelle">Projets</span>
        </div>
        {projects.map((p) => {
          const active = p.slug === selectedProject;
          const blockers = projectBlockers[p.slug] ?? 0;
          return (
            <button
              type="button"
              key={p.slug}
              onClick={() => onSelectProject(p.slug)}
              className={[
                "relative flex w-full items-center gap-2.5 border-b border-rk-line px-4 py-2.5 text-left transition-colors duration-100",
                active ? "bg-rk-sel" : "hover:bg-rk-sel",
              ].join(" ")}
            >
              {active && <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-rk-rule" />}
              <span
                className={[
                  "flex-1 truncate text-[11px] tracking-[0.09em] uppercase",
                  active ? "font-bold text-rk-bright" : "text-rk-dim",
                ].join(" ")}
              >
                {p.name}
              </span>
              {/* Le compteur de blocages est vermillon : c'est litteralement
                  ce qui attend une decision. Il n'apparait QUE pour le projet
                  ouvert, dont le digest a ete lu - ailleurs, ne rien afficher
                  vaut mieux qu'un zero qui affirmerait "aucun blocage" sans
                  l'avoir mesure. */}
              {blockers > 0 && (
                <span className="flex h-[17px] min-w-[17px] flex-none items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
                  {blockers}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onNouveauProjet}
          className="flex w-full items-center border-b border-rk-line px-4 py-2.5 text-left text-[11px] tracking-[0.09em] text-rk-dim uppercase transition-colors hover:bg-rk-sel hover:text-rk-bright"
        >
          + Nouveau projet
        </button>
      </div>

      <div className="flex-1" />

      {/* Portes du bas. Chacune ouvre une surface que le moteur savait deja
          servir et que rien ne permettait de declencher (audit du 22/07) :
          creation/import d'agent, vue mobile, canaux, rituels, regles. */}
      <button
        type="button"
        onClick={onNouvelAgent}
        className={`${enBas} ${order.length === 0 ? "text-rk-accent-txt" : ""}`}
      >
        + Nouvel agent
      </button>
      <button type="button" onClick={onMobile} className={enBas}>
        Vue mobile
      </button>
      <button type="button" onClick={onCanaux} className={enBas}>
        Canaux
      </button>
      <button type="button" onClick={onRituels} className={enBas}>
        Rituels
      </button>
      <button type="button" onClick={onRegles} className={enBas}>
        Règles
      </button>
    </aside>
  );
}
