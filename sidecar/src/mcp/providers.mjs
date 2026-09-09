// REGISTRE DES PROVIDERS - qui édite quoi, et par quelle mesure on le sait.
//
// Sert à l'écran Réglages d'un agent (modale de l'engrenage) : chaque section
// (MCP, Connecteurs, Plugins) groupe ses items en cartes par PROVIDER. Ce
// fichier est le point de vérité unique de ces groupes ; les catalogues
// connecteurs et plugins s'y réfèrent par `provider`, et le mapping MCP vit ici
// faute de catalogue MCP (voir plus bas).
//
// RÈGLE D'ATTRIBUTION (arbitrée par Matteo via Jarvis le 09/09/2026, à partir
// du cas obsidian-vault) :
//
//   Le provider est la marque du SERVICE auquel l'item donne accès. L'éditeur
//   du paquet n'est retenu que s'il n'existe aucun service distinct derrière
//   l'item. "Maison" est réservé à ce que Matteo a écrit lui-même.
//
// Chaque entrée porte sa `source` : ce qui ÉTABLIT l'attribution, pas ce qui la
// rend plausible (règle 13). Une entrée sans source vérifiable n'entre pas ici,
// elle tombe dans NON_ATTRIBUE - c'est le cas de `pencil`, dont l'extension a
// disparu du disque et dont plus aucune métadonnée n'est lisible.
//
// CE FICHIER NE DÉCIDE DE RIEN D'AUTRE QUE L'AFFICHAGE. Il ne touche ni à
// l'allowlist par agent, ni au montage : la jointure du statut des connecteurs
// se fait sur `url` (statut-connecteurs.mjs:mapperStatuts), jamais sur un
// libellé d'ici.

import { sabotaged } from "../sabotage.mjs";

/** Le groupe des items dont le provider n'est pas établi. */
export const NON_ATTRIBUE = "non-attribue";

/** Le groupe de ce que Matteo a écrit lui-même. Attribution POSITIVE et rare. */
export const MAISON = "maison";

/**
 * Les providers connus : id -> { nom, source }.
 *
 * `nom` est ce qui s'affiche en tête de carte. `source` est la mesure qui
 * établit l'existence et le nom du provider - elle est ici pour être relue,
 * pas pour décorer : c'est elle qu'on cite si une attribution est contestée.
 */
export const PROVIDERS = Object.freeze({
  google: { nom: "Google", source: "domaines *.googleapis.com des urls du catalogue connecteurs" },
  notion: { nom: "Notion", source: "url mcp.notion.com" },
  vercel: { nom: "Vercel", source: "url mcp.vercel.com ; manifeste plugin vercel v0.48.0 author.name \"Vercel\"" },
  anthropic: { nom: "Anthropic", source: "manifestes plugins frontend-design et claude-md-management, author.name \"Anthropic\" ; url api.anthropic.com" },
  obsidian: { nom: "Obsidian", source: "paquet @bitbonsai/mcpvault v0.16.0, description \"Universal AI bridge for Obsidian vaults\" ; arbitrage Matteo 09/09/2026" },
  telegram: { nom: "Telegram", source: "le service joint est Telegram" },
  supabase: { nom: "Supabase", source: "url mcp.supabase.com" },
  railway: { nom: "Railway", source: "url mcp.railway.com" },
  "matt-pocock": { nom: "Matt Pocock", source: "manifeste plugin mattpocock-skills v1.2.3, author.name \"Matt Pocock\", url aihero.dev" },
  superpowers: { nom: "Superpowers", source: "manifeste plugin superpowers v6.3.0 ; auteur Jesse Vincent (github.com/obra), sans marque de service : l'item est sa propre marque (arbitrage 09/09/2026)" },
  context7: { nom: "Context7", source: "manifeste plugin context7, author.name \"Upstash\" ; Context7 est le PRODUIT d'Upstash, retenu comme service (arbitrage 09/09/2026, même forme qu'Obsidian)" },
  qmd: { nom: "qmd", source: "paquet @tobilu/qmd v2.1.0 ; scope npm nu, donc ni \"@tobilu\" ni Maison (tiers) : l'outil porte son propre nom (arbitrage 09/09/2026)" },
  sylphx: { nom: "Sylphx", source: "paquet @sylphx/pdf-reader-mcp v4.1.3, mcpName io.github.SylphxAI/... ; ÉDITEUR retenu, le produit \"Citra\" étant inconnu de l'usage maison (arbitrage 09/09/2026)" },
  whisper: { nom: "Whisper", source: "paquet whisper-mcp v0.1.1 ; nomme la TECHNOLOGIE, pas un éditeur : le serveur exécute whisper.cpp en local et n'appelle AUCUN service OpenAI (arbitrage 09/09/2026)" },
  [MAISON]: { nom: "Maison", source: "écrit par Matteo, aucun paquet publié" },
  [NON_ATTRIBUE]: { nom: "Non attribué", source: "aucune attribution établie - défaut, jamais une devinette" },
});

/**
 * MAPPING MCP : nom de serveur déclaré -> id de provider.
 *
 * POURQUOI UNE TABLE ET NON UN CATALOGUE, et c'est la différence dure avec les
 * connecteurs et les plugins : il n'existe aucun catalogue MCP. Les serveurs
 * affichés viennent du `mcp.json` de l'agent, alimenté par n'importe quel
 * `.mcp.json` importé (import/detect.mjs:216-230). L'ensemble est donc OUVERT :
 * un nom inconnu arrivera, et il doit avoir un rendu défini.
 *
 * Cette table ne fait donc PAS autorité sur ce qui existe - seulement sur ce
 * qu'on sait attribuer. Tout le reste tombe dans NON_ATTRIBUE, qui est distinct
 * de MAISON : ranger un import tiers sous "Maison" serait faux, et faux en
 * silence.
 *
 * Recensement du 09/09/2026 (~/.claude.json global et par projet,
 * ~/.claude/.mcp.json, ~/projets/.mcp.json, ~/projets/Picsou_back/.mcp.json).
 * Les serveurs réellement déclarés dans Berlioz ce jour-là ne sont que
 * `obsidian-vault` et `qmd`, tous deux chez jarvis : cette table anticipe donc
 * volontairement ce qu'un import ferait entrer.
 */
export const PROVIDER_MCP = Object.freeze({
  "obsidian-vault": "obsidian",
  qmd: "qmd",
  "claude-peers": MAISON,
  claude_design: "anthropic",
  supabase: "supabase",
  railway: "railway",
  "pdf-reader": "sylphx",
  whisper: "whisper",
  // Non déclaré sur cette machine au 09/09/2026 : le nom n'apparaît que dans
  // une allowlist de permissions (~/.claude/settings.json). Entrée anticipée,
  // et c'est dit plutôt que de laisser croire à une mesure.
  "telegram-jarvis": "telegram",
  // `pencil` est VOLONTAIREMENT absent. L'extension VS Code qui le fournissait
  // n'est plus sur le disque (le serveur échoue en ENOENT au démarrage) : plus
  // aucune métadonnée n'est lisible, donc aucune attribution n'est établie. Il
  // tombe en NON_ATTRIBUE, ce qui est l'état vrai.
});

/**
 * Le provider d'un serveur MCP déclaré. Rend toujours un id de PROVIDERS :
 * NON_ATTRIBUE pour un nom inconnu, jamais `undefined` et jamais une devinette
 * tirée du nom.
 */
export function providerDeMcp(nomServeur) {
  // SABOTAGE : le défaut redevient "Maison". C'est le défaut exact que la
  // distinction du 09/09 interdit - un import tiers passerait pour du code de
  // Matteo, sans qu'aucune exception ne soit levée.
  const defaut = sabotaged("providers-defaut-maison") ? MAISON : NON_ATTRIBUE;
  return PROVIDER_MCP[nomServeur] ?? defaut;
}

/** Le nom affichable d'un provider. Un id inconnu rend "Non attribué". */
export function nomProvider(id) {
  return PROVIDERS[id]?.nom ?? PROVIDERS[NON_ATTRIBUE].nom;
}

/**
 * Vérifie qu'aucune référence de provider ne pointe dans le vide. Rend la liste
 * des manquements (vide = cohérent).
 *
 * Sert de garde au test : un `provider` mal orthographié dans un catalogue ne
 * planterait jamais à l'exécution - il rangerait silencieusement l'item sous
 * "Non attribué", c'est-à-dire qu'il perdrait son groupe sans le dire. C'est
 * exactement la classe de défaut qui attend d'être citée plutôt que de lever.
 *
 * @param {object} catalogues { [nomDuCatalogue]: { [id]: { provider } } }
 */
export function verifierCoherence(catalogues) {
  // SABOTAGE : la garde devient muette. Elle rendrait "cohérent" sur des
  // catalogues fautifs - la forme dégénérée qu'une preuve ne doit jamais
  // pouvoir prendre en silence.
  if (sabotaged("providers-coherence-muette")) return [];
  const manquements = [];
  for (const [nomCatalogue, cat] of Object.entries(catalogues ?? {})) {
    for (const [id, def] of Object.entries(cat ?? {})) {
      if (!def?.provider) {
        manquements.push(`${nomCatalogue}.${id} : aucun provider déclaré`);
      } else if (!PROVIDERS[def.provider]) {
        manquements.push(`${nomCatalogue}.${id} : provider "${def.provider}" absent de PROVIDERS`);
      }
    }
  }
  for (const [serveur, provider] of Object.entries(PROVIDER_MCP)) {
    if (!PROVIDERS[provider])
      manquements.push(`PROVIDER_MCP.${serveur} : provider "${provider}" absent de PROVIDERS`);
  }
  return manquements;
}
