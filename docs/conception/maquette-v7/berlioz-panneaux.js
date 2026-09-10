/* BERLIOZ — fiches agents : dock multi-panneaux partagé par toutes les pages.
   Jusqu'à 4 fiches côte à côte, persistantes entre ACCUEIL / GRAPH / PLANNING / PROJETS / RÉGLAGES.
   API : BerliozPanels.open('JARVIS') · BerliozPanels.close('JARVIS') · BerliozPanels.list() */
/* avatars déterministes — générateur atelier, palette Berlioz (graine = nom) */
(function(){
function fnv1a(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- couleurs ---------- */
const hex2rgb = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const rgb2hex = (c) =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')
    )
    .join('');
function mix(a, b, t) {
  const A = hex2rgb(a),
    B = hex2rgb(b);
  return rgb2hex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t));
}
function rampAt(ramp, t) {
  t = Math.max(0, Math.min(0.9999, t));
  const x = t * (ramp.length - 1);
  const i = Math.floor(x);
  return mix(ramp[i], ramp[i + 1], x - i);
}

/* ---------- palettes ---------- */
const PALETTES = [
  { id: 'brasier',   name: 'Brasier',   ramp: ['#111111', '#4a4f55', '#b7bcc2', '#f2f0ec', '#ff8f1f', '#f24405'] },
  { id: 'drapeau',   name: 'Drapeau',   ramp: ['#0a1f7a', '#1355d6', '#5b95ff', '#f4f6ff', '#ff5a3c', '#e4162b'] },
  { id: 'lavande',   name: 'Lavande',   ramp: ['#0d0b1a', '#3b2f7a', '#7b6ad6', '#b8a9f0', '#e9e4ff', '#ffffff'] },
  { id: 'oliveraie', name: 'Oliveraie', ramp: ['#1e2416', '#3f4a2e', '#6b7a45', '#c8a415', '#f5c518', '#fbe58a'] },
  { id: 'mousse',    name: 'Mousse',    ramp: ['#06203a', '#0b4f9e', '#1e7fd6', '#12a05a', '#4fe08a', '#d6ffe8'] },
  { id: 'neon',      name: 'Néon',      ramp: ['#12043a', '#3b1cbf', '#a01cd6', '#ff1f4b', '#ff5ea8', '#ffd0e0'] },
  { id: 'graphite',  name: 'Graphite',  ramp: ['#000000', '#2e2e2e', '#7a7a7a', '#c9c9c9', '#f0f0f0', '#ffffff'] },
];

/* ---------- utilitaires ---------- */
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const ri = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const esc = (n) => Math.round(n * 100) / 100;

/* luminance perçue, 0 (noir) à 1 (blanc) */
const lum = (h) => {
  const [r, g, b] = hex2rgb(h);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
/* une couleur de la rampe qui ne se noie pas dans le fond */
function against(r, ramp, bg, min = 0.24) {
  const lb = lum(bg);
  const cand = ramp.filter((c) => Math.abs(lum(c) - lb) > min);
  if (!cand.length) return lb > 0.5 ? ramp[0] : ramp[ramp.length - 1];
  return cand[Math.floor(r() * cand.length)];
}
/* un fond et une forme contrastée */
function duo(r, ramp) {
  const bg = pick(r, ramp);
  return [bg, against(r, ramp, bg)];
}

/* ================= FAMILLES ================= */

/* 1. NOYAU — grille de points, densité modulée par un foyer */
function famNoyau(r, ramp) {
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
  let s = '';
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
      const cx = i * c + c / 2,
        cy = j * c + c / 2;
      const col = q === 0 ? fg[0] : fg[1];
      const tint = mix(col, rampAt(ramp, 1 - Math.min(1, d)), d < 1 ? 0.55 * (1 - d) : 0);
      if (square || d < 0.55)
        s += `<rect x="${esc(cx - size / 2)}" y="${esc(cy - size / 2)}" width="${esc(size)}" height="${esc(size)}" fill="${tint}"/>`;
      else
        s += `<circle cx="${esc(cx)}" cy="${esc(cy)}" r="${esc(size / 2)}" fill="${tint}"/>`;
    }
  }
  return s;
}

/* 2. TUNNEL — anneaux en perspective vers un point de fuite décalé */
function famTunnel(r, ramp) {
  const K = ri(r, 9, 14);
  const vx = 25 + r() * 50;
  const vy = 25 + r() * 50;
  const inner = 6 + r() * 10;
  const phase = r() * 6.28;
  const freq = ri(r, 2, 4);
  let s = `<rect width="100" height="100" fill="${ramp[0]}"/>`;
  const box = (t) => {
    const x0 = (1 - t) * 0 + t * (vx - inner / 2);
    const y0 = (1 - t) * 0 + t * (vy - inner / 2);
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
    const faces = [
      [[ax0, ay0], [ax1, ay0], [bx1, by0], [bx0, by0], 0.0],
      [[ax1, ay0], [ax1, ay1], [bx1, by1], [bx1, by0], 0.28],
      [[ax1, ay1], [ax0, ay1], [bx0, by1], [bx1, by1], 0.55],
      [[ax0, ay1], [ax0, ay0], [bx0, by0], [bx0, by1], 0.8],
    ];
    for (const f of faces) {
      const t = (base + f[4]) % 1;
      const col = rampAt(ramp, 0.08 + 0.9 * t);
      const d = `M${esc(f[0][0])} ${esc(f[0][1])}L${esc(f[1][0])} ${esc(f[1][1])}L${esc(f[2][0])} ${esc(f[2][1])}L${esc(f[3][0])} ${esc(f[3][1])}Z`;
      s += `<path d="${d}" fill="${col}"/>`;
    }
  }
  const [ix0, iy0, ix1, iy1] = box(1);
  s += `<rect x="${esc(ix0)}" y="${esc(iy0)}" width="${esc(ix1 - ix0)}" height="${esc(iy1 - iy0)}" fill="${ramp[0]}"/>`;
  return s;
}

/* 3. CROIX — quatre branches en bandes dégradées */
function famCroix(r, ramp) {
  const bg = rampAt(ramp, r() < 0.5 ? 0.12 : 0.75);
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
      const t0 = i / N,
        t1 = (i + 1) / N;
      const u = invert ? 1 - t0 : t0;
      const col = rampAt(ramp, 0.05 + 0.9 * u);
      g += `<rect x="${esc(50 + t0 * L)}" y="${esc(50 - W / 2)}" width="${esc((t1 - t0) * L + 0.3)}" height="${esc(W)}" fill="${col}"/>`;
    }
    g += `</g>`;
    s += g;
  }
  const cs = W * (0.9 + r() * 0.6);
  s += `<rect x="${esc(50 - cs / 2)}" y="${esc(50 - cs / 2)}" width="${esc(cs)}" height="${esc(cs)}" fill="${rampAt(ramp, invert ? 0.95 : 0.05)}"${tilt ? ` transform="rotate(45 50 50)"` : ''}/>`;
  return s;
}

/* 4. PAVÉ — grille 3×3 de formes pleines */
function famPave(r, ramp) {
  const cell = 100 / 3;
  const [bgA, bgB] = duo(r, ramp);
  const accent = rampAt(ramp, 0.3 + r() * 0.5);
  const [fgA, fgB] = duo(r, ramp);
  const shapes = ['circle', 'square', 'diamond', 'dome', 'trapeze', 'blob'];
  let s = '';
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const x = i * cell,
        y = j * cell;
      const bg = i === 1 ? accent : (i + j) % 2 ? bgA : bgB;
      s += `<rect x="${esc(x)}" y="${esc(y)}" width="${esc(cell + 0.3)}" height="${esc(cell + 0.3)}" fill="${bg}"/>`;
      const pref = r() < 0.5 ? fgA : fgB;
      const col = Math.abs(lum(pref) - lum(bg)) > 0.24 ? pref : against(r, ramp, bg);
      const m = cell * 0.14;
      const X = x + m,
        Y = y + m,
        S = cell - 2 * m;
      const rot = 90 * ri(r, 0, 3);
      const g = (inner) =>
        `<g transform="rotate(${rot} ${esc(x + cell / 2)} ${esc(y + cell / 2)})">${inner}</g>`;
      switch (pick(r, shapes)) {
        case 'circle':
          s += `<circle cx="${esc(x + cell / 2)}" cy="${esc(y + cell / 2)}" r="${esc(S / 2)}" fill="${col}"/>`;
          break;
        case 'square':
          s += `<rect x="${esc(X)}" y="${esc(Y)}" width="${esc(S)}" height="${esc(S)}" fill="${col}"/>`;
          break;
        case 'diamond':
          s += `<path d="M${esc(x + cell / 2)} ${esc(Y)}L${esc(X + S)} ${esc(y + cell / 2)}L${esc(x + cell / 2)} ${esc(Y + S)}L${esc(X)} ${esc(y + cell / 2)}Z" fill="${col}"/>`;
          break;
        case 'dome':
          s += g(
            `<path d="M${esc(X)} ${esc(Y + S)}L${esc(X)} ${esc(Y + S * 0.45)}A${esc(S / 2)} ${esc(S * 0.45)} 0 0 1 ${esc(X + S)} ${esc(Y + S * 0.45)}L${esc(X + S)} ${esc(Y + S)}Z" fill="${col}"/>`
          );
          break;
        case 'trapeze':
          s += g(
            `<path d="M${esc(X)} ${esc(Y)}L${esc(X + S)} ${esc(Y + S * 0.22)}L${esc(X + S)} ${esc(Y + S * 0.78)}L${esc(X)} ${esc(Y + S)}Z" fill="${col}"/>`
          );
          break;
        default:
          s += g(
            `<path d="M${esc(X)} ${esc(Y)}L${esc(X + S)} ${esc(Y)}L${esc(X + S)} ${esc(Y + S)}A${esc(S / 2)} ${esc(S / 2)} 0 0 1 ${esc(X)} ${esc(Y + S)}Z" fill="${col}"/>`
          );
      }
    }
  }
  return s;
}

/* 5. ARCS — quarts de cercle et anneaux, très lisible en petit format */
function famArcs(r, ramp) {
  const n = ri(r, 3, 4);
  const c = 100 / n;
  const [bg, fg] = duo(r, ramp);
  let s = `<rect width="100" height="100" fill="${bg}"/>`;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = i * c,
        y = j * c;
      const rot = 90 * ri(r, 0, 3);
      const wrap = (inner) =>
        `<g transform="rotate(${rot} ${esc(x + c / 2)} ${esc(y + c / 2)})">${inner}</g>`;
      const kind = ri(r, 0, 4);
      if (kind === 0) {
        s += wrap(`<path d="M${esc(x)} ${esc(y + c)}L${esc(x)} ${esc(y)}A${esc(c)} ${esc(c)} 0 0 1 ${esc(x + c)} ${esc(y + c)}Z" fill="${fg}"/>`);
      } else if (kind === 1) {
        s += `<circle cx="${esc(x + c / 2)}" cy="${esc(y + c / 2)}" r="${esc(c * 0.42)}" fill="${fg}"/>`;
      } else if (kind === 2) {
        let g = '';
        for (let k = 1; k <= 4; k++) {
          const rr = (c * 0.9 * k) / 4;
          g += `<path d="M${esc(x)} ${esc(y + rr)}A${esc(rr)} ${esc(rr)} 0 0 1 ${esc(x + rr)} ${esc(y)}" fill="none" stroke="${fg}" stroke-width="${esc(c * 0.05)}"/>`;
        }
        s += wrap(g);
      } else if (kind === 3) {
        s += wrap(`<path d="M${esc(x)} ${esc(y)}L${esc(x + c)} ${esc(y)}L${esc(x + c)} ${esc(y + c)}Z" fill="${fg}"/>`);
      } else {
        s += wrap(`<path d="M${esc(x)} ${esc(y)}L${esc(x + c)} ${esc(y)}A${esc(c / 2)} ${esc(c / 2)} 0 0 1 ${esc(x + c / 2)} ${esc(y + c)}L${esc(x)} ${esc(y + c)}Z" fill="${fg}"/>`);
      }
    }
  }
  return s;
}

/* 6. TRAME — champ de barres, zones colorées superposées */
function famTrame(r, ramp) {
  const cols = ri(r, 12, 18);
  const rows = ri(r, 14, 20);
  const cw = 100 / cols,
    ch = 100 / rows;
  const base = rampAt(ramp, 0.75 + r() * 0.2);
  const zones = [];
  const nz = ri(r, 4, 7);
  for (let z = 0; z < nz; z++) {
    zones.push({
      x: r() * 0.7,
      y: r() * 0.7,
      w: 0.2 + r() * 0.45,
      h: 0.2 + r() * 0.45,
      c: rampAt(ramp, r()),
    });
  }
  let s = `<rect width="100" height="100" fill="${base}"/>`;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const u = i / cols,
        v = j / rows;
      let col = rampAt(ramp, 0.05);
      for (const z of zones)
        if (u >= z.x && u < z.x + z.w && v >= z.y && v < z.y + z.h) col = z.c;
      s += `<rect x="${esc(i * cw + cw * 0.16)}" y="${esc(j * ch + ch * 0.22)}" width="${esc(cw * 0.68)}" height="${esc(ch * 0.5)}" fill="${col}"/>`;
    }
  }
  return s;
}

const FAMILIES = [
  { id: 'noyau',  name: 'Noyau',  fn: famNoyau,  small: true },
  { id: 'tunnel', name: 'Tunnel', fn: famTunnel, small: true },
  { id: 'croix',  name: 'Croix',  fn: famCroix,  small: true },
  { id: 'pave',   name: 'Pavé',   fn: famPave,   small: true },
  { id: 'arcs',   name: 'Arcs',   fn: famArcs,   small: true },
  { id: 'trame',  name: 'Trame',  fn: famTrame,  small: false },
];


var SMALL=FAMILIES.filter(function(f){return f.small});
function berliozAvatar(seed){
  var r=mulberry32(fnv1a(String(seed)+'#0'));
  var fam=SMALL[Math.floor(r()*SMALL.length)];
  var pal=PALETTES[Math.floor(r()*PALETTES.length)];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" shape-rendering="crispEdges" aria-hidden="true"><rect width="100" height="100" fill="'+pal.ramp[0]+'"/>'+fam.fn(r,pal.ramp)+'</svg>';
}
window.berliozAvatarPanel=berliozAvatar;
})();

(function(){
function pad2(n){return String(n).padStart(2,'0');}
function fmtd(s){return pad2(Math.floor(s/60))+':'+pad2(s%60);}
function esch(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
const MEQ='<span class="meq"><i></i><i></i><i></i><i></i><i></i></span>';
const MEQS='<span class="meq meq--still"><i></i><i></i><i></i><i></i><i></i></span>';
const THINK='<span class="think"><i></i><i></i><i></i></span>';
const RINGS='<svg class="rings" viewBox="-30 -32 60 60" aria-hidden="true"><rect class="r" style="animation-delay:0s" x="-26.13" y="-29.03" width="52.26" height="52.26" fill="#33343A"></rect><path class="r" style="animation-delay:.12s" d="M-9.01,-17.70 H9.01 A3.99,3.99 0 0 1 13.00,-13.72 V4.31 A3.99,3.99 0 0 1 9.01,8.30 H-9.01 A3.99,3.99 0 0 1 -13.00,4.31 V-13.72 A3.99,3.99 0 0 1 -9.01,-17.70 Z M-4.32,-13.39 H4.32 A3.68,3.68 0 0 1 8.00,-9.71 V-1.07 A3.68,3.68 0 0 1 4.32,2.61 H-4.32 A3.68,3.68 0 0 1 -8.00,-1.07 V-9.71 A3.68,3.68 0 0 1 -4.32,-13.39 Z" fill-rule="evenodd" fill="#292A2E" stroke="#ECECE8" stroke-width="0.9"></path><path class="r" style="animation-delay:.24s" d="M-16.09,-22.87 H16.09 A2.91,2.91 0 0 1 19.00,-19.96 V12.21 A2.91,2.91 0 0 1 16.09,15.13 H-16.09 A2.91,2.91 0 0 1 -19.00,12.21 V-19.96 A2.91,2.91 0 0 1 -16.09,-22.87 Z M-9.01,-17.70 H9.01 A3.99,3.99 0 0 1 13.00,-13.72 V4.31 A3.99,3.99 0 0 1 9.01,8.30 H-9.01 A3.99,3.99 0 0 1 -13.00,4.31 V-13.72 A3.99,3.99 0 0 1 -9.01,-17.70 Z" fill-rule="evenodd" fill="#FF4E06" stroke="#ECECE8" stroke-width="0.9"></path><path class="r" style="animation-delay:.36s" d="M-25.99,-28.90 H25.99 A0.01,0.01 0 0 1 26.00,-28.89 V23.09 A0.01,0.01 0 0 1 25.99,23.10 H-25.99 A0.01,0.01 0 0 1 -26.00,23.09 V-28.89 A0.01,0.01 0 0 1 -25.99,-28.90 Z M-16.09,-22.87 H16.09 A2.91,2.91 0 0 1 19.00,-19.96 V12.21 A2.91,2.91 0 0 1 16.09,15.13 H-16.09 A2.91,2.91 0 0 1 -19.00,12.21 V-19.96 A2.91,2.91 0 0 1 -16.09,-22.87 Z" fill-rule="evenodd" fill="#2D2E33" stroke="#ECECE8" stroke-width="0.9"></path><path class="r" style="animation-delay:.48s" d="M-4.96,-13.39 H4.96 A3.04,3.04 0 0 1 8.00,-10.35 V-0.43 A3.04,3.04 0 0 1 4.96,2.61 H-4.96 A3.04,3.04 0 0 1 -8.00,-0.43 V-10.35 A3.04,3.04 0 0 1 -4.96,-13.39 Z" fill-rule="evenodd" fill="#0E0E0D" stroke="#ECECE8" stroke-width="0.9"></path></svg>';
const SW={k:'background:var(--ink)',h:'background-image:var(--hatch)',ho:'background-image:var(--hatch-orange)',o:'background:var(--orange)'};

const AGENTS={
 JARVIS:{name:'JARVIS',seed:'Jarvis',desc:'ORCHESTRATION · MAIN',state:{txt:'EN COURS',cls:'on',eq:true},
  sbar:{plan:'5/9',sub:'2',handle:'@Jarvis',model:'OPUS 4.1',ctx:71,live:252},
  used:'142K / 200K',
  ctx:[['SYSTÈME',8,'16K','k'],['OUTILS',22,'44K','h'],['MÉMOIRE',11,'22K','ho'],['MESSAGES',30,'60K','o']],
  stats:[['INPUT','210K'],['OUTPUT','31K'],['CACHE LU','1,6M'],['CACHE CRÉÉ','120K'],['TOURS','52'],['DERNIER TOUR','04:12']],cost:'6,40 $',
  fil:[
   {t:'me',at:'09:12',tg:true,x:'Priorité du jour : le correctif Stripe passe avant la refonte du planning.'},
   {t:'ag',at:'09:12',dur:'00:48',x:'Reçu. Je découpe : Claudette sur le correctif webhook, Frontia en pause jusqu&#8217;au merge.'},
   {t:'a2a',from:'JARVIS',to:'CLAUDETTE',at:'09:13',x:'Webhook Stripe en 400 — priorité haute, branche fix/retry-handler.'},
   {t:'a2a',from:'CLAUDETTE',to:'JARVIS',at:'15:58',x:'Correctif prêt. Il manque un accord régie pour pousser sur main.'},
   {t:'tools',rows:[{x:'Task « claudette · correctif stripe »',d:'1,2 s'},{x:'TodoWrite — replanification',d:'0,4 s'},{bash:'pnpm test — packages/api',s:31}]},
   {t:'think',s:252},
  ]},
 CLAUDETTE:{name:'CLAUDETTE',seed:'Claudette',desc:'BACKEND · API &amp; DONNÉES',state:{txt:'ATTEND VOTRE ACCORD',cls:'wait'},
  sbar:{plan:'6/6',sub:'0',handle:'@Claudette',model:'SONNET 4.5',ctx:62,live:null},
  used:'124K / 200K',
  ctx:[['SYSTÈME',8,'16K','k'],['OUTILS',14,'28K','h'],['MÉMOIRE',9,'18K','ho'],['MESSAGES',31,'62K','o']],
  stats:[['INPUT','110K'],['OUTPUT','18K'],['CACHE LU','940K'],['CACHE CRÉÉ','74K'],['TOURS','37'],['DERNIER TOUR','01:50']],cost:'4,82 $',
  fil:[
   {t:'me',at:'15:12',tg:true,x:'Le webhook Stripe renvoie un 400 depuis ce matin. Trouve la cause.'},
   {t:'voc',at:'15:14',len:'0:07',x:'« Vérifie aussi le webhook de remboursement. »'},
   {t:'photo',at:'15:15',tg:true,ref:'IMG_2841',x:'Le log complet en capture.'},
   {t:'tools',rows:[{x:'Read api/webhooks.ts',d:'0,8 s'},{x:'Grep « signature »',d:'0,3 s'},{x:'Bash npm run test:webhooks',d:'42 s'}]},
   {t:'ag',at:'15:19',dur:'03:12',x:'La clé de signature a tourné hier — le secret en prod n&#8217;est plus le bon. Je l&#8217;ai remplacé et les tests passent.'},
   {t:'ag',at:'15:58',dur:'01:50',x:'Correctif prêt sur fix/retry-handler — 12 fichiers, tests OK. J&#8217;attends ton accord pour pousser sur main.'},
   {t:'wait'},
  ]},
 FRONTIA:{name:'FRONTIA',seed:'Frontia',desc:'FRONTEND · INTERFACES',state:{txt:'ARRÊTÉ',cls:'off'},
  sbar:{plan:'—',sub:'0',handle:'@Frontia',model:'SONNET 4.5',ctx:9,live:null},
  used:'18K / 200K',
  ctx:[['SYSTÈME',5,'10K','k'],['OUTILS',1,'2K','h'],['MÉMOIRE',2,'4K','ho'],['MESSAGES',1,'2K','o']],
  stats:[['INPUT','42K'],['OUTPUT','6K'],['CACHE LU','210K'],['CACHE CRÉÉ','18K'],['TOURS','9'],['DERNIER TOUR','00:22']],cost:'0,74 $',
  fil:[
   {t:'a2a',from:'JARVIS',to:'FRONTIA',at:'12:31',x:'Pause demandée : la refonte planning reprend après le merge du correctif.'},
   {t:'me',at:'12:33',x:'Confirme et pose tout proprement.'},
   {t:'ag',at:'12:38',dur:'00:22',x:'Compris. Branche ui/planning-v2 poussée, rien en cours. Je coupe.'},
  ]},
 VIGIE:{name:'VIGIE',seed:'Vigie',desc:'VEILLE ET ARBITRAGE',state:{txt:'EN COURS',cls:'on',eq:true},
  sbar:{plan:'—',sub:'0',handle:'@Vigie',model:'HAIKU 4.5',ctx:34,live:74},
  used:'68K / 200K',
  ctx:[['SYSTÈME',6,'12K','k'],['OUTILS',12,'24K','h'],['MÉMOIRE',4,'8K','ho'],['MESSAGES',12,'24K','o']],
  stats:[['INPUT','38K'],['OUTPUT','4K'],['CACHE LU','380K'],['CACHE CRÉÉ','22K'],['TOURS','61'],['DERNIER TOUR','01:05']],cost:'1,10 $',
  fil:[
   {t:'ag',at:'07:00',dur:'01:05',x:'RAS cette nuit. Trois dépendances à surveiller, rapport posé dans PROJETS.'},
   {t:'a2a',from:'VIGIE',to:'JARVIS',at:'09:40',x:'Stripe a publié un changelog webhooks 2026-08 — transmis à Claudette.'},
   {t:'me',at:'09:45',x:'Surveille le statut Stripe jusqu&#8217;à la fin de l&#8217;incident.'},
   {t:'tools',rows:[{x:'WebFetch status.stripe.com',d:'2,1 s'},{x:'WebSearch « stripe webhook 400 »',d:'3,4 s'}]},
   {t:'think',s:74},
  ]},
};

function render(it,a){
 switch(it.t){
  case 'me': return '<div class="fa-me"><div class="m-meta" style="justify-content:flex-end">TOI · '+it.at+(it.tg?' <span class="tg">VIA TELEGRAM</span>':'')+'</div><div class="bub">'+it.x+'</div></div>';
  case 'voc': return '<div class="fa-me"><div class="m-meta" style="justify-content:flex-end">TOI · '+it.at+' · VOCAL '+it.len+'</div><div class="bub"><div class="voc">'+MEQS+'<span style="font-size:11px">'+it.x+'</span></div></div></div>';
  case 'photo': return '<div class="fa-me"><div class="m-meta" style="justify-content:flex-end">TOI · '+it.at+(it.tg?' <span class="tg">VIA TELEGRAM</span>':'')+'</div><div class="bub"><div class="photo"><span>'+it.ref+'</span></div><div style="margin-top:6px;font-size:11px">'+it.x+'</div></div></div>';
  case 'ag': return '<div class="fa-ag"><div class="m-meta">'+a.name+' · '+it.at+'</div><div class="bub">'+it.x+'</div></div>';
  case 'a2a': return '<div class="fa-a2a"><div class="m-meta">'+it.from+' → '+it.to+' · '+it.at+'</div><div class="bub">'+it.x+'</div></div>';
  case 'tools': return '<div class="fa-tools">'+it.rows.map(function(r){
     if(r.bash) return '<div class="bash">$ '+r.bash+' <span class="cur"></span><span class="b-dur tnum" data-live="'+r.s+'">'+fmtd(r.s)+'</span></div>';
     return '<div class="tool-ln"><span class="'+(r.run?'runsq':'oksq')+'"></span> '+r.x+' <span class="t-dur">'+(r.run?'en cours':r.d)+'</span></div>';
    }).join('')+'</div>';
  case 'think': return '<div class="ap-think">'+RINGS+'<span>'+a.name+' · RÉFLÉCHIT</span><span class="pw" style="background-image:linear-gradient(90deg,transparent,rgba(var(--ink-rgb),.35) 50%,transparent)"></span><span class="dur-live tnum" data-live="'+it.s+'">'+fmtd(it.s)+'</span></div>';
  case 'wait': return '<div class="ap-think"><span style="color:var(--orange)">ATTEND VOTRE ACCORD</span><span class="pw"></span></div>';
 }
 return '';
}
function sbarHTML(a){
 var s=a.sbar;
 return '<button class="sc sc-ctx" type="button" aria-expanded="false" title="Répartition du contexte"><span class="k">CONTEXTE</span><span class="v" style="display:flex;gap:6px;align-items:center"><span class="ctxbar"><i style="transform:scaleX('+(s.ctx/100)+')"></i></span>'+s.ctx+'%</span></button>'
 +'<div class="sc"><span class="k">MODÈLE</span><span class="v">'+s.model+'</span></div>'
 +'<div class="sc"><span class="k">PLAN</span><span class="v tnum">'+s.plan+'</span></div>'
 +'<div class="sc"><span class="k">SOUS-AG</span><span class="v tnum">'+s.sub+'</span></div>'
 +'<div class="sc"><span class="k">TELEGRAM</span><span class="v">'+s.handle+'</span></div>'
 +'<div class="sc" style="margin-left:auto"><span class="k">TOUR</span>'+(s.live!=null?'<span class="v tnum" style="color:var(--orange)" data-live="'+s.live+'">'+fmtd(s.live)+'</span>':'<span class="v" style="opacity:.4">—</span>')+'</div>';
}
function detailHTML(a){
 var cells='',total=0;
 a.ctx.forEach(function(c){var n=Math.round(c[1]/2);total+=n;for(var i=0;i<n;i++)cells+='<i class="'+c[3]+'"></i>';});
 for(var i=total;i<50;i++)cells+='<i></i>';
 var free=100-a.ctx.reduce(function(t,c){return t+c[1];},0);
 var leg=a.ctx.map(function(c){return '<div class="legrow"><span class="sw" style="'+SW[c[3]]+'"></span>'+c[0]+'<span class="tok tnum">'+c[2]+'</span><span class="pct tnum">'+c[1]+'%</span></div>';}).join('')
  +'<div class="legrow" style="opacity:.5"><span class="sw"></span>LIBRE<span class="tok"></span><span class="pct tnum">'+free+'%</span></div>';
 var st=a.stats.map(function(s){return '<div class="statc"><span class="k">'+s[0]+'</span><span class="v">'+s[1]+'</span></div>';}).join('')
  +'<div class="statc statc--cost" style="grid-column:1/-1"><span class="k">COÛT DE LA CONVERSATION</span><span class="v">'+a.cost+'</span></div>';
 return '<div class="lbl lbl--dim" style="margin-bottom:12px;font-weight:700">CONTEXTE · '+a.used+' — 1 CARRÉ = 4K</div>'
  +'<div style="display:flex;gap:18px;align-items:flex-start"><div class="dam">'+cells+'</div><div style="flex:1">'+leg+'</div></div>'
  +'<div class="statgrid">'+st+'</div>';
}


/* ---------- Dock : jusqu'à 4 fiches agents en simultané ---------- */
var CSS_TXT="\n  .frame{ transition:transform .3s; }\n  body.apo .frame{ transform:translateX(-26px); }\n  .apdock{\n    position:fixed; top:0; right:0; bottom:0;\n    width:480px; max-width:96vw;\n    z-index:60;\n    box-shadow:-12px 0 0 rgba(var(--shadow-rgb),.22);\n    transform:translateX(calc(100% + 16px));\n    transition:transform .3s, width .38s cubic-bezier(.2,.7,.2,1);\n    pointer-events:none;\n  }\n  body.apo .apdock{ transform:none; pointer-events:auto; }\n  .apanel{\n    position:absolute; left:0; top:0; width:100%; height:100%;\n    background:var(--paper);\n    border-left:1px solid var(--line);\n    display:flex; flex-direction:column;\n    overflow:hidden;\n    z-index:1;\n    transition:left .38s cubic-bezier(.2,.7,.2,1), top .38s cubic-bezier(.2,.7,.2,1),\n               width .38s cubic-bezier(.2,.7,.2,1), height .38s cubic-bezier(.2,.7,.2,1), opacity .22s;\n  }\n  .apanel--below{ border-top:1px solid var(--line); }\n  .apanel--out{ opacity:0; z-index:0; pointer-events:none; }\n  .apanel--focus::after{\n    content:\"\"; position:absolute; inset:0; pointer-events:none;\n    border:2px solid var(--orange);\n    animation:apfocus .9s steps(1) forwards;\n  }\n  @keyframes apfocus{ 0%,40%,70%{ opacity:1; } 20%,55%,100%{ opacity:0; } }\n  .apanel--half .ap-row{ padding:12px 14px 8px; }\n  .apanel--half .ap-name{ font-size:16px; }\n  .apanel--half .ap-fil{ padding:14px 14px; gap:10px; }\n  .apdock .avatar{\n    width:40px; height:40px; border:1px solid var(--line);\n    display:grid; grid-template-columns:repeat(4,1fr); grid-template-rows:repeat(4,1fr);\n    background:var(--paper); flex:none;\n  }\n  .apdock .avatar svg{ grid-area:1/1/-1/-1; width:100%; height:100%; display:block; }\n  .apdock .lbl{ font-size:10px; letter-spacing:.12em; text-transform:uppercase; }\n  .apdock .lbl--dim{ opacity:.55; }\n  .apdock .btn{\n    font-family:var(--mono); font-size:11px; font-weight:700; letter-spacing:.14em; text-transform:uppercase;\n    padding:10px 22px; border:1px solid var(--line); background:transparent; color:var(--ink); cursor:pointer;\n    transition:background .12s, color .12s;\n  }\n  .apdock .btn:hover{ background:var(--ink); color:var(--paper); }\n  .apdock .btn--solid{ background:var(--ink); color:var(--paper); }\n  .apdock .btn--solid:hover{ background:var(--orange); border-color:var(--orange); }\n  .apdock .btn--sm{ padding:7px 13px; font-size:10px; }\n  .apdock .btn:focus-visible, .apdock input:focus-visible{ outline:2px solid var(--orange); outline-offset:2px; }\n  @media (max-width:720px){\n    .apdock{ width:100vw !important; max-width:100vw; }\n    body.apo .frame{ transform:none; }\n  }\n  .ap-head{ border-bottom:1px solid var(--line); background:var(--paper-2); }\n  .ap-row{ display:flex; gap:12px; align-items:center; padding:16px 16px 10px; }\n  .ap-name{ font-family:var(--disp); font-size:19px; line-height:1; }\n  .ap-desc{ font-size:9px; letter-spacing:.12em; text-transform:uppercase; opacity:.55; margin-top:4px; }\n  .ap-actions{ display:flex; gap:8px; padding:0 16px 14px; }\n  .ap-close, .ap-state{ margin-left:auto; }\n  .ap-avatar.off{ filter:grayscale(1); opacity:.6; }\n  .tnum{ font-variant-numeric:tabular-nums; }\n\n  .st{ display:inline-flex; gap:8px; align-items:center; border:1px solid var(--line); padding:5px 10px;\n       font-size:9px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; background:var(--paper); white-space:nowrap; }\n  .st--on{ background:var(--ink); color:var(--paper); }\n  .st--wait{ border-color:var(--orange); color:var(--orange); }\n  .st--off{ border-style:dashed; opacity:.55; }\n\n  .meq{ display:inline-flex; align-items:flex-end; gap:2px; height:12px; flex:none; }\n  .meq i{ width:3px; background:var(--ink); transform-origin:bottom; }\n  .meq i:nth-child(1){ height:5px;  animation:apeq .8s  steps(2,end) infinite; }\n  .meq i:nth-child(2){ height:10px; animation:apeq .6s  steps(2,end) .1s  infinite; }\n  .meq i:nth-child(3){ height:6px;  animation:apeq .7s  steps(2,end) .25s infinite; }\n  .meq i:nth-child(4){ height:12px; animation:apeq .55s steps(2,end) .05s infinite; }\n  .meq i:nth-child(5){ height:7px;  background:var(--orange); animation:apeq .75s steps(2,end) .18s infinite; }\n  .meq--still i{ animation:none; }\n  .st--on .meq i{ background:var(--paper); }\n  .st--on .meq i:nth-child(5){ background:var(--orange); }\n  .fa-me .bub .meq i{ background:var(--paper); }\n  .fa-me .bub .meq i:nth-child(5){ background:var(--orange); }\n  @keyframes apeq{ 50%{ transform:scaleY(.35); } }\n  .think{ display:inline-flex; gap:3px; align-items:center; }\n  .think i{ width:5px; height:5px; background:var(--ink); animation:aptk 1.2s steps(1) infinite; }\n  .think i:nth-child(2){ animation-delay:.4s; } .think i:nth-child(3){ animation-delay:.8s; }\n  @keyframes aptk{ 0%,100%{ opacity:.15; } 33%{ opacity:1; } }\n  @keyframes apbk{ 50%{ opacity:0; } }\n  .runsq{ display:inline-block; width:8px; height:8px; border:1px solid var(--line); background-image:var(--hatch-orange); animation:apbk 1s steps(1) infinite; flex:none; }\n  .oksq{ display:inline-block; width:8px; height:8px; background:var(--ink); flex:none; }\n\n  .ap-fil{ flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:14px; padding:18px 16px; }\n  .m-meta{ font-size:9px; letter-spacing:.12em; text-transform:uppercase; opacity:.55; margin-bottom:4px; display:flex; gap:8px; align-items:center; }\n  .fa-me{ align-self:flex-end; max-width:84%; text-align:right; }\n  .fa-me .bub{ background:var(--ink); color:var(--paper); padding:10px 12px; font-size:12px; text-align:left; display:inline-block; }\n  .fa-ag{ align-self:flex-start; max-width:88%; }\n  .fa-ag .bub{ background:var(--paper-2); border:1px solid var(--line); padding:10px 12px; font-size:12px; }\n  .fa-a2a{ align-self:flex-end; max-width:80%; }\n  .fa-a2a .m-meta{ justify-content:flex-end; }\n  .fa-a2a .bub{ background:var(--paper); border:1px solid var(--line); outline:1px solid var(--line); outline-offset:3px; padding:9px 12px; font-size:11px; }\n  .fa-tools{ align-self:flex-start; display:flex; flex-direction:column; gap:5px; padding-left:10px; border-left:2px solid rgba(var(--ink-rgb),.25); max-width:92%; min-width:60%; }\n  .tool-ln{ display:flex; gap:8px; align-items:center; font-size:10px; opacity:.75; }\n  .tool-ln .t-dur{ opacity:.55; margin-left:auto; padding-left:12px; white-space:nowrap; }\n  .bash{ background:var(--ink); color:var(--paper); font-size:10px; padding:8px 10px; display:flex; gap:8px; align-items:center; }\n  .bash .cur{ display:inline-block; width:6px; height:11px; background:var(--paper); animation:apbk .9s steps(1) infinite; }\n  .bash .b-dur{ margin-left:auto; color:var(--orange); font-weight:700; }\n  .tg{ font-size:8px; border:1px solid currentColor; padding:1px 5px; letter-spacing:.1em; }\n  .dur-live{ display:inline-flex; gap:6px; align-items:baseline; font-size:9px; letter-spacing:.12em; text-transform:uppercase; color:var(--orange); font-weight:700; }\n  .voc{ display:flex; gap:10px; align-items:center; }\n  .photo{ width:140px; height:90px; border:1px solid var(--paper); background-color:var(--paper); background-image:var(--hatch); position:relative; }\n  .photo span{ position:absolute; left:6px; bottom:6px; background:var(--ink); color:var(--paper); font-size:8px; letter-spacing:.1em; padding:2px 6px; }\n\n  .ap-think{ display:flex; gap:10px; align-items:center; font-size:9px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; align-self:stretch; }\n  .rings{ width:30px; height:30px; flex:none; }\n  .rings .r{ animation:apring 1.1s steps(2,end) infinite; }\n  @keyframes apring{ 0%,100%{ opacity:.12; } 30%{ opacity:1; } }\n  .pw{ flex:1; height:3px; background:linear-gradient(90deg, transparent, var(--orange) 50%, transparent); background-size:34% 100%; background-repeat:no-repeat; animation:appw 2.6s ease-in-out infinite; }\n  @keyframes appw{ 0%{ background-position:-40% 0; } 100%{ background-position:140% 0; } }\n  .ap-grip{ position:absolute; left:-6px; top:0; bottom:0; width:12px; cursor:ew-resize; z-index:3; touch-action:none; }\n  .ap-grip::after{ content:\"\"; position:absolute; left:5px; top:0; bottom:0; width:2px; background:transparent; }\n  .ap-grip:hover::after, body.apdrag .ap-grip::after{ background:var(--orange); }\n  body.apdrag{ user-select:none; cursor:ew-resize; }\n  body.apdrag .apdock, body.apdrag .apanel, body.apdrag .frame, .apdock--still, .apdock--still .apanel{ transition:none !important; }\n\n  .ap-sbar{ display:flex; border-top:1px solid var(--line); background:var(--paper-2); align-items:stretch; }\n  .ap-sbar .sc{ padding:6px 9px; border-right:1px solid rgba(var(--ink-rgb),.25); display:flex; flex-direction:column; gap:2px; justify-content:center; min-width:0; }\n  .ap-sbar .sc:last-child{ border-right:none; }\n  .sc .k{ font-size:7px; letter-spacing:.14em; text-transform:uppercase; opacity:.5; }\n  .sc .v{ font-size:10px; font-weight:700; white-space:nowrap; }\n  button.sc-ctx{ font-family:var(--mono); color:var(--ink); background:transparent; border:none; border-right:1px solid rgba(var(--ink-rgb),.25); text-align:left; cursor:pointer; }\n  button.sc-ctx:hover, button.sc-ctx[aria-expanded=\"true\"]{ background:var(--paper); }\n  button.sc-ctx:focus-visible{ outline:2px solid var(--orange); outline-offset:-2px; }\n  .ctxbar{ width:46px; height:8px; border:1px solid var(--line); position:relative; background:var(--paper); display:inline-block; }\n  .ctxbar i{ position:absolute; inset:0; background-image:var(--hatch); transform-origin:left; }\n\n  .ap-detail{ border-top:1px solid var(--line); background:var(--paper-2); padding:14px 16px; }\n  .dam{ display:grid; grid-template-columns:repeat(10,12px); grid-auto-rows:12px; gap:2px; flex:none; }\n  .dam i{ border:1px solid rgba(var(--ink-rgb),.14); }\n  .dam .k{ background:var(--ink); border-color:var(--ink); }\n  .dam .h{ background-image:var(--hatch); border-color:rgba(var(--ink-rgb),.4); }\n  .dam .o{ background:var(--orange); border-color:var(--orange); }\n  .dam .ho{ background-image:var(--hatch-orange); border-color:rgba(255,74,0,.5); }\n  .legrow{ display:flex; gap:8px; align-items:center; font-size:9px; letter-spacing:.08em; text-transform:uppercase; padding:3px 0; }\n  .legrow .sw{ width:10px; height:10px; border:1px solid var(--line); flex:none; }\n  .legrow .tok{ margin-left:auto; opacity:.5; }\n  .legrow .pct{ font-weight:700; width:36px; text-align:right; }\n  .statgrid{ display:grid; grid-template-columns:repeat(3,1fr); gap:1px; background:rgba(var(--ink-rgb),.25); border:1px solid var(--line); margin-top:14px; }\n  .statc{ background:var(--paper); padding:8px 10px; }\n  .statc .k{ font-size:7px; letter-spacing:.14em; text-transform:uppercase; opacity:.5; display:block; }\n  .statc .v{ font-size:13px; font-weight:700; font-variant-numeric:tabular-nums; }\n  .statc--cost .v{ color:var(--orange); }\n\n  .ap-comp{ display:flex; align-items:center; gap:10px; border-top:1px solid var(--line); padding:12px 14px; background:var(--paper); }\n  .ap-comp input{ flex:1; min-width:0; border:none; border-bottom:1px solid var(--line); background:transparent; font-family:var(--mono); font-size:12px; padding:6px 2px; color:var(--ink); }\n  .ap-comp input::placeholder{ color:rgba(var(--ink-rgb),.4); text-transform:uppercase; font-size:10px; letter-spacing:.1em; }\n  .ap-comp input:focus{ outline:none; border-bottom:2px solid var(--orange); }\n  @media (prefers-reduced-motion:reduce){ .meq i, .think i, .bash .cur, .runsq, .rings .r, .pw{ animation:none; } }\n\n";
var CSS_SET="\n  .ap-set{ flex:1; display:none; flex-direction:column; min-height:0; }\n  .apanel--settings .ap-set{ display:flex; }\n  .apanel--settings .ap-fil, .apanel--settings .ap-sbar, .apanel--settings .ap-comp, .apanel--settings .ap-detail{ display:none !important; }\n  .apanel--settings .ap-setbtn{ background:var(--ink); color:var(--paper); }\n  .ap-tabs{ display:flex; border-bottom:1px solid var(--line); background:var(--paper-2,#F5F5F2); flex:none; }\n  .ap-tab{ font-family:var(--mono); font-size:10px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; padding:11px 22px; border:0; border-right:1px solid var(--line); background:transparent; color:var(--ink); opacity:.55; cursor:pointer; display:flex; gap:8px; align-items:center; }\n  .ap-tab:hover{ opacity:1; }\n  .ap-tab.on{ opacity:1; background:var(--ink); color:var(--paper); }\n  .ap-tab .dot{ width:6px; height:6px; background:var(--orange); display:none; }\n  .ap-tab.mod .dot{ display:block; }\n  .ap-setbody{ flex:1; overflow:auto; display:grid; grid-template-columns:1fr 1fr; align-content:start; background:var(--paper); }\n  .apanel--half .ap-setbody{ grid-template-columns:1fr; }\n  .ap-cell{ background:var(--paper); padding:16px 18px; display:flex; flex-direction:column; gap:10px; min-width:0; border-bottom:1px solid rgba(var(--ink-rgb),.25); }\n  .ap-cell:not(.ap-cell--wide):nth-child(odd){ border-right:1px solid rgba(var(--ink-rgb),.25); }\n  .apanel--half .ap-cell{ border-right:0 !important; }\n  .ap-cell--wide{ grid-column:1/-1; }\n  .st-t{ font-size:10px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; display:flex; gap:10px; align-items:baseline; }\n  .st-t .n{ font-weight:400; opacity:.5; letter-spacing:.08em; }\n  .st-t .r{ margin-left:auto; font-weight:400; opacity:.5; letter-spacing:.08em; }\n  .st-list{ border:1px solid var(--line); background:var(--paper-2,#F5F5F2); }\n  .st-list--2{ display:grid; grid-template-columns:1fr 1fr; }\n  .st-list--2 .st-row:nth-child(even){ border-left:1px solid rgba(var(--ink-rgb),.25); }\n  .st-list--2 .st-row:nth-child(2){ border-top:none; }\n  .st-row{ display:flex; align-items:center; gap:10px; padding:7px 10px; border-top:1px solid rgba(var(--ink-rgb),.25); font-size:11px; font-family:var(--mono); background:transparent; border-left:0; border-right:0; border-bottom:0; color:var(--ink); width:100%; text-align:left; cursor:pointer; min-width:0; }\n  .st-row:first-child{ border-top:none; }\n  .st-row.on{ background:var(--paper); font-weight:700; }\n  .st-row.ro{ cursor:default; }\n  .st-row .r{ margin-left:auto; font-size:10px; opacity:.5; letter-spacing:.06em; font-weight:400; display:flex; gap:8px; align-items:center; white-space:nowrap; }\n  .st-row.on .r{ opacity:.75; }\n  .st-row code{ font-size:10px; opacity:.55; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }\n  .st-cb{ width:12px; height:12px; border:1px solid var(--line); position:relative; flex:none; background:var(--paper); }\n  .st-row.on .st-cb::after{ content:\"\"; position:absolute; inset:2px; background:var(--orange); }\n  .st-sq{ width:8px; height:8px; background:var(--ink); flex:none; display:inline-block; }\n  .st-sq--org{ background:var(--orange); }\n  .st-sq--dash{ background:none; border:1px dashed var(--line); }\n  .st-seg{ display:flex; border:1px solid var(--line); background:var(--paper-2,#F5F5F2); }\n  .st-seg button{ flex:1; font-family:var(--mono); text-align:center; padding:7px 0; font-size:9px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; border:0; border-right:1px solid var(--line); background:transparent; color:var(--ink); cursor:pointer; }\n  .st-seg button:last-child{ border-right:none; }\n  .st-seg button.on{ background:var(--ink); color:var(--paper); }\n  .st-inp{ border:1px solid var(--line); padding:8px 10px; font-family:var(--mono); font-size:12px; background:var(--paper-2,#F5F5F2); color:var(--ink); width:100%; outline:none; }\n  .st-inp:focus{ border-color:var(--orange); }\n  .st-inp::placeholder{ color:var(--ink); opacity:.4; }\n  .st-chips{ display:flex; flex-wrap:wrap; gap:6px; }\n  .st-chip{ display:inline-flex; align-items:center; gap:7px; font-family:var(--mono); font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; border:1px solid var(--line); padding:4px 9px 4px 5px; background:var(--paper-2,#F5F5F2); color:var(--ink); cursor:pointer; }\n  .st-chip.on{ background:var(--ink); color:var(--paper); }\n  .st-chip .avatar{ width:18px; height:18px; }\n  .st-chip.on .avatar{ border-color:var(--paper); }\n  .st-md{ display:block; width:100%; background:var(--ink); color:var(--paper); border:0; padding:11px 13px; font-family:var(--mono); font-size:11px; line-height:1.55; resize:none; outline:none; white-space:pre; overflow:auto; height:calc(8 * 1.55em + 22px); transition:height .25s; }\n  .st-md.open{ height:calc(30 * 1.55em + 22px); }\n  .st-md::selection{ background:var(--orange); color:var(--paper); }\n  .st-mdbar{ display:flex; align-items:center; gap:12px; border:1px solid var(--line); border-top:none; padding:5px 12px; font-family:var(--mono); font-size:9px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; background:var(--paper-2,#F5F5F2); color:var(--ink); width:100%; cursor:pointer; }\n  .st-mdbar .r{ margin-left:auto; font-weight:400; opacity:.5; }\n  .ap-setfoot{ flex:none; display:flex; align-items:center; gap:16px; padding:12px 18px; border-top:1px solid var(--line); background:var(--paper-2,#F5F5F2); }\n  .ap-setfoot .n{ font-size:10px; letter-spacing:.12em; text-transform:uppercase; font-weight:700; }\n  .ap-setfoot .n b{ color:var(--orange); }\n  .ap-setfoot .undo{ margin-left:auto; }\n  .ap-setfoot .btn[disabled]{ opacity:.35; pointer-events:none; }\n";
var style=document.createElement('style'); style.textContent=CSS_TXT+CSS_SET; document.head.appendChild(style);
var dock=document.createElement('div'); dock.className='apdock'; dock.id='apdock';
dock.innerHTML='<div class="ap-grip" title="Redimensionner"></div>';
document.body.appendChild(dock);
var grip=dock.firstElementChild;
var KEY='berlioz.apanel', MAX=4, W=480, open=[], timer=null;

function slots(n){
 if(n<=1) return [{x:0,y:0,w:1,h:1}];
 if(n===2) return [{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:1}];
 if(n===3) return [{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:.5},{x:.5,y:.5,w:.5,h:.5}];
 return [{x:0,y:0,w:.5,h:.5},{x:.5,y:0,w:.5,h:.5},{x:0,y:.5,w:.5,h:.5},{x:.5,y:.5,w:.5,h:.5}];
}
function dockWidth(){
 var vw=window.innerWidth;
 if(vw<720) return vw;
 var w1=open.some(function(p){return p.set;}) ? Math.max(W,SETW) : W;
 return Math.round(open.length<=1 ? Math.min(w1, vw*.96) : Math.min(2*W, vw-260));
}

/* ---------- Réglages d'un agent : 3 onglets, un seul enregistrement ---------- */
var SETW=900;
var MODELS=['Opus 4.8','Fable 5','Sonnet 5','Haiku 4.5'];
var EFFORTS=['SDK','LOW','MED','HIGH','XHIGH','MAX'];
var PLUGINS=['CLAUDE.md management','Context7','Frontend Design','Matt Pocock','Superpowers','Vercel'];
var CONNECTORS=[['Gmail',true],['Google Calendar',true],['Google Drive',true],['Notion',false]];
var MD_DEFAULT='# {N} — MODE HÉBERGÉ (Berlioz)\nTu tournes ici comme agent hébergé, pas dans un terminal.\nCette surcouche l\'emporte sur toute instruction contraire.\n\n1. Aucune action destructive sur des process. Jamais.\n2. Pas de kill, pkill, killall, fuser -k, wsl --shutdown.\n3. Berlioz gère les pollers ; les triggers de nettoyage restent OFF.\n4. Scope 2026-08-19 : phase hébergé-aux-côtés-du-terminal.\n\n## Rôle\nTu coordonnes les autres agents et rends compte à la régie.\n\n## Style\nCourt, factuel, tabular-nums partout.\n';
var CFG={
 JARVIS:{model:'Opus 4.8',effort:'SDK',role:'Boss',canal:'',peers:['CLAUDETTE'],conn:['Gmail','Google Calendar','Google Drive','Notion'],plugins:['Context7','Superpowers'],mcp:[['obsidian-vault','~/.nvm/versions/node/v22.22.1/bin/mcpvault ~/obsidian-vault'],['qmd','~/.bun/bin/qmd mcp']],mcpAt:'20/08 · 09:17'},
 CLAUDETTE:{model:'Sonnet 5',effort:'HIGH',role:'Backend',canal:'@Claudette',peers:['JARVIS'],conn:['Gmail'],plugins:['Context7'],mcp:[['qmd','~/.bun/bin/qmd mcp']],mcpAt:'18/08 · 14:02'},
 FRONTIA:{model:'Sonnet 5',effort:'MED',role:'Frontend',canal:'',peers:['JARVIS'],conn:[],plugins:['Frontend Design','Vercel'],mcp:[],mcpAt:null},
 VIGIE:{model:'Haiku 4.5',effort:'LOW',role:'Veille',canal:'@Vigie',peers:['JARVIS','CLAUDETTE'],conn:['Gmail'],plugins:[],mcp:[],mcpAt:null},
};
var TABS=[['id','IDENTITÉ',['md','role','canal']],['mot','MOTEUR',['model','effort','plugins']],['res','RÉSEAU',['peers','conn']]];
function clone(o){ return JSON.parse(JSON.stringify(o)); }
function cfgOf(key){ var c=clone(CFG[key]); c.md=MD_DEFAULT.replace('{N}',key); return c; }
function diff(p){ var d={}; Object.keys(p.draft).forEach(function(k){ if(JSON.stringify(p.draft[k])!==JSON.stringify(p.saved[k])) d[k]=true; }); return d; }
function toggleIn(arr,v){ var i=arr.indexOf(v); if(i<0) arr.push(v); else arr.splice(i,1); }
function setHTML(p){
 var a=AGENTS[p.key], c=p.draft, tab=p.tab||'id', h='';
 h+='<div class="ap-tabs">'+TABS.map(function(t){ return '<button class="ap-tab'+(t[0]===tab?' on':'')+'" type="button" data-tab="'+t[0]+'"><i class="dot"></i>'+t[1]+'</button>'; }).join('')+'</div>';
 h+='<div class="ap-setbody">';
 if(tab==='id'){
  var lines=c.md.split('\n').length;
  h+='<div class="ap-cell ap-cell--wide"><div class="st-t">PERSONNALITÉ <span class="n">CLAUDE.md</span></div>'
   +'<div><textarea class="st-md'+(p.mdOpen?' open':'')+'" data-f="md" spellcheck="false">'+esch(c.md)+'</textarea>'
   +'<button class="st-mdbar" type="button" data-act="md">'+(p.mdOpen?'▴ REPLIER':'▾ DÉPLIER')+'<span class="r">'+(p.mdOpen?lines:'8 / '+lines)+' LIGNES · ÉCRIT DANS CLAUDE.md</span></button></div></div>';
  h+='<div class="ap-cell"><div class="st-t">RÔLE</div><input class="st-inp" data-f="role" value="'+esch(c.role)+'" placeholder="—"></div>';
  h+='<div class="ap-cell"><div class="st-t">CANAL <span class="n">TELEGRAM</span></div><input class="st-inp" data-f="canal" value="'+esch(c.canal)+'" placeholder="AUCUN"></div>';
 } else if(tab==='mot'){
  h+='<div class="ap-cell"><div class="st-t">MODÈLE</div><div class="st-list">'+MODELS.map(function(m){ return '<button class="st-row'+(m===c.model?' on':'')+'" type="button" data-act="model" data-v="'+m+'"><span class="st-cb"></span>'+m+'</button>'; }).join('')+'</div></div>';
  h+='<div class="ap-cell"><div class="st-t">RÉFLEXION</div><div class="st-seg">'+EFFORTS.map(function(e){ return '<button type="button" class="'+(e===c.effort?'on':'')+'" data-act="effort" data-v="'+e+'">'+e+'</button>'; }).join('')+'</div>'
   +'<div class="st-t" style="margin-top:10px">SERVEURS MCP <span class="n">'+c.mcp.length+'</span>'+(c.mcpAt?'<span class="r">VALIDÉS '+c.mcpAt+'</span>':'')+'</div>'
   +(c.mcp.length?'<div class="st-list">'+c.mcp.map(function(m){ return '<div class="st-row ro"><span class="st-sq"></span><b>'+m[0]+'</b><code>'+m[1]+'</code></div>'; }).join('')+'</div>':'<div class="st-row ro" style="padding-left:0;opacity:.5"><span class="st-sq st-sq--dash"></span>Aucun</div>')+'</div>';
  h+='<div class="ap-cell ap-cell--wide"><div class="st-t">PLUGINS <span class="n">'+c.plugins.length+' / '+PLUGINS.length+'</span></div><div class="st-list st-list--2">'+PLUGINS.map(function(m){ var on=c.plugins.indexOf(m)>=0; return '<button class="st-row'+(on?' on':'')+'" type="button" data-act="plugin" data-v="'+m+'"><span class="st-cb"></span>'+m+'</button>'; }).join('')+'</div></div>';
 } else {
  var peers=Object.keys(AGENTS).filter(function(k){ return k!==p.key; });
  h+='<div class="ap-cell ap-cell--wide"><div class="st-t">PAIRS <span class="n">écrire et réveiller · '+c.peers.length+'</span></div><div class="st-chips">'+peers.map(function(k){ var on=c.peers.indexOf(k)>=0; return '<button class="st-chip'+(on?' on':'')+'" type="button" data-act="peer" data-v="'+k+'"><span class="avatar" aria-hidden="true">'+window.berliozAvatarPanel(AGENTS[k].seed)+'</span>'+k+'</button>'; }).join('')+'</div></div>';
  h+='<div class="ap-cell ap-cell--wide"><div class="st-t">CONNECTEURS CLAUDE.AI <span class="n">'+c.conn.length+' / '+CONNECTORS.length+'</span></div><div class="st-list">'+CONNECTORS.map(function(cn){ var on=c.conn.indexOf(cn[0])>=0; return '<button class="st-row'+(on?' on':'')+'" type="button" data-act="conn" data-v="'+cn[0]+'"><span class="st-cb"></span>'+cn[0]+'<span class="r"'+(cn[1]?'':' style="color:var(--orange);opacity:1"')+'><span class="st-sq'+(cn[1]?'':' st-sq--org')+'"></span>'+(cn[1]?'CONNECTÉ':'DÉCONNECTÉ')+'</span></button>'; }).join('')+'</div></div>';
 }
 h+='</div>';
 h+='<div class="ap-setfoot"><span class="n"></span><span class="lbl lbl--dim ap-setnote"'+(a.state.cls==='off'?' hidden':'')+'>Appliquées au prochain démarrage</span><button class="btn btn--sm undo" type="button" data-act="undo">Annuler</button><button class="btn btn--solid btn--sm" type="button" data-act="save">Enregistrer</button></div>';
 return h;
}
function setMeta(p){
 var d=diff(p), n=Object.keys(d).length, box=p.el.querySelector('.ap-set');
 TABS.forEach(function(t){ var b=box.querySelector('[data-tab="'+t[0]+'"]'); if(b) b.classList.toggle('mod', t[2].some(function(f){ return d[f]; })); });
 var lab=box.querySelector('.ap-setfoot .n'); lab.innerHTML=n?'<b>'+n+'</b> MODIFICATION'+(n>1?'S':''):'À JOUR';
 box.querySelectorAll('.ap-setfoot .btn').forEach(function(b){ b.disabled=!n; });
 var note=box.querySelector('.ap-setnote'); if(note&&AGENTS[p.key].state.cls!=='off') note.hidden=!n;
}
function setRender(p){ var box=p.el.querySelector('.ap-set'); box.innerHTML=setHTML(p); setMeta(p); }
function toggleSettings(p, on){
 if(!p.saved){ p.saved=cfgOf(p.key); p.draft=clone(p.saved); }
 p.set = on==null ? !p.set : !!on;
 p.el.classList.toggle('apanel--settings', p.set);
 if(p.set) setRender(p);
 layout(); saveState();
}
function setAction(p, t){
 var act=t.dataset.act, v=t.dataset.v, c=p.draft;
 if(act==='model') c.model=v;
 else if(act==='effort') c.effort=v;
 else if(act==='plugin') toggleIn(c.plugins,v);
 else if(act==='peer') toggleIn(c.peers,v);
 else if(act==='conn') toggleIn(c.conn,v);
 else if(act==='md') p.mdOpen=!p.mdOpen;
 else if(act==='undo') p.draft=clone(p.saved);
 else if(act==='save'){ p.saved=clone(p.draft); var m=p.saved.model.toUpperCase(); AGENTS[p.key].sbar.model=m; var mv=p.el.querySelector('.ap-sbar .sc:nth-child(2) .v'); if(mv) mv.textContent=m; }
 setRender(p);
}
function place(el,s){
 el.style.left=(s.x*100)+'%'; el.style.top=(s.y*100)+'%'; el.style.width=(s.w*100)+'%'; el.style.height=(s.h*100)+'%';
 el.classList.toggle('apanel--below', s.y>0);
 el.classList.toggle('apanel--half', s.h<1);
}
function layout(){
 var n=open.length;
 dock.style.width=dockWidth()+'px';
 document.body.classList.toggle('apo', n>0);
 var sl=window.innerWidth<720 ? open.map(function(_,i){return {x:0,y:i/n,w:1,h:1/n};}) : slots(n);
 open.forEach(function(p,i){ place(p.el, sl[i]); });
 if(n>0&&!timer){ timer=setInterval(function(){
  dock.querySelectorAll('[data-live]').forEach(function(el){ var v=(+el.dataset.live)+1; el.dataset.live=v; el.textContent=fmtd(v); });
 },1000); }
 if(n===0&&timer){ clearInterval(timer); timer=null; }
}

function panelHTML(a){
 return '<div class="ap-head"><div class="ap-row"><div class="avatar ap-avatar'+(a.state.cls==='off'?' off':'')+'" aria-hidden="true">'+window.berliozAvatarPanel(a.seed)+'</div>'
  +'<div style="min-width:0"><div class="ap-name">'+a.name+'</div><div class="ap-desc">'+a.desc+'</div></div>'
  +'<span class="st ap-state st--'+a.state.cls+'">'+(a.state.eq?MEQ+' ':'')+a.state.txt+'</span></div>'
  +'<div class="ap-actions"><button class="btn btn--sm" type="button">Endormir</button><button class="btn btn--sm ap-setbtn" type="button" aria-pressed="false">Réglages</button><button class="btn btn--sm ap-close" type="button">Fermer ✕</button></div></div>'
  +'<div class="ap-fil">'+a.fil.map(function(it){return render(it,a);}).join('')+'</div>'
  +'<div class="ap-set"></div>'
  +'<div class="ap-detail" hidden>'+detailHTML(a)+'</div>'
  +'<div class="ap-sbar">'+sbarHTML(a)+'</div>'
  +'<div class="ap-comp"><input type="text" class="ap-input" placeholder="ÉCRIRE À '+a.name+'…" aria-label="Message à '+a.name+'"><button class="btn btn--solid btn--sm ap-send" type="button">Envoyer</button></div>';
}
function find(key){ for(var i=0;i<open.length;i++) if(open[i].key===key) return open[i]; return null; }
function flash(el){ el.classList.remove('apanel--focus'); void el.offsetWidth; el.classList.add('apanel--focus'); }

function openAgent(key, still, settings){
 var a=AGENTS[key]; if(!a) return;
 var ex=find(key);
 if(ex){ flash(ex.el); ex.el.querySelector('.ap-input').focus(); return; }
 if(open.length>=MAX) closeAgent(open[0].key, true);
 var el=document.createElement('section');
 el.className='apanel'; el.setAttribute('role','dialog'); el.setAttribute('aria-label','Fiche agent '+a.name);
 el.dataset.agent=key;
 el.innerHTML=panelHTML(a);
 var p={key:key,el:el};
 var first=open.length===0;
 open.push(p);
 var target=(window.innerWidth<720 ? {x:0,y:(open.length-1)/open.length,w:1,h:1/open.length} : slots(open.length))[open.length-1];
 place(el, target);
 if(!first&&!still) el.style.left='100%';
 dock.appendChild(el);
 void el.offsetWidth;
 layout();
 var f=el.querySelector('.ap-fil'); f.scrollTop=f.scrollHeight;
 if(!still) requestAnimationFrame(function(){ f.scrollTop=f.scrollHeight; });
 if(settings) toggleSettings(p, true);
 saveState();
}
function closeAgent(key, silent){
 var p=find(key); if(!p) return;
 open.splice(open.indexOf(p),1);
 var last=open.length===0;
 p.el.classList.add('apanel--out');
 if(!last) p.el.style.left='100%';
 setTimeout(function(){ p.el.remove(); }, last?320:380);
 layout(); saveState();
}
function saveState(){
 try{ localStorage.setItem(KEY, JSON.stringify({agents:open.map(function(p){return p.key;}), settings:open.filter(function(p){return p.set;}).map(function(p){return p.key;}), agent:open.length?open[open.length-1].key:null, width:W+'px'})); }catch(err){}
}

dock.addEventListener('click',function(e){
 var panel=e.target.closest('.apanel'); if(!panel) return;
 if(e.target.closest('.ap-close')){ closeAgent(panel.dataset.agent); return; }
 var p=find(panel.dataset.agent);
 if(e.target.closest('.ap-setbtn')){ toggleSettings(p); e.target.closest('.ap-setbtn').setAttribute('aria-pressed',String(p.set)); return; }
 var tb=e.target.closest('.ap-tab'); if(tb){ p.tab=tb.dataset.tab; setRender(p); return; }
 var ac=e.target.closest('.ap-set [data-act]'); if(ac){ setAction(p, ac); return; }
 var b=e.target.closest('.sc-ctx');
 if(b){ var d=panel.querySelector('.ap-detail'); d.hidden=!d.hidden; b.setAttribute('aria-expanded',String(!d.hidden)); return; }
 if(e.target.closest('.ap-send')) send(panel);
});
dock.addEventListener('keydown',function(e){
 if(e.key==='Enter'&&e.target.classList.contains('ap-input')) send(e.target.closest('.apanel'));
});
dock.addEventListener('input',function(e){
 var f=e.target.dataset&&e.target.dataset.f; if(!f) return;
 var p=find(e.target.closest('.apanel').dataset.agent); if(!p||!p.draft) return;
 p.draft[f]=e.target.value; setMeta(p);
 if(f==='md'){ var bar=e.target.nextElementSibling.querySelector('.r'), n=e.target.value.split('\n').length; bar.textContent=(p.mdOpen?n:'8 / '+n)+' LIGNES · ÉCRIT DANS CLAUDE.md'; }
});
function send(panel){
 var inp=panel.querySelector('.ap-input'), v=inp.value.trim(); if(!v) return;
 var d=new Date(), f=panel.querySelector('.ap-fil');
 f.insertAdjacentHTML('beforeend', render({t:'me',at:pad2(d.getHours())+':'+pad2(d.getMinutes()),x:esch(v)}, AGENTS[panel.dataset.agent]));
 inp.value=''; f.scrollTop=f.scrollHeight;
}
document.addEventListener('keydown',function(e){
 if(e.key==='Escape'&&open.length&&!e.target.closest('dialog')) closeAgent(open[open.length-1].key);
});

/* redimensionnement libre par la tranche gauche */
var drag=null;
grip.addEventListener('pointerdown',function(e){ drag={x:e.clientX,w:W,n:open.length}; document.body.classList.add('apdrag'); grip.setPointerCapture(e.pointerId); e.preventDefault(); });
grip.addEventListener('pointermove',function(e){
 if(!drag) return;
 var dx=drag.x-e.clientX, k=drag.n<=1?1:2;
 W=Math.round(Math.min(window.innerWidth*.92/k, Math.max(380, drag.w+dx/k)));
 layout();
});
function endDrag(){ if(!drag) return; drag=null; document.body.classList.remove('apdrag'); saveState(); }
grip.addEventListener('pointerup',endDrag);
grip.addEventListener('pointercancel',endDrag);
window.addEventListener('resize',function(){ if(open.length) layout(); });

/* les fiches survivent à la navigation entre pages */
try{
 var st0=JSON.parse(localStorage.getItem(KEY)||'null');
 if(st0){
  if(st0.width){ var w0=parseInt(st0.width,10); if(w0>=380) W=w0; }
  var keys=Array.isArray(st0.agents)?st0.agents:(st0.agent?[st0.agent]:[]);
  if(keys.length){
   dock.classList.add('apdock--still');
   var sk=Array.isArray(st0.settings)?st0.settings:[];
   keys.slice(0,MAX).forEach(function(k){ openAgent(k, true, sk.indexOf(k)>=0); });
   requestAnimationFrame(function(){ requestAnimationFrame(function(){ dock.classList.remove('apdock--still'); }); });
  }
 }
}catch(err){}

window.BerliozPanels={ open:openAgent, close:closeAgent, settings:function(k){ var p=find(k); if(p) toggleSettings(p,true); else openAgent(k,false,true); }, list:function(){ return open.map(function(p){return p.key;}); } };

})();
