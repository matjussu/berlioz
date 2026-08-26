// LE PLANNING - PROJECTION VIVANTE DU BACKLOG (chantier 26/08).
//
// Le tableau ne tient PAS sa propre copie du backlog : il en DERIVE, par agent,
// 4 colonnes de deux natures (la logique pure vit dans src/lib/colonnes-planning.mjs,
// testee et falsifiee hors navigateur - le pixel n'est pas teste ici, le temoin
// visuel est la recette de Matteo) :
//   - En cours + Bloquee = etat COURANT d'un agent (max 1 carte chacune) ;
//   - Backlog + Livree    = LISTES (N cartes/agent).
//
// CARTES PAR AGENT : une carte est liee a UN agent. Le Backlog vient de
// l'INSTANTANE que chaque agent pousse (planning.projection) ; le relais
// Claudette-livre -> Jarvis-valide cree une 2e carte portee par le snapshot du
// RECEVEUR - le moteur ne fabrique rien, on rend ce que chacun a pousse.
//
// La couche "chantier non attribue" de la spec 2.3 (saisie manuelle sans
// destinataire) est RETIREE : un chantier pas encore confie vit dans le backlog
// de Jarvis (son instantane).

import type { AgentStatus, ObservedState, OrderView, Arbitrage, PlanningLine } from "@/lib/agentHost";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";
import { lecturePlan } from "@/lib/plan-agent.mjs";
import { deriverColonnes } from "@/lib/colonnes-planning.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

/** Au-dela, la cellule defile et annonce le reste. */
const CARTES_VISIBLES = 4;

const COLONNES = [
  { id: "backlog", libelle: "Backlog" },
  { id: "encours", libelle: "En cours" },
  { id: "bloquee", libelle: "Bloquée" },
  { id: "livree", libelle: "Livrée" },
] as const;

/** Une carte de backlog : ce que l'agent a pousse, {ref, titre}, rien invente. */
function CarteBacklog({ titre }: { titre: string }) {
  return (
    <div className="border border-rk-line px-3 py-2.5">
      <div className="line-clamp-2 text-[12.5px] leading-[1.45] text-rk-bright">{titre}</div>
    </div>
  );
}

/** Une carte d'ordre (En cours acked, Bloquee blocked, Livree). Le badge
 *  "sur main" n'apparait que sur une carte livree qui le porte. */
function CarteOrdre({
  o,
  badge_sur_main,
  onOuvrir,
}: {
  o: OrderView;
  badge_sur_main?: boolean;
  onOuvrir: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className="flex w-full flex-col gap-1.5 border border-rk-line px-3 py-2.5 text-left transition-colors duration-100 hover:bg-rk-sel"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="rk-libelle-fin truncate">{o.order_id}</span>
        {badge_sur_main !== undefined && (
          // BADGE, pas gate (Lot C) : l'entree en Livree est deja acquise
          // (order-done). Le badge DIT si le livrable est reellement sur main.
          <span
            data-badge-sur-main={badge_sur_main}
            className={[
              "rk-libelle-fin flex-none",
              badge_sur_main ? "text-rk-accent-txt" : "text-rk-dim",
            ].join(" ")}
          >
            {badge_sur_main ? "sur main" : "pas encore sur main"}
          </span>
        )}
      </div>
      <span className="line-clamp-2 text-[12.5px] leading-[1.45] font-semibold text-rk-bright">
        {o.title}
      </span>
    </button>
  );
}

/**
 * L'EN COURS D'UN AGENT. Le plan vivant prime : s'il a appele TodoWrite, on
 * rend son plan (lecturePlan, la meme lecture qu'ailleurs, aucune invention) ;
 * sinon la carte de l'ordre acked. `illisible` passe par NonMesure.
 */
function EnCoursCell({
  enCours,
  statut,
  plan,
  onOuvrir,
}: {
  enCours: { source: "plan" | "ordre"; ordre: OrderView | null } | null;
  statut?: string;
  plan?: ObservedState["plan"];
  onOuvrir: (o: OrderView) => void;
}) {
  if (!enCours) return <span className="rk-libelle-fin">-</span>;
  if (enCours.source === "ordre" && enCours.ordre) {
    return <CarteOrdre o={enCours.ordre} onOuvrir={() => onOuvrir(enCours.ordre!)} />;
  }
  const l = lecturePlan(statut, plan);
  if (l.genre === "illisible") {
    return (
      <span className="flex items-center gap-1.5" data-plan="illisible">
        <NonMesure quoi="Plan" className="size-[9px] flex-none" />
        <span className="rk-libelle-fin">{l.phrase}</span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-col gap-0.5" data-plan="plan">
      <span className="text-[11px] tabular-nums text-rk-bright">{l.phrase}</span>
      {l.plan?.en_cours && (
        <span className="min-w-0 truncate text-[11px] text-rk-dim">{l.plan.en_cours}</span>
      )}
    </span>
  );
}

/**
 * LA BLOQUEE D'UN AGENT, et la carte DIT qui elle attend - Matteo (un
 * arbitrage) ou Jarvis (un ordre bloque). Matteo doit voir d'un coup d'oeil si
 * ca l'attend LUI.
 */
function BloqueeCell({
  bloquee,
  onOuvrir,
}: {
  bloquee: { attend: "matteo" | "jarvis"; nbArbitrages: number; ordre: OrderView | null } | null;
  onOuvrir: (o: OrderView) => void;
}) {
  if (!bloquee) return <span className="rk-libelle-fin">-</span>;
  const qui = bloquee.attend === "matteo" ? "attend Matteo" : "attend Jarvis";
  if (bloquee.ordre) {
    return (
      <div className="flex flex-col gap-1">
        <span className="rk-libelle-fin text-rk-accent-txt" data-attend={bloquee.attend}>
          {qui}
        </span>
        <CarteOrdre o={bloquee.ordre} onOuvrir={() => onOuvrir(bloquee.ordre!)} />
        {bloquee.ordre.blocked?.reason && (
          <span className="text-[11.5px] leading-[1.5] text-rk-dim">
            {bloquee.ordre.blocked.reason}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 border-l-[3px] border-l-rk-accent border border-rk-line px-3 py-2.5">
      <span className="rk-libelle-fin text-rk-accent-txt" data-attend={bloquee.attend}>
        {qui}
      </span>
      <span className="text-[12.5px] text-rk-bright">
        {bloquee.nbArbitrages} arbitrage{bloquee.nbArbitrages > 1 ? "s" : ""} en attente
      </span>
    </div>
  );
}

export function Planning({
  order,
  agents,
  observed,
  ordres,
  arbitrages,
  planning,
  onOuvrirOrdre,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  /** Etat observe par agent. Porte le plan vivant, qui n'a AUCUNE persistance. */
  observed: Record<string, ObservedState>;
  ordres: OrderView[];
  /** Tous les arbitrages. `null` = non mesure, jamais « aucun ». */
  arbitrages: Arbitrage[] | null;
  /** Projection vivante par agent (planning.projection). */
  planning: PlanningLine[];
  onOuvrirOrdre: (o: OrderView) => void;
}) {
  const { lignes, parAgent } = deriverColonnes(
    { agents: order, planning, ordres, observed, arbitrages },
    {
      livreeIgnoreDone: uiSabotaged("livree-ignore-done"),
      badgeToujours: uiSabotaged("badge-sur-main-toujours"),
      carteSansAgentPasse: uiSabotaged("carte-sans-agent-passe"),
    },
  );

  return (
    <main data-surface="planning" className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="grid flex-none grid-cols-[180px_repeat(4,1fr)] border-b border-rk-line">
        <span className="rk-libelle border-r border-rk-line px-4 py-2.5">Agent</span>
        {COLONNES.map((c) => (
          <span key={c.id} className="rk-libelle border-r border-rk-line px-3 py-2.5">
            {c.libelle}
          </span>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {lignes.length === 0 && (
          <p className="rk-prose px-6 py-6">
            Aucun agent. Le tableau se remplit quand un agent pousse son backlog ou qu'un ordre
            circule sur le bus.
          </p>
        )}
        {lignes.map((slug) => {
          const col = parAgent.get(slug)!;
          return (
            <div
              key={slug}
              className="grid min-h-[104px] flex-1 grid-cols-[180px_repeat(4,1fr)] border-b border-rk-line"
            >
              <div className="flex min-w-0 items-center gap-3 border-r border-rk-line px-4">
                <AgentAvatar slug={slug} taille={28} etat="actif" />
                <span className="min-w-0 truncate text-[11px] font-bold tracking-[0.06em] text-rk-bright uppercase">
                  {agents[slug]?.name ?? slug}
                </span>
              </div>

              {/* Backlog : liste des cartes poussees par l'agent. */}
              <div className="flex min-w-0 flex-col gap-2 border-r border-rk-line p-2.5">
                {col.backlog.slice(0, CARTES_VISIBLES).map((c) => (
                  <CarteBacklog key={c.ref} titre={c.titre} />
                ))}
                {col.backlog.length > CARTES_VISIBLES && (
                  <span className="rk-libelle-fin">{col.backlog.length - CARTES_VISIBLES} de plus</span>
                )}
                {col.backlog.length === 0 && <span className="rk-libelle-fin">-</span>}
              </div>

              {/* En cours (max 1) : plan vivant ou ordre acked. */}
              <div className="flex min-w-0 flex-col justify-center gap-2 border-r border-rk-line p-2.5">
                <EnCoursCell
                  enCours={col.enCours}
                  statut={agents[slug]?.status}
                  plan={observed[slug]?.plan}
                  onOuvrir={onOuvrirOrdre}
                />
              </div>

              {/* Bloquee (max 1) : attend Matteo ou Jarvis. */}
              <div className="flex min-w-0 flex-col justify-center gap-2 border-r border-rk-line p-2.5">
                <BloqueeCell bloquee={col.bloquee} onOuvrir={onOuvrirOrdre} />
              </div>

              {/* Livree : done ET !archivee, badge sur_main. */}
              <div className="flex min-w-0 flex-col gap-2 border-r border-rk-line p-2.5">
                {col.livree.slice(0, CARTES_VISIBLES).map((x) => (
                  <CarteOrdre
                    key={x.ordre.order_id}
                    o={x.ordre}
                    badge_sur_main={x.badge_sur_main}
                    onOuvrir={() => onOuvrirOrdre(x.ordre)}
                  />
                ))}
                {col.livree.length > CARTES_VISIBLES && (
                  <span className="rk-libelle-fin">{col.livree.length - CARTES_VISIBLES} de plus</span>
                )}
                {col.livree.length === 0 && <span className="rk-libelle-fin">-</span>}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
