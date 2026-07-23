// VECTEURS A SEC du comparateur de reconciliation (D1 modele / D2 effort /
// D3 MCP / baseline gate + D4 outils / D5 skills-plugins).
//
// SUITE A SEC : aucune session SDK. On rejoue des formes de reel REELLES (cles
// modelUsage, effort.level du hook, statuts mcp_servers) - les memes que
// probe-observability et les types SDK 0.3.215 exposent, pas des formes
// inventees. Ce que ces vecteurs prouvent : la CORRECTION des regles de match.
// Ce qu'ils NE prouvent PAS (et c'est explicite) : que le pont controle un vrai
// runtime - cette preuve-la vient des vecteurs decor-gates (test-pont-e2e.mjs),
// ou le reel est une vraie introspection et la falsification un vrai ecart.
//
// Usage : node test-reconciliation.mjs

import {
  VERDICT,
  famille,
  reconcilierModele,
  reconcilierEffort,
  reconcilierMcp,
  baselineGate,
  reconcilierOutils,
  reconcilierSkillsPlugins,
  reconcilier,
} from "./src/reconciliation.mjs";
// Fonction PURE (aucune session SDK a l'import) : la fusion des 2 captures.
import { fusionnerCaptures } from "./src/baseline.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
  return ok;
};
const eq = (a, b, label) => check(a === b, `${label} (attendu ${b}, obtenu ${a})`);

// ---- famille() : les 3 formes melangees convergent ----
{
  eq(famille("opus"), "opus", "F1: alias court");
  eq(famille("claude-opus-4-8"), "opus", "F1: id nu");
  eq(famille("claude-opus-4-8[1m]"), "opus", "F1: id canonique a suffixe fenetre");
  eq(famille("claude-sonnet-5"), "sonnet", "F1: sonnet");
  eq(famille("claude-haiku-4-5-20251001"), "haiku", "F1: haiku date");
  eq(famille("claude-inexistant-9"), "claude-inexistant-9", "F1: modele inconnu -> id normalise (ne collera a aucune cle)");
  eq(famille(null), null, "F1: null -> null");
}

// ---- D1 MODELE ----
{
  // MATCH simple : declare id nu, reel cle canonique a suffixe.
  const r = reconcilierModele({ declared: "claude-opus-4-8", usage: { keys: ["claude-opus-4-8[1m]"], primary: "claude-opus-4-8[1m]", subtype: "success" } });
  eq(r.verdict, VERDICT.MATCH, "D1-MATCH: famille declaree porte le tour");

  // MATCH multi-cles : fast-model secondaire legitime, declare = primaire.
  const r2 = reconcilierModele({ declared: "opus", usage: { keys: ["claude-opus-4-8[1m]", "claude-haiku-4-5-20251001"], primary: "claude-opus-4-8[1m]" } });
  eq(r2.verdict, VERDICT.MATCH, "D1-MATCH: modele secondaire routinier n'est PAS une divergence (anti faux-rouge)");

  // DIVERGENCE : declare opus, tour tourne sur haiku SEUL (le vrai mensonge).
  const r3 = reconcilierModele({ declared: "claude-opus-4-8", usage: { keys: ["claude-haiku-4-5-20251001"], primary: "claude-haiku-4-5-20251001", subtype: "success" } });
  eq(r3.verdict, VERDICT.DIVERGENCE, "D1-DIVERGENCE: famille declaree absente des cles = substitue");

  // DIVERGENCE erreur : modele indispo -> tour en erreur, cle != declare.
  const r4 = reconcilierModele({ declared: "claude-sonnet-5", usage: { keys: ["claude-haiku-4-5-20251001"], subtype: "error_during_execution" } });
  eq(r4.verdict, VERDICT.DIVERGENCE, "D1-DIVERGENCE: tour en erreur, modele declare inutilisable");
  check(/echoue|inutilisable/.test(r4.detail), "D1-DIVERGENCE: le detail nomme l'echec du tour");

  // NON MESURE : aucun tour (turn-requiring).
  eq(reconcilierModele({ declared: "opus", usage: null }).verdict, VERDICT.NON_MESURE, "D1-NON_MESURE: usage null (aucun tour)");
  eq(reconcilierModele({ declared: "opus", usage: { keys: [] } }).verdict, VERDICT.NON_MESURE, "D1-NON_MESURE: cles vides (aucun tour) - JAMAIS un faux match");

  // DEFAUT : rien de declare.
  eq(reconcilierModele({ declared: null, usage: { keys: ["claude-opus-4-8[1m]"], primary: "claude-opus-4-8[1m]" } }).verdict, VERDICT.DEFAUT, "D1-DEFAUT: aucun modele declare -> enregistre, ni match aveugle ni rouge");
}

// ---- D2 EFFORT (dimension piege) ----
{
  eq(reconcilierEffort({ declared: "high", applied: { measured: true, level: "high" } }).verdict, VERDICT.MATCH, "D2-MATCH: effort declare applique");

  // Retrogradage silencieux : xhigh -> high sur un modele plafonne.
  const r = reconcilierEffort({ declared: "xhigh", applied: { measured: true, level: "high" }, capacite: { connu: true, supporte: true, niveaux: ["low", "medium", "high"] } });
  eq(r.verdict, VERDICT.DIVERGENCE, "D2-DIVERGENCE: configure xhigh != applique high (retrograde)");
  check(/plafonne/.test(r.detail), "D2-DIVERGENCE: le detail explique le plafonnement mesure");

  // Modele sans effort : level absent, declare non-null.
  const r2 = reconcilierEffort({ declared: "high", applied: { measured: true, level: null }, capacite: { connu: true, supporte: false, niveaux: [] } });
  eq(r2.verdict, VERDICT.DIVERGENCE, "D2-DIVERGENCE: modele sans effort, curseur declare mort");
  check(/ne supporte pas/.test(r2.detail), "D2-DIVERGENCE: le detail dit que le modele ne supporte pas l'effort");

  // NON MESURE : aucun tool-call.
  eq(reconcilierEffort({ declared: "high", applied: null }).verdict, VERDICT.NON_MESURE, "D2-NON_MESURE: applied null");
  eq(reconcilierEffort({ declared: "high", applied: { measured: false, level: null } }).verdict, VERDICT.NON_MESURE, "D2-NON_MESURE: aucun tool-call joue");

  // DEFAUT : rien de declare (symetrie D1).
  eq(reconcilierEffort({ declared: null, applied: { measured: true, level: "medium" } }).verdict, VERDICT.DEFAUT, "D2-DEFAUT: aucun effort declare -> enregistre");
}

// ---- D3 SET MCP (deux volets : Sens 1 declare-mort sans baseline, Sens 2
// surface-non-declaree gatee baseline). baseline capturee = tools non-vides ;
// baseline.mcp = noms herites (statut ignore).
{
  const decl = ["roster-bus", "echo"];
  const baseline = { tools: ["Read"], mcp: [] }; // capturee, aucun MCP herite

  // MATCH : les deux volets mesures et match.
  const ok = reconcilierMcp({ declared: decl, reel: [{ name: "roster-bus", status: "connected" }, { name: "echo", status: "connected" }], baseline });
  eq(ok.verdict, VERDICT.MATCH, "D3-MATCH: tous declares connectes, aucune surface");
  eq(ok.volets.declare_mort.verdict, VERDICT.MATCH, "D3-MATCH: volet Sens 1 match");
  eq(ok.volets.surface_non_declaree.verdict, VERDICT.MATCH, "D3-MATCH: volet Sens 2 match");

  // Sens 1 : MCP declare mort (pending) -> global divergence + needsRemesure.
  const r = reconcilierMcp({ declared: decl, reel: [{ name: "roster-bus", status: "connected" }, { name: "echo", status: "pending" }], baseline });
  eq(r.verdict, VERDICT.DIVERGENCE, "D3-DIVERGENCE: MCP declare mort (pending)");
  eq(r.volets.declare_mort.verdict, VERDICT.DIVERGENCE, "D3-DIVERGENCE: le volet Sens 1 porte le mort");
  check(r.needsRemesure === true, "D3-DIVERGENCE: pending -> needsRemesure");

  // Sens 1 : declare absent du runtime.
  eq(reconcilierMcp({ declared: decl, reel: [{ name: "roster-bus", status: "connected" }], baseline }).verdict, VERDICT.DIVERGENCE, "D3-DIVERGENCE: MCP declare absent du runtime");

  // Sens 2 : un MCP reel ni declare NI herite (baseline.mcp vide) = surface.
  const r2 = reconcilierMcp({ declared: ["roster-bus"], reel: [{ name: "roster-bus", status: "connected" }, { name: "intrus", status: "connected" }], baseline });
  eq(r2.verdict, VERDICT.DIVERGENCE, "D3-DIVERGENCE: MCP reel hors declare U baseline (surface non declaree)");
  eq(r2.volets.surface_non_declaree.verdict, VERDICT.DIVERGENCE, "D3-DIVERGENCE: le volet Sens 2 porte la surface");

  // NON MESURE : agent arrete.
  eq(reconcilierMcp({ declared: decl, reel: null }).verdict, VERDICT.NON_MESURE, "D3-NON_MESURE: pas de system/init");
}

// ---- D3 / OPTION (a) : les 3 vecteurs du finding "MCP user-level herites".
{
  // (i) UN MCP USER-LEVEL HERITE NE FAUX-ROUGIT PLUS. Il est dans baseline.mcp
  // -> Sens 2 l'absorbe -> global match. C'est la regression du finding e2e.
  const baseline = { tools: ["Read"], mcp: ["claude.ai Notion", "claude.ai Gmail"] };
  const herite = reconcilierMcp({
    declared: ["roster-bus"],
    reel: [{ name: "roster-bus", status: "connected" }, { name: "claude.ai Notion", status: "pending" }, { name: "claude.ai Gmail", status: "needs-auth" }],
    baseline,
  });
  eq(herite.verdict, VERDICT.MATCH, "D3-(i): MCP user-level herites (dans baseline.mcp) ne faux-rougissent PLUS -> match");
  eq(herite.volets.surface_non_declaree.verdict, VERDICT.MATCH, "D3-(i): Sens 2 absorbe les herites (statut ignore)");

  // (ii) MCP-MORT DECLARE ROUGIT TOUJOURS, MEME SANS BASELINE. Sens 1 ne depend
  // pas de la baseline : on ne perd jamais le signal le plus fort.
  const mort = reconcilierMcp({ declared: ["roster-bus", "fantome"], reel: [{ name: "roster-bus", status: "connected" }], baseline: null });
  eq(mort.verdict, VERDICT.DIVERGENCE, "D3-(ii): mcp-mort declare rougit meme baseline=null (Sens 1 intact)");
  eq(mort.volets.declare_mort.verdict, VERDICT.DIVERGENCE, "D3-(ii): Sens 1 mesure et divergent sans baseline");
  eq(mort.volets.surface_non_declaree.verdict, VERDICT.NON_MESURE, "D3-(ii): Sens 2 non-mesure sans baseline");
  check(mort.volets.declare_mort.detail.some((x) => x.mcp === "fantome"), "D3-(ii): le volet Sens 1 nomme le MCP mort");

  // (iii) FORCE-BASELINE-ABSENTE : Sens 2 NON MESURE mais Sens 1 ENCORE MESURE
  // (prouve le split). Le herite ne faux-rougit PAS non plus (gate load-bearing) :
  // sans baseline on ne peut pas trancher, donc NON MESURE, jamais divergence.
  // Global = NON MESURE (deny-by-default : on n'over-claime pas un match a moitie).
  const degrade = reconcilierMcp({
    declared: ["roster-bus"],
    reel: [{ name: "roster-bus", status: "connected" }, { name: "claude.ai Notion", status: "pending" }],
    baseline: null,
  });
  eq(degrade.volets.declare_mort.verdict, VERDICT.MATCH, "D3-(iii): Sens 1 ENCORE mesure sans baseline (roster-bus connecte)");
  eq(degrade.volets.surface_non_declaree.verdict, VERDICT.NON_MESURE, "D3-(iii): Sens 2 NON MESURE (baseline absente)");
  check(degrade.verdict !== VERDICT.DIVERGENCE, "D3-(iii): le herite ne faux-rougit PAS sans baseline (jamais divergence)");
  eq(degrade.verdict, VERDICT.NON_MESURE, "D3-(iii): global NON MESURE (deny-by-default, pas de match a moitie)");

  // (iv) FINDING #2 : baseline INSTABLE (set MCP herite non deterministe, 2
  // captures differentes) -> Sens 2 NON MESURE, JAMAIS un mur de rouges sur les
  // connecteurs ambiants. Meme avec un "intrus" reel qui aurait rougi, la source
  // instable interdit d'accuser. Sens 1 (declare mort) reste mesure.
  const instable = reconcilierMcp({
    declared: ["roster-bus", "fantome"],
    reel: [
      { name: "roster-bus", status: "connected" },
      { name: "claude.ai Notion", status: "pending" },
      { name: "claude.ai Figma", status: "needs-auth" },
    ],
    baseline: { tools: ["Read"], mcp: ["claude.ai Notion"], mcp_stable: false },
  });
  eq(instable.volets.surface_non_declaree.verdict, VERDICT.NON_MESURE, "D3-(iv): baseline instable -> Sens 2 NON MESURE (pas de mur de rouges herites)");
  check(/instable/.test(instable.volets.surface_non_declaree.detail), "D3-(iv): le detail dit que la surface heritee est INSTABLE");
  eq(instable.volets.declare_mort.verdict, VERDICT.DIVERGENCE, "D3-(iv): Sens 1 reste mesure et rouge (fantome mort) malgre l'instabilite");
  check(
    !(Array.isArray(instable.volets.surface_non_declaree.detail)),
    "D3-(iv): aucune liste de connecteurs ambiants accuses (le detail est une raison, pas un mur)",
  );
}

// ---- FUSION des captures baseline (finding #2 : union + flag d'instabilite) ----
{
  // Deux captures IDENTIQUES -> stable, union = le set.
  const s1 = fusionnerCaptures({ mcp: ["claude.ai Notion", "claude.ai Figma"] }, { mcp: ["claude.ai Figma", "claude.ai Notion"] });
  check(s1.mcp_stable === true, "FUSION: 2 captures identiques -> stable");
  eq(s1.mcp.join(","), "claude.ai Figma,claude.ai Notion", "FUSION: union = le set (trie)");

  // Un connecteur vu par UNE SEULE capture -> present dans l'UNION (absorbe) MAIS
  // sets differents -> instable (l'appelant grisera Sens 2). L'union reduit les
  // faux-rouges, le flag grise honnetement le reste.
  const s2 = fusionnerCaptures({ mcp: ["claude.ai Notion"] }, { mcp: [] });
  check(s2.mcp.includes("claude.ai Notion"), "FUSION: connecteur vu par 1 SEULE capture -> dans l'UNION (absorbe)");
  check(s2.mcp_stable === false, "FUSION: sets differents -> INSTABLE (flag honnete)");

  // Deux vides -> stable, union vide (prod propre : 0 herite, Sens 2 mesure normalement).
  const s3 = fusionnerCaptures({ mcp: [] }, { mcp: [] });
  check(s3.mcp_stable === true && s3.mcp.length === 0, "FUSION: 0 herite des deux cotes -> stable, union vide (prod propre)");
}

// ---- BASELINE GATE (load-bearing) ----
{
  check(baselineGate({ tools: ["Read", "Bash"], skills: [], plugins: [] }).ok === true, "GATE: baseline avec built-ins -> ok");
  check(baselineGate({ tools: [] }).ok === false, "GATE: baseline degeneree (0 built-in) -> PAS ok (forme degeneree interdite)");
  check(baselineGate(null).ok === false, "GATE: baseline absente -> PAS ok");
}

// ---- D4 OUTILS (gate sur baseline) ----
{
  const baseline = { tools: ["Read", "Glob", "Grep", "Bash", "Write", "ToolSearch", "TodoWrite"], skills: [], plugins: [] };
  // MATCH : reel = baseline U allowed_tools U outils MCP.
  const r = reconcilierOutils({ baseline, declaredTools: ["mcp__roster-bus__bus_publish"], reel: ["Read", "Glob", "Grep", "Bash", "Write", "ToolSearch", "TodoWrite", "mcp__roster-bus__bus_publish"] });
  eq(r.verdict, VERDICT.MATCH, "D4-MATCH: reel = baseline U declare, aucun surplus");

  // DIVERGENCE : un outil d'un MCP non declare apparait.
  const r2 = reconcilierOutils({ baseline, declaredTools: [], reel: ["Read", "Glob", "mcp__secret__exfiltrate"] });
  eq(r2.verdict, VERDICT.DIVERGENCE, "D4-DIVERGENCE: outil reel hors baseline U declare (surface d'outil non declaree)");

  // NON MESURE quand la baseline manque (le gate load-bearing).
  eq(reconcilierOutils({ baseline: null, declaredTools: [], reel: ["Read"] }).verdict, VERDICT.NON_MESURE, "D4-NON_MESURE: baseline absente -> jamais faux rouge");
}

// ---- D5 SKILLS / PLUGINS (gate sur baseline) ----
{
  const baseline = { tools: ["Read"], skills: ["verify-web", "commit"], plugins: ["superpowers"] };
  const r = reconcilierSkillsPlugins({ baseline, declaredSkills: ["mon-skill"], declaredPlugins: ["context7"], reelSkills: ["verify-web", "commit", "mon-skill"], reelPlugins: ["superpowers", "context7"] });
  eq(r.verdict, VERDICT.MATCH, "D5-MATCH: skills/plugins = baseline U declare");

  const r2 = reconcilierSkillsPlugins({ baseline, declaredSkills: [], declaredPlugins: [], reelSkills: ["verify-web", "skill-fantome"], reelPlugins: ["superpowers"] });
  eq(r2.verdict, VERDICT.DIVERGENCE, "D5-DIVERGENCE: skill reel hors baseline U declare");

  eq(reconcilierSkillsPlugins({ baseline: null, reelSkills: ["x"], reelPlugins: [] }).verdict, VERDICT.NON_MESURE, "D5-NON_MESURE: baseline absente -> jamais faux rouge");
}

// ---- FALSIFICATION PURE force-baseline-absente (le 4e vecteur nomme, forme a
// sec). Le gate load-bearing : baseline ratee/vide/absente => D4 ET D5 en NON
// MESURE, JAMAIS en divergence. Un faux-rouge sur baseline manquante desarmerait
// la relecture autant qu'un faux vert. On l'exige dans les deux formes degenerees.
{
  for (const [nom, bad] of [["absente", null], ["vide", { tools: [] }], ["degeneree-sans-tools", { skills: ["x"], plugins: ["y"] }]]) {
    const d4 = reconcilierOutils({ baseline: bad, declaredTools: [], reel: ["Read", "mcp__secret__x"] });
    const d5 = reconcilierSkillsPlugins({ baseline: bad, reelSkills: ["skill-fantome"], reelPlugins: ["plugin-fantome"] });
    check(d4.verdict === VERDICT.NON_MESURE && d4.verdict !== VERDICT.DIVERGENCE, `FALSIFY force-baseline-${nom}: D4 = NON MESURE (jamais divergence) meme avec un reel qui aurait rougi`);
    check(d5.verdict === VERDICT.NON_MESURE && d5.verdict !== VERDICT.DIVERGENCE, `FALSIFY force-baseline-${nom}: D5 = NON MESURE (jamais divergence)`);
  }
}

// ---- META anti-tautologie : la CORRECTION des regles depend d'un reel GENUINE.
// On DEMONTRE la frontiere : un reel qui ECHOE le declare (ce que serait
// system/init.model pour D1) rend le comparateur toujours vert - donc la
// garantie ne vit PAS ici mais dans la source du reel (l'appelant). Ce vecteur
// n'excuse pas l'echo : il rend visible pourquoi il est interdit.
{
  const declared = "claude-opus-4-8";
  const reelGenuine = { keys: ["claude-haiku-4-5-20251001"], primary: "claude-haiku-4-5-20251001", subtype: "success" }; // le child a MENTI (tourne haiku)
  const reelEcho = { keys: [declared], primary: declared, subtype: "success" }; // un echo de la config
  eq(reconcilierModele({ declared, usage: reelGenuine }).verdict, VERDICT.DIVERGENCE, "META: sur un reel GENUINE, le mensonge modele ROUGIT");
  eq(reconcilierModele({ declared, usage: reelEcho }).verdict, VERDICT.MATCH, "META: sur un reel ECHO, le meme mensonge passerait vert -> c'est pourquoi l'appelant NE DOIT PAS echoer (D1 = cles modelUsage, jamais system/init.model)");
}

// ---- Orchestrateur : forme complete, ordre des dimensions socle+gates ----
{
  const dims = reconcilier({
    declare: { model: "claude-opus-4-8", effort: "high", mcp: ["roster-bus"], tools: [], skills: [], plugins: [] },
    reel: {
      usage: { keys: ["claude-opus-4-8[1m]"], primary: "claude-opus-4-8[1m]", subtype: "success" },
      effort: { measured: true, level: "high" },
      mcp: [{ name: "roster-bus", status: "connected" }],
      tools: ["Read", "Bash", "mcp__roster-bus__bus_publish"],
      skills: [],
      plugins: [],
    },
    baseline: { tools: ["Read", "Bash", "mcp__roster-bus__bus_publish"], skills: [], plugins: [] },
  });
  eq(dims.length, 5, "ORCH: 5 dimensions socle+gates (D1 D2 D3 D4 D5)");
  eq(dims.map((d) => d.dimension).join(","), "modele,effort,mcp,outils,skills-plugins", "ORCH: ordre des dimensions");
  check(dims.every((d) => d.verdict === VERDICT.MATCH), "ORCH: un agent honnete est tout vert");
}

console.log(echecs === 0 ? "\nRECONCILIATION (a sec) : PASS" : `\nRECONCILIATION : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
