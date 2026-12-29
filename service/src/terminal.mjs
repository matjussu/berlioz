// Un programme tenu dans un terminal, avec un tampon a rejouer quand une fenetre s'y attache.
import pty from "@lydell/node-pty";
import xterm from "@xterm/headless";

const TAMPON_MAX = 400_000;

// Ce que le programme demande au terminal (version, clavier, position). Rejouees, ces questions
// feraient repondre la fenetre une seconde fois, et la reponse serait tapee chez l'agent.
const QUESTIONS = /\x1b\[(?:[>=]?0?c|>0?q|\?u|\??[56]n)|\x1b\]7501;\?(?:\x07|\x1b\\)/g;

export class Tampon {
  #texte = "";
  #modes = new Map();
  coupe = false;
  constructor(max = TAMPON_MAX) {
    this.max = max;
  }
  ajouter(donnees) {
    this.#texte += donnees;
    if (this.#texte.length <= this.max * 1.25) return;
    // On coupe a une fin de ligne, pour ne pas commencer au milieu d'une sequence.
    const ideal = this.#texte.length - this.max;
    const ligne = this.#texte.indexOf("\n", ideal);
    const coupe = ligne < 0 ? ideal : ligne + 1;
    // Les modes regles dans la partie jetee (collage, souris, ecran secondaire) sont retenus.
    this.#modes = this.#modesApres(this.#texte.slice(0, coupe));
    this.#texte = this.#texte.slice(coupe);
    this.coupe = true;
  }
  #modesApres(texte) {
    const modes = new Map(this.#modes);
    for (const [, numeros, sens] of texte.matchAll(/\x1b\[\?([\d;]+)([hl])/g)) {
      for (const n of numeros.split(";")) modes.set(n, sens);
    }
    return modes;
  }
  // Tous les modes en cours, sans le texte.
  modes() { return ecrireModes(this.#modesApres(this.#texte)); }
  lire() { return ecrireModes(this.#modes) + this.#texte.replace(QUESTIONS, ""); }
}
const ecrireModes = (modes) => [...modes].map(([n, sens]) => `\x1b[?${n}${sens}`).join("");

// Ce qu'un programme dit encore apres avoir quitte le plein ecran pour de bon. Claude Code 2.1.358 : 200
// caracteres environ (« Resume this session with… », mesure du 29/12/2026).
const ADIEU_MAX = 2000;

export function ouvrirTerminal({ programme, args, dossier, env, colonnes = 120, lignes = 40 }) {
  const p = pty.spawn(programme, args, { name: "xterm-256color", cols: colonnes, rows: lignes, cwd: dossier, env });
  const tampon = new Tampon();
  let vivant = true;
  // Un ecran tenu a jour sans fenetre : c'est la que le harnais lit si la saisie est libre.
  const ecran = new xterm.Terminal({ cols: colonnes, rows: lignes, scrollback: 0, allowProposedApi: true });
  // En plein ecran, un programme ne redessine que ce qui change, et efface tout en sortant : un tampon coupe
  // rend un ecran troue, et un agent eteint n'aurait plus rien a montrer. On rejoue alors une photo de l'ecran.
  let enAttente = "";
  let quittee = null; // la derniere page, prise juste avant que le programme quitte le plein ecran
  let depuis = 0;
  ecran.parser.registerCsiHandler({ prefix: "?", final: "l" }, (numeros) => {
    if (numeros.includes(1049) && pleinEcran()) quittee = photo(ecran);
    return false;
  });
  const pleinEcran = () => ecran.buffer.active.type === "alternate";
  // Sa derniere page n'est la sienne que s'il n'a presque rien dit depuis : un editeur ouvert un instant la quitte aussi.
  const page = () => (pleinEcran() ? photo(ecran) : !vivant && depuis < ADIEU_MAX ? quittee : null);
  p.onData((d) => {
    tampon.ajouter(d);
    enAttente += d;
    ecran.write(d, () => {
      enAttente = enAttente.slice(d.length);
      const sortie = d.lastIndexOf("\x1b[?1049l");
      depuis = sortie < 0 ? depuis + d.length : d.length - sortie;
    });
  });
  const fin = new Promise((ok) => p.onExit((e) => {
    vivant = false;
    // L'ecran lit avec un temps de retard : la fin n'est dite qu'une fois tout lu.
    ecran.write("", () => ok({ code: e.exitCode, signal: e.signal || null }));
  }));
  return {
    pid: p.pid,
    fin,
    get vivant() { return vivant; },
    surSortie: (f) => p.onData(f),
    tampon: () => {
      if (!vivant) return page() ?? tampon.lire();
      return tampon.coupe && pleinEcran() ? `${tampon.modes()}\x1b[H${photo(ecran)}\x1b[${ecran.buffer.active.cursorY + 1};${ecran.buffer.active.cursorX + 1}H${enAttente}` : tampon.lire();
    },
    // La page d'un programme en plein ecran, a garder pour quand il sera eteint ; `null` en affichage classique.
    page,
    ecran: () => lireEcran(ecran),
    frapper: (d) => { if (vivant) p.write(d); },
    tailler: (c, l) => { if (vivant) p.resize(c, l); ecran.resize(c, l); },
    tuer: (signal) => { if (vivant) p.kill(signal); },
  };
}

// `vif` est le texte sans ses caracteres estompes : une suggestion grisee n'est pas une saisie.
function lireEcran(t) {
  const b = t.buffer.active;
  const lignes = [];
  for (let y = 0; y < t.rows; y++) {
    const l = b.getLine(b.baseY + y);
    let texte = "";
    let vif = "";
    const colonnes = []; // ou commence chaque colonne dans `vif` : un signe large ou compose les decale
    for (let x = 0; x < t.cols; x++) {
      colonnes.push(vif.length);
      const c = l?.getCell(x);
      if (!c || c.getWidth() === 0) continue;
      const signe = c.getChars() || " ";
      texte += signe;
      vif += c.isDim() ? " ".repeat(signe.length) : signe;
    }
    lignes.push({ texte: texte.trimEnd(), vif: vif.trimEnd(), colonnes });
  }
  return { lignes, curseur: { x: b.cursorX, y: b.cursorY } };
}

// L'ecran, couleurs comprises, en texte a rejouer dans un terminal vide.
function photo(t) {
  const b = t.buffer.active;
  const lignes = [];
  for (let y = 0; y < t.rows; y++) {
    const l = b.getLine(b.baseY + y);
    let texte = "";
    let garde = 0; // jusqu'ou la ligne montre quelque chose
    let avant = "0";
    for (let x = 0; x < t.cols; x++) {
      const c = l?.getCell(x);
      if (!c || c.getWidth() === 0) continue;
      const style = styleDe(c);
      if (style !== avant) texte += `\x1b[${style}m`;
      avant = style;
      texte += c.getChars() || " ";
      if (c.getChars().trim() || !c.isBgDefault() || c.isInverse() || c.isUnderline()) garde = texte.length;
    }
    lignes.push(`${texte.slice(0, garde)}\x1b[0m`);
  }
  return lignes.join("\r\n");
}

function styleDe(c) {
  const couleur = (sorte, palette, rgb, n) => (palette ? [`${sorte};5;${n}`] : rgb ? [`${sorte};2;${n >> 16};${(n >> 8) & 255};${n & 255}`] : []);
  return ["0", c.isBold() && 1, c.isDim() && 2, c.isItalic() && 3, c.isUnderline() && 4, c.isInverse() && 7, c.isInvisible() && 8, c.isStrikethrough() && 9,
    ...couleur(38, c.isFgPalette(), c.isFgRGB(), c.getFgColor()), ...couleur(48, c.isBgPalette(), c.isBgRGB(), c.getBgColor())].filter(Boolean).join(";");
}
