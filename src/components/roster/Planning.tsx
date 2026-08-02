// PLANNING - la matrice des ordres, agents en lignes, avancement en colonnes.
//
// SIX COLONNES, et deux d'entre elles n'existaient pas cote moteur avant ce
// lot. Elles ne sont pas du decor : chacune a son geste.
//
//   BACKLOG   les chantiers saisis, sans ordre encore. Le fichier existait et
//             personne ne pouvait y ecrire.
//   ENVOYE    l'ordre est parti, l'agent n'a pas accuse.
//   EN COURS  accuse.
//   BLOQUE    avec le MOTIF ecrit par l'agent, jamais reformule.
//   LIVRE     l'agent a livre. C'est une mesure du bus.
//   CLOS      l'humain a regarde et considere l'affaire finie. Ce n'est PAS
//             une mesure : c'est un geste, et il n'existait nulle part.
//
// LIVRE ET CLOS NE SE CONFONDENT PAS. Fondre les deux ferait disparaitre le
// second, et un ordre livre resterait pour toujours dans "livre" - ou pire,
// une cloture serait deduite du temps ecoule, ce qui serait une valeur
// inventee.
//
// LE BACKLOG N'EST PAS PAR AGENT. Un chantier n'a pas de destinataire : c'est
// ce qu'on a decide de faire avant qu'un ordre existe. Le ranger dans la ligne
// d'un agent lui inventerait un responsable. Sa colonne traverse donc toutes
// les lignes.

import { useState } from "react";
import type { AgentStatus, ObservedState, OrderView, Arbitrage } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";
import { estNonClasse } from "@/lib/non-classe.mjs";
import { lecturePlan } from "@/lib/plan-agent.mjs";
// Meme contrat partage que l'accueil et le telephone : la selection de ce qui
// attend vit une fois.
import { enAttente } from "@/lib/arbitrage.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

/** Au-dela, la cellule ne grandit plus : elle defile et annonce le reste. */
const CARTES_VISIBLES = 4;

export interface Chantier {
  id: string;
  title: string;
  at: string | null;
}

type Colonne = "envoye" | "encours" | "bloque" | "livre" | "clos";

const COLONNES: { id: Colonne; libelle: string }[] = [
  { id: "envoye", libelle: "Envoyé" },
  { id: "encours", libelle: "En cours" },
  { id: "bloque", libelle: "Bloqué" },
  { id: "livre", libelle: "Livré" },
  { id: "clos", libelle: "Clos" },
];

function colonneDe(o: OrderView): Colonne {
  if (o.clos) return "clos";
  if (o.status === "done") return "livre";
  if (o.status === "blocked") return "bloque";
  if (o.status === "acked") return "encours";
  return "envoye";
}

function Carte({ o, onOuvrir }: { o: OrderView; onOuvrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className={[
        "flex w-full flex-col gap-1.5 border px-3 py-2.5 text-left transition-colors duration-100 hover:bg-rk-sel",
        o.status === "blocked" ? "border-rk-line border-l-[3px] border-l-rk-accent" : "border-rk-line",
      ].join(" ")}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="rk-libelle-fin truncate">{o.order_id}</span>
        {/* Un ordre sans projet n'est pas cache : on le DIT. Sans cette
            mention il se fondrait dans les autres et personne ne saurait
            pourquoi il n'apparait dans aucun tableau de bord. */}
        {estNonClasse(o.project) && <span className="rk-libelle-fin flex-none">non rattaché</span>}
      </div>
      <span className="line-clamp-2 text-[12.5px] leading-[1.45] font-semibold text-rk-bright">
        {o.title}
      </span>
      {o.status === "blocked" && (
        <span className="mt-0.5 block border-t border-rk-line pt-1.5">
          <span className="rk-libelle-fin text-rk-accent-txt">
            bloqué {formatRelative(o.blocked?.at ?? o.dispatched_at).replace(/^il\s*y\s*a\s*/u, "")}
            {o.aval_bloque > 0 ? ` · ${o.aval_bloque} en aval` : ""}
          </span>
          <span className="mt-1 block text-[11.5px] leading-[1.5] text-rk-dim">
            {o.blocked?.reason ?? <NonMesure quoi="Motif du blocage" />}
          </span>
        </span>
      )}
      {o.clos && <span className="rk-libelle-fin">clos {formatRelative(o.clos.at)}</span>}
    </button>
  );
}

function Cellule({ ordres, onOuvrir }: { ordres: OrderView[]; onOuvrir: (o: OrderView) => void }) {
  const [tout, setTout] = useState(false);
  // CAS LAID TRAITE : un agent avec vingt ordres livres. La cellule ne peut pas
  // grandir indefiniment sans deformer toute la ligne, donc elle borne et le
  // DIT. Une troncature muette ferait croire que le reste n'existe pas.
  const visibles = tout ? ordres : ordres.slice(0, CARTES_VISIBLES);
  const reste = ordres.length - visibles.length;
  return (
    <div className="flex min-w-0 flex-col gap-2 border-r border-rk-line p-2.5">
      {visibles.map((o) => (
        <Carte key={o.order_id} o={o} onOuvrir={() => onOuvrir(o)} />
      ))}
      {reste > 0 && (
        <button type="button" onClick={() => setTout(true)} className="rk-btn-3 rk-btn-mini">
          {reste} de plus
        </button>
      )}
    </div>
  );
}

/**
 * LE PLAN D'UN AGENT SUR SA LIGNE DE PLANNING.
 *
 * Trois rendus pour trois faits distincts, et aucun n'invente : la phrase vient
 * de `lecturePlan` (src/lib/plan-agent.mjs), servie aussi au telephone - un
 * seul endroit decide de ce qu'on a le droit de dire.
 *
 * `illisible` passe par `NonMesure` : la texture hachuree dit « je n'ai pas
 * mesure » sans ressembler a un vide. C'est exactement la distinction que ce
 * composant existe pour tenir.
 */
function PlanAgent({ statut, plan }: { statut?: string; plan?: ObservedState["plan"] }) {
  const l = lecturePlan(statut, plan);
  if (l.genre === "illisible") {
    return (
      <span className="flex items-center gap-1.5" data-plan="illisible">
        <NonMesure quoi="Plan" className="size-[9px] flex-none" />
        <span className="rk-libelle-fin">{l.phrase}</span>
      </span>
    );
  }
  if (l.genre === "vide") {
    return (
      <span className="rk-libelle-fin" data-plan="vide">
        {l.phrase}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-baseline gap-1.5" data-plan="plan">
      <span className="text-[11px] tabular-nums text-rk-bright">{l.phrase}</span>
      {l.plan?.en_cours && (
        <span className="min-w-0 truncate text-[11px] text-rk-dim">{l.plan.en_cours}</span>
      )}
    </span>
  );
}

export function Planning({
  order,
  agents,
  observed,
  ordres,
  arbitrages,
  chantiers,
  projetCourant,
  onOuvrirOrdre,
  onInscrireChantier,
  onRetirerChantier,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  /** Etat observe par agent. Porte le plan, qui n'a AUCUNE persistance. */
  observed: Record<string, ObservedState>;
  ordres: OrderView[];
  /** Tous les arbitrages. `null` = non mesure, jamais « aucun ». */
  arbitrages: Arbitrage[] | null;
  chantiers: Chantier[];
  /** Projet ou s'inscrit un nouveau chantier. `null` = aucun projet, donc le
   *  geste n'est pas offert plutot que d'ecrire dans un projet devine. */
  projetCourant: string | null;
  onOuvrirOrdre: (o: OrderView) => void;
  onInscrireChantier: (titre: string) => void;
  onRetirerChantier: (id: string) => void;
}) {
  const [saisie, setSaisie] = useState("");

  const parAgent = new Map<string, Map<Colonne, OrderView[]>>();
  // sabotage : le planning ne groupe plus que par les ordres. Le bureau ne
  // portait PAS le trou du 6.1 - il pose deja une ligne par agent connu - mais
  // sans levier, « un agent sans ordre est visible ici » ne serait garde par
  // rien, et la propriete tiendrait par accident jusqu'au jour ou quelqu'un
  // simplifie cette boucle.
  if (!uiSabotaged("planning-agent-sans-ordre-muet"))
    for (const slug of order) parAgent.set(slug, new Map());
  for (const o of ordres) {
    if (!parAgent.has(o.to)) parAgent.set(o.to, new Map());
    const m = parAgent.get(o.to)!;
    const c = colonneDe(o);
    m.set(c, [...(m.get(c) ?? []), o]);
  }
  // LES ARBITRAGES DU PLANNING, groupes par AGENT : cet ecran repond a « ou en
  // est chacun ». Bloquants d'abord dans chaque groupe - un arbitrage qui
  // bloque son agent arrete un travail en cours, les autres attendent.
  const arbitragesDe = new Map<string, Arbitrage[]>();
  for (const x of enAttente(arbitrages)) {
    if (!arbitragesDe.has(x.agent)) arbitragesDe.set(x.agent, []);
    arbitragesDe.get(x.agent)!.push(x);
  }
  for (const liste of arbitragesDe.values())
    liste.sort((x, y) => Number(Boolean(y.bloquant)) - Number(Boolean(x.bloquant)));
  // Un agent CONNU DU SEUL MAGASIN a quand meme sa ligne : il a pose une
  // question, donc il travaille, et cet ecran est fait pour voir qui travaille.
  for (const slug of arbitragesDe.keys()) if (!parAgent.has(slug)) parAgent.set(slug, new Map());

  const lignes = [...parAgent.keys()];
  const compte = (c: Colonne) => ordres.filter((o) => colonneDe(o) === c).length;

  const inscrire = () => {
    const t = saisie.trim();
    if (!t || !projetCourant) return;
    onInscrireChantier(t);
    setSaisie("");
  };

  return (
    <main data-surface="planning" className="flex min-w-0 flex-1 overflow-hidden">
      {/* BACKLOG : colonne pleine hauteur, hors des lignes d'agent. Un chantier
          n'a pas de destinataire ; lui en donner un serait inventer. */}
      <div className="flex w-[240px] flex-none flex-col border-r border-rk-rule">
        <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-3 py-2.5">
          <span className="rk-libelle">Backlog</span>
          <span className="rk-libelle">{chantiers.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
          <div className="flex flex-col gap-2">
            {chantiers.map((c) => (
              <div key={c.id} className="group border border-rk-line px-3 py-2.5">
                <div className="text-[12.5px] leading-[1.45] text-rk-bright">{c.title}</div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="rk-libelle-fin">{c.at ? formatRelative(c.at) : ""}</span>
                  <button
                    type="button"
                    onClick={() => onRetirerChantier(c.id)}
                    aria-label={`Retirer le chantier ${c.title}`}
                    className="rk-libelle-fin underline-offset-2 hover:text-rk-accent-txt hover:underline"
                  >
                    retirer
                  </button>
                </div>
              </div>
            ))}
            {chantiers.length === 0 && (
              // Colonne VIDE : elle le dit, elle ne se remplit pas de decor.
              <p className="rk-prose text-[12px]">
                Aucun chantier inscrit. Un chantier est ce qu'on a décidé de faire, avant qu'un
                ordre existe.
              </p>
            )}
          </div>
        </div>
        {/* LE GESTE. Sans lui la colonne serait mort-nee : le fichier avait un
            lecteur et zero ecrivain. */}
        <div className="flex-none border-t border-rk-line p-2.5">
          {projetCourant ? (
            <div className="flex flex-col gap-2">
              <input
                className="rk-champ w-full"
                value={saisie}
                placeholder="inscrire un chantier"
                aria-label="Titre du chantier"
                onChange={(e) => setSaisie(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && inscrire()}
              />
              <button
                type="button"
                onClick={inscrire}
                disabled={!saisie.trim()}
                className="rk-btn rk-btn-mini"
              >
                Inscrire
              </button>
            </div>
          ) : (
            <p className="rk-prose text-[12px]">
              Créez un projet pour y inscrire des chantiers.
            </p>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="grid flex-none grid-cols-[180px_repeat(5,1fr)] border-b border-rk-line">
          <span className="rk-libelle border-r border-rk-line px-4 py-2.5">Agent</span>
          {COLONNES.map((c) => (
            <span key={c.id} className="rk-libelle border-r border-rk-line px-3 py-2.5">
              {c.libelle}
              {compte(c.id) > 0 ? ` · ${compte(c.id)}` : ""}
            </span>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {lignes.length === 0 && (
            <p className="rk-prose px-6 py-6">
              Aucun agent. La matrice se remplit quand des ordres circulent sur le bus.
            </p>
          )}
          {lignes.map((slug) => {
            const m = parAgent.get(slug)!;
            const vide = COLONNES.every((c) => !(m.get(c.id) ?? []).length);
            return (
              <div
                key={slug}
                className="grid min-h-[104px] flex-1 grid-cols-[180px_repeat(5,1fr)] border-b border-rk-line"
              >
                <div className="flex min-w-0 items-center gap-3 border-r border-rk-line px-4">
                  <AgentAvatar slug={slug} taille={28} etat="actif" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="min-w-0 truncate text-[11px] font-bold tracking-[0.06em] text-rk-bright uppercase">
                      {agents[slug]?.name ?? slug}
                    </span>
                    {/* CE QUE L'AGENT COMPTE FAIRE. Le vide DIT lequel des deux
                        il est - « aucune tâche annoncée » sur un agent qui
                        tourne est une mesure, « plan non lisible » sur un agent
                        éteint en est une autre. Aucun des deux n'affirme qu'un
                        plan a existé : la donnée ne le porte pas. */}
                    <PlanAgent statut={agents[slug]?.status} plan={observed[slug]?.plan} />
                    {/* CE QU'IL ATTEND DE MATTEO, bloquant d'abord. Le planning
                        FILTRE - il ne montre d'un arbitrage que ce qui concerne
                        son agent - et il a le droit de manquer des choses par
                        construction, parce que l'accueil, lui, ne filtre pas.
                        Un arbitrage sans projet apparait ici comme les autres :
                        la cle de cet ecran est l'AGENT, pas le projet. */}
                    {(arbitragesDe.get(slug) ?? []).length > 0 && (
                      <span
                        data-arbitrages-de={slug}
                        data-bloquant={(arbitragesDe.get(slug) ?? []).some((x) => x.bloquant)}
                        className="rk-libelle-fin text-rk-accent-txt"
                        title={(arbitragesDe.get(slug) ?? []).map((x) => x.question).join(" · ")}
                      >
                        {(arbitragesDe.get(slug) ?? []).length} arbitrage
                        {(arbitragesDe.get(slug) ?? []).length > 1 ? "s" : ""}
                        {(arbitragesDe.get(slug) ?? []).some((x) => x.bloquant)
                          ? " · bloque"
                          : ""}
                      </span>
                    )}
                  </div>
                </div>
                {/* CAS LAID TRAITE : un agent sans aucun ordre. La ligne le dit
                    une fois, au lieu de laisser cinq cellules vides qui
                    ressembleraient a un chargement en cours. */}
                {vide ? (
                  <div className="col-span-5 flex items-center px-3">
                    <span className="rk-libelle-fin">aucun ordre pour cet agent</span>
                  </div>
                ) : (
                  COLONNES.map((c) => (
                    <Cellule key={c.id} ordres={m.get(c.id) ?? []} onOuvrir={onOuvrirOrdre} />
                  ))
                )}
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
