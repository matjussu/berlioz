// Sélecteur PUR du panneau de détail du contexte (Lot 4, détail-au-clic).
//
// Le panneau qui s'ouvre au clic sur la jauge lit ce que Lot 3 a DÉJÀ mesuré :
// `context.usage_detail` (la réponse getContextUsage, source unique) pour la
// répartition façon /context, et `st.usage` pour tokens/coût/tours/durée. Il ne
// mesure rien lui-même, il PROJETTE. Pur et testable, partagé front/vecteurs
// (même intention que chat-inbound.mjs et arbitrage.mjs).
//
// RÈGLE (règle 9) : une valeur NON MESURÉE ne s'affiche pas comme mesurée. Une
// répartition n'existe que si getContextUsage l'a rendue (usage_detail présent,
// source "mesure") ; sinon null (NonMesure), jamais une répartition fabriquée.
// Le levier `contexte-detail-invente` (injecté ici, car uiSabotage est
// localStorage-only et inerte en node) fabrique une répartition sans mesure : le
// vecteur unitaire doit alors rougir.

/**
 * Répartition façon /context depuis getContextUsage (Lot 3).
 * @returns {{categories: any[], mcpTools: any[], memoryFiles: any[], agents: any[]} | null}
 *   null = NonMesure (getContextUsage n'a rien rendu d'exploitable).
 */
export function repartitionContexte(context, { sabote = false } = {}) {
  const detail = context?.usage_detail;
  const mesure = context?.source === "mesure" && detail != null;

  if (!mesure) {
    if (sabote) {
      // FORME INTERDITE : une répartition fabriquée sans mesure.
      return { categories: [{ name: "Contexte", tokens: 0, color: "#808080" }], mcpTools: [], memoryFiles: [], agents: [] };
    }
    return null;
  }

  return {
    categories: Array.isArray(detail.categories) ? detail.categories : [],
    mcpTools: Array.isArray(detail.mcpTools) ? detail.mcpTools : [],
    memoryFiles: Array.isArray(detail.memoryFiles) ? detail.memoryFiles : [],
    agents: Array.isArray(detail.agents) ? detail.agents : [],
  };
}

/**
 * Résumé tokens/coût/tours/durée depuis st.usage (mesuré aux messages result).
 * @returns null tant qu'aucun tour n'a eu lieu (turns 0) : des zéros ne
 *   s'affichent pas comme une mesure.
 */
export function resumeUsage(usage) {
  if (!usage || (usage.turns ?? 0) === 0) return null;
  return {
    tokens_in: usage.input_tokens ?? 0,
    tokens_out: usage.output_tokens ?? 0,
    cache: (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
    cout_usd: usage.cost_usd ?? 0,
    tours: usage.turns ?? 0,
    duree_ms: usage.duration_ms ?? 0,
  };
}

// ---------------------------------------------------------------------------
// LA VUE FACON /context (ordre 2026-09-15-2053, sous-lot C). Elle remplace le damier.
//
// MESURE, source JS de getContextUsage lue dans le binaire `claude` du SDK 0.3.215
// (16/09) : les categories arrivent dans cet ordre, chacune seulement si elle pese -
// "System prompt", "System tools", "MCP tools", "MCP tools (deferred)",
// "System tools (deferred)", "Custom agents", "Memory files", "Skills", "Messages",
// puis "Autocompact buffer" ou "Compact buffer", puis "Free space". Les categories
// `isDeferred` sont EXCLUES du total et de la grille par le SDK lui-meme ; `color`
// est une cle de theme du CLI ("promptBorder", "inactive"...), jamais une couleur
// affichable. Rendu natif (capture du 14/09) : occupees triees par taille, puis le
// tampon, le libre, et les differees sans pourcentage.
//
// DECISIONS (Jarvis, 15/09 a 21h16) : texture FIXE par categorie, dans les
// remplissages de la charte, libelle toujours ecrit ; dans la BARRE, les petites
// categories groupees sous « Autres » ; dans la LISTE, toutes les lignes. La table et
// le seuil ci-dessous sont les miens, a trancher par Matteo a la recette :
//   Messages -> encre ; System tools -> hachure ; Memory files -> hachure-orange ;
//   MCP tools -> orange ; Autocompact buffer et Compact buffer -> tiret (reserve, pas
//   occupe) ; Free space -> libre ; toute autre categorie, inconnue comprise -> cadre.
// SEUIL_AUTRES : une categorie a son segment si elle a une texture propre ET pese au
// moins 1 % de la fenetre (a 440 px de barre, 4,4 px, le plus petit segment qui se
// lit ; 0,2 % ferait moins d'un pixel). Le reste occupe va dans « Autres ».
//
// FALSIFICATION regle 9, leviers INJECTES par l'appelant (uiSabotage est
// localStorage-only, donc inerte en node) :
//   - `contexte-differes-comptes` : une differee compte comme une occupee - la barre
//     deborde la fenetre, la ou le SDK l'exclut ;
//   - `contexte-categorie-inconnue-avalee` : une categorie hors de la liste connue
//     disparait, la ou elle doit s'ecrire sous son nom brut.

export const SEUIL_AUTRES = 0.01;

/** Les categories que getContextUsage du SDK 0.3.215 sait rendre (source lue le 16/09). */
export const CATEGORIES_CONNUES = Object.freeze([
  "System prompt",
  "System tools",
  "MCP tools",
  "MCP tools (deferred)",
  "System tools (deferred)",
  "Custom agents",
  "Memory files",
  "Skills",
  "Messages",
  "Autocompact buffer",
  "Compact buffer",
  "Free space",
]);

const TEXTURES = new Map([
  ["Messages", "encre"],
  ["System tools", "hachure"],
  ["Memory files", "hachure-orange"],
  ["MCP tools", "orange"],
  ["Autocompact buffer", "tiret"],
  ["Compact buffer", "tiret"],
  ["Free space", "libre"],
]);
const TAMPONS = new Set(["Autocompact buffer", "Compact buffer"]);
const LIBRE = "Free space";

/** La texture fixe d'une categorie ; cadre pour toute categorie sans texture propre. */
export function textureCategorie(nom) {
  return TEXTURES.get(nom) ?? "cadre";
}

const somme = (liste) => liste.reduce((t, x) => t + (x.tokens ?? 0), 0);

/**
 * La vue facon /context : le titre, la barre segmentee, la liste de toutes les
 * categories, et les trois depliables.
 *
 * @param context  `observed.context` (source, total_tokens, window, percent, usage_detail)
 * @param {{ differesComptes?: boolean, inconnueAvalee?: boolean, inventee?: boolean }} [o]
 *   leviers `contexte-differes-comptes`, `contexte-categorie-inconnue-avalee`, et
 *   `contexte-detail-invente` (repartitionContexte).
 * @returns null quand la repartition n'est pas mesuree : pas de vue fabriquee.
 */
export function vueContexte(context, { differesComptes = false, inconnueAvalee = false, inventee = false } = {}) {
  const rep = repartitionContexte(context, { sabote: inventee });
  if (!rep) return null;
  const fenetre = context?.window > 0 ? context.window : null;

  let categories = rep.categories.filter((c) => typeof c?.name === "string" && Number.isFinite(c?.tokens));
  // FORME INTERDITE, sous levier : une categorie hors de la liste connue disparait.
  if (inconnueAvalee) categories = categories.filter((c) => CATEGORIES_CONNUES.includes(c.name));
  // FORME INTERDITE, sous levier : une differee compte comme une occupee.
  const differee = (c) => c.isDeferred === true && !differesComptes;

  const comptees = categories.filter((c) => !differee(c));
  const occupees = comptees.filter((c) => !TAMPONS.has(c.name) && c.name !== LIBRE).sort((a, b) => b.tokens - a.tokens);
  const tampons = comptees.filter((c) => TAMPONS.has(c.name));
  const libres = comptees.filter((c) => c.name === LIBRE);
  const differees = categories.filter(differee);

  const pct = (t) => (fenetre ? Math.round((t / fenetre) * 1000) / 10 : null);
  const ligne = (c, compte) => ({
    nom: c.name,
    tokens: c.tokens,
    texture: textureCategorie(c.name),
    pct: compte ? pct(c.tokens) : null,
    differee: !compte,
  });
  const lignes = [...occupees, ...tampons, ...libres].map((c) => ligne(c, true)).concat(differees.map((c) => ligne(c, false)));

  // La barre n'existe que si la fenetre est mesuree : ses parts en dependent.
  const segments = [];
  if (fenetre) {
    const autres = [];
    for (const c of occupees) {
      const texture = textureCategorie(c.name);
      if (texture !== "cadre" && c.tokens / fenetre >= SEUIL_AUTRES) segments.push({ nom: c.name, tokens: c.tokens, texture });
      else autres.push(c);
    }
    if (autres.length > 0) {
      segments.push({ nom: "Autres", tokens: somme(autres), texture: "cadre", membres: autres.map((c) => c.name) });
    }
    for (const c of [...tampons, ...libres]) {
      if (c.tokens > 0) segments.push({ nom: c.name, tokens: c.tokens, texture: textureCategorie(c.name) });
    }
  }

  const section = (liste) => (liste.length > 0 ? { nombre: liste.length, tokens: somme(liste), elements: liste } : null);
  return {
    total: context?.total_tokens ?? null,
    fenetre,
    percent: context?.percent ?? null,
    segments: segments.map((s) => ({ ...s, part: s.tokens / fenetre })),
    lignes,
    outilsMcp: section(rep.mcpTools),
    agents: section(rep.agents),
    memoire: section(rep.memoryFiles),
  };
}
