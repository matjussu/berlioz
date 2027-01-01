// Le graphe : les agents allumés, reliés d'après qui a allumé qui, et d'après qui s'est écrit
// dans la journée. Un carré par vrai
// message qui passe, jamais d'animation sans message. Les cartes se posent à la main.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { depasseSeuil, pointSurTrajet, zoomAutourDe } from "@/lib/graphe-layout.mjs";
import { cleArete, prochainReveil, pulsesActifs, traficDepuisPulses, type Pulse } from "@/lib/pulse-graphe.mjs";
import { LIBELLE_TYPE, nomCourt, nomDe, nomParmi } from "./agents";
import { Nom } from "./Nom";
import { CARTE, cadrer, glissement, liensDe, placer, tracer, type Pos, type Vue } from "./graphe-calcul";
import { Avatar } from "./Avatar";
import { PuceEtat } from "./PuceEtat";
import type { FicheAgent } from "./types";
import { JOUR_MS, type Echange } from "./useService";

/** Le temps d'un carré pour longer son trait, et celui où le trait reste plein après. */
const COURSE_MS = 2400;
const PLEIN_MS = 60_000;
const SEUIL_CLIC = 4;
const ZOOM = { min: 0.35, max: 2, cran: 1.1 };
/** Les cartes se posent sur une trame : deux cartes voisines s'alignent sans viser. */
const TRAME = 10;
const caler = (n: number) => Math.round(n / TRAME) * TRAME;

/** L'heure, image par image tant qu'un carré court, puis au prochain trait qui s'éteint. */
function useHorloge(passages: Pulse[], anime: boolean, visible: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    let image = 0;
    let minuterie = 0;
    const cycle = () => {
      const t = Date.now();
      setNow(t);
      const { enCourse, dansMs } = prochainReveil(passages, t, { dureeMs: COURSE_MS, fenetreMs: PLEIN_MS });
      if (anime && enCourse) image = requestAnimationFrame(cycle);
      else if (dansMs != null) minuterie = window.setTimeout(cycle, dansMs);
    };
    cycle();
    return () => {
      cancelAnimationFrame(image);
      clearTimeout(minuterie);
    };
  }, [passages, anime, visible]);
  return now;
}

type Prise = { nom: string | null; x: number; y: number; origine: Pos; bouge: boolean };

export function Graphe({ agents, lue, cache, passages, echanges, posees, cases, enCloture, onPoser, onOuvrir, onCourrier }: {
  agents: FicheAgent[];
  /** L'agent dont la fiche est ouverte. */
  lue: string | null;
  /** La largeur que les fiches ouvertes cachent, à droite d'un graphe large de `dispo`. */
  cache: (dispo: number) => number;
  passages: Pulse[];
  echanges: Echange[];
  posees: Record<string, Pos>;
  /** Les cases reçues par les cartes que personne n'a posées ; survit au changement de page. */
  cases: { current: Map<string, Pos> };
  enCloture: (nom: string) => boolean;
  onPoser: (nom: string, p: Pos) => void;
  onOuvrir: (nom: string) => void;
  onCourrier: (nom: string, avec: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [taille, setTaille] = useState({ l: 0, h: 0 });
  /** null : la vue suit les cartes. Sinon, celle que l'utilisateur a choisie, et la fiche ouverte à ce moment. */
  const [choisie, setChoisie] = useState<{ vue: Vue; lue: string | null } | null>(null);
  const [enMain, setEnMain] = useState<{ nom: string; p: Pos } | null>(null);
  const prise = useRef<Prise | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    const mesurer = () => setTaille({ l: el.clientWidth, h: el.clientHeight });
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const place = useMemo(
    () => placer(agents, enMain ? { ...posees, [enMain.nom]: enMain.p } : posees, cases.current),
    [agents, posees, enMain, cases],
  );
  useEffect(() => {
    cases.current = place.cases;
  }, [place, cases]);
  const { positions } = place;

  const reglee = choisie?.vue ?? cadrer(positions.values(), taille.l, taille.h);
  // La carte lue tombe sous la fiche : la vue glisse, juste assez pour la montrer, et revient quand la fiche se
  // ferme. Dès que l'utilisateur la bouge lui-même, elle est à lui.
  const carteLue = choisie && choisie.lue === lue ? undefined : positions.get(lue ?? "");
  const vue = carteLue ? { ...reglee, x: reglee.x - glissement(reglee, carteLue, taille.l - cache(taille.l)) } : reglee;
  const refVue = useRef(vue);
  refVue.current = vue;
  const regler = (v: Vue) => {
    refVue.current = v;
    setChoisie({ vue: v, lue });
  };
  const refRegler = useRef(regler);
  refRegler.current = regler;

  const visible = useFenetreVisible();
  const anime = !useMouvementReduit() && visible;
  const now = useHorloge(passages, anime, visible);
  const trafic = traficDepuisPulses([...echanges.map(({ de, vers, at }) => ({ id: "", from: de, to: vers, at })), ...passages]);
  const liens = liensDe(agents, echanges.filter((x) => now - x.at < JOUR_MS));

  // React écoute la molette en passif : il faut l'écoute native pour garder la page en place.
  useEffect(() => {
    const el = ref.current!;
    const molette = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const facteur = e.deltaY < 0 ? ZOOM.cran : 1 / ZOOM.cran;
      refRegler.current(zoomAutourDe(refVue.current, { x: e.clientX - r.left, y: e.clientY - r.top }, facteur, ZOOM.min, ZOOM.max));
    };
    el.addEventListener("wheel", molette, { passive: false });
    return () => el.removeEventListener("wheel", molette);
  }, []);

  const saisir = (nom: string | null, origine: Pos) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    prise.current = { nom, x: e.clientX, y: e.clientY, origine, bouge: false };
  };
  const bouger = (e: PointerEvent) => {
    const d = prise.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.bouge) {
      d.bouge = depasseSeuil(dx, dy, SEUIL_CLIC);
      if (!d.bouge) return;
      // La vue ne se recadre pas sous la main, ni une fois la carte posée.
      regler(vue);
    }
    if (d.nom) setEnMain({ nom: d.nom, p: { x: caler(d.origine.x + dx / vue.k), y: caler(d.origine.y + dy / vue.k) } });
    else regler({ ...vue, x: d.origine.x + dx, y: d.origine.y + dy });
  };
  const lacher = () => {
    const d = prise.current;
    prise.current = null;
    if (!d?.nom) return;
    if (!d.bouge) onOuvrir(d.nom);
    else if (enMain) onPoser(enMain.nom, enMain.p);
    setEnMain(null);
  };
  const annuler = () => {
    prise.current = null;
    setEnMain(null);
  };

  const traits = liens
    .map(({ parent, enfant, libre }) => {
      const p = positions.get(parent);
      const e = positions.get(enfant);
      const cle = cleArete(parent, enfant);
      return p && e ? { cle, parent, enfant, libre, points: tracer(p, e, libre), plein: now - (trafic[cle] ?? 0) <= PLEIN_MS } : null;
    })
    .filter((t) => t !== null)
    // Les traits partagent un tronc : ceux où un message vient de passer se dessinent dessus.
    .sort((a, b) => Number(a.plein) - Number(b.plein));

  return (
    <main
      ref={ref}
      data-surface="graphe"
      className="v2-graphe"
      style={{ backgroundPosition: `${vue.x}px ${vue.y}px`, backgroundSize: `${40 * vue.k}px ${40 * vue.k}px` }}
      onPointerDown={saisir(null, vue)}
      onPointerMove={bouger}
      onPointerUp={lacher}
      onPointerCancel={annuler}
    >
      <h1 className="sr-only">Graph</h1>
      {positions.size === 0 && <p className="v2-vide">No agent is on. Launch one from the home page, and its card will show up here.</p>}
      <div className="v2-graphe-monde" style={{ transform: `translate(${vue.x}px, ${vue.y}px) scale(${vue.k})` }}>
        <svg className="v2-graphe-traits" width="1" height="1">
          {traits.map(({ cle, parent, enfant, libre, points, plein }) => {
            const trace = points.map((q) => `${q.x},${q.y}`).join(" ");
            const bouts = libre ? [points[0], points[points.length - 1]] : points.slice(-1);
            const ouvrir = () => onCourrier(enfant, parent);
            return (
              <g
                key={cle}
                data-trait={`${parent}>${enfant}`}
                data-plein={plein ? "" : undefined}
                data-libre={libre ? "" : undefined}
                role="button"
                tabIndex={0}
                aria-label={`Messages between ${nomParmi(agents, parent)} and ${nomParmi(agents, enfant)}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={ouvrir}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  ouvrir();
                }}
              >
                <polyline points={trace} className="v2-trait-prise" />
                <polyline points={trace} className={plein ? "rk-graphe-fil" : "rk-graphe-fil rk-graphe-fil--silencieux"} />
                {bouts.map((q, i) => (
                  <rect key={i} x={q.x - 4} y={q.y - 4} width={8} height={8} className={plein ? "rk-graphe-port" : "rk-graphe-port rk-graphe-port--silencieux"} />
                ))}
              </g>
            );
          })}
          {anime &&
            pulsesActifs(passages, now, COURSE_MS).map((m) => {
              const t = traits.find((x) => x.cle === cleArete(m.from, m.to));
              if (!t) return null;
              const fait = Math.min(1, Math.max(0, (now - m.at) / COURSE_MS));
              const q = pointSurTrajet(t.points, m.from === t.parent ? fait : 1 - fait);
              return <rect key={m.id} data-carre={m.id} x={q.x - 6} y={q.y - 6} width={12} height={12} className="v2-carre" />;
            })}
        </svg>
        {agents.map((a) => {
          const p = positions.get(a.nom);
          if (!p) return null;
          return (
            <button
              key={a.nom}
              type="button"
              data-carte={a.nom}
              data-lue={a.nom === lue ? "" : undefined}
              aria-current={a.nom === lue || undefined}
              data-glisse={enMain?.nom === a.nom ? "" : undefined}
              title={nomDe(a)}
              onPointerDown={saisir(a.nom, p)}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
              onKeyDown={(e) => {
                const pas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                if (pas) {
                  e.preventDefault();
                  regler(vue);
                  onPoser(a.nom, { x: caler(p.x + pas[0] * TRAME * 2), y: caler(p.y + pas[1] * TRAME * 2) });
                }
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                onOuvrir(a.nom);
              }}
              className="rk-graphe-carte rk-ombre-dure v2-carte"
              style={{ left: p.x - CARTE.l / 2, top: p.y - CARTE.h / 2, width: CARTE.l, height: CARTE.h }}
            >
              <Avatar nom={a.nom} taille={40} agent={a} />
              <span className="min-w-0 flex-1">
                <span className="rk-graphe-nom"><Nom>{nomCourt(a)}</Nom></span>
                <span className="rk-graphe-role">{a.type === "travail" ? (a.projet ?? "No project") : LIBELLE_TYPE[a.type]}</span>
                <PuceEtat agent={a} enCloture={enCloture(a.nom)} />
              </span>
            </button>
          );
        })}
      </div>
      {choisie && (
        <button
          type="button"
          data-action="recentrer"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setChoisie(null)}
          className="rk-btn-2 v2-recentrer"
        >
          Show all
        </button>
      )}
    </main>
  );
}
