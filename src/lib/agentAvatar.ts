// AVATARS D'AGENTS - deterministes, geometriques, carres, sortie SVG.
//
// Portage fidele de ~/projets/UI-roster/Illustration_Agents/agent-avatar.js
// (releve du 2026-07-26). Meme graine = meme image, toujours : FNV-1a pour
// hacher la graine, mulberry32 pour tirer la suite. Aucune dependance, aucun
// reseau, aucun fichier a livrer.
//
// Ce qu'ils remplacent : la pastille de couleur unie attachee a chaque agent.
// Une pastille dit "cet agent est le turquoise" - il faut avoir appris la
// convention. Un avatar se reconnait sans l'avoir apprise, et il tient a
// seize pixels (les six familles sont dessinees pour ca).
//
// La marque Berlioz ne sort PAS d'ici : elle est un dessin fixe, livre par la
// maquette V7 et pose en asset (`src/assets/berlioz-marque.svg`,
// composant MarqueBerlioz). Elle n'est jamais attribuee a un agent, sinon elle
// deviendrait un avatar parmi les autres et perdrait son statut.
//
// CE FICHIER EST DEJA LE GENERATEUR V7 - mesure du 2026-09-11, lot 0b.
// `docs/conception/maquette-v7/berlioz-avatars.js` porte le MEME code : meme
// FNV-1a, meme mulberry32, memes sept palettes, memes six familles. La seule
// divergence est que la maquette ne tire que dans cinq d'entre elles
// (`small: true`), ce qui changerait 3 avatars sur 7 des slugs reels et
// romprait "meme graine = meme image". Le detail de la mesure et la decision
// vivent dans AgentAvatar.tsx, en tete.

/* ---------- aleatoire deterministe ---------- */
function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- couleurs ---------- */
type Rgb = [number, number, number];

const hex2rgb = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const rgb2hex = (c: number[]): string =>
  "#" +
  c
    .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0"))
    .join("");

function mix(a: string, b: string, t: number): string {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  return rgb2hex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t));
}

function rampAt(ramp: string[], t: number): string {
  t = Math.max(0, Math.min(0.9999, t));
  const x = t * (ramp.length - 1);
  const i = Math.floor(x);
  return mix(ramp[i], ramp[i + 1], x - i);
}

/* ---------- palettes ---------- */
export const PALETTES = [
  { id: "brasier", name: "Brasier", ramp: ["#111111", "#4a4f55", "#b7bcc2", "#f2f0ec", "#ff8f1f", "#f24405"] },
  { id: "drapeau", name: "Drapeau", ramp: ["#0a1f7a", "#1355d6", "#5b95ff", "#f4f6ff", "#ff5a3c", "#e4162b"] },
  { id: "lavande", name: "Lavande", ramp: ["#0d0b1a", "#3b2f7a", "#7b6ad6", "#b8a9f0", "#e9e4ff", "#ffffff"] },
  { id: "oliveraie", name: "Oliveraie", ramp: ["#1e2416", "#3f4a2e", "#6b7a45", "#c8a415", "#f5c518", "#fbe58a"] },
  { id: "mousse", name: "Mousse", ramp: ["#06203a", "#0b4f9e", "#1e7fd6", "#12a05a", "#4fe08a", "#d6ffe8"] },
  { id: "neon", name: "Néon", ramp: ["#12043a", "#3b1cbf", "#a01cd6", "#ff1f4b", "#ff5ea8", "#ffd0e0"] },
  { id: "graphite", name: "Graphite", ramp: ["#000000", "#2e2e2e", "#7a7a7a", "#c9c9c9", "#f0f0f0", "#ffffff"] },
] as const;

/* ---------- utilitaires ---------- */
type Rand = () => number;
const pick = <T>(r: Rand, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
const ri = (r: Rand, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const esc = (n: number) => Math.round(n * 100) / 100;

/** luminance percue, 0 (noir) a 1 (blanc) */
const lum = (h: string): number => {
  const [r, g, b] = hex2rgb(h);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/** une couleur de la rampe qui ne se noie pas dans le fond */
function against(r: Rand, ramp: readonly string[], bg: string, min = 0.24): string {
  const lb = lum(bg);
  const cand = ramp.filter((c) => Math.abs(lum(c) - lb) > min);
  if (!cand.length) return lb > 0.5 ? ramp[0] : ramp[ramp.length - 1];
  return cand[Math.floor(r() * cand.length)];
}

/** un fond et une forme contrastee */
function duo(r: Rand, ramp: readonly string[]): [string, string] {
  const bg = pick(r, ramp);
  return [bg, against(r, ramp, bg)];
}

/* ================= FAMILLES ================= */

/** 1. NOYAU - grille de points, densite modulee par un foyer */
function famNoyau(r: Rand, ramp: readonly string[]): string {
  const n = ri(r, 10, 16);
  const c = 100 / n;
  const fx = 2 + r() * (n - 4);
  const fy = 2 + r() * (n - 4);
  const rad = n * (0.25 + r() * 0.25);
  const sx = ri(r, 3, n - 3);
  const sy = ri(r, 3, n - 3);
  const bg = [ramp[0], ramp[Math.min(ramp.length - 1, 2 + ri(r, 0, 1))]];
  const fg = [ramp[ramp.length - 1], ramp[1 + ri(r, 0, 1)]];
  const square = r() < 0.45;
  let s = "";
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const q = (i < sx ? 0 : 1) ^ (j < sy ? 0 : 1);
      s += `<rect x="${esc(i * c)}" y="${esc(j * c)}" width="${esc(c + 0.4)}" height="${esc(c + 0.4)}" fill="${bg[q]}"/>`;
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const q = (i < sx ? 0 : 1) ^ (j < sy ? 0 : 1);
      const d = Math.hypot(i + 0.5 - fx, j + 0.5 - fy) / rad;
      const k = Math.max(0.18, Math.min(1, 0.35 + 0.75 * Math.min(1.2, d)));
      const size = c * 0.86 * k;
      const cx = i * c + c / 2;
      const cy = j * c + c / 2;
      const col = q === 0 ? fg[0] : fg[1];
      const tint = mix(col, rampAt(ramp as string[], 1 - Math.min(1, d)), d < 1 ? 0.55 * (1 - d) : 0);
      if (square || d < 0.55)
        s += `<rect x="${esc(cx - size / 2)}" y="${esc(cy - size / 2)}" width="${esc(size)}" height="${esc(size)}" fill="${tint}"/>`;
      else s += `<circle cx="${esc(cx)}" cy="${esc(cy)}" r="${esc(size / 2)}" fill="${tint}"/>`;
    }
  }
  return s;
}

/** 2. TUNNEL - anneaux en perspective vers un point de fuite decale */
function famTunnel(r: Rand, ramp: readonly string[]): string {
  const K = ri(r, 9, 14);
  const vx = 25 + r() * 50;
  const vy = 25 + r() * 50;
  const inner = 6 + r() * 10;
  const phase = r() * 6.28;
  const freq = ri(r, 2, 4);
  let s = `<rect width="100" height="100" fill="${ramp[0]}"/>`;
  const box = (t: number) => {
    const x0 = t * (vx - inner / 2);
    const y0 = t * (vy - inner / 2);
    const x1 = (1 - t) * 100 + t * (vx + inner / 2);
    const y1 = (1 - t) * 100 + t * (vy + inner / 2);
    return [x0, y0, x1, y1];
  };
  for (let k = 0; k < K; k++) {
    const t0 = Math.pow(k / K, 0.85);
    const t1 = Math.pow((k + 1) / K, 0.85);
    const [ax0, ay0, ax1, ay1] = box(t0);
    const [bx0, by0, bx1, by1] = box(t1);
    const base = 0.5 + 0.5 * Math.sin(phase + (k / K) * freq * 6.28);
    const faces: [number[], number[], number[], number[], number][] = [
      [[ax0, ay0], [ax1, ay0], [bx1, by0], [bx0, by0], 0.0],
      [[ax1, ay0], [ax1, ay1], [bx1, by1], [bx1, by0], 0.28],
      [[ax1, ay1], [ax0, ay1], [bx0, by1], [bx1, by1], 0.55],
      [[ax0, ay1], [ax0, ay0], [bx0, by0], [bx0, by1], 0.8],
    ];
    for (const f of faces) {
      const t = (base + f[4]) % 1;
      const col = rampAt(ramp as string[], 0.08 + 0.9 * t);
      const d = `M${esc(f[0][0])} ${esc(f[0][1])}L${esc(f[1][0])} ${esc(f[1][1])}L${esc(f[2][0])} ${esc(f[2][1])}L${esc(f[3][0])} ${esc(f[3][1])}Z`;
      s += `<path d="${d}" fill="${col}"/>`;
    }
  }
  const [ix0, iy0, ix1, iy1] = box(1);
  s += `<rect x="${esc(ix0)}" y="${esc(iy0)}" width="${esc(ix1 - ix0)}" height="${esc(iy1 - iy0)}" fill="${ramp[0]}"/>`;
  return s;
}

/** 3. CROIX - quatre branches en bandes degradees */
function famCroix(r: Rand, ramp: readonly string[]): string {
  const bg = rampAt(ramp as string[], r() < 0.5 ? 0.12 : 0.75);
  const L = 34 + r() * 18;
  const W = 14 + r() * 12;
  const N = ri(r, 6, 12);
  const tilt = r() < 0.5 ? 45 : 0;
  const invert = r() < 0.5;
  let s = `<rect width="100" height="100" fill="${bg}"/>`;
  for (let b = 0; b < 4; b++) {
    const ang = tilt + 90 * b;
    let g = `<g transform="rotate(${ang} 50 50)">`;
    for (let i = 0; i < N; i++) {
      const t0 = i / N;
      const t1 = (i + 1) / N;
      const u = invert ? 1 - t0 : t0;
      const col = rampAt(ramp as string[], 0.05 + 0.9 * u);
      g += `<rect x="${esc(50 + t0 * L)}" y="${esc(50 - W / 2)}" width="${esc((t1 - t0) * L + 0.3)}" height="${esc(W)}" fill="${col}"/>`;
    }
    g += `</g>`;
    s += g;
  }
  const cs = W * (0.9 + r() * 0.6);
  s += `<rect x="${esc(50 - cs / 2)}" y="${esc(50 - cs / 2)}" width="${esc(cs)}" height="${esc(cs)}" fill="${rampAt(ramp as string[], invert ? 0.95 : 0.05)}"${tilt ? ` transform="rotate(45 50 50)"` : ""}/>`;
  return s;
}

/** 4. PAVE - grille 3x3 de formes pleines */
function famPave(r: Rand, ramp: readonly string[]): string {
  const cell = 100 / 3;
  const [bgA, bgB] = duo(r, ramp);
  const accent = rampAt(ramp as string[], 0.3 + r() * 0.5);
  const [fgA, fgB] = duo(r, ramp);
  const shapes = ["circle", "square", "diamond", "dome", "trapeze", "blob"] as const;
  let s = "";
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const x = i * cell;
      const y = j * cell;
      const bg = i === 1 ? accent : (i + j) % 2 ? bgA : bgB;
      s += `<rect x="${esc(x)}" y="${esc(y)}" width="${esc(cell + 0.3)}" height="${esc(cell + 0.3)}" fill="${bg}"/>`;
      const pref = r() < 0.5 ? fgA : fgB;
      const col = Math.abs(lum(pref) - lum(bg)) > 0.24 ? pref : against(r, ramp, bg);
      const m = cell * 0.14;
      const X = x + m;
      const Y = y + m;
      const S = cell - 2 * m;
      const rot = 90 * ri(r, 0, 3);
      const g = (inner: string) =>
        `<g transform="rotate(${rot} ${esc(x + cell / 2)} ${esc(y + cell / 2)})">${inner}</g>`;
      switch (pick(r, shapes)) {
        case "circle":
          s += `<circle cx="${esc(x + cell / 2)}" cy="${esc(y + cell / 2)}" r="${esc(S / 2)}" fill="${col}"/>`;
          break;
        case "square":
          s += `<rect x="${esc(X)}" y="${esc(Y)}" width="${esc(S)}" height="${esc(S)}" fill="${col}"/>`;
          break;
        case "diamond":
          s += `<path d="M${esc(x + cell / 2)} ${esc(Y)}L${esc(X + S)} ${esc(y + cell / 2)}L${esc(x + cell / 2)} ${esc(Y + S)}L${esc(X)} ${esc(y + cell / 2)}Z" fill="${col}"/>`;
          break;
        case "dome":
          s += g(
            `<path d="M${esc(X)} ${esc(Y + S)}L${esc(X)} ${esc(Y + S * 0.45)}A${esc(S / 2)} ${esc(S * 0.45)} 0 0 1 ${esc(X + S)} ${esc(Y + S * 0.45)}L${esc(X + S)} ${esc(Y + S)}Z" fill="${col}"/>`,
          );
          break;
        case "trapeze":
          s += g(
            `<path d="M${esc(X)} ${esc(Y)}L${esc(X + S)} ${esc(Y + S * 0.22)}L${esc(X + S)} ${esc(Y + S * 0.78)}L${esc(X)} ${esc(Y + S)}Z" fill="${col}"/>`,
          );
          break;
        default:
          s += g(
            `<path d="M${esc(X)} ${esc(Y)}L${esc(X + S)} ${esc(Y)}L${esc(X + S)} ${esc(Y + S)}A${esc(S / 2)} ${esc(S / 2)} 0 0 1 ${esc(X)} ${esc(Y + S)}Z" fill="${col}"/>`,
          );
      }
    }
  }
  return s;
}

/** 5. ARCS - quarts de cercle et anneaux, tres lisible en petit format */
function famArcs(r: Rand, ramp: readonly string[]): string {
  const n = ri(r, 3, 4);
  const c = 100 / n;
  const [bg, fg] = duo(r, ramp);
  let s = `<rect width="100" height="100" fill="${bg}"/>`;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = i * c;
      const y = j * c;
      const rot = 90 * ri(r, 0, 3);
      const wrap = (inner: string) =>
        `<g transform="rotate(${rot} ${esc(x + c / 2)} ${esc(y + c / 2)})">${inner}</g>`;
      const kind = ri(r, 0, 4);
      if (kind === 0) {
        s += wrap(
          `<path d="M${esc(x)} ${esc(y + c)}L${esc(x)} ${esc(y)}A${esc(c)} ${esc(c)} 0 0 1 ${esc(x + c)} ${esc(y + c)}Z" fill="${fg}"/>`,
        );
      } else if (kind === 1) {
        s += `<circle cx="${esc(x + c / 2)}" cy="${esc(y + c / 2)}" r="${esc(c * 0.42)}" fill="${fg}"/>`;
      } else if (kind === 2) {
        let g = "";
        for (let k = 1; k <= 4; k++) {
          const rr = (c * 0.9 * k) / 4;
          g += `<path d="M${esc(x)} ${esc(y + rr)}A${esc(rr)} ${esc(rr)} 0 0 1 ${esc(x + rr)} ${esc(y)}" fill="none" stroke="${fg}" stroke-width="${esc(c * 0.05)}"/>`;
        }
        s += wrap(g);
      } else if (kind === 3) {
        s += wrap(
          `<path d="M${esc(x)} ${esc(y)}L${esc(x + c)} ${esc(y)}L${esc(x + c)} ${esc(y + c)}Z" fill="${fg}"/>`,
        );
      } else {
        s += wrap(
          `<path d="M${esc(x)} ${esc(y)}L${esc(x + c)} ${esc(y)}A${esc(c / 2)} ${esc(c / 2)} 0 0 1 ${esc(x + c / 2)} ${esc(y + c)}L${esc(x)} ${esc(y + c)}Z" fill="${fg}"/>`,
        );
      }
    }
  }
  return s;
}

/** 6. TRAME - champ de barres, zones colorees superposees */
function famTrame(r: Rand, ramp: readonly string[]): string {
  const cols = ri(r, 12, 18);
  const rows = ri(r, 14, 20);
  const cw = 100 / cols;
  const ch = 100 / rows;
  const base = rampAt(ramp as string[], 0.75 + r() * 0.2);
  const zones: { x: number; y: number; w: number; h: number; c: string }[] = [];
  const nz = ri(r, 4, 7);
  for (let z = 0; z < nz; z++) {
    zones.push({
      x: r() * 0.7,
      y: r() * 0.7,
      w: 0.2 + r() * 0.45,
      h: 0.2 + r() * 0.45,
      c: rampAt(ramp as string[], r()),
    });
  }
  let s = `<rect width="100" height="100" fill="${base}"/>`;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const u = i / cols;
      const v = j / rows;
      let col = rampAt(ramp as string[], 0.05);
      for (const z of zones) if (u >= z.x && u < z.x + z.w && v >= z.y && v < z.y + z.h) col = z.c;
      s += `<rect x="${esc(i * cw + cw * 0.16)}" y="${esc(j * ch + ch * 0.22)}" width="${esc(cw * 0.68)}" height="${esc(ch * 0.5)}" fill="${col}"/>`;
    }
  }
  return s;
}

export const FAMILLES = [
  { id: "noyau", name: "Noyau", fn: famNoyau },
  { id: "tunnel", name: "Tunnel", fn: famTunnel },
  { id: "croix", name: "Croix", fn: famCroix },
  { id: "pave", name: "Pavé", fn: famPave },
  { id: "arcs", name: "Arcs", fn: famArcs },
  { id: "trame", name: "Trame", fn: famTrame },
] as const;

/* ---------- palettes de PROJET ----------
   Demande de Matteo le 31/07 : l'illustration de projet en couleur.
   Ma premiere version tirait parmi les sept palettes ci-dessus et rendait une
   grille rose vif et bleu electrique - il l'a refusee, et c'etait le contraire
   de la fonction de la page, qui est de retrouver un projet et de respirer.
   J'avais alors bascule en achromatique ; il veut de la couleur.

   Entre les deux il y a de la place, et c'est ici. Ces rampes sont
   DESATUREES et sombres : elles portent une teinte reconnaissable a
   distance, sans crier a cote d'une page ou la couleur est rare.

   AUCUNE NE CONTIENT DE VERMILLON, ni rien qui puisse s'y confondre. Le
   vermillon (#f24405) marque ce qui appelle un geste ; une vitrine n'en
   appelle aucun, et une carte qui tirerait un orange vif prendrait l'oeil
   comme une alerte. C'est la contrainte dure de cette table - le reste est
   du gout.

   Elles sont SEPAREES de PALETTES et non ajoutees a la fin : les avatars
   d'agents tirent au hasard dans PALETTES, et y ajouter des entrees
   changerait TOUS les avatars existants, qui sont l'identite visuelle des
   agents de Matteo. */
export const PALETTES_PROJET = [
  { id: "ardoise", name: "Ardoise", ramp: ["#12161c", "#243447", "#3d5a75", "#7d99b0", "#c2cedb", "#eef2f6"] },
  { id: "mousse-sourde", name: "Mousse sourde", ramp: ["#101711", "#1f3324", "#375441", "#6b8c72", "#adc4b1", "#e8efe9"] },
  { id: "terre", name: "Terre", ramp: ["#191310", "#33241c", "#563d2d", "#8a6a52", "#bda58f", "#f0e7dc"] },
  { id: "prune", name: "Prune", ramp: ["#150f18", "#2b1d33", "#48334f", "#775f7e", "#b09fb5", "#ece5ee"] },
  { id: "indigo-sourd", name: "Indigo sourd", ramp: ["#0f1220", "#1e2440", "#343e69", "#5f6b9c", "#9aa3c6", "#e6e9f2"] },
  { id: "olive", name: "Olive", ramp: ["#15150e", "#2a2a17", "#474526", "#77734a", "#aaa580", "#eceadb"] },
] as const;

/**
 * Illustration d'un PROJET. Meme grammaire geometrique que les avatars - la
 * charte le demande - mais son propre jeu de palettes et sa propre graine.
 *
 * La graine est prefixee par l'appelant (`projet:<slug>`) : sans ca, un projet
 * et un agent de meme slug auraient la meme image, et on lirait une parente
 * qui n'existe pas.
 */
export function illustrationProjet(graine: string): string {
  const r = mulberry32(fnv1a(graine));
  const fam = FAMILLES[Math.floor(r() * FAMILLES.length)];
  const pal = PALETTES_PROJET[Math.floor(r() * PALETTES_PROJET.length)];
  const corps = fam.fn(r, pal.ramp);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" ` +
    `shape-rendering="crispEdges" role="presentation" aria-hidden="true" ` +
    `style="display:block;width:100%;height:100%">` +
    `<rect width="100" height="100" fill="${pal.ramp[0]}"/>${corps}</svg>`
  );
}

/* ================= API ================= */

/** Echappement du seul fragment de texte qui entre dans le SVG. La graine est
 *  un slug d'agent, donc maitrisee, mais un SVG assemble par concatenation ne
 *  doit jamais dependre de cette confiance. */
const echappe = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const cache = new Map<string, string>();

export interface OptionsAvatar {
  famille?: string;
  palette?: string;
  variante?: number;
}

/** Tirage commun a l'avatar et a la couleur derivee. L'ORDRE des tirages est
 *  significatif (famille puis palette) : l'inverser changerait tous les
 *  avatars existants. */
function tirage(graine: string, opts: OptionsAvatar) {
  const r = mulberry32(fnv1a(String(graine) + "#" + (opts.variante || 0)));
  const fam = FAMILLES.find((f) => f.id === opts.famille) ?? pick(r, FAMILLES);
  const pal = PALETTES.find((p) => p.id === opts.palette) ?? pick(r, PALETTES);
  return { r, fam, pal };
}

/**
 * Couleur derivee de l'avatar, pour les surfaces qui stockent encore un champ
 * `color` par agent (le moteur le range dans le "confort"). Elle n'est plus
 * CHOISIE par l'utilisateur : la choisir en plus de l'avatar donnerait deux
 * identites visuelles a un meme agent, dont une que le bureau n'affiche plus.
 * Elle est donc DERIVEE de la meme graine, ce qui garde la valeur reelle et
 * coherente avec l'image partout ou elle est encore lue.
 */
export function couleurAgent(graine: string): string {
  return tirage(graine, {}).pal.ramp[4];
}

/**
 * @param graine identifiant stable de l'agent (son slug)
 * @returns le SVG complet, en chaine
 */
export function avatarAgent(graine: string, opts: OptionsAvatar = {}): string {
  const clef = `${graine}|${opts.famille ?? ""}|${opts.palette ?? ""}|${opts.variante ?? 0}`;
  const enCache = cache.get(clef);
  if (enCache) return enCache;

  const { r, fam, pal } = tirage(graine, opts);
  const corps = fam.fn(r, pal.ramp);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" ` +
    `shape-rendering="crispEdges" role="img" aria-label="Avatar ${echappe(String(graine))}" ` +
    `style="display:block;width:100%;height:100%">` +
    `<rect width="100" height="100" fill="${pal.ramp[0]}"/>${corps}</svg>`;

  cache.set(clef, svg);
  return svg;
}
