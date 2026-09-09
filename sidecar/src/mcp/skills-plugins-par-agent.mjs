// REGISTRE DES PLUGINS ET SKILLS PAR AGENT (2.7) - point de vérité unique.
//
// Exigence de Matteo (19/08) : chaque agent charge SEULEMENT ses plugins et ses
// skills. Le vrai sujet plugin n'est pas l'usage, c'est le CONTEXTE chargé au
// début des conversations - un plugin inutile ne doit pas charger son contexte.
//
// CE QUI EST MESURÉ (pas supposé) :
//   - Un agent Berlioz monte en settingSources:["project"] (buildSessionOptions).
//     Dans cette config, la session charge 0 PLUGIN ambiant et ~16 skills bundled.
//     La séparation-de-contexte est donc le DÉFAUT : un agent ne charge rien des
//     plugins de la maison.
//   - OPT-IN par agent : options.plugins:[{type:'local', path}] de query() charge
//     UNIQUEMENT les plugins listés, avec leur contexte ET leurs skills. Mesuré :
//     16 skills base -> 46 en opt-in vercel (ses 30 skills : vercel:nextjs...).
//   - GOTCHA version : le cache garde les versions CÔTE À CÔTE (0.0.6 ET 0.0.7).
//     Le path DOIT être le dossier VERSIONNÉ actif (.../vercel/0.45.1), jamais le
//     parent (qui charge le plugin sans ses skills). On RÉSOUT la version au
//     montage, on ne la hardcode pas - une mise à jour casserait un path figé.
//   - SKILLS : filtrables par agent via skillOverrides (settings.json, par skill
//     on/off). Mesuré : {animejs:"off"} retire animejs.
//
// PLUGINS via options.plugins (option de query), SKILLS via skillOverrides
// (settings.json) : deux points de montage distincts, cf agent-child.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Racine du cache des plugins Claude Code. */
const CACHE_PLUGINS = path.join(os.homedir(), ".claude", "plugins", "cache");

/**
 * CATALOGUE des plugins exposables : id -> { nom, note, provider }. Le PATH
 * n'est pas ici : il est résolu à la version active par cheminPlugin (le cache
 * versionne).
 *
 * `nom` porte le NOM SEUL et `note` ce qu'il apporte : ils étaient fondus en une
 * seule chaîne, ce qui donnait des titres de carte à rallonge une fois les
 * plugins groupés par provider (09/09/2026).
 *
 * `provider` vient du champ `author.name` du manifeste `.claude-plugin/plugin.json`
 * de la version active en cache, lu le 09/09/2026 - donc de la déclaration de
 * l'éditeur lui-même, pas du nom du plugin. Deux entrées s'en écartent
 * délibérément et disent pourquoi ; les sources sont dans providers.mjs.
 */
export const CATALOGUE_PLUGINS = Object.freeze({
  // author.name dit "Jesse Vincent" : aucune marque de service derrière, le
  // plugin est sa propre marque (arbitrage 09/09/2026).
  superpowers: { nom: "Superpowers", note: "TDD, debugging, brainstorming", provider: "superpowers" },
  vercel: { nom: "Vercel", note: "Next.js, déploiement, stockage", provider: "vercel" },
  "frontend-design": { nom: "Frontend Design", note: "shadcn, registry", provider: "anthropic" },
  // author.name dit "Upstash" : Context7 est son PRODUIT, et c'est le service
  // qui est retenu (arbitrage 09/09/2026, même forme qu'Obsidian/bitbonsai).
  context7: { nom: "Context7", note: "docs de libs à jour", provider: "context7" },
  "mattpocock-skills": { nom: "Matt Pocock", note: "TDD, code review", provider: "matt-pocock" },
  "claude-md-management": { nom: "CLAUDE.md management", note: "audit et entretien des CLAUDE.md", provider: "anthropic" },
});

/**
 * Résout le dossier VERSIONNÉ actif d'un plugin, ou null. On scanne
 * cache/<marketplace>/<id>/<version> et on prend la version la plus haute
 * (tri sémantique best-effort). Jamais de version figée en dur.
 */
export function cheminPlugin(id) {
  let marketplaces;
  try {
    marketplaces = fs.readdirSync(CACHE_PLUGINS, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const mp of marketplaces) {
    if (!mp.isDirectory()) continue;
    const plDir = path.join(CACHE_PLUGINS, mp.name, id);
    let versions;
    try {
      // Une "version" est un sous-dossier qui n'est pas un marqueur interne.
      // Les versions peuvent être numériques (0.45.1), un hash, ou "unknown"
      // (placeholder de certains plugins) : on ne restreint pas au numérique.
      versions = fs
        .readdirSync(plDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "in_use")
        .map((e) => e.name);
    } catch {
      continue;
    }
    if (!versions.length) continue;
    // La plus haute version (tri numérique best-effort) ; "unknown" reste stable.
    versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return path.join(plDir, versions[versions.length - 1]);
  }
  return null;
}

/**
 * CATÉGORIES (taxonomie STARTER, éditable à chaud) = des BUNDLES de plugins.
 * "skills par catégorie" se réalise par les plugins qu'une catégorie apporte :
 * chaque plugin charge SES skills (mesuré), donc donner la catégorie dev à un
 * agent lui donne les skills dev via ses plugins, sans charger le marketing.
 *
 * Ce choix ÉVITE un piège mesuré : skillOverrides doit être écrit AVANT le
 * démarrage de la session, or la liste réelle des skills n'est connue qu'à
 * l'init (après démarrage) - dériver skillOverrides d'une liste vivante serait
 * un oeuf-et-poule. On pilote donc les skills par les PLUGINS (contrôlables sans
 * session) + un toggle bundled + une liste OFF explicite, tout STATIQUE.
 *
 * L'UI expose ces catégories comme raccourcis ; la répartition fine reste une
 * config de Matteo (éditable à chaud), pas une vérité gravée.
 */
export const CATEGORIES = Object.freeze({
  meta: ["superpowers", "mattpocock-skills", "claude-md-management"],
  dev: ["vercel", "frontend-design", "context7"],
  marketing: [], // plugins marketing à brancher quand ils entrent au catalogue
});

/**
 * Attributions par défaut (code) : fallback. Source de vérité = JSON workspace.
 * Par agent : plugins explicites, skills bundled coupés ou non, skills OFF fins.
 */
export const ATTRIBUTIONS_DEFAUT = Object.freeze({
  jarvis: { plugins: ["superpowers", "context7"], disableBundled: false, skillsOff: [] },
  claudette: { plugins: ["vercel", "frontend-design", "context7", "superpowers", "mattpocock-skills"], disableBundled: false, skillsOff: [] },
  vera: { plugins: [], disableBundled: false, skillsOff: [] },
});

/** OÙ vit la donnée éditable (workspace, comme les connecteurs). Une ligne. */
export function cheminAttributionsSp() {
  const base = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
  return path.join(base, "skills-plugins-attributions.json");
}

/** Attributions effectives : JSON éditable si lisible, sinon défauts code. */
export function lireAttributionsSp() {
  let brut;
  try {
    brut = fs.readFileSync(cheminAttributionsSp(), "utf8");
  } catch {
    return structuredClone(ATTRIBUTIONS_DEFAUT);
  }
  try {
    const j = JSON.parse(brut);
    if (j && typeof j === "object" && !Array.isArray(j)) return j;
  } catch {
    /* illisible : défauts, on n'ouvre rien */
  }
  return structuredClone(ATTRIBUTIONS_DEFAUT);
}

/**
 * Écrit l'attribution d'un agent. Champs optionnels : plugins (liste d'ids),
 * disableBundled (bool), skillsOff (liste de noms). Rend l'attribution à jour.
 * Un plugin hors catalogue est REFUSÉ (faute de frappe = plugin fantôme).
 */
export function ecrireAttributionSp(slug, { plugins, disableBundled, skillsOff }) {
  if (plugins !== undefined)
    for (const id of plugins)
      if (!CATALOGUE_PLUGINS[id]) throw new Error(`plugin inconnu du catalogue : ${id}`);
  const attr = lireAttributionsSp();
  const courant = attr[slug] ?? { plugins: [], disableBundled: false, skillsOff: [] };
  if (plugins !== undefined) courant.plugins = plugins;
  if (disableBundled !== undefined) courant.disableBundled = disableBundled;
  if (skillsOff !== undefined) courant.skillsOff = skillsOff;
  attr[slug] = courant;
  const chemin = cheminAttributionsSp();
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, JSON.stringify(attr, null, 2) + "\n");
  return courant;
}

/** Ce qu'un agent charge : {plugins:[ids], disableBundled, skillsOff:[noms]}. */
export function pluginsSkillsDe(slug) {
  const a = lireAttributionsSp()[slug];
  if (!a) return { plugins: [], disableBundled: false, skillsOff: [] }; // inconnu : minimal
  return { plugins: a.plugins ?? [], disableBundled: a.disableBundled ?? false, skillsOff: a.skillsOff ?? [] };
}

/**
 * Les entrées options.plugins pour un agent : [{type:'local', path}] résolues à
 * la version active. Un id non résolvable est SIGNALÉ (rendu dans `manquants`),
 * jamais avalé - un plugin attribué mais absent du cache est un trou visible.
 */
export function optionsPluginsDe(slug) {
  const { plugins } = pluginsSkillsDe(slug);
  const entrees = [];
  const manquants = [];
  for (const id of plugins) {
    const p = cheminPlugin(id);
    if (p) entrees.push({ type: "local", path: p });
    else manquants.push(id);
  }
  return { plugins: entrees, manquants };
}

/**
 * Réglages skills à écrire dans le settings.json de l'agent (STATIQUE, écrit au
 * montage AVANT le démarrage - pas de dépendance à la liste vivante des skills,
 * qui n'est connue qu'à l'init) : disableBundledSkills + skillOverrides des
 * skills explicitement coupés. Le gros du filtrage skills se fait par les
 * PLUGINS (chacun apporte ses skills), contrôlés par options.plugins.
 */
export function reglagesSkillsDe(slug) {
  const { disableBundled, skillsOff } = pluginsSkillsDe(slug);
  const reglages = {};
  if (disableBundled) reglages.disableBundledSkills = true;
  if (skillsOff.length) {
    reglages.skillOverrides = Object.fromEntries(skillsOff.map((s) => [s, "off"]));
  }
  return reglages;
}
