// REGLES DURABLES - le gouvernail de "toujours autoriser".
//
// Regle du lot (Matteo, 22/07) : jamais de regle durable sans son
// gouvernail. Offrir "toujours autoriser" sans pouvoir ensuite RETROUVER ni
// RETIRER ce qu'on a accorde, c'est distribuer des permissions qu'on ne
// saura plus reprendre. Les trois verbes sont donc cables ensemble - octroi,
// liste, revocation - ou aucun.
//
// Avant ce panneau, l'ecran n'envoyait que `scope: "once"` : aucune regle
// durable ne pouvait naitre d'un geste, et `approval.rules` comme
// `approval.revoke` n'avaient aucun appelant (audit du 22/07). C'etait
// coherent, mais c'etait aussi une fonction absente.
//
// CE QUE CE PANNEAU NE PROMET PAS : une regle n'expire pas. Le moteur la
// garde jusqu'a revocation explicite - il n'existe aucune duree de validite.
// L'ecran le DIT plutot que de laisser croire a une permission temporaire.

import { useCallback, useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";

interface Regle {
  rule: string;
  created_at?: string;
  created_from?: string;
  overly_broad?: boolean;
  uses?: number;
  last_used?: string | null;
}

function depuis(iso?: string): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

export function RulesPanel({
  agents,
  onClose,
}: {
  agents: Array<{ slug: string; name?: string }>;
  onClose: () => void;
}) {
  // `null` veut dire "pas encore lu", jamais "aucune regle". La difference
  // est visible a l'ecran : une liste vide rassurante sur une lecture qui a
  // echoue ferait croire qu'aucune permission n'est accordee.
  const [parAgent, setParAgent] = useState<Record<string, Regle[]> | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      const entrees = await Promise.all(
        agents.map(async (a) => {
          const r = await agentHost.request<{ rules?: Regle[] }>("approval.rules", {
            agent: a.slug,
          });
          return [a.slug, r?.rules ?? []] as const;
        })
      );
      setParAgent(Object.fromEntries(entrees));
      setErreur(null);
    } catch (e) {
      setParAgent(null);
      setErreur(String((e as Error)?.message ?? e));
    }
  }, [agents]);

  useEffect(() => {
    void relire();
  }, [relire]);

  const revoquer = async (agent: string, rule: string) => {
    setOccupe(`${agent}|${rule}`);
    setErreur(null);
    try {
      await agentHost.request("approval.revoke", { agent, rule });
      // On RELIT au lieu de retirer la ligne nous-memes : une interface qui
      // efface ce qu'elle vient de demander finit par afficher une
      // revocation qui n'a pas eu lieu.
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(null);
    }
  };

  const total =
    parAgent === null ? null : Object.values(parAgent).reduce((n, l) => n + l.length, 0);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-8">
      <div className="flex max-h-full w-[560px] flex-col overflow-hidden rounded-[14px] border border-[#232323] bg-[#0f0f0f]">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[15px] font-semibold text-rk-bright">Règles d’autorisation</span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto px-6 py-5">
          <p className="text-[12.5px] leading-relaxed text-rk-dim">
            Chaque règle autorise un geste sans redemander. Elle n’expire pas : elle vaut jusqu’à
            ce que vous la révoquiez ici.
          </p>

          {parAgent === null ? (
            <div className="text-[12.5px] text-rk-ghost">
              {erreur ? `Lecture impossible : ${erreur}` : "Lecture des règles…"}
            </div>
          ) : total === 0 ? (
            <div className="text-[12.5px] text-rk-ghost">
              Aucune règle durable. Chaque geste sera demandé.
            </div>
          ) : (
            agents.map((a) => {
              const regles = parAgent[a.slug] ?? [];
              if (regles.length === 0) return null;
              return (
                <div key={a.slug} className="flex flex-col gap-2">
                  <span className="text-[13px] font-semibold text-rk-strong">
                    {a.name ?? a.slug}
                  </span>
                  {regles.map((r) => (
                    <div
                      key={r.rule}
                      className="flex items-center justify-between gap-3 rounded-lg border border-rk-line-soft px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-mono text-[12.5px] text-rk-bright">
                          {r.rule}
                        </span>
                        <span className="text-[11.5px] text-rk-ghost">
                          {[
                            depuis(r.created_at) ? `accordée ${depuis(r.created_at)}` : null,
                            typeof r.uses === "number" ? `${r.uses} utilisation(s)` : null,
                            r.overly_broad ? "portée très large" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={occupe === `${a.slug}|${r.rule}`}
                        onClick={() => revoquer(a.slug, r.rule)}
                        className="flex-none rounded-lg border border-[#333] px-3 py-1.5 text-[12.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:opacity-40"
                      >
                        {occupe === `${a.slug}|${r.rule}` ? "…" : "Révoquer"}
                      </button>
                    </div>
                  ))}
                </div>
              );
            })
          )}

          {erreur && parAgent !== null && (
            <div className="text-[12.5px] text-rk-accent">{erreur}</div>
          )}
        </div>
      </div>
    </div>
  );
}
