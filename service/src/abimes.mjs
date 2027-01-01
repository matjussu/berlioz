// Les fichiers de Berlioz qu'il n'arrive plus a lire. Un seul abime ne doit ni passer sous silence, ni arreter le reste.
import path from "node:path";

const EFFETS = {
  agent: (nom) => `${nom} is missing: its file is damaged.`,
  mission: (nom) => `Berlioz can't follow the mission of ${nom}: its file is damaged.`,
  automatisation: (nom) => `The automation ${nom} won't run: its file is damaged.`,
  notes: () => "Notes aren't available: their file is damaged.",
};

export class Abimes {
  #vus = new Map(); // fichier -> ce que la fenetre en recoit
  constructor({ emettre, noter }) { Object.assign(this, { emettre, noter }); }

  // Une fois par fichier, meme s'il est relu sans cesse.
  signaler(quoi, nom, fichier, raison) {
    if (this.#vus.has(fichier)) return;
    const abime = { quoi, nom, fichier, message: EFFETS[quoi](nom) };
    this.#vus.set(fichier, abime);
    this.noter(`damaged file, ${path.basename(fichier)} (${nom}): ${raison}`);
    this.emettre("fichier.abime", abime);
  }

  // Seulement pour un fichier relu a chaque demande : repare, il sert de nouveau sans redemarrage.
  oublier(fichier) { this.#vus.delete(fichier); }

  lister() { return [...this.#vus.values()]; }
}
