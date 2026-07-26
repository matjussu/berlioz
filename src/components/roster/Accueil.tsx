// ACCUEIL DECISIONNEL - la porte de l'application.
//
// L'application s'ouvrait sur une conversation. Elle s'ouvre maintenant sur ce
// qui attend une decision, ce qui est le produit en une phrase : il repond en
// silence a deux questions, et il y repond en permanence. Qu'est-ce qui attend
// ma decision. Ou en sont mes agents.
//
// TROIS ETATS, tous dessines dans les planches sauf le troisieme, dont les
// planches ne montrent que le vide.
//
// ------------------------------------------------------------------------
// L'ETAT VIDE, ET POURQUOI IL MONTRE CA
//
// C'est l'etat le plus frequent de la journee, et c'etait le plus pauvre : la
// moitie haute etait vide. Le remplir de graphiques recapitulatifs aurait ete
// facile et malhonnete - il aurait fallu inventer des chiffres, et sur l'ecran
// qu'on regarde en confiance, le matin, sans se mefier.
//
// Il montre donc une CASCADE de ce qui est mesure, dans l'ordre des questions
// que l'ordre pose : rien n'attend ma decision, alors qu'est-ce qui est bloque
// et depuis combien de temps ; rien n'est bloque, alors a quoi va servir ma
// journee ; rien n'est en cours non plus, alors on le dit et on s'arrete.
//
// Le premier niveau est le plus utile et c'est celui qu'on ne voit nulle part
// ailleurs : un ordre BLOQUE n'attend pas de decision - c'est justement le
// probleme. Il attend qu'on remarque qu'il est bloque. La file vide est
// exactement le moment ou on a le temps de le remarquer.

import type { AgentStatus, ApprovalEntry, ObservedState, ActiviteView, OrderView } from "@/lib/agentHost";
import { formatRelative, formatTokens } from "@/lib/format";
import { verbeDecision } from "@/lib/verbeDecision";
import { AgentAvatar } from "./AgentAvatar";
import { BandeActivite } from "./BandeActivite";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";

const RISQUE: Record<string, string> = {
  high: "Action sensible",
  medium: "Action à confirmer",
  low: "Action courante",
};

// ---------------------------------------------------------------------------
// La decision de tete, depliee
// ---------------------------------------------------------------------------

function DecisionDepliee({
  demande,
  agent,
  avalBloque,
  onDecide,
}: {
  demande: ApprovalEntry;
  agent: AgentStatus | undefined;
  /** Ordres a l'arret derriere cette decision. `null` = non mesure. */
  avalBloque: number | null;
  onDecide: (id: string, d: "approved" | "denied", scope?: "once" | "always") => void;
}) {
  const v = verbeDecision(demande.action_kind);
  const risque = RISQUE[demande.risk] ?? RISQUE.medium;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* En-tete : qui, quoi, depuis quand. L'anciennete est en VERMILLON
          parce qu'elle est la mesure du cout de mon inaction - c'est la seule
          chose de cet en-tete sur laquelle j'agis en decidant. */}
      <div className="flex flex-none items-start gap-5 border-b border-rk-line px-7 py-5">
        <AgentAvatar slug={demande.agent} taille={56} etat="attente" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] leading-[1.4] font-semibold text-rk-bright">
            <span className="font-bold">{agent?.name ?? demande.agent}</span> {demande.title}
          </h2>
          <div className="mt-2 flex items-center gap-3">
            <span className="rk-libelle">{risque}</span>
            {v.nature && <span className="rk-libelle">{v.nature}</span>}
          </div>
        </div>
        <div className="flex-none text-right">
          <div className="text-[30px] leading-none font-bold tracking-[-0.04em] text-rk-accent tabular-nums">
            {formatRelative(demande.created_at).replace(/^il\s*y\s*a\s*/u, "")}
          </div>
          <div className="rk-libelle-fin mt-1.5">
            {avalBloque == null ? (
              <NonMesure quoi="Ordres à l'arrêt derrière" />
            ) : avalBloque > 0 ? (
              `${avalBloque} ordre${avalBloque > 1 ? "s" : ""} à l'arrêt derrière`
            ) : (
              "rien à l'arrêt derrière"
            )}
          </div>
        </div>
      </div>

      {/* La commande EXACTE, telle que le hub l'a enregistree. Jamais une
          reformulation : c'est ce qui sera lance. */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 px-7 py-5">
        {demande.command && (
          <div className="border border-rk-line bg-rk-field px-4 py-3 text-[13px] leading-[1.7] break-all text-rk-strong">
            {demande.command}
          </div>
        )}
        {demande.cwd && <div className="text-[11.5px] text-rk-dim">dans {demande.cwd}</div>}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "approved", "once")}
            className="rk-btn"
          >
            {v.faire}
          </button>
          {/* La regle durable n'est JAMAIS le geste par defaut, et jamais
              offerte seule : elle est visible et revocable des sa naissance,
              dans Reglages puis Regles. */}
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "approved", "always")}
            title="Crée une règle durable, visible et révocable dans Réglages puis Règles"
            className="rk-btn-2"
          >
            {v.toujours}
          </button>
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "denied")}
            className="rk-btn-2"
          >
            Refuser
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// La file, en colonne
// ---------------------------------------------------------------------------

function LigneFile({
  demande,
  agent,
  rang,
  actif,
  onOuvrir,
}: {
  demande: ApprovalEntry;
  agent: AgentStatus | undefined;
  rang: number;
  actif: boolean;
  onOuvrir: () => void;
}) {
  const v = verbeDecision(demande.action_kind);
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className={[
        "grid w-full grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-rk-line px-4 py-3 text-left transition-colors duration-100",
        actif ? "bg-rk-accent text-rk-accent-fg" : "hover:bg-rk-sel",
      ].join(" ")}
    >
      <span className="text-[11px] tabular-nums">{String(rang).padStart(2, "0")}</span>
      <span className="truncate text-[11px] tracking-[0.06em] uppercase">
        {agent?.name ?? demande.agent}
        {v.nature ? ` · ${v.nature}` : ""}
      </span>
      <span className="text-[12px] tabular-nums">
        {formatRelative(demande.created_at).replace(/^il\s*y\s*a\s*/u, "")}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// L'etat vide : la cascade
// ---------------------------------------------------------------------------

function Vide({ ordres, onOuvrirOrdre }: { ordres: OrderView[]; onOuvrirOrdre: (o: OrderView) => void }) {
  const bloques = ordres.filter((o) => o.status === "blocked");
  const enCours = ordres.filter((o) => o.status === "dispatched" || o.status === "acked");

  if (bloques.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-none items-baseline gap-3 border-b border-rk-line px-7 py-4">
          <span className="rk-libelle-fort">Rien n'attend votre décision</span>
          <span className="rk-libelle">mais {bloques.length} ordre{bloques.length > 1 ? "s sont bloqués" : " est bloqué"}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {bloques.map((o) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex w-full items-start gap-4 border-b border-rk-line border-l-[3px] border-l-rk-accent px-7 py-4 text-left transition-colors hover:bg-rk-sel"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <span className="rk-libelle-fin">{o.order_id}</span>
                  <span className="text-[13px] font-semibold text-rk-bright">{o.title}</span>
                </div>
                {/* Le MOTIF est celui que l'agent a ecrit. On ne le reformule
                    pas : c'est lui qui sait pourquoi il est bloque. */}
                <div className="rk-prose mt-1.5">
                  {o.blocked?.reason ?? <NonMesure quoi="Motif du blocage" />}
                </div>
              </div>
              <div className="flex-none text-right">
                <div className="text-[13px] font-bold text-rk-accent tabular-nums">
                  {formatRelative(o.blocked?.at ?? o.dispatched_at).replace(/^il\s*y\s*a\s*/u, "")}
                </div>
                {o.aval_bloque > 0 && (
                  <div className="rk-libelle-fin mt-1">{o.aval_bloque} en aval</div>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (enCours.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-none items-baseline gap-3 border-b border-rk-line px-7 py-4">
          <span className="rk-libelle-fort">Rien n'attend votre décision</span>
          <span className="rk-libelle">
            {enCours.length} ordre{enCours.length > 1 ? "s" : ""} en cours
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {enCours.map((o) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex w-full items-baseline gap-4 border-b border-rk-line px-7 py-3 text-left transition-colors hover:bg-rk-sel"
            >
              <span className="rk-libelle-fin w-[190px] flex-none truncate">{o.order_id}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-rk-text">{o.title}</span>
              <span className="rk-libelle-fin flex-none">{o.to}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-start justify-center px-7">
      <span className="rk-libelle-fort">Rien n'attend votre décision</span>
      <p className="rk-prose mt-3">
        Aucun ordre n'est bloqué et aucun n'est en cours. Vos agents n'ont rien à vous demander.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Le registre des agents
// ---------------------------------------------------------------------------

function Registre({
  order,
  agents,
  observed,
  activite,
  approvals,
  onOuvrirAgent,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, { approval_id: string }[]>;
  onOuvrirAgent: (slug: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-[1.1] flex-col border-t border-rk-rule">
      <div className="grid flex-none grid-cols-[300px_1fr_150px] border-b border-rk-line px-6 py-2.5">
        <span className="rk-libelle">Agents · {order.length}</span>
        <span className="rk-libelle text-right">activité des 10 dernières minutes</span>
        <span className="rk-libelle text-right">jetons · depuis</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {order.map((slug) => {
          const a = agents[slug];
          if (!a) return null;
          const obs = observed[slug];
          const attente = (approvals[slug] ?? []).length > 0;
          const arrete = a.status === "stopped" || a.status === "error";
          return (
            <button
              key={slug}
              type="button"
              onClick={() => onOuvrirAgent(slug)}
              // Les lignes s'ETIRENT pour occuper la hauteur, comme sur les
              // planches : trois agents ne doivent pas laisser deux tiers de
              // registre vides, et la bande d'activite gagne de la place au
              // passage - c'est elle qu'on vient lire.
              className="grid min-h-[64px] w-full flex-1 grid-cols-[300px_1fr_150px] items-center gap-4 border-b border-rk-line px-6 py-3 text-left transition-colors hover:bg-rk-sel"
            >
              <span className="flex items-center gap-3.5">
                <AgentAvatar
                  slug={slug}
                  taille={40}
                  etat={attente ? "attente" : arrete ? "arrete" : "actif"}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold tracking-[0.06em] text-rk-bright uppercase">
                    {a.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-rk-dim">
                    {attente ? (
                      <span className="text-rk-accent-txt">Attend votre accord</span>
                    ) : obs?.plan?.total != null ? (
                      <Progression plan={obs.plan} compact />
                    ) : (
                      (a.description ?? (arrete ? "Arrêté" : "Prêt"))
                    )}
                  </span>
                </span>
              </span>
              <BandeActivite activite={activite[slug]} hauteur={30} />
              <span className="text-right">
                <span className="block text-[13px] text-rk-text tabular-nums">
                  {obs?.usage ? formatTokens(obs.usage.input_tokens + obs.usage.output_tokens) : <NonMesure quoi="Jetons" />}
                </span>
                <span className="rk-libelle-fin mt-0.5 block">
                  {a.started_at ? formatRelative(a.started_at).replace(/^il\s*y\s*a\s*/u, "") : "—"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function Accueil({
  order,
  agents,
  observed,
  activite,
  approvals,
  ordres,
  selection,
  onSelection,
  onDecide,
  onOuvrirAgent,
  onOuvrirOrdre,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, ApprovalEntry[]>;
  ordres: OrderView[];
  /** Decision depliee. `null` = file au repos, aucune depliee. */
  selection: string | null;
  onSelection: (id: string | null) => void;
  onDecide: (id: string, d: "approved" | "denied", scope?: "once" | "always") => void;
  onOuvrirAgent: (slug: string) => void;
  onOuvrirOrdre: (o: OrderView) => void;
}) {
  const file = Object.values(approvals).flat();
  const depliee = selection ? file.find((d) => d.approval_id === selection) : null;

  // Ordres a l'arret derriere une decision : on les cherche par l'agent, seul
  // lien mesure entre une demande d'approbation et un ordre. Quand l'agent n'a
  // aucun ordre connu, le compte est NON MESURE - pas zero.
  const avalDe = (d: ApprovalEntry): number | null => {
    const siens = ordres.filter((o) => o.to === d.agent && o.status !== "done");
    if (!siens.length) return null;
    return siens.reduce((n, o) => n + o.aval_bloque, 0);
  };

  return (
    <main data-surface="accueil" className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        {file.length === 0 ? (
          <Vide ordres={ordres} onOuvrirOrdre={onOuvrirOrdre} />
        ) : depliee ? (
          // FILE PLEINE : la tete depliee, les autres en colonne.
          <div className="grid min-h-0 flex-1 grid-cols-[300px_1fr]">
            <div className="flex min-h-0 flex-col border-r border-rk-line">
              <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-4 py-3">
                <span className="rk-libelle">File</span>
                <span className="rk-libelle">{file.length}</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {file.map((d, i) => (
                  <LigneFile
                    key={d.approval_id}
                    demande={d}
                    agent={agents[d.agent]}
                    rang={i + 1}
                    actif={d.approval_id === selection}
                    onOuvrir={() => onSelection(d.approval_id)}
                  />
                ))}
              </div>
              <button type="button" onClick={() => onSelection(null)} className="rk-btn-3 m-4">
                Replier la file
              </button>
            </div>
            <DecisionDepliee
              demande={depliee}
              agent={agents[depliee.agent]}
              avalBloque={avalDe(depliee)}
              onDecide={onDecide}
            />
          </div>
        ) : (
          // FILE AU REPOS : tout est liste, rien n'est deplie.
          <div className="flex min-h-0 flex-1 flex-col">
            {file.map((d) => {
              const v = verbeDecision(d.action_kind);
              return (
                <div
                  key={d.approval_id}
                  className="grid flex-1 grid-cols-[48px_1fr_auto] items-center gap-5 border-b border-rk-line px-6"
                >
                  <AgentAvatar slug={d.agent} taille={40} etat="attente" />
                  <h2 className="min-w-0 text-[15px] leading-[1.4] font-semibold text-rk-bright">
                    <span className="font-bold">{agents[d.agent]?.name ?? d.agent}</span> {d.title}
                  </h2>
                  <div className="flex flex-none gap-2">
                    <button
                      type="button"
                      onClick={() => onDecide(d.approval_id, "approved", "once")}
                      className="rk-btn"
                    >
                      {v.faire}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelection(d.approval_id)}
                      className="rk-btn-3"
                    >
                      Détail
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Registre
        order={order}
        agents={agents}
        observed={observed}
        activite={activite}
        approvals={approvals}
        onOuvrirAgent={onOuvrirAgent}
      />
    </main>
  );
}
