// `berlioz.json` : les reglages de l'utilisateur, en anglais. Le service et la fenetre emploient les champs du protocole ; la
// traduction se fait ici et nulle part ailleurs. `reglages.ecrire` ne change que les cles recues.
import fs from "node:fs";
import path from "node:path";
import { ecrireJson, lireJson } from "./fichiers.mjs";
import { identifiant, lireNomAffiche, memeNom } from "./noms.mjs";
import { ErreurRequete, PERDU } from "./protocole.mjs";

// Cle du fichier -> champ du protocole, et de meme pour ce qu'elle contient.
const CLES = {
  projects_folder: ["dossier_projets"], projects: ["projets"], full_screen: ["plein_ecran"], auto_resume: ["reprise_limite"],
  disabled_mcp_servers: ["serveurs_refuses"], disabled_plugins: ["greffons_refuses"],
  main_agent: ["principal", { name: ["nom"], folder: ["dossier"] }],
  links: ["liens", { name: ["nom"], url: ["url"] }],
  connections: ["connexions", { calendar: ["agenda"], emails: ["emails"] }],
};

const DEFAUTS = {
  dossier_projets: null, principal: null, projets: [], plein_ecran: true, reprise_limite: true, serveurs_refuses: [], greffons_refuses: [],
  liens: [{ nom: "GitHub", url: "https://github.com" }, { nom: "Vercel", url: "https://vercel.com" }, { nom: "Claude", url: "https://claude.ai" }],
};
const objet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// `inconnues` recoit les cles que Berlioz ne connait pas : elles ne comptent pas, et cela se dit.
function lus(v, cles, inconnues, ici = "") {
  if (Array.isArray(v)) return v.map((x) => lus(x, cles, inconnues, ici));
  if (!cles || !objet(v)) return v;
  const r = {};
  for (const [k, x] of Object.entries(v)) {
    if (!Object.hasOwn(cles, k)) { inconnues.add(`${ici}${k}`); continue; }
    const [champ, dedans] = cles[k];
    r[champ] = lus(x, dedans, inconnues, `${ici}${k}.`);
  }
  return r;
}

function ecrits(v, cles) {
  if (Array.isArray(v)) return v.map((x) => ecrits(x, cles));
  if (!cles || !objet(v)) return v;
  return Object.fromEntries(Object.entries(cles).filter(([, [champ]]) => champ in v).map(([k, [champ, dedans]]) => [k, ecrits(v[champ], dedans)]));
}

function lireBrut(lieux) {
  const r = lireJson(lieux.reglages, {});
  if (!objet(r)) throw new Error(`${lieux.reglages} is damaged: it must be a JSON object, between { and }. Fix it, or put back a copy.`);
  return r;
}

// Ce que le fichier dit, sans controle ni valeur par defaut.
export const lireFichier = (lieux, inconnues = new Set()) => lus(lireBrut(lieux), CLES, inconnues);

// Une faute de frappe dans `disabled_plugins` relancerait un greffon refuse sans un mot.
export function clesInconnues(lieux) {
  const inconnues = new Set();
  lireFichier(lieux, inconnues);
  return [...inconnues];
}
export const direInconnue = (cle) => `Unknown key "${cle}" in berlioz.json, ignored`;

// Ce que l'utilisateur a ecrit d'autre dans son fichier y reste.
export const ecrireReglages = (lieux, change) => ecrireJson(lieux.reglages, { ...lireBrut(lieux), ...ecrits(change, CLES) });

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
  plein_ecran: (v) => { if (typeof v !== "boolean") refuser("In berlioz.json, full_screen must be true or false."); },
  reprise_limite: (v) => { if (typeof v !== "boolean") refuser("In berlioz.json, auto_resume must be true or false."); },
  serveurs_refuses: (v) => { if (!Array.isArray(v) || !v.every((n) => typeof n === "string" && n.trim())) refuser('In berlioz.json, disabled_mcp_servers must be a list of server names, like ["my-server"].'); },
  // Sans sa place de marche, le nom est ignore sans un mot par Claude Code (mesure du 02/01/2027, 2.1.358).
  greffons_refuses: (v) => { if (!Array.isArray(v) || !v.every((n) => typeof n === "string" && /^[^@\s]+@[^@\s]+$/.test(n))) refuser('In berlioz.json, disabled_plugins must be a list of plugin names with their marketplace, like ["my-plugin@my-marketplace"].'); },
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
  const r = lireFichier(lieux);
  for (const [cle, controler] of Object.entries(CONTROLES)) if (cle in r) controler(r[cle]);
  return { ...DEFAUTS, ...r };
}

// Ce qui est refuse pour tous les agents : `serveurs_refuses` ou `greffons_refuses`. Seule cette cle est controlee : un
// dossier de projets disparu n'y change rien.
export function lireRefus(lieux, cle) {
  const { [cle]: noms = [] } = lireFichier(lieux);
  CONTROLES[cle](noms);
  return noms;
}

// `principal` : rend la fiche de l'agent principal s'il existe deja.
export function gestesReglages(lieux, emettre, principal = () => null, change = () => {}) {
  const lire = () => ({ ...DEFAUTS, ...lireFichier(lieux) });
  return {
    "reglages.lire": lire,
    "reglages.ecrire": (p) => {
      for (const [cle, v] of Object.entries(p)) {
        if (!Object.hasOwn(CONTROLES, cle)) refuser(PERDU);
        CONTROLES[cle](v);
      }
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
      ecrireReglages(lieux, p);
      const reglages = lire();
      emettre("reglages.change", { reglages });
      change(p);
      return reglages;
    },
  };
}
