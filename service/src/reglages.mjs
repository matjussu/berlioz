// `berlioz.json` : les reglages de l'utilisateur. `reglages.ecrire` ne change que les cles recues.
import fs from "node:fs";
import path from "node:path";
import { ecrireJson, lireJson } from "./fichiers.mjs";
import { identifiant, lireNomAffiche, memeNom } from "./noms.mjs";
import { ErreurRequete, PERDU } from "./protocole.mjs";

const DEFAUTS = {
  dossier_projets: null, principal: null, projets: [], plein_ecran: true, reprise_limite: true, serveurs_refuses: [], greffons_refuses: [],
  liens: [{ nom: "GitHub", url: "https://github.com" }, { nom: "Vercel", url: "https://vercel.com" }, { nom: "Claude", url: "https://claude.ai" }],
};
const objet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const refuser = (m) => { throw new ErreurRequete(m); };

function dossier(v) {
  if (typeof v !== "string" || !path.isAbsolute(v) || !fs.statSync(v, { throwIfNoEntry: false })?.isDirectory()) {
    refuser(typeof v === "string" && v ? `Berlioz can't find the folder ${v}. Choose one that exists, with its full path.` : "Choose a folder first.");
  }
}

const CONTROLES = {
  dossier_projets: (v) => { if (v !== null) dossier(v); },
  principal: (v) => {
    if (v === null) return;
    if (!objet(v)) refuser(PERDU);
    lireNomAffiche(v.nom);
    if (v.dossier != null) dossier(v.dossier);
  },
  // Les projets ajoutes a la main. Un dossier disparu depuis n'empeche pas de lire le reste.
  projets: (v) => {
    if (!Array.isArray(v) || !v.every((d) => typeof d === "string" && path.isAbsolute(d))) refuser("Berlioz can't read your list of projects. In berlioz.json, each one must be the full path of a folder.");
  },
  plein_ecran: (v) => { if (typeof v !== "boolean") refuser("In berlioz.json, plein_ecran must be true or false."); },
  reprise_limite: (v) => { if (typeof v !== "boolean") refuser("In berlioz.json, reprise_limite must be true or false."); },
  serveurs_refuses: (v) => { if (!Array.isArray(v) || !v.every((n) => typeof n === "string" && n.trim())) refuser('In berlioz.json, serveurs_refuses must be a list of server names, like ["my-server"].'); },
  // Sans sa place de marche, le nom est ignore sans un mot par Claude Code (mesure du 02/01/2027, 2.1.358).
  greffons_refuses: (v) => { if (!Array.isArray(v) || !v.every((n) => typeof n === "string" && /^[^@\s]+@[^@\s]+$/.test(n))) refuser('In berlioz.json, greffons_refuses must be a list of plugin names with their marketplace, like ["my-plugin@my-marketplace"].'); },
  liens: (v) => {
    if (!Array.isArray(v)) refuser("Berlioz can't read your list of links. Check them in the settings.");
    for (const l of v) {
      if (!objet(l) || typeof l.nom !== "string" || !l.nom.trim()) refuser("Give each link a name.");
      let url = null;
      try { url = new URL(l.url); } catch { /* refuse juste apres */ }
      if (!["http:", "https:"].includes(url?.protocol)) refuser(`The address of the link ${l.nom} must start with https:// or http://.`);
    }
  },
};

// Le fichier s'edite aussi a la main : ce qui est lu est controle comme ce qui arrive.
export function lireReglages(lieux) {
  const r = lireJson(lieux.reglages, {});
  for (const [cle, controler] of Object.entries(CONTROLES)) if (cle in r) controler(r[cle]);
  return { ...DEFAUTS, ...r };
}

// Ce qui est refuse pour tous les agents : `serveurs_refuses` ou `greffons_refuses`. Seule cette cle est controlee : un
// dossier de projets disparu n'y change rien.
export function lireRefus(lieux, cle) {
  const { [cle]: noms = [] } = lireJson(lieux.reglages, {});
  CONTROLES[cle](noms);
  return noms;
}

// `principal` : rend la fiche de l'agent principal s'il existe deja.
export function gestesReglages(lieux, emettre, principal = () => null, change = () => {}) {
  const lire = () => ({ ...DEFAUTS, ...lireJson(lieux.reglages, {}) });
  return {
    "reglages.lire": lire,
    "reglages.ecrire": (p) => {
      for (const [cle, v] of Object.entries(p)) if (Object.hasOwn(CONTROLES, cle)) CONTROLES[cle](v);
      const deja = principal();
      if (deja && "principal" in p) {
        // Sans nom, rien n'est demande : un agent principal d'avant peut en porter un autre que celui d'aujourd'hui.
        const nom = lireNomAffiche(p.principal?.nom);
        if (nom && !memeNom(nom, deja.nom_affiche) && identifiant(nom) !== deja.nom) refuser(`The main agent already exists and is called ${deja.nom_affiche}. Its name can't change here.`);
        // Sans dossier : celui que Berlioz lui a donne, ou la racine de son dossier avant le 29/12/2026.
        const donnes = [path.join(lieux.persistants, deja.nom), lieux.dossier];
        const voulus = p.principal?.dossier ? [p.principal.dossier] : donnes;
        if (!voulus.some((d) => path.resolve(d) === path.resolve(deja.dossier))) {
          refuser(`The main agent already exists and works in ${deja.dossier}. Its folder can't change.`);
        }
      }
      ecrireJson(lieux.reglages, { ...lireJson(lieux.reglages, {}), ...p });
      const reglages = lire();
      emettre("reglages.change", { reglages });
      change(p);
      return reglages;
    },
  };
}
