// REGISTRE DES CONNECTEURS PAR AGENT - le POINT DE VÉRITÉ UNIQUE (2.12).
//
// Exigence dure de Matteo (19/08) : confidentialité + moindre privilège, chaque
// agent ne voit QUE ses connecteurs. Ajouter/retirer un connecteur à un agent =
// éditer CE fichier, à UN seul endroit, de façon déclarative. C'est aussi le
// modèle que l'UI Berlioz éditera.
//
// COMMENT ÇA MARCHE, mesuré (phase A/B, 19/08) : les connecteurs claude.ai sont
// auto-fetchés par le CLI via l'abonnement (Option A, tranchée). On les filtre
// PAR AGENT avec la clé de settings `allowedMcpServers` (liste blanche). Mesure :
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

/**
 * CATALOGUE des connecteurs claude.ai connus : id interne -> { nom, url }.
 * `nom` = le nom d'affichage rendu par mcpServerStatus. `url` = ce que
 * l'allowlist matche (serverUrl). URLs harvestées le 19/08 depuis une session
 * de reference. Ajouter un connecteur au catalogue = une ligne ici.
 */
export const CATALOGUE = Object.freeze({
  "google-drive": { nom: "claude.ai Google Drive", url: "https://drivemcp.googleapis.com/mcp/v1" },
  "google-agenda": { nom: "claude.ai Google Calendar", url: "https://calendarmcp.googleapis.com/mcp/v1" },
  gmail: { nom: "claude.ai Gmail", url: "https://gmailmcp.googleapis.com/mcp/v1" },
  notion: { nom: "claude.ai Notion", url: "https://mcp.notion.com/mcp" },
  vercel: { nom: "claude.ai Vercel", url: "https://mcp.vercel.com" },
});

/**
 * ATTRIBUTIONS : agent (slug) -> connecteurs qu'il a le droit de voir.
 * Découpage validé par Matteo le 19/08. Un agent ABSENT de cette table ne voit
 * AUCUN connecteur claude.ai (défaut-deny le plus strict).
 */
export const ATTRIBUTIONS = Object.freeze({
  jarvis: ["google-drive", "google-agenda", "gmail", "notion"],
  claudette: ["vercel"],
  vera: [], // ses accès propres, pas de connecteurs claude.ai a priori
});

/** Les connecteurs autorisés pour un agent (ids), ou [] si inconnu/aucun. */
export function connecteursDe(slug) {
  const ids = ATTRIBUTIONS[slug];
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
