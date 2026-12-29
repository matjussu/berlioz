// Lecture et ecriture des fichiers de Berlioz. Tout l'etat est en fichiers lisibles.
import fs from "node:fs";
import path from "node:path";

export function lireJson(fichier, defaut = null) {
  let texte;
  try {
    texte = fs.readFileSync(fichier, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return defaut;
    throw e;
  }
  try {
    return JSON.parse(texte);
  } catch (e) {
    throw new Error(`${fichier} is damaged: it isn't valid JSON (${e.message}). Fix it, or put back a copy.`);
  }
}

// Ecriture par renommage : un arret brutal laisse l'ancien fichier entier, jamais un fichier coupe.
export function ecrireFichier(fichier, texte) {
  const brouillon = `${fichier}.${process.pid}.tmp`;
  fs.writeFileSync(brouillon, texte, { mode: 0o600 });
  fs.renameSync(brouillon, fichier);
}

export const ecrireJson = (fichier, valeur) =>
  ecrireFichier(fichier, JSON.stringify(valeur, null, 2) + "\n");

const deux = (n) => String(n).padStart(2, "0");

export const jour = (d = new Date()) =>
  `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

// Heure locale avec son decalage, comme dans le contrat : 2026-12-29T00:52:25+01:00
export function heure(d = new Date()) {
  const m = -d.getTimezoneOffset();
  const a = Math.abs(m);
  return `${jour(d)}T${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}` +
    `${m < 0 ? "-" : "+"}${deux(Math.floor(a / 60))}:${deux(a % 60)}`;
}

// Les lieux du contrat, section 2.
export function lieux(dossier) {
  const dans = (...p) => path.join(dossier, ...p);
  return {
    dossier,
    reglages: dans("berlioz.json"),
    courrier: dans("courrier.jsonl"),
    graphe: dans("graphe.json"),
    automatisations: dans("automatisations"),
    notes: dans("notes.json"),
    service: dans("service.json"),
    porte: dans("service.sock"),
    agents: dans("agents"),
    missions: dans("missions"),
    persistants: dans("persistants"),
    signaux: dans("signaux"),
    attente: dans("signaux", "attente.jsonl"),
    agent: (nom) => ({
      dossier: dans("agents", nom),
      fiche: dans("agents", nom, "agent.json"),
      reglages: dans("agents", nom, "reglages.json"),
      journalTerminal: dans("agents", nom, "terminal.log"),
      programme: dans("agents", nom, "programme.json"),
      accord: dans("agents", nom, "accord.json"),
      lancement: dans("agents", nom, "lancement.json"),
      images: dans("agents", nom, "images"),
    }),
  };
}

export function preparerLieux(l) {
  for (const d of [l.dossier, l.agents, l.missions, l.signaux]) {
    fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  }
}
