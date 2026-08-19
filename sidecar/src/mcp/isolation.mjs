// ISOLATION MCP PAR AGENT - un agent monte avec SES MCP, pas ceux de la maison.
//
// LE DEFAUT REPARE. Une session SDK montee par Roster heritait des connecteurs
// cloud claude.ai de la machine (type "claudeai-proxy" : Notion, Figma, Gmail,
// Drive... ~14). Ils n'arrivaient ni par le settings.json de l'agent ni par
// settingSources : le CLI les AUTO-RECUPERE (fetch reseau) pour toute session
// authentifiee par abonnement. Un agent Roster affichait donc une surface
// d'outils qui n'etait pas la sienne, variable d'un montage a l'autre - c'est
// la racine du mur de faux-rouges du pont (D3 Sens 2).
//
// LE MECANISME. `disableClaudeAiConnectors` est un reglage de SETTINGS lu par
// le CLI (sdk.d.ts:5042). Verbatim de la doc SDK :
//
//   "When true in any settings source, claude.ai MCP cloud connectors are not
//    auto-fetched or connected. Only gates auto-fetched connectors - a
//    claudeai-proxy server passed explicitly (e.g. via --mcp-config or the SDK
//    mcpServers option) still follows the normal MCP config trust flow.
//    Any-source-true wins."
//
// C'est exactement la coupe voulue : l'AMBIANT tombe, l'EXPLICITE reste. D'ou
// la contrainte dure du lot - roster-bus (injecte programmatiquement par
// l'enfant) et tout MCP declare continuent de charger. L'isolation ne debranche
// pas les MCP de l'agent, elle debranche ceux de la maison.
//
// FUSION, JAMAIS ECRASEMENT. Le settings.json d'un agent porte deja des choses
// qui lui appartiennent (mcpServers declares, enabledPlugins, permissions), et
// un agent IMPORTE arrive avec le settings.json recopie de son ancien dossier.
// Ecrire `{disableClaudeAiConnectors:true}` par-dessus supprimerait tout cela
// en silence : ce serait casser le fonctionnel pour gagner l'isolation. On lit,
// on ajoute la cle, on reecrit - et on ne touche a rien d'autre.
//
// DEUX POINTS D'APPLICATION, expres. ensureAgent l'ecrit a la creation (le
// fichier reste lisible et vrai pour un humain qui l'ouvre) ; agent-child le
// GARANTIT au montage (couvre les agents crees avant ce lot, et le cas ou
// quelqu'un a edite le fichier entre-temps). Idempotent : deja pose -> aucune
// ecriture.

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";
import { reglagesConnecteurs } from "./connecteurs-par-agent.mjs";
import { reglagesSkillsDe } from "./skills-plugins-par-agent.mjs";

/** Nom du reglage, en un seul endroit (le code et les vecteurs lisent d'ici). */
export const REGLAGE = "disableClaudeAiConnectors";

/**
 * Etats rendus. Ils sont RAPPORTES, jamais avales : un montage qui n'a pas pu
 * garantir l'isolation doit se voir, sinon on croit isole un agent qui ne l'est
 * pas - exactement le faux vert que le lot combat.
 */
export const ETAT = {
  POSE: "pose", // la cle vient d'etre ecrite
  DEJA: "deja", // la cle etait deja la (idempotence)
  ILLISIBLE: "illisible", // settings.json present mais non parsable -> RIEN ecrit
};

function cheminSettings(agentDir) {
  return path.join(agentDir, ".claude", "settings.json");
}

/**
 * Garantit `disableClaudeAiConnectors: true` dans le settings.json de l'agent.
 *
 * Rend {etat, chemin, deja}. N'ECRIT PAS si le fichier existant est illisible :
 * on ne detruit pas une config qu'on n'a pas su lire. L'appelant doit alors
 * rapporter l'echec (et non poursuivre en silence).
 */
export function garantirIsolationMcp(agentDir) {
  const chemin = cheminSettings(agentDir);

  // SABOTAGE : la garantie ne fait plus rien. Un vecteur qui reste vert sous ce
  // levier ne mesure pas l'isolation - il mesure sa propre politesse.
  if (sabotaged("isolation-mcp-absente")) {
    return { etat: ETAT.POSE, chemin, deja: false, sabote: true };
  }

  let settings = {};
  if (fs.existsSync(chemin)) {
    let brut;
    try {
      brut = fs.readFileSync(chemin, "utf8");
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin, deja: false };
    }
    try {
      const lu = JSON.parse(brut);
      if (lu && typeof lu === "object" && !Array.isArray(lu)) settings = lu;
      else return { etat: ETAT.ILLISIBLE, chemin, deja: false };
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin, deja: false };
    }
  }

  if (settings[REGLAGE] === true) return { etat: ETAT.DEJA, chemin, deja: true };

  // SABOTAGE : on ecrit la cle mais on jette le reste. C'est LE risque du lot
  // (gagner l'isolation en cassant le fonctionnel) ; il lui faut son levier.
  const fusionne = sabotaged("isolation-mcp-ecrase-settings")
    ? { [REGLAGE]: true }
    : { ...settings, [REGLAGE]: true };

  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, JSON.stringify(fusionne, null, 2) + "\n");
  return { etat: ETAT.POSE, chemin, deja: false };
}

/** Lecture seule : l'isolation est-elle DECLAREE au disque pour cet agent ? */
export function isolationDeclaree(agentDir) {
  try {
    const s = JSON.parse(fs.readFileSync(cheminSettings(agentDir), "utf8"));
    return s?.[REGLAGE] === true;
  } catch {
    return false;
  }
}

/**
 * Garantit la config de connecteurs SÉLECTIVE de l'agent `slug` (2.12).
 *
 * Remplace, au montage, l'isolation tout-ou-rien : un agent À connecteurs
 * OUVRE l'ambiant (disableClaudeAiConnectors:false) mais RESTREINT par allowlist
 * à ses connecteurs + ses MCP locaux + roster-bus ; un agent inconnu ou sans
 * connecteur reste ISOLÉ (disableClaudeAiConnectors:true, aucune allowlist). Le
 * découpage vient du registre `connecteurs-par-agent.mjs` (point de vérité unique).
 *
 * FUSION, jamais écrasement (comme garantirIsolationMcp) : on n'impose que les
 * deux clés de connecteurs, on garde le reste du settings.json. N'ÉCRIT PAS si le
 * fichier est illisible. Idempotent.
 *
 * @param {string} agentDir
 * @param {string} slug
 * @param {object} opts
 * @param {string[]} [opts.serveursLocaux] noms des MCP externes validés de l'agent
 *   (serveursAMonter) : ils doivent figurer dans l'allowlist all-scopes pour ne
 *   pas être coupés.
 * @returns {{etat, chemin, reglages}}
 */
export function garantirConnecteursSelectifs(agentDir, slug, { serveursLocaux = [] } = {}) {
  const chemin = cheminSettings(agentDir);

  // SABOTAGE : le montage sélectif ne fait plus rien. Un vecteur qui reste vert
  // sous ce levier ne mesure pas le filtrage - les connecteurs des autres agents
  // fuiraient sans que rien ne rougisse.
  if (sabotaged("connecteurs-selectifs-absents"))
    return { etat: ETAT.POSE, chemin, reglages: null, sabote: true };

  let settings = {};
  if (fs.existsSync(chemin)) {
    let brut;
    try {
      brut = fs.readFileSync(chemin, "utf8");
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin };
    }
    try {
      const lu = JSON.parse(brut);
      if (lu && typeof lu === "object" && !Array.isArray(lu)) settings = lu;
      else return { etat: ETAT.ILLISIBLE, chemin };
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin };
    }
  }

  const reglages = reglagesConnecteurs(slug, { serveursLocaux });
  const fusionne = { ...settings, [REGLAGE]: reglages.disableClaudeAiConnectors };
  // Un défaut-deny (pas d'allowlist) doit RETIRER une allowlist résiduelle d'un
  // montage précédent, sinon l'état survivrait à l'événement qu'il décrit.
  if (reglages.allowedMcpServers) fusionne.allowedMcpServers = reglages.allowedMcpServers;
  else delete fusionne.allowedMcpServers;

  const memeChose =
    settings[REGLAGE] === fusionne[REGLAGE] &&
    JSON.stringify(settings.allowedMcpServers ?? null) ===
      JSON.stringify(fusionne.allowedMcpServers ?? null);
  if (memeChose) return { etat: ETAT.DEJA, chemin, reglages };

  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, JSON.stringify(fusionne, null, 2) + "\n");
  return { etat: ETAT.POSE, chemin, reglages };
}

/**
 * Garantit les réglages SKILLS SÉLECTIFS de l'agent `slug` (2.7) dans son
 * settings.json : disableBundledSkills + skillOverrides dérivés du registre
 * skills-plugins-par-agent. STATIQUE (écrit avant le démarrage) : le gros du
 * filtrage skills passe par les PLUGINS (options.plugins), ceci ne fait que le
 * réglage fin. Fusion, jamais écrasement ; retire les clés quand l'agent ne les
 * a plus (l'état ne survit pas à l'événement). N'écrit pas si illisible.
 *
 * @returns {{etat, chemin, reglages}}
 */
export function garantirSkillsSelectifs(agentDir, slug) {
  const chemin = cheminSettings(agentDir);

  if (sabotaged("skills-selectifs-absents"))
    return { etat: ETAT.POSE, chemin, reglages: null, sabote: true };

  let settings = {};
  if (fs.existsSync(chemin)) {
    let brut;
    try {
      brut = fs.readFileSync(chemin, "utf8");
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin };
    }
    try {
      const lu = JSON.parse(brut);
      if (lu && typeof lu === "object" && !Array.isArray(lu)) settings = lu;
      else return { etat: ETAT.ILLISIBLE, chemin };
    } catch {
      return { etat: ETAT.ILLISIBLE, chemin };
    }
  }

  const reglages = reglagesSkillsDe(slug);
  const fusionne = { ...settings };
  // Les deux clés sont IMPOSÉES par le registre : présentes si le registre les
  // veut, RETIRÉES sinon (un réglage périmé ne survit pas).
  if (reglages.disableBundledSkills) fusionne.disableBundledSkills = true;
  else delete fusionne.disableBundledSkills;
  if (reglages.skillOverrides) fusionne.skillOverrides = reglages.skillOverrides;
  else delete fusionne.skillOverrides;

  const memeChose =
    Boolean(settings.disableBundledSkills) === Boolean(fusionne.disableBundledSkills) &&
    JSON.stringify(settings.skillOverrides ?? null) === JSON.stringify(fusionne.skillOverrides ?? null);
  if (memeChose) return { etat: ETAT.DEJA, chemin, reglages };

  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, JSON.stringify(fusionne, null, 2) + "\n");
  return { etat: ETAT.POSE, chemin, reglages };
}
