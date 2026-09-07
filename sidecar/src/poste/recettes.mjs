// POSTE DE TRAVAIL - RECETTES APPRISES (Lot 5, 07/09/2026).
//
// Une recette = une tache reussie consignee PAR GESTE EXPLICITE de l'agent, pour
// que la DEUXIEME fois il REJOUE au lieu de re-raisonner. Decisions Matteo (14h40) :
// naissance par geste explicite (pas de proposition auto), recettes STRICTEMENT PAR
// AGENT (pas de pot commun), pas d'ecran (API + carte seulement), seuils 30 max/agent,
// 10 dans la carte, froide apres 30j sans rejeu, douteuse apres 2 echecs.
//
// STOCKAGE : WORKSPACE/poste-recettes/<slug>.json (niveau WORKSPACE, comme le journal ;
// PAS dans agentDir). ECRIT par le SUPERVISEUR seulement (aucun outil poste_* n'ecrit
// ce fichier, aucun verbe agent n'y touche - G10). Sous "tous pouvoirs" (Write/Bash) un
// agent PEUT l'ecrire par ses outils generaux : decision Matteo, mesuree en PR (b). La
// propriete falsifiable est G10' (PR b) : un fichier ALTERE est rendu indisponible avec
// raison, jamais charge en silence ni plante - d'ou le lireRecettes DEFENSIF ci-dessous.
//
// ARGS EN GABARITS, jamais les valeurs du jour : le journal ne stocke que le verbe et
// une cible-resume, donc les etapes sont derivees du VERBE (gabarit fixe par verbe),
// pas des valeurs de l'execution. Le "<hwnd>" d'une recette = "le hwnd que tu obtiens
// de poste_fenetres", pas le hwnd d'hier.

import fs from "node:fs";
import path from "node:path";
import { lireJournalPoste } from "./journal.mjs";
import { sabotaged } from "../sabotage.mjs";

export const PLAFOND_RECETTES = 30; // max par agent (decision Matteo)
export const CARTE_MAX = 10;        // recettes surfacees dans la carte
export const CAP_GESTES = 12;       // plafond de gestes d'une recette

// verbe (journal) -> {outil (nom de l'outil que l'agent appelle), args GABARITS}.
// Derive des schemas des outils poste_* (lot 1a/2/2b/3). Les valeurs sont des
// gabarits "<champ>", jamais les valeurs du jour.
export const GABARIT_PAR_VERBE = {
  web_lire:      { outil: "poste_web_lire",      args: { url: "<url>" } },
  fenetres:      { outil: "poste_fenetres",      args: {} },
  arbre:         { outil: "poste_arbre",         args: { hwnd: "<hwnd>" } },
  fenetre_texte: { outil: "poste_fenetre_texte", args: { hwnd: "<hwnd>" } },
  saisir:        { outil: "poste_saisir",        args: { hwnd: "<hwnd>", texte: "<texte>" } },
  invoquer:      { outil: "poste_invoquer",      args: { hwnd: "<hwnd>", nom: "<nom>" } },
  lancer:        { outil: "poste_lancer",        args: { commande: "<commande>" } },
  shell:         { outil: "poste_shell",         args: { commande: "<commande>" } },
  capture:       { outil: "poste_capture",       args: {} },
  nav_ouvrir:    { outil: "poste_nav_ouvrir",    args: { url: "<url>" } },
  nav_lire:      { outil: "poste_nav_lire",      args: {} },
  nav_capture:   { outil: "poste_nav_capture",   args: {} },
  nav_cliquer:   { outil: "poste_nav_cliquer",   args: { ref: "<ref>" } },
  nav_saisir:    { outil: "poste_nav_saisir",    args: { ref: "<ref>", texte: "<texte>" } },
  nav_touche:    { outil: "poste_nav_touche",    args: { touche: "<touche>" } },
  nav_onglets:   { outil: "poste_nav_onglets",   args: { action: "<action>" } },
};

/** Gabarise UN verbe en une etape {outil, args}. null si verbe inconnu. */
export function gabariserVerbe(verbe) {
  const g = GABARIT_PAR_VERBE[verbe];
  return g ? { outil: g.outil, args: { ...g.args } } : null;
}

export function cheminRecettes(workspaceDir, slug) {
  return path.join(workspaceDir, "poste-recettes", `${slug}.json`);
}

/**
 * Lit les recettes d'un agent. G10' (PR b) : un fichier ALTERE est rendu
 * INDISPONIBLE avec raison, jamais charge en silence ni plante. Concretement :
 *   - fichier absent -> [] ; JSON casse / non-tableau -> [] AVEC raison (jamais une
 *     exception : le montage lit ceci, un plantage casserait la session) ;
 *   - une entree trop cassee pour etre referencee (pas d'id/tache/etapes) est ECARTEE
 *     (comptee, jamais en silence) ;
 *   - une entree valide de structure mais de SCHEMA faux ou citant un OUTIL INCONNU
 *     (validerRecette) est chargee avec etat "indisponible" + raison - jamais comme
 *     "active" en silence.
 * Le levier `recette-fichier-altere-charge` COURT-CIRCUITE la validation (charge tout
 * tel quel) -> une entree alteree passe pour active -> le vecteur ROUGIT.
 * @param {object} [opt]
 * @param {string[]} [opt.outilsConnus] pour valider que les outils cites sont montes.
 */
export function lireRecettes(workspaceDir, slug, { outilsConnus } = {}) {
  const p = cheminRecettes(workspaceDir, slug);
  if (!fs.existsSync(p)) return { recettes: [], invalide: false };
  let brut;
  try { brut = fs.readFileSync(p, "utf8"); }
  catch (e) { return { recettes: [], invalide: true, raison: `lecture impossible : ${String(e?.message ?? e)}` }; }
  let data;
  try { data = JSON.parse(brut); }
  catch { return { recettes: [], invalide: true, raison: "JSON casse" }; }
  if (!Array.isArray(data)) return { recettes: [], invalide: true, raison: "schema faux (tableau attendu)" };
  const chargeBrut = sabotaged("recette-fichier-altere-charge");
  const recettes = [];
  let ecartees = 0;
  for (const r of data) {
    if (!r || typeof r.id !== "string" || typeof r.tache !== "string" || !Array.isArray(r.etapes)) { ecartees++; continue; }
    if (chargeBrut) { recettes.push(r); continue; } // levier : chargement AVEUGLE (G10' tombe)
    const v = validerRecette(r, outilsConnus);
    if (v.ok) recettes.push(r);
    else recettes.push({ ...r, etat: "indisponible", indispo_raison: v.raison }); // jamais "active" en silence
  }
  return { recettes, invalide: ecartees > 0, raison: ecartees ? `${ecartees} entree(s) illisible(s) ecartee(s)` : undefined };
}

/** Ecrit les recettes d'un agent. SUPERVISEUR seulement. mkdir -p le dossier. */
export function ecrireRecettes(workspaceDir, slug, recettes) {
  const p = cheminRecettes(workspaceDir, slug);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(recettes, null, 2) + "\n", "utf8");
}

/** slug kebab derive d'un texte de tache. */
export function kebab(texte) {
  return String(texte ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // retire les accents (diacritiques combinants)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "recette";
}

/** id unique parmi `existants` (ids). Collision -> -2, -3... */
export function idUnique(base, existants) {
  const set = new Set(existants);
  if (!set.has(base)) return base;
  for (let n = 2; ; n++) { const c = `${base}-${n}`; if (!set.has(c)) return c; }
}

/**
 * Sequence CONTIGUE des derniers gestes OK du slug, depuis la fin du journal, en
 * remontant jusqu'au premier echec ou au debut (plafond CAP_GESTES). Rend les
 * entrees resultat (pas les lignes `avant`) dans l'ordre chronologique.
 *
 * G8 : une recette ne nait que d'une sequence ENTIEREMENT ok. Ici la contiguite
 * s'arrete au premier echec => la sequence est ok par construction, et VIDE si le
 * dernier geste est un echec (le caller refuse alors). Le levier
 * `recette-nait-dun-echec` NE s'arrete PAS a l'echec (inclut les echecs) -> une
 * recette peut naitre d'une sequence qui contient un echec -> le vecteur qui exige
 * "refus quand la sequence recente n'est pas entierement ok" ROUGIT.
 */
export function sequenceContigue(journalEntries, slug, nbGestes) {
  const cap = Math.min(Number.isFinite(nbGestes) && nbGestes > 0 ? nbGestes : CAP_GESTES, CAP_GESTES);
  const resultats = (journalEntries || []).filter((e) => e && e.slug === slug && !e.avant && (e.ok === true || e.ok === false));
  const inclureEchec = sabotaged("recette-nait-dun-echec");
  const pris = [];
  for (let i = resultats.length - 1; i >= 0 && pris.length < cap; i--) {
    const e = resultats[i];
    if (e.ok !== true && !inclureEchec) break; // contiguite : on s'arrete au 1er echec
    pris.push(e);
  }
  return pris.reverse();
}

/**
 * Construit une recette depuis le journal. PUR (aucune I/O) : le superviseur passe
 * les entrees du journal et les recettes existantes, ecrit le resultat lui-meme.
 * Refus EXPLICITE (jamais une recette vide/degeneree, regle 9) si :
 *   - la sequence contigue ok est vide (dernier geste en echec, ou aucun geste) ;
 *   - un verbe de la sequence n'a pas de gabarit (outil inconnu) ;
 *   - le plafond PLAFOND_RECETTES est atteint.
 * @returns {{ok:true, recette:object} | {ok:false, raison:string}}
 */
export function consignerRecette({ slug, tache, declencheurs = [], nbGestes, journalEntries = [], recettesExistantes = [], maintenant = new Date() }) {
  if (typeof tache !== "string" || !tache.trim()) return { ok: false, raison: "tache manquante" };
  if (recettesExistantes.length >= PLAFOND_RECETTES) {
    return { ok: false, raison: `plafond de ${PLAFOND_RECETTES} recettes atteint pour cet agent (retire-en une avant, rien n'est supprime automatiquement)` };
  }
  const seq = sequenceContigue(journalEntries, slug, nbGestes);
  if (seq.length === 0) {
    return { ok: false, raison: "aucun geste ok recent a consigner (le dernier geste du poste est un echec, ou le journal est vide) - pas de recette vide" };
  }
  const etapes = [];
  for (const e of seq) {
    const g = gabariserVerbe(e.verbe);
    if (!g) return { ok: false, raison: `geste non gabarisable (verbe inconnu : ${e.verbe}) - recette refusee` };
    etapes.push(g);
  }
  const id = idUnique(kebab(tache), recettesExistantes.map((r) => r.id));
  const recette = {
    id,
    tache: tache.trim(),
    declencheurs: Array.isArray(declencheurs) ? declencheurs.map(String) : [],
    etapes,
    nee_le: maintenant.toISOString(),
    source_journal: seq.map((e) => e.ts).filter(Boolean),
    rejouee: 0,
    dernier_rejeu: null,
    echecs: 0,
    etat: "active",
  };
  return { ok: true, recette };
}

/**
 * Filtre PUR des recettes a SURFACER dans la carte (G9). Ne surface QUE :
 *   - etat "active" (jamais froide, douteuse, indisponible) ;
 *   - dont TOUS les outils des etapes sont montes (meme regle que G4 : un outil non
 *     monte -> recette indisponible, pas citee) ;
 * triees par `rejouee` decroissant, plafonnees a CARTE_MAX.
 *
 * Le levier `recette-froide-surfacee` LEVE le filtre d'etat (inclut froide/douteuse)
 * -> le vecteur qui exige "seules les actives sont surfacees" ROUGIT.
 */
export function recettesPourCarte(recettes, outilsMontes = []) {
  const montes = new Set(outilsMontes);
  const filtreEtat = sabotaged("recette-froide-surfacee") ? () => true : (r) => r.etat === "active";
  return (recettes || [])
    .filter((r) => r && Array.isArray(r.etapes))
    .filter(filtreEtat)
    .filter((r) => r.etapes.every((e) => montes.has(e.outil)))
    .sort((a, b) => (b.rejouee ?? 0) - (a.rejouee ?? 0))
    .slice(0, CARTE_MAX);
}

/**
 * Rend la section "RECETTES DE CET AGENT" pour la carte (texte), ou "" si aucune.
 *
 * Chaque ligne porte l'ID de la recette (entre crochets) : sans lui, l'agent ne peut
 * pas appeler `poste_recette_rejouee {id, ok}` apres avoir rejoue (recette de Matteo
 * 07/09 : rejeu reussi mais `rejouee` reste a 0, l'agent avait rejoue SANS signaler ->
 * compteurs faux et refroidissement d'une recette pourtant utilisee). La CONSIGNE en
 * tete demande explicitement ce geste - decision Matteo : PAS de detection automatique
 * du rejeu, c'est l'agent qui le declare.
 *
 * Le levier `recette-section-sans-id` retire l'id des lignes -> le vecteur qui exige
 * "la section montre l'id" ROUGIT (sans id, pas de rejeu comptable).
 */
export function formaterSectionRecettes(recettesFiltrees) {
  if (!recettesFiltrees || recettesFiltrees.length === 0) return "";
  const avecId = !sabotaged("recette-section-sans-id");
  const lignes = recettesFiltrees.map((r) => {
    const id = avecId ? `[${r.id}] ` : "";
    const decl = (r.declencheurs || []).length ? ` (quand : ${r.declencheurs.join(", ")})` : "";
    const suite = (r.etapes || []).map((e) => e.outil).join(" -> ");
    return `- ${id}${r.tache}${decl} : ${suite}`;
  });
  return [
    "",
    "RECETTES DE CET AGENT (rejoue au lieu de re-raisonner ; les <...> sont a remplir) :",
    "Apres avoir rejoue une recette, appelle poste_recette_rejouee {id, ok} pour que je m'en souvienne ; sinon elle refroidira.",
    ...lignes,
  ].join("\n");
}

/** Resume d'une recette pour poste_capacites (id, tache, etat, rejouee). */
export function resumeRecette(r) {
  return { id: r.id, tache: r.tache, etat: r.etat, rejouee: r.rejouee ?? 0 };
}

// ---- Cycle de vie (PR b) : rejeu, compteurs, refroidissement. Seuils Matteo. ----
export const REFROID_JOURS = 30; // active sans rejeu depuis 30j -> froide
export const MAX_ECHECS = 2;     // 2 echecs -> douteuse
export const ETATS = new Set(["active", "froide", "douteuse", "indisponible"]);

/**
 * G10' : valide une recette (schema + outils connus). Rend {ok} ou {ok:false, raison}.
 * PUR. Une recette qui echoue la validation est rendue INDISPONIBLE par lireRecettes,
 * jamais chargee comme active en silence.
 */
export function validerRecette(r, outilsConnus) {
  if (!r || typeof r.id !== "string" || typeof r.tache !== "string") return { ok: false, raison: "schema : id/tache manquant" };
  if (!Array.isArray(r.etapes) || r.etapes.length === 0) return { ok: false, raison: "schema : etapes vide" };
  for (const e of r.etapes) {
    if (!e || typeof e.outil !== "string") return { ok: false, raison: "schema : etape sans outil" };
    if (Array.isArray(outilsConnus) && outilsConnus.length && !outilsConnus.includes(e.outil)) {
      return { ok: false, raison: `outil inconnu : ${e.outil}` };
    }
  }
  if (r.etat != null && !ETATS.has(r.etat)) return { ok: false, raison: `etat inconnu : ${r.etat}` };
  return { ok: true };
}

/**
 * Rejeu d'une recette : met a jour ses compteurs. PUR (le superviseur ecrit le
 * resultat). ok=true -> rejouee++, dernier_rejeu, echecs remis a 0, et une froide
 * REVIENT active (elle ressert). ok=false -> echecs++, et a MAX_ECHECS une active
 * passe DOUTEUSE (sort de la carte). Rend {ok, recette, recettes} ou {ok:false, raison}.
 */
export function rejouerRecette(recettes, id, ok, maintenant = new Date()) {
  const i = (recettes || []).findIndex((r) => r && r.id === id);
  if (i < 0) return { ok: false, raison: `recette inconnue : ${id}` };
  const r = { ...recettes[i] };
  r.rejouee = (r.rejouee ?? 0) + 1;
  r.dernier_rejeu = maintenant.toISOString();
  if (ok) {
    r.echecs = 0;
    if (r.etat === "froide") r.etat = "active"; // reutilisee -> revient
  } else {
    r.echecs = (r.echecs ?? 0) + 1;
    if (r.echecs >= MAX_ECHECS && r.etat === "active") r.etat = "douteuse";
  }
  const out = recettes.slice();
  out[i] = r;
  return { ok: true, recette: r, recettes: out };
}

/**
 * Refroidissement AU MONTAGE : une recette ACTIVE sans rejeu depuis REFROID_JOURS
 * (repere sur dernier_rejeu, ou nee_le si jamais rejouee) passe FROIDE. PUR. Rien
 * n'est supprime (gardee, hors carte). Rend {recettes, change}.
 */
export function refroidirRecettes(recettes, maintenant = new Date(), { seuilJours = REFROID_JOURS } = {}) {
  const limite = maintenant.getTime() - seuilJours * 24 * 3600 * 1000;
  let change = false;
  const out = (recettes || []).map((r) => {
    if (!r || r.etat !== "active") return r;
    const ref = r.dernier_rejeu || r.nee_le;
    const t = ref ? Date.parse(ref) : NaN;
    if (Number.isFinite(t) && t < limite) { change = true; return { ...r, etat: "froide" }; }
    return r;
  });
  return { recettes: out, change };
}
