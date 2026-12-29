// Le menage des journaux : au demarrage du service, puis une fois par jour. Rien hors du dossier de Berlioz.
import fs from "node:fs";
import path from "node:path";
import { ecrireFichier, jour } from "./fichiers.mjs";
import { effacerVieilles } from "./images.mjs";

const JOUR_MS = 24 * 3_600_000;
export const PURGE_MS = JOUR_MS;
export const SIGNAUX_JOURS = 30;
export const COURRIER_JOURS = 90;
export const JOURNAL_MAX = 5 * 1024 * 1024;
const JOUR_DE_SIGNAUX = /^\d{4}-\d\d-\d\d\.jsonl$/;

const lireLigne = (l) => { try { return JSON.parse(l); } catch { return null; } };
const ordinaire = (f) => !!fs.lstatSync(f, { throwIfNoEntry: false })?.isFile();

// N'ecrit que s'il y a quelque chose a enlever ; un fichier vide de tout s'en va.
function elaguer(fichier, garder) {
  const lignes = fs.readFileSync(fichier, "utf8").split("\n").filter(Boolean);
  const gardees = lignes.filter((l) => garder(lireLigne(l)));
  if (gardees.length === lignes.length && lignes.length) return;
  if (gardees.length) ecrireFichier(fichier, `${gardees.join("\n")}\n`, { force: true });
  else fs.unlinkSync(fichier);
}

// `tenu(nom)` : cet agent a une mission ouverte, rien de lui ne part.
// Chaque fichier a son essai : celui qui resiste est dit au journal, les autres sont faits.
export function purger({ lieux, tenu, noter, maintenant = Date.now() }) {
  const essayer = (quoi, f) => { try { f(); } catch (e) { noter(`cleanup skipped ${quoi}: ${e.message}`); } };

  const premier = jour(new Date(maintenant - SIGNAUX_JOURS * JOUR_MS));
  essayer("signaux", () => {
    for (const n of fs.readdirSync(lieux.signaux).filter((x) => JOUR_DE_SIGNAUX.test(x) && x.slice(0, 10) < premier)) {
      essayer(n, () => elaguer(path.join(lieux.signaux, n), (l) => !!l && tenu(l.agent)));
    }
  });

  const seuil = maintenant - COURRIER_JOURS * JOUR_MS;
  essayer("courrier.jsonl", () => {
    // Une ligne sans date lisible reste : son age n'est pas connu.
    if (ordinaire(lieux.courrier)) elaguer(lieux.courrier, (l) => !(Date.parse(l?.heure) < seuil) || tenu(l.de) || tenu(l.vers));
  });

  essayer("service.log", () => {
    const f = lieux.journal;
    if (!ordinaire(f) || fs.statSync(f).size <= JOURNAL_MAX) return;
    // Le service y ecrit en ce moment : on le vide sur place, un renommage emporterait la suite avec lui.
    fs.copyFileSync(f, `${f}.1`);
    fs.truncateSync(f);
  });

  essayer("images", () => effacerVieilles(lieux, maintenant));
}
