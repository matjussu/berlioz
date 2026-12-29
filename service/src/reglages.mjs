// `berlioz.json` : les reglages de l'utilisateur. `reglages.ecrire` ne change que les cles recues.
import fs from "node:fs";
import path from "node:path";
import { ecrireJson, lireJson } from "./fichiers.mjs";
import { ErreurRequete } from "./protocole.mjs";

const DEFAUTS = {
  dossier_projets: null, principal: null, projets: [],
  liens: [{ nom: "GitHub", url: "https://github.com" }, { nom: "Vercel", url: "https://vercel.com" }, { nom: "Claude", url: "https://claude.ai" }],
};
const objet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const refuser = (m) => { throw new ErreurRequete(m); };

function dossier(v, cle) {
  if (typeof v !== "string" || !path.isAbsolute(v) || !fs.statSync(v, { throwIfNoEntry: false })?.isDirectory()) {
    refuser(`${cle} : chemin complet d'un dossier existant attendu`);
  }
}

const CONTROLES = {
  dossier_projets: (v) => { if (v !== null) dossier(v, "dossier_projets"); },
  principal: (v) => {
    if (v === null) return;
    if (!objet(v)) refuser("principal : { nom, dossier } attendu");
    // Le nom est aussi un nom de dossier, et le point separe un equipier de son agent.
    if (v.nom != null && !/^[a-z0-9][a-z0-9_-]*$/.test(v.nom)) refuser("principal.nom : minuscules, chiffres et tirets attendus");
    if (v.dossier != null) dossier(v.dossier, "principal.dossier");
  },
  // Les projets ajoutes a la main. Un dossier disparu depuis n'empeche pas de lire le reste.
  projets: (v) => {
    if (!Array.isArray(v) || !v.every((d) => typeof d === "string" && path.isAbsolute(d))) refuser("projets : liste de chemins complets attendue");
  },
  liens: (v) => {
    if (!Array.isArray(v)) refuser("liens : liste attendue");
    for (const l of v) {
      if (!objet(l) || typeof l.nom !== "string" || !l.nom.trim()) refuser("liens : chaque lien a un nom");
      let url = null;
      try { url = new URL(l.url); } catch { /* refuse juste apres */ }
      if (!["http:", "https:"].includes(url?.protocol)) refuser(`liens : adresse web attendue pour ${l.nom}`);
    }
  },
};

// Le fichier s'edite aussi a la main : ce qui est lu est controle comme ce qui arrive.
export function lireReglages(lieux) {
  const r = lireJson(lieux.reglages, {});
  for (const [cle, controler] of Object.entries(CONTROLES)) if (cle in r) controler(r[cle]);
  return { ...DEFAUTS, ...r };
}

// `principal` : rend la fiche de l'agent principal s'il existe deja.
export function gestesReglages(lieux, emettre, principal = () => null) {
  const lire = () => ({ ...DEFAUTS, ...lireJson(lieux.reglages, {}) });
  return {
    "reglages.lire": lire,
    "reglages.ecrire": (p) => {
      for (const [cle, v] of Object.entries(p)) if (Object.hasOwn(CONTROLES, cle)) CONTROLES[cle](v);
      const deja = principal();
      if (deja && "principal" in p) {
        if ((p.principal?.nom || "principal") !== deja.nom) refuser(`principal.nom : l'agent principal existe déjà et s'appelle ${deja.nom} ; il ne change pas de nom`);
        if (path.resolve(p.principal?.dossier || lieux.dossier) !== path.resolve(deja.dossier)) {
          refuser(`principal.dossier : l'agent principal existe déjà et travaille dans ${deja.dossier} ; il ne change pas de dossier`);
        }
      }
      ecrireJson(lieux.reglages, { ...lireJson(lieux.reglages, {}), ...p });
      const reglages = lire();
      emettre("reglages.change", { reglages });
      return reglages;
    },
  };
}
