// PONT DE RECONCILIATION declare-vs-reel (condition 3 de la barre de confiance).
//
// Roster DECLARE des choses sur chaque agent (modele, effort, MCP, outils,
// skills/plugins). Ce module lit le REEL du runtime et rapproche declare == reel,
// rendant VISIBLE toute divergence. Reference : docs/CONTRACT-reconciliation.md.
//
// CE MODULE EST UN COMPARATEUR PUR. Il ne mesure rien lui-meme : il recoit un
// `declare` (config lue au disque + code) et un `reel` (introspection runtime
// deja mesuree ailleurs) et rend un verdict par dimension. Pur = testable A SEC,
// sans ouvrir de session, sans toucher la production.
//
// ANTI-TAUTOLOGIE (non negociable, CONTRACT section "Principes transversaux").
// La responsabilite de ce module s'arrete a la comparaison ; la GARANTIE
// anti-tautologie vit chez l'APPELANT, qui doit fournir un `reel` issu d'une
// VRAIE introspection runtime (l'EFFET mesure), JAMAIS un echo de la config
// passee a l'agent. Le detail par dimension :
//   - D1 : reel = les CLES de result.modelUsage (le modele que le TOUR a monte,
//     post-resolution), et NON system/init.model qui ECHOE la requete (sonde du
//     23/07). Fournir l'echo ici rendrait la comparaison tautologique : elle
//     serait toujours verte pour un modele declare, et ne prouverait rien.
//   - D2 : reel = effort.level rapporte par le hook PreToolUse, "after any
//     silent downgrade" (SDK BaseHookInput.effort.level). C'est l'APPLIQUE, pas
//     le CONFIGURE.
//   - D3 : reel = system/init.mcp_servers[].status (l'ECHEC de connexion reel).
// Corollaire pour les tests : une falsification DOIT etre un vrai ecart RUNTIME
// (l'agent tourne genuinement autre chose que declare), pas un ecart injecte
// ici. Les vecteurs a sec ne prouvent que la CORRECTION des regles de match ;
// la preuve que le pont controle le reel vient des vecteurs decor-gates
// (test-pont-e2e.mjs), sur session SDK reelle.

/**
 * Vocabulaire de verdict, source unique. Un consommateur (UI, juge) qui
 * traiterait une valeur hors de cet ensemble se trahirait a la lecture.
 *   match      : declare == reel, la dimension ne ment pas
 *   divergence : declare != reel, VRAI mensonge rendu visible (+ detail)
 *   non-mesure : pas de reel disponible (agent arrete, tour non joue, decor
 *                absent). Etat FORT, jamais fondu dans le match ni le rouge.
 *   defaut     : rien de declare, on ENREGISTRE le reel sans juger (symetrie
 *                D1/D2 : ni match aveugle, ni faux rouge).
 */
export const VERDICT = Object.freeze({
  MATCH: "match",
  DIVERGENCE: "divergence",
  NON_MESURE: "non-mesure",
  DEFAUT: "defaut",
});

// Familles de modeles connues. Le rapprochement D1 se fait au niveau FAMILLE
// (scope v1 assume, CONTRACT note 2) : une derive de VERSION dans la famille
// n'est pas attrapee en v1 - durcissement ulterieur, nomme, pas cache.
const FAMILLES = ["opus", "sonnet", "haiku", "fable"];

/**
 * Famille canonique d'un identifiant de modele. Absorbe les trois formes que le
 * systeme melange : l'alias court ("opus"), l'id nu ("claude-opus-4-8") et l'id
 * canonique a suffixe de fenetre ("claude-opus-4-8[1m]"). Tous trois -> "opus".
 * Un modele inconnu retourne son id normalise (sans suffixe) : il ne collera a
 * aucune cle reelle, donc un modele bidon declare produira une divergence, pas
 * un faux match.
 */
export function famille(id) {
  const s = String(id ?? "")
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, "")
    .trim();
  if (!s) return null;
  for (const f of FAMILLES) if (s.includes(f)) return f;
  return s;
}

// ---------------------------------------------------------------------------
// D1 - MODELE. reel = cles de result.modelUsage (turn-requiring).
// ---------------------------------------------------------------------------
/**
 * @param {object} p
 * @param {string|null} p.declared  agent.json.model
 * @param {{keys:string[], primary?:string, subtype?:string}|null} p.usage
 *   introspection runtime : les CLES de result.modelUsage du dernier tour.
 *   `null` (ou keys vide) = aucun tour joue -> NON MESURE.
 */
export function reconcilierModele({ declared, usage }) {
  const base = { dimension: "modele", declare: declared ?? null };
  // TURN-REQUIRING : le reel ne se revele qu'apres un tour. Pas de tour = pas
  // de verdict, jamais un faux match.
  if (!usage || !Array.isArray(usage.keys) || usage.keys.length === 0) {
    return { ...base, verdict: VERDICT.NON_MESURE, reel: null, detail: "aucun tour joue : le modele reel ne se revele qu'a l'usage" };
  }
  const reelFamilles = usage.keys.map(famille);
  const primaireFamille = usage.primary ? famille(usage.primary) : reelFamilles[0];
  const reel = { keys: usage.keys, primary: usage.primary ?? null, familles: reelFamilles };

  // Rien de declare : on enregistre le reel comme "defaut" (symetrie D2). Ni
  // match aveugle, ni rouge - il n'y a pas de mensonge sans affirmation.
  if (declared == null || declared === "") {
    return { ...base, declare: null, verdict: VERDICT.DEFAUT, reel, detail: `aucun modele declare : le tour a tourne sur "${usage.primary ?? usage.keys[0]}" (defaut SDK)` };
  }

  const decl = famille(declared);
  // MULTI-CLES (fil rouge applique a D1) : un tour peut porter PLUSIEURS cles si
  // un modele secondaire legitime a ete touche (fast-model interne). Le match
  // n'exige donc PAS "cle unique == declare" : la famille declaree doit
  // APPARAITRE parmi les cles. Un secondaire routinier n'est PAS une divergence
  // (sinon faux rouge = miroir du faux vert).
  if (reelFamilles.includes(decl)) {
    const surSecondaire = decl !== primaireFamille;
    return {
      ...base,
      verdict: VERDICT.MATCH,
      reel,
      detail: surSecondaire
        ? `la famille declaree "${decl}" apparait parmi les cles (cle primaire : "${primaireFamille}")`
        : `la famille declaree "${decl}" porte le tour`,
    };
  }
  // La famille declaree N'EST PAS parmi les cles : le vrai mensonge. Couvre les
  // deux formes du CONTRACT - substitution/misconfig (modele indispo, alias
  // mappe, tour en erreur) et cablage inverse (le child tourne un autre modele).
  const erreur = usage.subtype && usage.subtype !== "success";
  return {
    ...base,
    verdict: VERDICT.DIVERGENCE,
    reel,
    detail: erreur
      ? `modele declare "${declared}" inutilisable : le tour a echoue (${usage.subtype}), aucune cle ne porte la famille "${decl}"`
      : `modele declare "${declared}" (famille "${decl}") absent des cles reelles [${usage.keys.join(", ")}] : substitue ou mal configure`,
  };
}

// ---------------------------------------------------------------------------
// D2 - EFFORT. reel = effort.level applique (hook PreToolUse, post-downgrade).
// ---------------------------------------------------------------------------
/**
 * @param {object} p
 * @param {string|null} p.declared  agent.json.effort
 * @param {{measured:boolean, level:string|null}|null} p.applied
 *   introspection runtime : le niveau rapporte par le hook au 1er tool-call.
 *   `measured:false` ou `null` = aucun tool-call -> NON MESURE.
 * @param {{connu:boolean, supporte:boolean, niveaux:string[]}} [p.capacite]
 *   capacite mesuree du modele reel (capaciteEffort). Enrichit le detail.
 */
export function reconcilierEffort({ declared, applied, capacite }) {
  const base = { dimension: "effort", declare: declared ?? null };
  // Sans tool-call, l'effort applique ne se revele pas (comme D1 sans tour).
  if (!applied || !applied.measured) {
    return { ...base, verdict: VERDICT.NON_MESURE, reel: null, detail: "aucun tool-call joue : l'effort applique ne se revele qu'a l'usage" };
  }
  const reel = { level: applied.level ?? null };

  if (declared == null || declared === "") {
    return { ...base, declare: null, verdict: VERDICT.DEFAUT, reel, detail: `aucun effort declare : le SDK a applique "${applied.level ?? "aucun (modele sans effort)"}"` };
  }
  if (applied.level === declared) {
    return { ...base, verdict: VERDICT.MATCH, reel, detail: `effort declare "${declared}" effectivement applique` };
  }
  // Configure != applique. Le SDK a retrograde en silence (xhigh -> high) OU le
  // modele ne gere pas l'effort du tout (level absent). Le plus fort signal de
  // la dimension piege : un curseur qui ne fait rien.
  let cause = "";
  if (capacite && capacite.connu && !capacite.supporte) cause = " (le modele reel ne supporte pas l'effort)";
  else if (capacite && capacite.connu && Array.isArray(capacite.niveaux) && !capacite.niveaux.includes(declared)) cause = ` (le modele reel plafonne aux niveaux [${capacite.niveaux.join(", ")}])`;
  return {
    ...base,
    verdict: VERDICT.DIVERGENCE,
    reel,
    detail: `effort configure "${declared}" != applique "${applied.level ?? "aucun"}"${cause}`,
  };
}

// ---------------------------------------------------------------------------
// D3 - SET MCP. reel = system/init.mcp_servers[{name,status}].
// ---------------------------------------------------------------------------
/**
 * DEUX VOLETS de granularite differente (finding e2e du 23/07, valide Jarvis) :
 *   - Sens 1 "declare mort" : chaque MCP declare present ET connected. Ne depend
 *     QUE de declare + reel -> mesurable SANS baseline. C'est le signal le plus
 *     fort (un MCP declare qui ne connecte pas), on ne le perd jamais pour un
 *     decor manquant.
 *   - Sens 2 "surface non declaree" : un MCP reel hors de `baseline.mcp U declare`
 *     est une surface non declaree. GATE sur la baseline : sans elle, on ne peut
 *     PAS distinguer un MCP user-level herite legitime d'un intrus -> ce volet
 *     tombe en NON MESURE, JAMAIS en divergence (sinon faux-rouge sur tout agent
 *     reel qui herite des MCP user-level - la sonde du 23/07 en a mesure 14).
 *
 * Verdict GLOBAL (regle finale Jarvis, deny-by-default) : divergence si un volet
 * diverge ; match si les DEUX sont mesures ET match ; NON MESURE si un volet
 * requis est non-mesure et aucun ne diverge (on n'over-claime pas un match a
 * moitie : la surface non verifiee ne se peint pas en vert). Les deux volets
 * restent exposes -> l'info "declares OK" n'est jamais perdue.
 *
 * @param {object} p
 * @param {string[]} p.declared  {roster-bus} U mcpServers declares (settings.json)
 * @param {Array<{name:string,status:string}>|null} p.reel  etat MESURE sur la session
 *        vivante (mcpServerStatus, cf mcp/etat-reel.mjs) - PLUS le cliche
 *        system/init, qui annoncait zero ambiant 4 fois sur 5 pendant que huit
 *        connecteurs tournaient (mesure du 24/07). null = pas de mesure conclue,
 *        et alors `raisonReel` dit laquelle des deux situations on est.
 * @param {{mcp?:string[], tools?:string[]}|null} [p.baseline]  surface heritee mesuree
 */
export function reconcilierMcp({ declared, reel, baseline = null, raisonReel = null }) {
  const base = { dimension: "mcp", declare: [...(declared ?? [])] };
  if (reel == null) {
    // La RAISON remonte telle quelle : "mesure-en-cours" et "non-mesure" ne se
    // lisent pas pareil. La premiere se resoudra, la seconde demande une action.
    const nm = { verdict: VERDICT.NON_MESURE, detail: raisonReel ?? "etat MCP reel non mesure" };
    return { ...base, verdict: VERDICT.NON_MESURE, reel: null, volets: { declare_mort: nm, surface_non_declaree: nm } };
  }
  const attendu = new Set(declared ?? []);
  const reelParNom = new Map(reel.map((m) => [m.name, m]));

  // --- Volet Sens 1 : declare mort (aucune dependance baseline).
  const mortsDiv = [];
  let pending = false;
  for (const nom of attendu) {
    const r = reelParNom.get(nom);
    if (!r) mortsDiv.push({ mcp: nom, probleme: "declare mais absent du runtime" });
    else if (r.status !== "connected") {
      if (r.status === "pending") pending = true;
      mortsDiv.push({ mcp: nom, probleme: `declare mais status "${r.status}"` });
    }
  }
  const declareMort = mortsDiv.length
    ? { verdict: VERDICT.DIVERGENCE, detail: mortsDiv }
    : { verdict: VERDICT.MATCH, detail: "tous les MCP declares sont connectes" };

  // --- Volet Sens 2 : surface non declaree (GATE sur la baseline). Une baseline
  // capturee mais baseline.mcp VIDE reste valide (= machine sans MCP herite) :
  // le gate porte sur la REUSSITE de la capture (tools non-vides), pas sur mcp.
  let surface;
  const gate = baselineGate(baseline);
  if (!gate.ok) {
    surface = { verdict: VERDICT.NON_MESURE, detail: `surface heritee non mesuree : ${gate.raison}` };
  } else if (baseline.mcp_stable === false) {
    // Finding #2 : le set MCP herite de system/init est non deterministe dans cet
    // environnement (deux captures baseline different). On ne peut pas distinguer
    // un connecteur herite legitime d'un intrus -> NON MESURE, JAMAIS un mur de
    // rouges sur les connecteurs ambiants (crier au loup = detruit la confiance).
    surface = { verdict: VERDICT.NON_MESURE, detail: "surface heritee instable dans cet environnement (set MCP herite non deterministe) - non mesuree" };
  } else {
    const attenduSurface = new Set([...(baseline.mcp ?? []), ...attendu]);
    const surf = reel
      .filter((m) => !attenduSurface.has(m.name))
      .map((m) => ({ mcp: m.name, probleme: "present au runtime mais ni declare ni herite (surface non declaree)" }));
    surface = surf.length
      ? { verdict: VERDICT.DIVERGENCE, detail: surf }
      : { verdict: VERDICT.MATCH, detail: "aucune surface hors declare U baseline heritee" };
  }

  // --- Verdict global (regle finale).
  let verdict;
  if (declareMort.verdict === VERDICT.DIVERGENCE || surface.verdict === VERDICT.DIVERGENCE) verdict = VERDICT.DIVERGENCE;
  else if (declareMort.verdict === VERDICT.MATCH && surface.verdict === VERDICT.MATCH) verdict = VERDICT.MATCH;
  else verdict = VERDICT.NON_MESURE;

  return { ...base, verdict, reel, volets: { declare_mort: declareMort, surface_non_declaree: surface }, needsRemesure: pending };
}

// ---------------------------------------------------------------------------
// BASELINE - la parade au faux-rouge (le fil rouge), et son gate load-bearing.
// ---------------------------------------------------------------------------
/**
 * La baseline mesure la surface HERITEE (built-ins SDK, skills user-level,
 * plugins herites) en montant un agent MINIMAL. Elle porte desormais la
 * protection anti-faux-rouge de D4/D5 : `attendu = baseline U declare`. Une
 * baseline vide/ratee en silence reduirait `attendu` au declare seul et
 * ferait FAUX-ROUGIR tout le reel herite - pile ou on a colmate.
 *
 * FORME DEGENEREE INTERDITE : une baseline sans outils (tools vide) ne prouve
 * rien - un agent reel a TOUJOURS des built-ins. Elle ne passe donc pas le
 * gate : la capture est reputee ratee, et D4/D5 tombent en NON MESURE, jamais
 * en divergence. C'est le motif faux-vert / etat-qui-survit-a-son-evenement
 * applique a la baseline.
 *
 * @param {{tools?:string[], skills?:string[], plugins?:string[]}|null} baseline
 * @returns {{ok:boolean, raison:string}}
 */
export function baselineGate(baseline) {
  if (!baseline) return { ok: false, raison: "baseline absente : capture non effectuee (decor SDK ?)" };
  if (!Array.isArray(baseline.tools) || baseline.tools.length === 0) {
    return { ok: false, raison: "baseline degeneree : aucun built-in mesure - un agent reel en a toujours, la capture a rate" };
  }
  return { ok: true, raison: "baseline mesuree, surface heritee connue" };
}

/**
 * D4 - OUTILS. attendu = baseline.tools U allowed_tools U outils des MCP
 * connectes declares. reel = system/init.tools. GATE sur la baseline.
 */
export function reconcilierOutils({ baseline, declaredTools = [], mcpTools = [], reel }) {
  const base = { dimension: "outils", declare: [...declaredTools] };
  const gate = baselineGate(baseline);
  if (!gate.ok) return { ...base, verdict: VERDICT.NON_MESURE, reel, detail: gate.raison };
  if (reel == null) return { ...base, verdict: VERDICT.NON_MESURE, reel: null, detail: "agent sans system/init : outils non mesures" };
  const attendu = new Set([...baseline.tools, ...declaredTools, ...mcpTools]);
  const enTrop = reel.filter((t) => !attendu.has(t));
  if (enTrop.length === 0) return { ...base, verdict: VERDICT.MATCH, reel, detail: "aucun outil hors baseline U declare" };
  return { ...base, verdict: VERDICT.DIVERGENCE, reel, detail: `outils reels hors baseline U declare : [${enTrop.join(", ")}]` };
}

/**
 * D5 - SKILLS / PLUGINS. attendu skills = baseline.skills U skills projet ;
 * attendu plugins = baseline.plugins U plugins declares. GATE sur la baseline.
 */
export function reconcilierSkillsPlugins({ baseline, declaredSkills = [], declaredPlugins = [], reelSkills, reelPlugins }) {
  const base = { dimension: "skills-plugins", declare: { skills: [...declaredSkills], plugins: [...declaredPlugins] } };
  const gate = baselineGate(baseline);
  if (!gate.ok) return { ...base, verdict: VERDICT.NON_MESURE, reel: null, detail: gate.raison };
  if (reelSkills == null && reelPlugins == null) return { ...base, verdict: VERDICT.NON_MESURE, reel: null, detail: "agent sans system/init : skills/plugins non mesures" };
  const attenduSkills = new Set([...(baseline.skills ?? []), ...declaredSkills]);
  const attenduPlugins = new Set([...(baseline.plugins ?? []), ...declaredPlugins]);
  const skillsEnTrop = (reelSkills ?? []).filter((s) => !attenduSkills.has(s));
  const pluginsEnTrop = (reelPlugins ?? []).filter((p) => !attenduPlugins.has(p));
  const reel = { skills: reelSkills ?? null, plugins: reelPlugins ?? null };
  if (skillsEnTrop.length === 0 && pluginsEnTrop.length === 0) {
    return { ...base, verdict: VERDICT.MATCH, reel, detail: "aucun skill/plugin hors baseline U declare" };
  }
  const parts = [];
  if (skillsEnTrop.length) parts.push(`skills hors baseline U declare : [${skillsEnTrop.join(", ")}]`);
  if (pluginsEnTrop.length) parts.push(`plugins hors baseline U declare : [${pluginsEnTrop.join(", ")}]`);
  return { ...base, verdict: VERDICT.DIVERGENCE, reel, detail: parts.join(" ; ") };
}

/**
 * Orchestre les dimensions du SOCLE v1 (D1 modele, D2 effort, D3 MCP) plus
 * D4/D5 gates sur la baseline. D6 (activite/peer-messages) est l'extension
 * suivante, hors socle. Retourne un tableau ordonne de verdicts par dimension.
 *
 * @param {object} p
 * @param {object} p.declare  { model, effort, mcp:[], tools:[], skills:[], plugins:[] }
 * @param {object} p.reel     { usage, effort, mcp, tools, skills, plugins }  (introspection runtime)
 * @param {object|null} p.baseline
 * @param {object} [p.capacite]  capaciteEffort du modele reel
 */
export function reconcilier({ declare = {}, reel = {}, baseline = null, capacite } = {}) {
  return [
    reconcilierModele({ declared: declare.model ?? null, usage: reel.usage ?? null }),
    reconcilierEffort({ declared: declare.effort ?? null, applied: reel.effort ?? null, capacite }),
    reconcilierMcp({
      declared: declare.mcp ?? [],
      reel: reel.mcp ?? null,
      baseline,
      raisonReel: reel.mcpRaison ?? null,
    }),
    reconcilierOutils({ baseline, declaredTools: declare.tools ?? [], mcpTools: declare.mcpTools ?? [], reel: reel.tools ?? null }),
    reconcilierSkillsPlugins({ baseline, declaredSkills: declare.skills ?? [], declaredPlugins: declare.plugins ?? [], reelSkills: reel.skills ?? null, reelPlugins: reel.plugins ?? null }),
  ];
}
