// TABLEAU DE BORD PROJET (design 4a). Tout vient de project.digest /
// project.unclassified : ordres du bus, approbations du hub, activite git
// LOCALE, assets attaches. Rien n'est saisi a la main, rien n'est deduit d'un
// chiffre qu'on n'a pas.
//
// Volontairement ABSENTS parce que le moteur ne les expose pas (arbitrage
// Jarvis 21/07) : etat de CI et derniere mise en production. Un feu vert
// invente serait le pire cas. Ils reviendront avec le niveau 2 de la spec
// (jeton optionnel) - en attendant, pas d'emplacement vide qui reclame.

import type { AgentStatus, Blocker, ProjectDigest, Unclassified } from "@/lib/agentHost";
import { formatClock, formatRelative } from "@/lib/format";
import { AssetCard } from "./AssetCard";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** URL navigable d'un remote git (ssh ou https), ou null si non reconnu. */
function repoWebUrl(remote: string | null | undefined): string | null {
  if (!remote) return null;
  const ssh = remote.match(/^git@([^:]+):(.+?)(?:\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  if (/^https?:\/\//.test(remote)) return remote.replace(/\.git$/, "");
  return null;
}

function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return (
    <span
      className="flex-none rounded-full"
      style={{ width: size, height: size, background: color }}
    />
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3.5 flex items-center gap-2.5">
        <span className="text-[15px] font-semibold text-rk-bright">{title}</span>
        {count !== undefined && count > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-[9px] bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
            {count}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

export function ProjectDashboard({
  slug,
  digest,
  unclassified,
  agents,
  onDecide,
  onOpenAgent,
}: {
  slug: string;
  digest: ProjectDigest | null;
  unclassified: Unclassified | null;
  agents: Record<string, AgentStatus>;
  onDecide: (approvalId: string, decision: "approved" | "denied") => void;
  onOpenAgent: (slug: string) => void;
}) {
  const colorOf = (a?: string) => (a && agents[a]?.color) || "#4d4d4d";
  const nameOf = (a?: string) => (a && agents[a]?.name) || a || "—";

  if (!digest) {
    return (
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[52px] flex-none items-center border-b border-rk-line bg-rk-header px-12">
          <span className="text-[13px] font-semibold text-rk-strong">{slug}</span>
        </div>
        <div className="rk-fade flex flex-1 items-center justify-center text-[13px] text-rk-faint">
          Lecture du tableau de bord…
        </div>
      </main>
    );
  }

  const now = Date.now();
  const open = digest.orders.filter((o) => o.status !== "done").length;
  const doneThisWeek = digest.orders.filter(
    (o) => o.done_at && now - new Date(o.done_at).getTime() < WEEK_MS,
  ).length;
  const involved = new Set(digest.orders.map((o) => o.to)).size;
  const repo = digest.repos.find((r) => r.available);
  const web = repoWebUrl(repo?.remote);

  // Activite recente : commits git locaux + decisions d'approbation reelles.
  const commits = digest.repos
    .filter((r) => r.available)
    .flatMap((r) => (r.commits ?? []).map((c) => ({ ...c, repo: r.path })));
  const decisions = digest.approvals.recent ?? [];

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      {/* Pouls du projet */}
      <div className="flex h-[52px] flex-none items-center justify-between border-b border-rk-line bg-rk-header px-12">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[13px] font-semibold text-rk-strong">
            {digest.project?.name ?? slug}
          </span>
          <span className="text-[12px] text-rk-ghost">
            {involved > 0 ? `${involved} agent${involved > 1 ? "s" : ""} impliqué${involved > 1 ? "s" : ""}` : "aucun agent impliqué"}
          </span>
        </div>
        <div className="flex items-center text-[12px] text-rk-dim">
          <span className="flex items-baseline gap-1.5">
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{open}</span>
            ouvertes
          </span>
          <span className="ml-4 flex items-baseline gap-1.5 border-l border-[#242424] pl-4">
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{doneThisWeek}</span>
            livrées cette sem.
          </span>
          {repo?.branch && (
            <span className="ml-4 flex items-center gap-2 border-l border-[#242424] pl-4">
              <span className="font-mono text-[11.5px] text-rk-mid">{repo.branch}</span>
              {repo.clean === false && (
                <span className="text-rk-accent">{repo.dirty_files} modifié(s)</span>
              )}
            </span>
          )}
          {web && (
            <a
              href={web}
              target="_blank"
              rel="noreferrer"
              className="ml-4 border-l border-[#242424] pl-4 text-rk-dim transition-colors hover:text-rk-accent"
            >
              Dépôt ↗
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-12 pt-7 pb-6">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-8">
          {/* En attente de vous */}
          {digest.blockers.length > 0 && (
            <Section title="En attente de vous" count={digest.blockers.length}>
              <div className="flex flex-col rounded-[10px] border border-rk-warn-line border-l-2 border-l-rk-accent bg-rk-warn-bg">
                {digest.blockers.map((b: Blocker, i) => (
                  <div
                    key={`${b.kind}-${b.approval_id ?? b.order_id ?? i}`}
                    className="flex items-center gap-3 border-b border-[#221d12] px-[18px] py-3.5 last:border-b-0"
                  >
                    <Dot color={colorOf(b.agent)} />
                    <span className="w-[52px] flex-none truncate text-[12px] font-semibold text-rk-dim">
                      {nameOf(b.agent)}
                    </span>
                    <span className="flex-1 text-[13.5px] text-rk-strong">{b.title}</span>
                    <span className="flex-none text-[12px] text-rk-faint">
                      {formatRelative(b.since)}
                    </span>
                    {b.kind === "approbation-en-attente" && b.approval_id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "approved")}
                          className="flex-none rounded-md bg-rk-accent px-3.5 py-[5px] text-[12px] font-semibold text-rk-accent-fg transition-colors hover:bg-rk-accent-hi"
                        >
                          Autoriser
                        </button>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "denied")}
                          className="flex-none rounded-md border border-[#333] px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-[#444] hover:text-rk-bright"
                        >
                          Refuser
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenAgent(b.agent)}
                        className="flex-none rounded-md border border-[#333] px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-[#444] hover:text-rk-bright"
                      >
                        Répondre
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Prevu + Activite recente */}
          <div className="grid grid-cols-[1fr_380px] gap-14">
            <Section title="Prévu">
              {digest.prevu.length === 0 ? (
                <p className="text-[13px] text-rk-faint">Rien de prévu.</p>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {digest.prevu.map((p, i) => {
                    // Date affichee UNIQUEMENT si l'ordre porte une vraie
                    // echeance. Pas d'echeance inventee pour faire joli.
                    const order = p.order_id
                      ? digest.orders.find((o) => o.order_id === p.order_id)
                      : null;
                    const deadline = order?.deadline ?? null;
                    return (
                      <div key={p.order_id ?? p.id ?? i} className="flex items-center gap-3.5">
                        <span className="w-[58px] flex-none font-mono text-[11px] text-rk-dim">
                          {deadline
                            ? new Date(deadline).toLocaleDateString("fr-FR", {
                                weekday: "short",
                                day: "numeric",
                              })
                            : ""}
                        </span>
                        <Dot color={colorOf(p.agent)} size={6} />
                        <span className="flex-1 text-[13.5px] text-rk-strong">{p.title}</span>
                        <span className="text-[12px] text-rk-ghost">
                          {p.agent ? nameOf(p.agent) : "sans agent"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Section>

            <div className="border-l border-rk-line-faint pl-7">
              <div className="mb-3 text-[12.5px] font-semibold text-rk-dim">Activité récente</div>
              {commits.length === 0 && decisions.length === 0 ? (
                <p className="text-[12px] text-rk-faint">Aucune activité lisible.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {decisions.slice(0, 3).map((d) => (
                    <div key={d.approval_id} className="flex items-center gap-2.5">
                      <span className="w-11 flex-none font-mono text-[10.5px] text-rk-ghost">
                        {formatClock(d.decided_at)}
                      </span>
                      <Dot color="#4d4d4d" size={4} />
                      <span className="flex-1 truncate text-[12px] text-rk-dim">
                        {d.by === "ui" ? "Vous" : d.by} · {d.decision === "approved" ? "autorisé" : "refusé"} — {d.title}
                      </span>
                    </div>
                  ))}
                  {commits.slice(0, 6).map((c) => (
                    <div key={c.sha} className="flex items-center gap-2.5">
                      <span className="w-11 flex-none font-mono text-[10.5px] text-rk-ghost">
                        {formatClock(c.at)}
                      </span>
                      <Dot color="#4d4d4d" size={4} />
                      <span className="flex-1 truncate text-[12px] text-rk-dim">
                        {c.author} · {c.sha} — {c.subject}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Assets produits */}
          {digest.assets.length > 0 && (
            <Section title="Assets produits">
              <div className="grid grid-cols-4 gap-4">
                {digest.assets.map((a) => (
                  <AssetCard
                    key={a.path}
                    projectSlug={slug}
                    asset={a}
                    agentColor={colorOf(a.agent ?? undefined)}
                    agentName={nameOf(a.agent ?? undefined)}
                  />
                ))}
              </div>
            </Section>
          )}

          {/* Non classe : des ORDRES orphelins (ce que le moteur expose),
              visibles et jamais absorbes dans un projet par devinette. */}
          {unclassified && unclassified.count > 0 && (
            <div className="pb-6">
              <div className="mb-3 flex items-baseline gap-2.5">
                <span className="text-[13px] font-semibold text-rk-dim">Non classé</span>
                <span className="text-[12px] text-rk-ghost">sans projet rattaché</span>
              </div>
              <div className="flex flex-col">
                {unclassified.orders.map((o) => (
                  <div
                    key={o.order_id}
                    className="flex items-center gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <Dot color={colorOf(o.to)} size={6} />
                    <span className="flex-1 truncate text-[13px] text-rk-mid">
                      {o.title} · {nameOf(o.to)} · {formatRelative(o.dispatched_at)}
                    </span>
                  </div>
                ))}
              </div>
              {unclassified.hint && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-rk-ghost">
                  {unclassified.hint}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
