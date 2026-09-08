// LE GRAPHE - l'ecosysteme d'agents sur un canvas, MIROIR LIVE du reel.
//
// Une carte par agent du roster, posee sur un canvas SVG. Ici (Lot 1) : le socle
// et les noeuds. Les aretes (graphe de communication reel), le pulse des echanges
// et le pan/zoom viennent aux lots suivants - la structure les attend deja (une
// couche <g> unique porte tout, aretes DERRIERE les noeuds).
//
// LA CARTE EST CELLE DU REGISTRE DE L'ACCUEIL, mot pour mot sur les sources : le
// cadre de l'avatar porte l'etat (vermillon = attend une decision, encre = tourne,
// filet doux = arrete), le NOM, le role (description), les jetons MESURES
// (usage.input+output via formatTokens, sinon NonMesure - jamais un zero
// rassurant), et depuis quand la session tourne (formatRelative(started_at)). On
// ne recalcule aucune de ces valeurs : on rend ce que le moteur a deja mesure.
//
// AGENT ARRETE : carte estompee + libelle "ARRET" SANS heure. Le moteur ne mesure
// pas encore l'INSTANT d'arret (il porte started_at, pas de stopped_at) ; fabriquer
// un HH:MM depuis l'heure ou le front recoit le statut mentirait apres un reload
// (regle 13). Le vrai instant d'arret arrive par un micro-lot dedie (stopped_at
// plombe cote moteur) ; tant qu'il n'existe pas, pas d'horloge.
//
// TEXTE EN HTML, PAS EN UNITES SVG. Les cartes sont des foreignObject a l'echelle
// 1:1 (le SVG n'a pas de viewBox qui remettrait tout a l'echelle) : un texte pose
// en unites de viewBox retrecirait avec le canvas (mesure reference_svg_text_
// shrinks_with_its_viewbox). Le zoom du Lot 4 agira par transform sur la couche,
// un geste explicite de l'utilisateur, pas une mise a l'echelle subie.
//
// LECTURE SEULE : cette page n'edite pas la topologie (ca vit dans les reglages,
// RolePairsAgent). Un clic sur un noeud OUVRE l'agent (PanneauAgent, monte par
// RosterWindow), exactement comme le registre de l'accueil.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AgentStatus, ObservedState } from "@/lib/agentHost";
import { autoLayout, routerArete, styleArete, pointSurTrajet } from "@/lib/graphe-layout.mjs";
import { traficDepuisPulses, pulsesActifs, type Pulse } from "@/lib/pulse-graphe.mjs";
import { statutAffiche } from "@/lib/etat-agent.mjs";
import { formatClock, formatRelative, formatTokens } from "@/lib/format";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";

// Dimensions logiques d'une carte (unites canvas = pixels, echelle 1:1) et pas de
// la grille d'auto-layout. Le pas laisse une gouttiere entre deux cartes (assez
// pour que les aretes du Lot 2 y passent) : PAS_X - CARTE_L et PAS_Y - CARTE_H.
const CARTE_L = 224;
const CARTE_H = 92;
const PAS_X = 320; // gouttiere horizontale : 320 - 224 = 96
const PAS_Y = 200; // gouttiere verticale : 200 - 92 = 108

// Fenetre de fraicheur du trafic : une arete est "recente" (trait plein) si un
// echange y a circule dans les dernieres FENETRE_TRAFIC_MS. Valeur de REGLAGE
// (pas une mesure, regle 13) : assez longue pour qu'un echange reste visible,
// assez courte pour distinguer l'actif du dormant. A ajuster a l'usage.
const FENETRE_TRAFIC_MS = 8000;
// Duree de la course du point vermillon le long d'une arete (Lot 3). Reglage.
const DUREE_PULSE_MS = 700;

function estArrete(a: AgentStatus): boolean {
  return a.status === "stopped" || a.status === "error";
}

// HORLOGE D'ANIMATION : elle tourne (via requestAnimationFrame) TANT QU'un pulse
// est encore dans la fenetre - le temps que les points circulent et que les
// aretes se rallument puis s'eteignent. Elle S'ARRETE des qu'il n'y a plus rien a
// animer : pas de rAF en boucle a vide quand le graphe est au repos. Temps REEL
// (Date.now), pas l'horloge epinglable : une animation live n'est pas capturee
// deterministiquement, et la baseline (sans trafic) n'en depend pas.
function useHorlogeAnimee(pulses: Pulse[], fenetreMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let raf = 0;
    const encoreActif = (t: number) => pulses.some((p) => t - p.at < fenetreMs);
    const boucle = () => {
      const t = Date.now();
      setNow(t);
      if (encoreActif(t)) raf = requestAnimationFrame(boucle);
    };
    if (encoreActif(Date.now())) raf = requestAnimationFrame(boucle);
    return () => cancelAnimationFrame(raf);
  }, [pulses, fenetreMs]);
  return now;
}

// LES POINTS VERMILLON qui circulent le long des aretes pendant un echange. Un
// pulse voyage de `from` vers `to` : si `from` est le premier bout canonique, il
// suit le trace de 0 a 1, sinon a rebours (1 a 0). Rendu DERRIERE les noeuds
// (comme les aretes) : le point disparait sous les cartes aux extremites, il
// n'est visible que sur la partie visible de l'arete. On ne longe qu'une arete
// DECLAREE : un echange sur une paire absente du graphe n'a pas de trace a suivre.
function Pulses({
  graphe,
  positions,
  pulses,
  now,
}: {
  graphe: [string, string][] | null;
  positions: Map<string, { x: number; y: number }>;
  pulses: Pulse[];
  now: number;
}) {
  if (!graphe?.length || !pulses.length) return null;
  const aretes = new Set(graphe.map(([a, b]) => `${a}\t${b}`));
  return (
    <>
      {pulsesActifs(pulses, now, DUREE_PULSE_MS).map((p) => {
        const [a, b] = p.from < p.to ? [p.from, p.to] : [p.to, p.from];
        if (!aretes.has(`${a}\t${b}`)) return null;
        const pa = positions.get(a);
        const pb = positions.get(b);
        if (!pa || !pb) return null;
        const { points } = routerArete(pa, pb);
        const prog = Math.min(1, (now - p.at) / DUREE_PULSE_MS);
        const t = p.from < p.to ? prog : 1 - prog;
        const pt = pointSurTrajet(points, t);
        return (
          <circle key={p.id} data-pulse={p.id} cx={pt.x} cy={pt.y} r={4.5} style={{ fill: "var(--rk-accent)" }} />
        );
      })}
    </>
  );
}

// LES ARETES du graphe de communication, DERRIERE les noeuds (les cartes opaques
// recouvrent le trace, donc la partie visible part du bord de chaque carte).
// Routage orthogonal (routerArete) ; les COUDES sont des jonctions marquees d'un
// carre vermillon. Trait PLEIN = trafic recent, POINTILLE = lien existant mais
// silencieux (styleArete + fenetre de fraicheur). Le trafic (buffer des
// bus.message) arrive au Lot 3 : ici il est absent -> tout pointille, honnete
// (aucun echange observe), jamais un faux "actif".
function Aretes({
  graphe,
  positions,
  trafic,
  now,
}: {
  graphe: [string, string][] | null;
  positions: Map<string, { x: number; y: number }>;
  trafic?: Record<string, number>;
  now: number;
}) {
  if (!graphe?.length) return null;
  return (
    <>
      {graphe.map(([a, b]) => {
        const pa = positions.get(a);
        const pb = positions.get(b);
        // Une arete vers un agent hors du layout (pas dans state.order) n'a pas de
        // point d'accroche : on la saute plutot que d'inventer une position.
        if (!pa || !pb) return null;
        const { points, jonctions } = routerArete(pa, pb);
        const cle = `${a}\t${b}`; // graphe.lire rend deja des paires triees (a<b)
        const plein = styleArete(cle, trafic ?? null, now, FENETRE_TRAFIC_MS) === "plein";
        return (
          <g key={cle} data-arete={cle}>
            <polyline
              points={points.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              style={{ stroke: "var(--rk-line)" }}
              strokeWidth={plein ? 2 : 1.25}
              strokeDasharray={plein ? undefined : "3 5"}
              data-trafic={plein ? "recent" : "silencieux"}
            />
            {jonctions.map((j, i) => (
              <rect
                key={i}
                x={j.x - 3}
                y={j.y - 3}
                width={6}
                height={6}
                style={{ fill: "var(--rk-accent)" }}
              />
            ))}
          </g>
        );
      })}
    </>
  );
}

function Noeud({
  slug,
  agent,
  obs,
  attente,
  x,
  y,
  onOuvrir,
}: {
  slug: string;
  agent: AgentStatus;
  obs: ObservedState | undefined;
  attente: boolean;
  x: number;
  y: number;
  onOuvrir: (slug: string) => void;
}) {
  const arrete = estArrete(agent);
  const etat = attente ? "attente" : arrete ? "arrete" : "actif";
  // Etat fin (Lot 5, meme lecture que l'Accueil) : Endormi / En file expliquent
  // POURQUOI l'agent est arrete, a la place d'un "Arrete" muet.
  const fin = statutAffiche(agent);

  return (
    <foreignObject
      x={x - CARTE_L / 2}
      y={y - CARTE_H / 2}
      width={CARTE_L}
      height={CARTE_H}
      style={{ overflow: "visible" }}
    >
      <button
        type="button"
        data-noeud={slug}
        onClick={() => onOuvrir(slug)}
        className={[
          "relative flex h-full w-full flex-col justify-between border border-rk-line bg-rk-panel px-3 py-2.5 text-left transition-colors duration-100 hover:bg-rk-sel",
          arrete ? "opacity-55" : "",
        ].join(" ")}
      >
        {/* CARRE VERMILLON coin haut-droit : l'etat de la carte. Il ne prend le
            vermillon QUE quand l'agent attend une decision - le seul etat sur
            lequel on agit (regle du vermillon, index.css). Sinon un filet muet :
            la carte garde son coin sans crier au loup. La selection (Lot 4)
            reutilisera ce meme repere. */}
        <span
          aria-hidden="true"
          data-etat={etat}
          className={["absolute top-0 right-0 size-2", attente ? "bg-rk-accent" : "bg-rk-line"].join(" ")}
        />

        <span className="flex min-w-0 items-center gap-2.5">
          <AgentAvatar slug={slug} taille={30} etat={etat} />
          <span className="min-w-0">
            <span className="block truncate text-[11px] font-bold tracking-[0.06em] text-rk-bright uppercase">
              {agent.name}
            </span>
            <span className="mt-0.5 block truncate text-[11px] text-rk-dim">
              {attente ? (
                <span className="text-rk-accent-txt">Attend votre accord</span>
              ) : fin.libelle ? (
                fin.libelle
              ) : (
                (agent.description ?? (arrete ? "Arrêté" : "Prêt"))
              )}
            </span>
          </span>
        </span>

        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] tabular-nums text-rk-text">
            {obs?.usage ? (
              formatTokens(obs.usage.input_tokens + obs.usage.output_tokens)
            ) : (
              <NonMesure quoi="Jetons" />
            )}
          </span>
          {/* Session (depuis quand elle tourne) ou "ARRET". Pour un agent arrete,
              on ajoute l'heure d'arret SEULEMENT si le moteur l'a mesuree
              (stopped_at reel, stampe a la sortie du process) ; sinon "ARRET" nu.
              Jamais une heure derivee du rendu, qui mentirait apres un reload
              (regle 13). */}
          <span className="rk-libelle-fin text-rk-dim">
            {arrete
              ? agent.stopped_at
                ? `ARRÊT ${formatClock(agent.stopped_at)}`
                : "ARRÊT"
              : agent.started_at
                ? formatRelative(agent.started_at).replace(/^il\s*y\s*a\s*/u, "")
                : "—"}
          </span>
        </span>
      </button>
    </foreignObject>
  );
}

export function Graph({
  order,
  agents,
  observed,
  approvals,
  graphe,
  busPulses,
  onOuvrirAgent,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  /** Demandes en attente par agent : un agent qui en a une prend l'etat "attente". */
  approvals: Record<string, { approval_id: string }[]>;
  /** Aretes du graphe de communication (paires canoniques). `null` = non mesure. */
  graphe: [string, string][] | null;
  /** Buffer des echanges bruts (bus.message). Alimente le pulse (point vermillon)
   *  et la fraicheur des aretes (plein pendant la fenetre). `[]` = aucun echange. */
  busPulses?: Pulse[];
  onOuvrirAgent: (slug: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  // On MESURE le cadre plutot que de supposer une taille : l'auto-layout doit
  // remplir la surface reelle, et le canvas suit le redimensionnement de la
  // fenetre. Tant que la mesure n'est pas faite (w=0), on ne place rien - on ne
  // devine pas une taille qui ferait sauter les noeuds au premier redraw.
  const [taille, setTaille] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mesurer = () => setTaille({ w: el.clientWidth, h: el.clientHeight });
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const positions = useMemo(
    () => autoLayout(order, { largeur: taille.w, hauteur: taille.h, pasX: PAS_X, pasY: PAS_Y }),
    [order, taille.w, taille.h],
  );

  // Le pulse (Lot 3) : le buffer des echanges alimente la fraicheur des aretes
  // (plein pendant la fenetre) ET les points qui circulent. L'horloge d'animation
  // ne tourne que tant qu'un echange est frais.
  const pulses = useMemo(() => busPulses ?? [], [busPulses]);
  const trafic = useMemo(() => traficDepuisPulses(pulses), [pulses]);
  const now = useHorlogeAnimee(pulses, FENETRE_TRAFIC_MS);

  return (
    <main
      ref={ref}
      data-surface="graphe"
      className="relative flex min-w-0 flex-1 overflow-hidden bg-rk-canvas"
    >
      {order.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="rk-libelle">Aucun agent à afficher</p>
        </div>
      ) : (
        taille.w > 0 && (
          <svg width={taille.w} height={taille.h} className="block">
            {/* UNE SEULE COUCHE porte tout : les aretes DERRIERE les noeuds (elles
                sont rendues d'abord = dessous), le transform pan/zoom (Lot 4)
                s'appliquera ici. */}
            <g data-couche="graphe">
              <Aretes graphe={graphe} positions={positions} trafic={trafic} now={now} />
              <Pulses graphe={graphe} positions={positions} pulses={pulses} now={now} />
              {order.map((slug) => {
                const a = agents[slug];
                const p = positions.get(slug);
                if (!a || !p) return null;
                return (
                  <Noeud
                    key={slug}
                    slug={slug}
                    agent={a}
                    obs={observed[slug]}
                    attente={(approvals[slug] ?? []).length > 0}
                    x={p.x}
                    y={p.y}
                    onOuvrir={onOuvrirAgent}
                  />
                );
              })}
            </g>
          </svg>
        )
      )}
    </main>
  );
}
