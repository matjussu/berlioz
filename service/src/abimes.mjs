// Les fichiers de Berlioz qu'il n'arrive plus a lire. Un seul abime ne doit ni passer sous silence, ni arreter le reste.
import path from "node:path";

const EFFETS = {
  agent: (nom) => `The agent ${nom} is missing from the list because its file is damaged.`,
  mission: (nom) => `Berlioz can't follow the mission of ${nom} because its file is damaged.`,
  automatisation: (nom) => `The automation ${nom} won't run because its file is damaged.`,
};

export class Abimes {
  #vus = new Map(); // fichier -> ce que la fenetre en recoit
  constructor({ emettre, noter }) { Object.assign(this, { emettre, noter }); }

  // Une fois par fichier, meme s'il est relu sans cesse.
  signaler(quoi, nom, fichier, raison) {
    if (this.#vus.has(fichier)) return;
    const abime = {
      quoi, nom, fichier,
      message: `${EFFETS[quoi](nom)} Nothing else is lost. Ask an agent to repair ${fichier}, then restart Berlioz.`,
    };
    this.#vus.set(fichier, abime);
    this.noter(`damaged file, ${path.basename(fichier)} (${nom}): ${raison}`);
    this.emettre("fichier.abime", abime);
  }

  lister() { return [...this.#vus.values()]; }
}
