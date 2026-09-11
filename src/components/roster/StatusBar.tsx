// Bandeau d'etat bas. REGLE : afficher, ne pas decider. Chaque metrique vient
// d'une mesure (observabilite du moteur) ou se rend comme NON MESUREE. Aucune
// valeur n'est inventee, aucune n'influe sur le comportement d'un agent.
//
// Langage Berlioz : intitules en libelles majuscules, chiffres tabulaires, et
// surtout le tiret "—" remplace par le rendu systeme du non-mesure (NonMesure).
// Le tiret disait "il n'y a rien" ; ce n'est pas ce qu'on sait. On sait qu'on
// n'a pas mesure, et c'est une autre affirmation.

import { useEffect, useState, type ReactNode } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { formatContext, formatTokens } from "@/lib/format";
import { STATUS } from "@/lib/status-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { ContexteDetail } from "./ContexteDetail";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";

function Cell({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-2 border-r border-rk-line px-[18px] first:pr-[18px] first:pl-0 ${className}`}
    >
      <span className="rk-libelle-fin">{label}</span>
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
  // DÉTAIL-AU-CLIC (Lot 4) : la jauge s'ouvre en panneau de répartition. État
  // local, refermé à Échap ou au clic hors du panneau. Se referme aussi si le
  // contexte cesse d'être mesurable (agent arrêté) : un panneau ouvert sur une
  // jauge disparue n'aurait plus d'ancre.
  const [detailOuvert, setDetailOuvert] = useState(false);
  // Remplissage = le POURCENTAGE rendu par getContextUsage() (calcul cote CLI),
  // lu tel quel : re-deriver total/window cote ecran ferait diverger la barre du
  // texte. Le texte affiche total_tokens / window (maxTokens), le meme
  // denominateur que celui du pourcentage SDK. Mesure a confirmer au test live :
  // que percentage porte bien sur maxTokens et non rawMaxTokens (non etabli
  // statiquement, cf sdk.d.ts:3035-3038 sans prose).
  const contexteMesure = ctx?.source === "mesure" && ctx.percent != null;
  const ratio = ctx?.percent != null ? Math.max(0, Math.min(1, ctx.percent / 100)) : null;
  const tool = observed?.current_tool?.name ?? null;
  const subagents = observed?.subagents.running.length ?? 0;
  // MODELE REELLEMENT MONTE, pas l'echo de la requete. Le reel = la cle primaire
  // de result.modelUsage (model_usage.primary, mesure). `observed.model` est
  // l'echo de system/init (state.mjs:206), qu'on ne presente JAMAIS comme le
  // modele monte. Depuis le retrait de la surface Conformite (2026-09-10),
  // cette barre est la SEULE surface qui tienne la distinction echo/reel.
  // Turn-requiring : null tant qu'aucun tour -> NonMesure au rendu, jamais
  // l'echo ni le configure. Le levier "barre-modele-echo" fait retomber sur
  // l'echo pour la falsification.
  const model = uiSabotaged("barre-modele-echo")
    ? (observed?.model ?? null)
    : (observed?.model_usage?.primary ?? null);

  // Fermeture du panneau : à Échap, et dès que la jauge n'est plus cliquable
  // (contexte non mesuré / agent arrêté) pour ne pas laisser un panneau orphelin.
  const jaugeCliquable = !stopped && contexteMesure;
  useEffect(() => {
    if (!detailOuvert) return;
    if (!jaugeCliquable) {
      setDetailOuvert(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailOuvert(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detailOuvert, jaugeCliquable]);

  return (
    // A LA LARGEUR D'UNE FICHE (480 px par defaut depuis le dock, lot 2a), les
    // six cellules demandent ~700 px : la barre passe sur deux lignes au lieu de
    // couper ses dernieres cellules sous le bord (mesure du vecteur panneau-dock,
    // 11/09 : 215 px rognes a 480). Interim : la barre segmentee 1n arrive au 2c.
    <div className="flex min-h-10 flex-none flex-wrap items-center gap-y-1 border-t border-rk-rule bg-rk-footer px-7 py-1 text-[12px] text-rk-mid">
      {/* Contexte : MESURE par getContextUsage() (cumul reel, source unique). Sur
          agent arrete, la derniere valeur connue est CONSERVEE et libellee comme
          telle - le stream a disparu, on ne re-mesure plus. */}
      <Cell label="Contexte" className="relative">
        {stopped ? (
          <span className="text-rk-dim">
            conservé{ctx?.total_tokens != null ? ` · ${formatTokens(ctx.total_tokens)}` : ""}
          </span>
        ) : contexteMesure ? (
          <>
            {/* Jauge de remplissage du contexte : un rail plein, sans rayon.
                Passive à l'oeil, mais CLIQUABLE (Lot 4) : elle ouvre le détail
                façon /context. Le remplissage reste l'essentiel visible. */}
            <button
              type="button"
              onClick={() => setDetailOuvert((v) => !v)}
              aria-expanded={detailOuvert}
              aria-label="Détail du contexte"
              data-action="contexte-detail"
              className="flex items-center gap-2 rounded-sm px-1 -mx-1 hover:bg-rk-line focus-visible:outline focus-visible:outline-1 focus-visible:outline-rk-rule"
            >
              <span className="inline-block h-[5px] w-[72px] overflow-hidden bg-rk-line">
                <span
                  className="block h-full bg-rk-rule transition-[width] duration-500"
                  style={{ width: `${Math.max(2, (ratio ?? 0) * 100)}%` }}
                />
              </span>
              <span className="text-rk-strong tabular-nums">
                {formatContext(ctx.total_tokens, ctx.window)}
              </span>
            </button>
            {/* Le tour est reellement suspendu sur le gate d'approbation. */}
            {pending && <span className="text-rk-dim">en pause</span>}
            {detailOuvert ? (
              <>
                {/* Clic hors du panneau : referme. Sous le panneau, au-dessus du reste. */}
                <button
                  type="button"
                  aria-hidden
                  tabIndex={-1}
                  onClick={() => setDetailOuvert(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <ContexteDetail context={ctx} usage={observed?.usage} />
              </>
            ) : null}
          </>
        ) : (
          <NonMesure quoi="Contexte" />
        )}
      </Cell>

      <Cell label="Outil">
        {pending ? (
          <span className="text-[11.5px] text-rk-accent-txt">{pending.tool} · en attente</span>
        ) : tool ? (
          <span className="text-rk-strong">{tool}</span>
        ) : (
          <NonMesure quoi="Outil en cours" />
        )}
      </Cell>

      {/* PLAN : la progression de l'agent sur son propre decoupage, lue dans
          ses appels TodoWrite. Elle a sa place ici, parmi les mesures de
          session - et nulle part ailleurs sans nouvel ecran. */}
      <Cell label="Plan">
        <Progression plan={observed?.plan} compact />
      </Cell>

      <Cell label="Sous-agents">
        {/* Zero sous-agent EST une mesure : elle s'ecrit 0, pas "non mesure".
            La nuance est tout l'objet du systeme. */}
        {observed ? (
          <span className={subagents ? "text-rk-strong" : "text-rk-dim"}>{subagents}</span>
        ) : (
          <NonMesure quoi="Sous-agents" />
        )}
      </Cell>

      <Cell label="Telegram">
        {channel ? (
          channel.down ? (
            <span className="text-rk-accent-txt">
              {channel.connector.replace(/^tg:/, "@")} · déconnecté
            </span>
          ) : (
            <span className="text-rk-strong">{channel.connector.replace(/^tg:/, "@")}</span>
          )
        ) : stopped ? (
          <span className="text-rk-dim">en veille</span>
        ) : (
          <NonMesure quoi="Canal" />
        )}
      </Cell>

      <div className="ml-auto flex items-center gap-2">
        <span className="rk-libelle-fin">Modèle</span>
        {model ? <span className="text-rk-strong">{model}</span> : <NonMesure quoi="Modèle" />}
      </div>
    </div>
  );
}
