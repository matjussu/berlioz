// REGISTRE DES CONNECTEURS PAR AGENT - le POINT DE VÉRITÉ UNIQUE (2.12).
//
// Exigence dure de Matteo (19/08) : confidentialité + moindre privilège, chaque
// agent ne voit QUE ses connecteurs. Ajouter/retirer un connecteur à un agent =
// éditer CE fichier, à UN seul endroit, de façon déclarative. C'est aussi le
// modèle que l'UI Berlioz éditera.
//
// COMMENT ÇA MARCHE, mesuré (phase A/B, 19/08) : les connecteurs claude.ai sont
// auto-fetchés par le CLI via l'abonnement (Option A, tranchée). On les filtre
// PAR AGENT avec la clé de settings `allowedMcpServers` (liste blanche).
//
// DÉPENDANCE CRITIQUE, mesurée le 19/08 au soir (sdk.d.ts:5040 + 3 sondes SDK) :
// ce mécanisme ne fonctionne QUE si `strictMcpConfig` n'est PAS posé. strict
// coupe l'auto-fetch ambiant -> l'allowlist n'a rien à filtrer -> l'agent voit
// ZÉRO outil claude.ai (mesure : montage strict = init.mcp_servers vide de
// connecteurs ; un claudeai-proxy monté à la main sous strict rend status:
// failed, l'auth du compte n'étant pas reproductible). agent-child lève donc
// strict pour un agent qui a des connecteurs attribués, et le garde sinon.
// Sans cette note, le code d'ici avait l'air complet alors qu'un réglage
// ailleurs le rendait inerte - un commentaire vrai sur le papier, muet sur ce
// qui l'empêchait de s'appliquer.
// Mesure de l'allowlist elle-même :
//   - l'allowlist gate les serveurs EXTERNES : locaux matchés par serverName,
//     connecteurs claude.ai matchés par serverUrl ;
//   - elle est ALL-SCOPES : ce qui n'est pas listé est coupé, y compris les
//     serveurs locaux -> le montage DOIT donc y ajouter les MCP locaux validés
//     de l'agent (sinon il se coupe ses propres outils) ;
//   - roster-bus (injecté in-process par createSdkMcpServer) est HORS PORTÉE de
//     l'allowlist et SURVIT qu'on le liste ou non (mesuré : 43 outils avec une
//     allowlist qui l'exclut, mcp__roster-bus__ping toujours présent). On l'ajoute
//     quand même, ceinture-bretelles.
// Défaut-DENY : un connecteur non listé n'apparaît jamais, même un connecteur
// nouveau et inconnu ne fuit pas (c'est pour ça qu'on a choisi l'allowlist plutôt
// que la denylist).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * CATALOGUE des connecteurs claude.ai connus : id interne -> { nom, url, provider }.
 *
 * `url` = ce que l'allowlist matche (serverUrl) ET la clé de jointure du statut
 * (statut-connecteurs.mjs:mapperStatuts). C'est le seul champ porteur : ne pas
 * le toucher pour des raisons d'affichage.
 *
 * `nom` = affichage SEUL, vérifié le 09/09/2026 comme n'étant clé de rien. Le
 * préfixe "claude.ai" a été retiré ce jour-là (arbitrage Matteo via Jarvis) :
 * il est redondant sous un titre de section qui le porte déjà.
 *
 * `provider` = la marque du service, pour le groupement en cartes de l'écran
 * Réglages. Ids définis dans providers.mjs, qui porte la source de chacun. Ici
 * les cinq viennent du domaine de leur propre `url`, donc sans ambiguïté.
 *
 * URLs harvestées le 19/08 depuis une session de reference. Ajouter un
 * connecteur au catalogue = une ligne ici.
 */
export const CATALOGUE = Object.freeze({
  "google-drive": { nom: "Google Drive", provider: "google", url: "https://drivemcp.googleapis.com/mcp/v1" },
  "google-agenda": { nom: "Google Agenda", provider: "google", url: "https://calendarmcp.googleapis.com/mcp/v1" },
  gmail: { nom: "Gmail", provider: "google", url: "https://gmailmcp.googleapis.com/mcp/v1" },
  notion: { nom: "Notion", provider: "notion", url: "https://mcp.notion.com/mcp" },
  vercel: { nom: "Vercel", provider: "vercel", url: "https://mcp.vercel.com" },
});

/**
 * ATTRIBUTIONS PAR DÉFAUT (code) : le fallback quand aucune donnée éditable
 * n'existe. Découpage validé par Matteo le 19/08. La SOURCE DE VÉRITÉ à
 * l'exécution est le JSON éditable (cheminAttributions), lu par lireAttributions ;
 * c'est ce que l'UI écrit, sans toucher au code.
 */
export const ATTRIBUTIONS_DEFAUT = Object.freeze({
  jarvis: ["google-drive", "google-agenda", "gmail", "notion"],
  claudette: ["vercel"],
  vera: [], // ses accès propres, pas de connecteurs claude.ai a priori
});

/**
 * OÙ VIT LA DONNÉE ÉDITABLE. HYPOTHÈSE workspace (à confirmer par Matteo, même
 * famille d'arbitrage que 2.10) : c'est de la config d'EXÉCUTION que l'UI écrit,
 * pas du code. Isolé ici pour qu'un changement d'emplacement soit d'UNE ligne.
 */
export function cheminAttributions() {
  const base = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
  return path.join(base, "connecteurs-attributions.json");
}

/**
 * Attributions EFFECTIVES : le JSON éditable s'il existe et est lisible, sinon
 * les défauts code. Le JSON, une fois présent, fait autorité (l'UI le gère).
 * Un JSON illisible NE retombe PAS en silence sur les défauts en écrivant : on
 * rend les défauts pour ne rien ouvrir par accident, l'appelant peut tracer.
 */
export function lireAttributions() {
  let brut;
  try {
    brut = fs.readFileSync(cheminAttributions(), "utf8");
  } catch {
    return { ...ATTRIBUTIONS_DEFAUT };
  }
  try {
    const j = JSON.parse(brut);
    if (j && typeof j === "object" && !Array.isArray(j)) return j;
  } catch {
    /* illisible : on rend les defauts, on n'ouvre rien */
  }
  return { ...ATTRIBUTIONS_DEFAUT };
}

/**
 * Écrit l'ajout (present=true) ou le retrait (false) d'un connecteur pour un
 * agent, dans la donnée éditable. Rend la nouvelle liste de l'agent.
 */
export function ecrireAttribution(slug, connecteurId, present) {
  if (!CATALOGUE[connecteurId]) throw new Error(`connecteur inconnu: ${connecteurId}`);
  const attr = lireAttributions();
  const actuel = new Set(attr[slug] ?? []);
  if (present) actuel.add(connecteurId);
  else actuel.delete(connecteurId);
  attr[slug] = [...actuel];
  const chemin = cheminAttributions();
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, JSON.stringify(attr, null, 2) + "\n");
  return attr[slug];
}

/** Les connecteurs autorisés pour un agent (ids), ou null si inconnu, [] si connu-sans. */
export function connecteursDe(slug) {
  const attr = lireAttributions();
  const ids = attr[slug];
  if (!ids) return null; // agent inconnu : distinct de "connu mais aucun"
  return ids.filter((id) => {
    if (CATALOGUE[id]) return true;
    // Un id attribué mais absent du catalogue est une faute de frappe qui, en
    // silence, donnerait un connecteur en moins : on ne l'avale pas.
    throw new Error(`connecteur "${id}" attribué à ${slug} mais absent du CATALOGUE`);
  });
}

/**
 * Réglages de settings.json à écrire pour l'agent `slug`, dérivés du registre.
 *
 * @param {string} slug
 * @param {object} opts
 * @param {string[]} [opts.serveursLocaux] noms des MCP EXTERNES validés de
 *   l'agent (serveursAMonter) : ils doivent survivre à l'allowlist, donc y
 *   figurer par serverName. Sans eux, l'agent se couperait ses propres outils.
 * @returns {{ disableClaudeAiConnectors: boolean, allowedMcpServers?: object[] }}
 */
export function reglagesConnecteurs(slug, { serveursLocaux = [] } = {}) {
  const ids = connecteursDe(slug);

  // Agent INCONNU du registre : défaut-deny total. On coupe l'ambiant et on ne
  // pose PAS d'allowlist (une allowlist all-scopes couperait ses locaux) : ses
  // MCP locaux restent, zéro connecteur claude.ai. C'est l'ancien comportement,
  // qui reste le bon défaut pour un agent non déclaré.
  if (ids === null) return { disableClaudeAiConnectors: true };

  // Agent connu SANS connecteur : pareil, défaut-deny sans allowlist.
  if (ids.length === 0) return { disableClaudeAiConnectors: true };

  // Agent connu AVEC connecteurs : on ouvre l'ambiant (auto-fetch via
  // l'abonnement) MAIS on restreint par allowlist à ses connecteurs + ses
  // locaux + roster-bus (ceinture-bretelles).
  const allowedMcpServers = [
    ...serveursLocaux.map((nom) => ({ serverName: nom })),
    { serverName: "roster-bus" },
    ...ids.map((id) => ({ serverUrl: CATALOGUE[id].url })),
  ];
  return { disableClaudeAiConnectors: false, allowedMcpServers };
}
