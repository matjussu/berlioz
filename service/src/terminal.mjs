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
    for (const [, numeros, sens] of this.#texte.slice(0, coupe).matchAll(/\x1b\[\?([\d;]+)([hl])/g)) {
      for (const n of numeros.split(";")) this.#modes.set(n, sens);
    }
    this.#texte = this.#texte.slice(coupe);
  }
  lire() {
    const modes = [...this.#modes].map(([n, sens]) => `\x1b[?${n}${sens}`).join("");
    return modes + this.#texte.replace(QUESTIONS, "");
  }
}

export function ouvrirTerminal({ programme, args, dossier, env, colonnes = 120, lignes = 40 }) {
  const p = pty.spawn(programme, args, { name: "xterm-256color", cols: colonnes, rows: lignes, cwd: dossier, env });
  const tampon = new Tampon();
  let vivant = true;
  const fin = new Promise((ok) => p.onExit((e) => { vivant = false; ok({ code: e.exitCode, signal: e.signal || null }); }));
  // Un ecran tenu a jour sans fenetre : c'est la que le harnais lit si la saisie est libre.
  const ecran = new xterm.Terminal({ cols: colonnes, rows: lignes, scrollback: 0, allowProposedApi: true });
  p.onData((d) => { tampon.ajouter(d); ecran.write(d); });
  return {
    pid: p.pid,
    fin,
    get vivant() { return vivant; },
    surSortie: (f) => p.onData(f),
    tampon: () => tampon.lire(),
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
    for (let x = 0; x < t.cols; x++) {
      const c = l?.getCell(x);
      if (!c || c.getWidth() === 0) continue;
      const signe = c.getChars() || " ";
      texte += signe;
      vif += c.isDim() ? " " : signe;
    }
    lignes.push({ texte: texte.trimEnd(), vif: vif.trimEnd() });
  }
  return { lignes, curseur: { x: b.cursorX, y: b.cursorY } };
}
