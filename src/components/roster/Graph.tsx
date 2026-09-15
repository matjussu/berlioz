// LE GRAPHE - l'ecosysteme d'agents sur un canvas, MIROIR LIVE du reel.
//
// Refonte V7, lot 5 (ordre 2026-09-15-1528) : le style de la maquette
// (`docs/conception/maquette-v7/berlioz-graph.html`) pose sur le moteur du graphe
// livre le 08/09 (lots 1 a 4, PR #161).
//
// CE QUI VIENT DE LA MAQUETTE : la carte (avatar 40, nom, role, jetons et duree,
// ombre dure de 6 px qui s'enfonce de 3 px pendant le glisser), le pip d'etat au
// coin, la grille a 8 % d'encre, les fils orthogonaux routes BORD A BORD avec un
// port carre a chaque bout, en trait plein quand un echange vient de passer et
// pointilles a 45 % sinon, et les paquets carres orange qui longent le fil.
//
// CE QUI RESTE DE L'APP, parce que la maquette est en retrait (conception §3,
// l.75-76) : un clic ouvre la fiche de l'agent, Entree aussi au clavier ; les
// positions et la vue sont memorisees par workspace ; le canvas n'est pas borne ;
// le zoom va de 0,35 a 2,5 ; le bouton recentrer. Et les paquets suivent les
// VRAIS bus.message.
//
// ECARTS NOMMES A LA MAQUETTE (cadrage accepte par Jarvis le 15/09) :
//  - le pip n'est orange que pour un agent qui ATTEND une decision, et c'est lui
//    qui clignote ; un agent vivant a un pip d'encre, un agent arrete un pip
//    creux. La maquette met aussi l'orange sur "live" : regle de l'orange du lot
//    0 (compteur de flotte) et d'AgentAvatar, l'orange designe ce sur quoi on agit ;
//  - UN paquet par vrai bus.message, de l'emetteur vers le destinataire. La
//    maquette boucle deux paquets en continu sur tout lien actif : une animation
//    adossee a aucun message (spec §2, chaque animation porte une information) ;
//  - les carres orange que l'app posait aux COUDES des fils disparaissent : V7
//    marque les bouts (ports, en encre), et un orange sans action a faire
//    contredirait la regle ;
//  - un agent arrete passe a l'attenue du systeme (--rk-dim) et a l'avatar
//    eteint, pas a 0,5 d'opacite qui ne tient pas le seuil AA (arbitrage de la
//    flotte, lot 1c) ;
//  - un agent arrete ne porte PAS le creux des jetons quand ils ne sont pas
//    mesures : "arret" seul. C'est la retouche d'accueil de Matteo du 12/09
//    (point 7) appliquee a la flotte : deux marques grises voisines se lisaient
//    comme une seule tache. Sur un agent VIVANT, des jetons non mesures gardent
//    leur creux, parce qu'un blanc s'y lirait "zero" ;
//  - AJOUT : quand les liaisons ne sont pas mesurees (`graphe` vaut null :
//    graphe.lire en echec ou pas encore rendu), le creux "non mesure" le dit.
//    Avant, cet etat et le deny-by-default (`[]`) rendaient le meme ecran sans
//    fil : "aucune liaison" et "je ne sais pas" se confondaient (invariant §2).
//
// ANIMATIONS CONTINUES (spec §2, l.53-54) : les paquets et le clignotement du pip
// s'arretent sous `prefers-reduced-motion` ET quand la fenetre est cachee. UNE
// verite les porte, `anime`, calculee ici et posee en `data-anime` sur la
// racine : le CSS ne fait clignoter le pip que sous cet attribut, et les paquets
// ne sont rendus que si elle est vraie. Pas de bloc `@media` a cote : deux
// mecanismes pour une seule regle finiraient par diverger, et une verite unique
// se falsifie par levier, moitie par moitie. Sous mouvement reduit un echange se
// lit encore - le fil passe en trait plein pendant la fenetre de fraicheur -, il
// ne se DEPLACE plus.
//
// TEXTE EN HTML, PAS EN UNITES SVG. Les cartes sont des foreignObject a l'echelle
// 1:1 (le SVG n'a pas de viewBox qui remettrait tout a l'echelle) : un texte pose
// en unites de viewBox retrecirait avec le canvas (mesure reference_svg_text_
// shrinks_with_its_viewbox). Le zoom agit par transform sur la couche, un geste
// explicite de l'utilisateur, pas une mise a l'echelle subie.
//
// LECTURE SEULE : cette page n'edite pas la topologie (ca vit dans les reglages,
// RolePairsAgent). Un clic sur un noeud OUVRE l'agent (PanneauAgent, monte par
// RosterWindow), exactement comme la flotte de l'accueil.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AgentStatus, ObservedState } from "@/lib/agentHost";
import {
  autoLayout,
  routerGraphe,
  styleArete,
  pointSurTrajet,
  fusionnerPositions,
  depasseSeuil,
  zoomAutourDe,
} from "@/lib/graphe-layout.mjs";
import { traficDepuisPulses, pulsesActifs, prochainReveil, type Pulse } from "@/lib/pulse-graphe.mjs";
import { heureEtat, statutAffiche } from "@/lib/etat-agent.mjs";
import { etatAvatar } from "@/lib/etat-avatar.mjs";
import { etatLigne } from "@/lib/flotte.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatClock, formatRelative, formatTokens } from "@/lib/format";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";

// Dimensions d'une carte (unites canvas = pixels, echelle 1:1). La largeur est
// celle de la maquette (`.node`, 222 px) ; la hauteur, 78 px, est celle d'une
// carte de la maquette rendue a 1440 x 900 (capture du 15/09 : avatar 40, deux
// marges de 12, trois lignes de texte). Elle est FIXE parce que le routage part
// des bords : graphe.verif.mjs exige qu'aucune carte ne deborde de ce cadre.
const CARTE = { l: 222, h: 78 };
// L'ombre dure sort de la carte de 6 px a droite et en bas : le foreignObject
// l'inclut, sinon elle serait coupee a son bord.
const OMBRE = 6;
const PAS_X = 320; // gouttiere horizontale : 320 - 222 = 98
const PAS_Y = 200; // gouttiere verticale : 200 - 78 = 122

// Fenetre de fraicheur du trafic : un fil est "recent" (trait plein) si un
// echange y a circule dans les dernieres FENETRE_TRAFIC_MS. Valeur de REGLAGE
// (pas une mesure, regle 13) : assez longue pour qu'un echange reste visible,
// assez courte pour distinguer l'actif du dormant. A ajuster a l'usage.
const FENETRE_TRAFIC_MS = 8000;
// Duree de la course d'un paquet le long d'un fil : celle de la maquette
// (`animateMotion dur="2.8s"`, berlioz-graph.html l.186). Reglage, pas une
// mesure. Elle etait de 700 ms avant le lot 5.
const DUREE_PAQUET_MS = 2800;

// Pan / zoom / drag (lot 4 du 08/09). Reglages.
const SEUIL_CLIC_PX = 4; // en-deca = clic (ouvre l'agent), au-dela = drag du noeud
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 2.5;
const ZOOM_FACTEUR = 1.1; // un cran de molette
const GRILLE_PAS = 40; // pas de la grille de fond (unites monde)

// LEVIERS (uiSabotage.ts), juges par verify/graphe.verif.mjs. Lus une fois au
// chargement du module, comme ceux de la flotte.
const SANS_ECHANGE = uiSabotaged("graphe-paquets-sans-echange");
const SANS_VEILLE = uiSabotaged("graphe-animations-sans-veille");
const REDUIT_IGNORE = uiSabotaged("graphe-mouvement-reduit-ignore");
const NON_MESURE_MUET = uiSabotaged("graphe-non-mesure-muet");
/** Levier regle 9 (micro-fix avatar, 16/09) : un agent en pause dessine comme disponible. */
const SABOTE_AVATAR = uiSabotaged("avatar-pause-dessine-disponible");

type Vue = { x: number; y: number; k: number };
const VUE_INITIALE: Vue = { x: 0, y: 0, k: 1 };
type Pos = { x: number; y: number };
/** Les routes des fils, cle "a\tb" (paire canonique) : calculees une fois par rendu,
 *  partagees par les fils et les paquets, qui longent donc exactement le meme trace. */
type Routes = Map<string, { points: Pos[]; ports: Pos[] }>;

// POSITIONS MEMORISEES + VUE, PAR WORKSPACE. localStorage est per-viewer et peut
// echouer (fenetre privee, quota, capture de vignette) : tout est encapsule en
// try/catch, et un echec laisse le graphe FONCTIONNER, sans memoire de positions.
function cleGraphe(workspace?: string | null): string {
  return `berlioz:graphe:${workspace ?? "defaut"}`;
}
function chargerGraphe(workspace?: string | null): { vue: Vue; overrides: Map<string, Pos> } {
  try {
    const brut = localStorage.getItem(cleGraphe(workspace));
    if (!brut) return { vue: VUE_INITIALE, overrides: new Map() };
    const d = JSON.parse(brut);
    const overrides = new Map<string, Pos>(
      Object.entries(d?.positions ?? {}).map(([s, p]) => {
        const q = p as Pos;
        return [s, { x: Number(q.x), y: Number(q.y) }];
      }),
    );
    const vue =
      d?.vue && typeof d.vue.k === "number"
        ? { x: Number(d.vue.x), y: Number(d.vue.y), k: Number(d.vue.k) }
        : VUE_INITIALE;
    return { vue, overrides };
  } catch {
    return { vue: VUE_INITIALE, overrides: new Map() };
  }
}
function sauverGraphe(workspace: string | null | undefined, vue: Vue, overrides: Map<string, Pos>): void {
  try {
    localStorage.setItem(
      cleGraphe(workspace),
      JSON.stringify({ vue, positions: Object.fromEntries(overrides) }),
    );
  } catch {
    /* localStorage indisponible : le graphe fonctionne, sans memoire de positions */
  }
}

function estArrete(a: AgentStatus): boolean {
  return a.status === "stopped" || a.status === "error";
}

// L'HORLOGE DU GRAPHE. Deux besoins, deux cadences (prochainReveil) :
//  - un paquet longe un fil : une image par rafraichissement, tant qu'il est en
//    course, et seulement si le mouvement est permis ;
//  - un fil plein doit redevenir pointille a la fin de sa fenetre de fraicheur :
//    UN minuteur pose sur l'echeance, mouvement permis ou non.
// Au repos, rien ne tourne. Fenetre cachee : rien ne tourne non plus, et le
// retour au premier plan relit l'heure tout de suite, sans quoi un fil resterait
// plein sur une heure figee. Temps REEL (Date.now), pas l'horloge epinglable :
// une animation live n'est pas capturee deterministiquement.
//
// `boucle` ne sert qu'au levier graphe-paquets-sans-echange : la boucle de la
// maquette n'a pas de fin de course, elle anime tant qu'il y a un fil.
function useHorlogeGraphe(
  pulses: Pulse[],
  { visible, mouvement, boucle }: { visible: boolean; mouvement: boolean; boucle: boolean },
): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let minuteur = 0;
    const cycle = () => {
      const t = Date.now();
      setNow(t);
      const { enCourse, dansMs } = prochainReveil(pulses, t, {
        dureeMs: DUREE_PAQUET_MS,
        fenetreMs: FENETRE_TRAFIC_MS,
      });
      if (mouvement && (enCourse || boucle)) raf = requestAnimationFrame(cycle);
      else if (dansMs != null) minuteur = window.setTimeout(cycle, dansMs);
    };
    cycle();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(minuteur);
    };
  }, [pulses, visible, mouvement, boucle]);
  return now;
}

/** La boucle de la maquette, pour le seul levier graphe-paquets-sans-echange :
 *  un paquet par fil declare, relance a chaque fin de course, sans message. */
function boucleMaquette(graphe: [string, string][] | null, now: number): Pulse[] {
  return (graphe ?? []).map(([a, b]) => ({
    id: `boucle:${a}-${b}`,
    from: a,
    to: b,
    at: now - (now % DUREE_PAQUET_MS),
  }));
}

// LES PAQUETS : un carre orange de 8 px par echange, qui longe le fil de
// l'emetteur vers le destinataire. On ne longe qu'une arete DECLAREE : un
// echange sur une paire absente du graphe n'a pas de fil a suivre. Le paquet
// porte l'id de l'enveloppe (`data-pulse`) : c'est ce qui permet au vecteur
// d'exiger qu'il vienne d'un vrai bus.message. Rendu DERRIERE les cartes, comme
// les fils.
function Pulses({ routes, pulses, now }: { routes: Routes; pulses: Pulse[]; now: number }) {
  if (!routes.size || !pulses.length) return null;
  return (
    <>
      {pulsesActifs(pulses, now, DUREE_PAQUET_MS).map((p) => {
        // La route est celle de la paire canonique (a -> b), celle du fil ; un
        // echange de b vers a la parcourt a rebours (graphe-layout.test.mjs, "SENS").
        const route = routes.get(p.from < p.to ? `${p.from}\t${p.to}` : `${p.to}\t${p.from}`);
        if (!route) return null;
        const prog = Math.min(1, Math.max(0, (now - p.at) / DUREE_PAQUET_MS));
        const pt = pointSurTrajet(route.points, p.from < p.to ? prog : 1 - prog);
        return (
          <rect
            key={p.id}
            data-pulse={p.id}
            x={pt.x - 4}
            y={pt.y - 4}
            width={8}
            height={8}
            className="rk-graphe-paquet"
          />
        );
      })}
    </>
  );
}

// LES FILS du graphe de communication, DERRIERE les cartes. Routage orthogonal
// bord a bord, un port carre a chaque bout, les ports d'un meme cote repartis
// (routerGraphe). Trait PLEIN =
// trafic recent, POINTILLE = lien existant mais silencieux (styleArete + fenetre
// de fraicheur). Au repos tout est pointille : honnete, aucun echange observe.
function Aretes({
  graphe,
  routes,
  trafic,
  now,
}: {
  graphe: [string, string][] | null;
  routes: Routes;
  trafic: Record<string, number>;
  now: number;
}) {
  if (!graphe?.length) return null;
  return (
    <>
      {graphe.map(([a, b]) => {
        const cle = `${a}\t${b}`; // graphe.lire rend deja des paires triees (a<b)
        // Une arete vers un agent hors du layout (pas dans state.order) n'a pas de
        // point d'accroche : routerGraphe ne la route pas, et on la saute plutot
        // que d'inventer une position.
        const route = routes.get(cle);
        if (!route) return null;
        const { points, ports } = route;
        const plein = styleArete(cle, trafic, now, FENETRE_TRAFIC_MS) === "plein";
        return (
          <g key={cle} data-arete={cle}>
            <polyline
              points={points.map((p) => `${p.x},${p.y}`).join(" ")}
              className={plein ? "rk-graphe-fil" : "rk-graphe-fil rk-graphe-fil--silencieux"}
              data-trafic={plein ? "recent" : "silencieux"}
            />
            {ports.map((p, i) => (
              <rect
                key={i}
                data-port
                x={p.x - 3}
                y={p.y - 3}
                width={6}
                height={6}
                className={plein ? "rk-graphe-port" : "rk-graphe-port rk-graphe-port--silencieux"}
              />
            ))}
          </g>
        );
      })}
    </>
  );
}

// Les classes ecrites EN ENTIER : un nom compose a l'execution ne se retrouve par
// aucune recherche, et verify:jetons l'a accuse (15/09) de n'avoir aucun porteur.
const CLASSE_PIP = {
  attente: "rk-graphe-pip rk-graphe-pip--attente",
  actif: "rk-graphe-pip rk-graphe-pip--actif",
  arrete: "rk-graphe-pip rk-graphe-pip--arrete",
} as const;

function Noeud({
  slug,
  agent,
  obs,
  attente,
  x,
  y,
  glisse,
  onOuvrir,
  onDebutDrag,
}: {
  slug: string;
  agent: AgentStatus;
  obs: ObservedState | undefined;
  attente: boolean;
  x: number;
  y: number;
  /** La carte est en train d'etre glissee : elle s'enfonce. */
  glisse: boolean;
  /** Ouvre l'agent (clic sans deplacement, ou clavier). */
  onOuvrir: (slug: string) => void;
  /** Debut d'un possible drag (pointer). Le clic-vs-drag est tranche au relachement. */
  onDebutDrag: (slug: string, e: React.PointerEvent) => void;
}) {
  const arrete = estArrete(agent);
  const etat = attente ? "attente" : arrete ? "arrete" : "actif";
  // Etat fin, meme lecture que la fiche (etat-agent.mjs). Depuis la pause (ordre
  // 2026-09-15-2053), endormi et arrete se lisent "en pause" sur la ligne d'heure ;
  // le role ne nomme plus que ce qui s'explique autrement : la file, et l'erreur
  // (un crash n'est pas une pause, la sante le dit).
  const sante = obs?.health?.state ?? null;
  const fin = statutAffiche(agent, { sante });
  const enErreur = fin.cle === "error";
  const role = attente
    ? "Attend votre accord"
    : fin.cle === "en-file"
      ? (fin.libelle ?? "En file")
      : enErreur
        ? "Erreur"
        : (agent.description ?? (arrete ? "En pause" : "Prêt"));
  // Jetons MESURES (usage.input+output), sinon rien a ecrire ici : le rendu du
  // non-mesure est decide plus bas, selon que l'agent vit ou non.
  const jetons = obs?.usage ? formatTokens(obs.usage.input_tokens + obs.usage.output_tokens) : null;
  // Depuis quand la session tourne, ou "en pause" / "erreur". L'heure n'est ecrite
  // que si le moteur l'a MESUREE (stopped_at, stampe a la sortie du process, lu par
  // heureEtat) : jamais une heure derivee du rendu, qui mentirait apres un
  // rechargement (regle 13). Sans heure, le mot seul : la carte est trop serree pour
  // le creux (arbitrage du 15/09, la fiche et la flotte le portent). En file, pas de
  // ligne : le role le dit deja. Sans started_at, pas de duree du tout : un tiret
  // se lirait comme une valeur.
  const heure = arrete ? heureEtat(agent, { sante }) : null;
  const duree = arrete
    ? heure
      ? heure.iso
        ? `${heure.prefixe.toLowerCase()} ${formatClock(heure.iso)}`
        : heure.prefixe.toLowerCase()
      : null
    : agent.started_at
      ? formatRelative(agent.started_at).replace(/^il\s*y\s*a\s*/u, "")
      : null;

  return (
    <foreignObject x={x - CARTE.l / 2} y={y - CARTE.h / 2} width={CARTE.l + OMBRE} height={CARTE.h + OMBRE}>
      <button
        type="button"
        data-noeud={slug}
        data-glisse={glisse ? "" : undefined}
        // Pointer : le clic-vs-drag se tranche au relachement (Graph). PAS de
        // onClick - un clic souris passerait par le pointer ET par onClick, donc
        // l'ouverture aurait lieu deux fois. Le clavier garde son geste via onKeyDown.
        onPointerDown={(e) => onDebutDrag(slug, e)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOuvrir(slug);
          }
        }}
        style={{ width: CARTE.l, height: CARTE.h }}
        className={`rk-graphe-carte rk-ombre-dure${arrete ? " rk-graphe-carte--arrete" : ""}`}
      >
        <span aria-hidden="true" data-etat={etat} className={CLASSE_PIP[etat]} />
        {/* Le PIP garde son vocabulaire (attente, actif, arrete : graphe.verif B3) ; l'AVATAR
            est celui de l'agent sur toutes ses surfaces (etat-avatar.mjs), en pause compris. */}
        <AgentAvatar
          slug={slug}
          taille={40}
          etat={etatAvatar(etatLigne(agent, { demandes: attente ? 1 : 0, sante }), { sabote: SABOTE_AVATAR })}
        />
        <span className="min-w-0 flex-1">
          <span className="rk-graphe-nom">{agent.name}</span>
          <span className={attente ? "rk-graphe-role rk-graphe-role--attente" : "rk-graphe-role"}>{role}</span>
          <span className="rk-graphe-kpi">
            {jetons ? <b>{jetons}</b> : arrete ? null : <NonMesure quoi="Jetons" />}
            {duree && (
              <span className="rk-graphe-duree">
                {jetons || !arrete ? " · " : ""}
                {duree}
              </span>
            )}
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
  workspace,
  onOuvrirAgent,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  /** Demandes en attente par agent : un agent qui en a une prend l'etat "attente". */
  approvals: Record<string, { approval_id: string }[]>;
  /** Aretes du graphe de communication (paires canoniques). `null` = non mesure. */
  graphe: [string, string][] | null;
  /** Buffer des echanges bruts (bus.message). Alimente les paquets et la
   *  fraicheur des fils (plein pendant la fenetre). `[]` = aucun echange. */
  busPulses?: Pulse[];
  /** Espace de travail courant : clef de memorisation des positions (par workspace). */
  workspace?: string | null;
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

  // Positions memorisees + vue (pan/zoom), PAR WORKSPACE. Chargees
  // SYNCHRONEMENT au montage (pas de clobber de la valeur stockee au 1er rendu).
  const [vue, setVue] = useState<Vue>(() => chargerGraphe(workspace).vue);
  const [overrides, setOverrides] = useState<Map<string, Pos>>(() => chargerGraphe(workspace).overrides);
  // La carte en cours de glisser (elle s'enfonce), null sinon.
  const [glisse, setGlisse] = useState<string | null>(null);

  // Positions EFFECTIVES : auto-layout, puis les positions memorisees PRIMENT
  // (fusionnerPositions). Un nouvel agent prend son placement auto.
  const positions = useMemo(() => {
    const auto = autoLayout(order, { largeur: taille.w, hauteur: taille.h, pasX: PAS_X, pasY: PAS_Y });
    return fusionnerPositions(order, auto, overrides);
  }, [order, taille.w, taille.h, overrides]);
  const routes = useMemo(() => routerGraphe(graphe ?? [], positions, CARTE), [graphe, positions]);

  // LA VERITE DES ANIMATIONS (en-tete) : fenetre visible ET mouvement permis.
  // Chaque levier retire une moitie.
  const visible = useFenetreVisible() || SANS_VEILLE;
  const mouvement = !useMouvementReduit() || REDUIT_IGNORE;
  const anime = visible && mouvement;

  // Le buffer des echanges alimente la fraicheur des fils ET les paquets.
  const pulses = useMemo(() => busPulses ?? [], [busPulses]);
  const trafic = useMemo(() => traficDepuisPulses(pulses), [pulses]);
  const now = useHorlogeGraphe(pulses, { visible, mouvement, boucle: SANS_ECHANGE && !!graphe?.length });
  const paquets = SANS_ECHANGE ? boucleMaquette(graphe, now) : pulses;

  // Geste de drag/pan hors du cycle de rendu (la reference de DEPART ne doit pas
  // se recreer a chaque frame). Refs pour lire la vue/les overrides courants dans
  // les ecouteurs window (closures fraiches sans re-attacher a chaque changement).
  const dragRef = useRef<
    | null
    | { type: "noeud" | "fond"; slug?: string; sx: number; sy: number; ox: number; oy: number; bouge: boolean }
  >(null);
  const vueRef = useRef(vue);
  vueRef.current = vue;
  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;
  const svgRef = useRef<SVGSVGElement>(null);

  // MEMORISATION debounced : 300 ms apres le dernier deplacement/zoom, on ecrit
  // dans localStorage (par workspace). Le montage reecrit la valeur chargee (no-op).
  useEffect(() => {
    const id = setTimeout(() => sauverGraphe(workspace, vue, overrides), 300);
    return () => clearTimeout(id);
  }, [workspace, vue, overrides]);

  // DRAG (noeud) et PAN (fond) via des ecouteurs WINDOW : une fois le geste
  // commence, il continue meme si le pointeur sort de la cible. Le seuil
  // (depasseSeuil) distingue le clic du glisser ; en-deca, relacher sur un noeud
  // OUVRE l'agent.
  useEffect(() => {
    const bouger = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.bouge && depasseSeuil(dx, dy, SEUIL_CLIC_PX)) {
        d.bouge = true;
        if (d.type === "noeud" && d.slug) setGlisse(d.slug);
      }
      if (!d.bouge) return;
      if (d.type === "noeud" && d.slug) {
        // Le noeud se deplace en MONDE : le delta ECRAN est divise par le zoom.
        const slug = d.slug;
        const nx = d.ox + dx / vueRef.current.k;
        const ny = d.oy + dy / vueRef.current.k;
        setOverrides((o) => new Map(o).set(slug, { x: nx, y: ny }));
      } else if (d.type === "fond") {
        setVue((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
      }
    };
    const relacher = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d) return;
      setGlisse(null);
      // Un noeud relache SANS avoir bouge = un clic : on ouvre l'agent.
      if (d.type === "noeud" && d.slug && !d.bouge) onOuvrirAgent(d.slug);
      // Fin d'un geste qui a bouge : la memorisation debounced s'en charge.
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", relacher);
    window.addEventListener("pointercancel", relacher);
    return () => {
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", relacher);
      window.removeEventListener("pointercancel", relacher);
    };
  }, [onOuvrirAgent]);

  const debutDragNoeud = (slug: string, e: React.PointerEvent) => {
    // Un pointerdown sur un noeud ne doit PAS aussi demarrer le pan du fond.
    e.stopPropagation();
    const p = positions.get(slug);
    if (!p) return;
    dragRef.current = { type: "noeud", slug, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, bouge: false };
  };
  const debutPan = (e: React.PointerEvent) => {
    dragRef.current = { type: "fond", sx: e.clientX, sy: e.clientY, ox: vue.x, oy: vue.y, bouge: false };
  };

  // ZOOM molette AUTOUR du curseur, via un ecouteur NATIF non-passif : React rend
  // `onWheel` passif (preventDefault y serait ignore), et le zoom doit empecher la
  // page de defiler. Reattache quand le svg apparait (taille mesuree). Le point du
  // MONDE sous le curseur reste fixe (zoomAutourDe).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheelNatif = (e: WheelEvent) => {
      e.preventDefault();
      const rect = ref.current?.getBoundingClientRect();
      const pt = { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
      const facteur = e.deltaY < 0 ? ZOOM_FACTEUR : 1 / ZOOM_FACTEUR;
      setVue((v) => zoomAutourDe(v, pt, facteur, ZOOM_MIN, ZOOM_MAX));
    };
    svg.addEventListener("wheel", onWheelNatif, { passive: false });
    return () => svg.removeEventListener("wheel", onWheelNatif);
  }, [taille.w]);

  return (
    <main
      ref={ref}
      data-surface="graphe"
      data-anime={anime ? "" : undefined}
      className="relative flex min-w-0 flex-1 overflow-hidden bg-rk-canvas"
    >
      {order.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="rk-libelle">Aucun agent à afficher</p>
        </div>
      ) : (
        taille.w > 0 && (
          <>
            <svg
              ref={svgRef}
              width={taille.w}
              height={taille.h}
              className="block"
              style={{ cursor: "grab", touchAction: "none" }}
              onPointerDown={debutPan}
            >
              <defs>
                {/* GRILLE de fond en unites MONDE : posee DANS la couche
                    transformee, elle pan/zoome donc AVEC le contenu. */}
                <pattern id="grille-graphe" width={GRILLE_PAS} height={GRILLE_PAS} patternUnits="userSpaceOnUse">
                  <path d={`M ${GRILLE_PAS} 0 L 0 0 0 ${GRILLE_PAS}`} className="rk-graphe-grille" />
                </pattern>
              </defs>
              {/* UNE SEULE COUCHE porte tout, transformee par la vue (pan/zoom) :
                  la grille au fond, les fils et les paquets DERRIERE les cartes,
                  les cartes dessus. Les positions sont en unites MONDE ; le
                  transform les projette a l'ecran. */}
              <g data-couche="graphe" transform={`translate(${vue.x} ${vue.y}) scale(${vue.k})`}>
                {/* Fond quadrille tres large : le pan ne decouvre jamais de vide, et
                    il CAPTE le pointeur partout (pointerEvents all) pour le pan. */}
                <rect
                  x={-20000}
                  y={-20000}
                  width={40000}
                  height={40000}
                  fill="url(#grille-graphe)"
                  style={{ pointerEvents: "all" }}
                />
                <Aretes graphe={graphe} routes={routes} trafic={trafic} now={now} />
                {anime && <Pulses routes={routes} pulses={paquets} now={now} />}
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
                      glisse={glisse === slug}
                      onOuvrir={onOuvrirAgent}
                      onDebutDrag={debutDragNoeud}
                    />
                  );
                })}
              </g>
            </svg>
            {/* LIAISONS NON MESUREES : graphe.lire n'a pas rendu (ou pas encore).
                Le creux du systeme, jamais un ecran sans fil qui se lirait
                "aucune liaison". */}
            {graphe === null && !NON_MESURE_MUET && (
              <p
                data-liaisons-non-mesurees
                className="rk-libelle absolute bottom-3 left-3 z-10 m-0 flex items-center gap-2 border border-rk-line bg-rk-canvas px-2.5 py-1"
              >
                Liaisons <NonMesure quoi="Liaisons entre agents" />
              </p>
            )}
            {/* RECENTRER : ramene la VUE a l'origine (pan/zoom), sans toucher aux
                positions memorisees des noeuds. */}
            <button
              type="button"
              data-recentrer
              onClick={() => setVue(VUE_INITIALE)}
              className="rk-btn-3 rk-btn-mini absolute right-3 bottom-3 z-10 bg-rk-canvas"
            >
              Recentrer
            </button>
          </>
        )
      )}
    </main>
  );
}
