// Etat interne observable d'un agent.
//
// REGLE PRODUIT (Matteo via Jarvis, 20/07) : AFFICHER, NE PAS DECIDER.
//
// Contexte, quota et cout sont destines a l'AFFICHAGE, pour que
// l'UTILISATEUR decide. Aucune logique d'auto-limitation cote agent ne doit
// s'appuyer dessus : un agent qui verrait "77% de quota" et ralentirait ou
// s'arreterait de lui-meme priverait l'utilisateur de la decision ET de
// l'explication - il constaterait un agent qui traine sans savoir pourquoi.
//
// Origine : Jarvis a lu 77% de quota hebdomadaire sans base de comparaison
// et en a tire une consigne de bridage. Matteo a corrige : 70% le matin,
// 77% apres une matinee dense, la marge etait normale. Un chiffre brut sans
// point de comparaison ne fonde pas une decision de gestion, et cette
// decision n'appartient pas a l'agent.
//
// Consequence verifiable : aucune valeur de `usage`, `context` ou de cout
// ne doit apparaitre dans une condition qui modifie le comportement. Elles
// ne sont qu'accumulees et exposees.
//
// REGLE DURE DU LOT : ne rien inventer. Chaque metrique porte sa PROVENANCE
// dans un champ `source` :
//   "mesure"       le SDK la fournit telle quelle
//   "derive"       calculee a partir de mesures, formule documentee
//   "indisponible" non exposee : on ne l'affiche pas, on ne la fabrique pas
//
// Ce qui a ete MESURE le 20/07 par probe-observability.mjs (et non deduit
// de la doc, cf. l'incident canUseTool du matin) :
//   system/init  -> tools[], mcp_servers[{name,status}], slash_commands[],
//                   skills, plugins, agents, model, permissionMode
//   result       -> usage{input,output,cache_read,cache_creation},
//                   total_cost_usd, num_turns, permission_denials,
//                   modelUsage{<model>:{contextWindow, maxOutputTokens, ...}}
//   assistant    -> content[].tool_use{name,id,caller.type}
//
// Consequence heureuse : `contextWindow` est FOURNI par le SDK, par modele.
// Le denominateur du pourcentage d'occupation n'est donc ni devine ni
// declare dans une table a maintenir : il est mesure.

import { sabotaged } from "../sabotage.mjs";

/**
 * CE QUI MEURT AVEC UNE SESSION, ET CE QUI NE MEURT PAS - partition DECLAREE.
 *
 * POURQUOI CETTE TABLE EXISTE. Le 24/07, `startAgent` a appris a remettre
 * `mcp_reel` a zero au redemarrage d'un agent, avec ce motif ecrit juste
 * au-dessus : « conserver l'etat mesure sur la precedente afficherait une
 * valeur qui survit a l'evenement qui l'a produite - un souvenir presente
 * comme une mesure ».
 *
 * **Le raisonnement portait une CATEGORIE, et le code l'a applique a un seul
 * membre.** `plan` tombe dans la meme, et il survivait : un agent eteint puis
 * rallume gardait le plan de sa session precedente, rendu par `StatusBar` et
 * `Accueil` comme s'il etait courant. Mesure du 02/08. Ce n'est pas un
 * commentaire faux - c'est un commentaire VRAI et sous-applique, ce qui ne
 * plante jamais et attend d'etre cite pour couvrir un cas qu'il ne couvre pas.
 *
 * Une deuxieme ligne isolee aurait reproduit le trou au troisieme champ. La
 * table le rend visible A LA LECTURE, et le vecteur `test-etat-session.mjs`
 * refuse tout champ d'`emptyState` qui n'y figure pas - donc le prochain champ
 * mesure force son auteur a se poser la question, au lieu de dependre de la
 * memoire de quelqu'un.
 *
 * TROIS SEAUX, et le troisieme est le plus important : il dit ce qu'on n'a PAS
 * examine, plutot que de le ranger au jugé du bon cote.
 */

/** Mesure SUR la session : redemarrer en fait un souvenir. Remis a zero. */
export const MESURES_DE_SESSION = {
  mcp_reel: "l'etat reel des serveurs MCP n'est interrogeable que sur une session vivante (arbitrage 24/07)",
  plan: "le plan TodoWrite decrit ce que l'agent comptait faire DANS cette session (mesure 02/08)",
};

/** Examine le 02/08 et deliberement CONSERVE, avec son motif. */
export const HORS_SESSION_EXAMINES = {
  slug: "identite de l'agent, pas une mesure",
  status: "etat du process, reecrit par le cycle de vie lui-meme",
};

/**
 * NI L'UN NI L'AUTRE : ces champs n'ont PAS ete examines le 02/08.
 *
 * Ils sont listes pour que la partition soit exhaustive et que le vecteur
 * puisse le prouver - pas pour affirmer qu'ils sont bien la ou ils sont. Les
 * ranger au juge dans l'un des deux seaux ci-dessus aurait ete exactement le
 * geste qui a produit le defaut : decider sans mesurer.
 *
 * Plusieurs sont vraisemblablement des mesures de session (`session_id`,
 * `model`, `usage`, `subagents`...), et `usage` porte un cout cumule dont la
 * remise a zero est une DECISION PRODUIT, pas une correction. A instruire
 * quand quelqu'un en aura besoin.
 */
export const NON_EXAMINES = [
  "session_id", "model", "model_usage", "effort_applied", "rappel", "plugins",
  "tools_available", "tools_used", "mcp_servers", "skills_available",
  "skills_used", "slash_commands_available", "slash_commands_names",
  "current_tool", "subagents", "shells", "usage", "context", "health",
];

/**
 * Remet a zero ce qui est declare mesure SUR la session.
 *
 * Appelee au demarrage d'un agent. Ne touche a rien d'autre : ce qui n'est pas
 * dans `MESURES_DE_SESSION` n'est pas efface, y compris ce qui n'a pas ete
 * examine - on ne repare pas ce qu'on n'a pas mesure.
 */
export function reinitialiserMesuresDeSession(st) {
  const neuf = emptyState(st.slug);
  for (const champ of Object.keys(MESURES_DE_SESSION)) st[champ] = neuf[champ];
  return st;
}

export function emptyState(slug) {
  return {
    slug,
    status: "stopped",
    session_id: null,
    model: null,
    // RECONCILIATION D1 (pont declare-vs-reel). Le REEL du modele = les CLES de
    // result.modelUsage (le modele que le TOUR a monte, post-resolution), et NON
    // `model` ci-dessus qui vient de system/init.model et ECHOE la requete (sonde
    // du 23/07 : inutilisable comme reel, ce serait une tautologie). Turn-
    // requiring : reste null tant qu'aucun tour result n'est arrive.
    model_usage: null, // { keys:[], primary, subtype, measured_at } | null
    // RECONCILIATION D2 : l'effort APPLIQUE, rapporte par le hook PreToolUse de
    // l'enfant ("after any silent downgrade"). Pose par le superviseur a la
    // reception du message IPC effort-applied, jamais deduit d'ici.
    effort_applied: null, // { measured:bool, level:string|null, measured_at } | null
    // RAPPEL CONTEXTUEL du dernier tour. null tant qu'aucun tour n'a eu lieu
    // (etat NON MESURE, jamais confondu avec "rien n'a ete rappele").
    rappel: null,
    // RECONCILIATION D5 : plugins charges, mesures a system/init (comme skills).
    plugins: [], // [name]
    // outillage : DISPONIBLE vs UTILISE (c'est la difference qui interesse)
    tools_available: [],
    tools_used: {}, // nom -> {count, last_at, by_subagent}
    mcp_servers: [], // [{name, status, called: bool}] - CLICHE system/init, cf mcp_reel
    // ETAT REEL DES MCP, mesure sur la session vivante (mcpServerStatus) et
    // pose par le superviseur a la reception du message IPC `mcp-etat`.
    //
    // A NE PAS CONFONDRE avec `mcp_servers` ci-dessus, qui est le cliche de
    // system/init : mesure du 24/07, ce cliche annonce ZERO connecteur ambiant
    // quatre fois sur cinq alors que huit tournent, et ne montre jamais un seul
    // serveur `connected`. Il reste expose pour l'affichage historique, il n'est
    // plus la source du reel. null = pas encore mesure, jamais "aucun serveur".
    mcp_reel: null, // { etat, serveurs|null, raison|null, stabilise_a_ms, session_id, mesure_a }
    skills_available: [],
    skills_used: {},
    slash_commands_available: 0,
    slash_commands_names: [],
    // activite
    current_tool: null, // outil en cours, null si en attente
    subagents: [], // {id, name, started_at, finished_at}
    shells: [], // {id, command, started_at, finished_at}
    // PLAN DE L'AGENT, lu dans ses appels TodoWrite.
    //
    // null = AUCUN PLAN MESURE, et c'est un etat a part entiere. TodoWrite
    // n'est pas obligatoire : un agent peut travailler sans jamais en appeler.
    // La progression est donc PRESENTE ou ABSENTE, jamais "0 sur 0" - un 0/0
    // se lirait comme "zero avancement" alors qu'on ne sait simplement rien.
    //
    // Mesure du 2026-07-26, SDK 0.3.215, sdk-tools.d.ts:813 : TodoWriteInput
    // porte todos[] avec content, status (pending|in_progress|completed) et
    // activeForm, la formulation en cours d'action REDIGEE PAR L'AGENT. Ces
    // appels transitent intacts (agent-child.mjs:1021, `process.send type
    // "stream"`, est un passe-plat du message SDK complet vers le superviseur,
    // qui appelle applyMessage - supervisor.mjs, branche msg.type === "stream").
    // Aucune convention a imposer aux agents, aucun
    // transport a modifier : c'est de la lecture.
    plan: null, // { total, faits, en_cours, etape, mesure_a, sous_agent_masque }
    // conso
    usage: {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      cost_usd: 0,
      turns: 0,
      duration_ms: 0, // Lot 4 : cumul de result.duration_ms, meme site que turns
      source: "mesure",
    },
    context: {
      // SOURCE UNIQUE (Lot 3, 25/08) : getContextUsage() du SDK, pose par
      // appliquerContexteUsage. Plus de derivation dernier-tour dans applyMessage.
      total_tokens: null, // mesure : getContextUsage().totalTokens (cumul reel)
      window: null, // mesure : getContextUsage().maxTokens
      percent: null, // mesure : getContextUsage().percentage (calcul CLI)
      source: "indisponible", // "mesure" | "indisponible"
      note: null,
      usage_detail: null, // payload getContextUsage ENTIER -> panneau /context (Lot 4)
    },
    health: {
      state: "unknown",
      last_activity_at: null,
      repeated_tool: null, // boucle anormale detectee
      issues: [],
    },
  };
}

const LOOP_THRESHOLD = Number(process.env.ROSTER_LOOP_THRESHOLD ?? 5);

/**
 * Applique un message SDK a l'etat. Retourne la liste des champs modifies
 * (pour n'emettre que des evenements utiles).
 */
export function applyMessage(st, msg) {
  const changed = new Set();
  const now = new Date().toISOString();

  if (msg.type === "system" && msg.subtype === "init") {
    st.session_id = msg.session_id ?? st.session_id;
    st.model = msg.model ?? st.model;
    st.tools_available = msg.tools ?? [];
    st.slash_commands_available = (msg.slash_commands ?? []).length;
    // NOMS des commandes, pas seulement leur nombre : sans eux, une palette
    // de commandes ne pourrait afficher qu'une liste ECRITE EN DUR, donc
    // potentiellement des commandes qui n'existent pas dans cette session.
    // Le SDK peut les donner en chaines ou en objets : on accepte les deux
    // et on ne fabrique aucune description absente.
    st.slash_commands_names = (msg.slash_commands ?? [])
      .map((c) => (typeof c === "string" ? { name: c, description: null } : {
        name: c?.name ?? String(c),
        description: c?.description ?? null,
      }))
      .filter((c) => c.name);
    st.skills_available = Array.isArray(msg.skills)
      ? msg.skills.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean)
      : [];
    // Plugins charges (D5). Le SDK peut les donner en chaines ou en objets
    // {name, path, version} : on accepte les deux et on ne garde que le nom.
    st.plugins = Array.isArray(msg.plugins)
      ? msg.plugins.map((p) => (typeof p === "string" ? p : p?.name)).filter(Boolean)
      : [];
    // status MESURE, pas suppose : le SDK dit pending / needs-auth / connected
    st.mcp_servers = (msg.mcp_servers ?? []).map((m) => ({
      name: m.name,
      status: m.status,
      called: false,
    }));
    st.health.state = "idle";
    st.health.last_activity_at = now;
    changed.add("init");
    return [...changed];
  }

  if (msg.type === "assistant") {
    for (const c of msg.message?.content ?? []) {
      if (c.type !== "tool_use") continue;
      const bySubagent = c.caller?.type && c.caller.type !== "direct";
      const entry = st.tools_used[c.name] ?? { count: 0, last_at: null, by_subagent: 0 };
      entry.count++;
      entry.last_at = now;
      if (bySubagent) entry.by_subagent++;
      st.tools_used[c.name] = entry;

      // OCCUPE : un outil est en cours. Distinguable d'un agent en attente.
      st.current_tool = { name: c.name, id: c.id, started_at: now };
      st.status = "working";
      st.health.last_activity_at = now;

      // MCP appele : le nom d'outil MCP porte son serveur (mcp__<srv>__<tool>)
      const mcpMatch = /^mcp__([^_]+(?:_[^_]+)*)__/.exec(c.name);
      if (mcpMatch) {
        const srv = st.mcp_servers.find((m) =>
          m.name.replace(/[^a-z0-9]/gi, "").toLowerCase().includes(
            mcpMatch[1].replace(/[^a-z0-9]/gi, "").toLowerCase()
          )
        );
        if (srv) srv.called = true;
      }
      // sous-agent lance
      if (c.name === "Task") {
        st.subagents.push({
          id: c.id,
          name: c.input?.subagent_type ?? c.input?.description ?? "sous-agent",
          started_at: now,
          finished_at: null,
        });
      }
      // PLAN : lecture pure des appels TodoWrite.
      //
      // Deux precautions, et la seconde est une regle de non-mensonge :
      //
      // 1. Un plan qui S'ALLONGE fait RECULER la progression (5/7 devient 5/9
      //    quand l'agent ajoute deux etapes). Ce n'est pas une anomalie, c'est
      //    le travail reel : la liste est reecrite en entier a chaque appel.
      //    On ne garde donc AUCUN maximum et on ne borne rien - on rend le
      //    dernier etat mesure, meme s'il est "moins bon" que le precedent.
      // 2. Un TodoWrite venu d'un SOUS-AGENT decrit le plan du sous-agent, pas
      //    celui de l'agent. L'ecraser afficherait le plan de quelqu'un d'autre
      //    sous le nom de l'agent. On l'ignore, et on NOMME l'angle mort au
      //    lieu de le masquer.
      if (c.name === "TodoWrite") {
        const todos = Array.isArray(c.input?.todos) ? c.input.todos : null;
        if (todos) {
          if (bySubagent) {
            st.plan = st.plan
              ? { ...st.plan, sous_agent_masque: true }
              : {
                  total: null,
                  faits: null,
                  en_cours: null,
                  etape: null,
                  mesure_a: now,
                  sous_agent_masque: true,
                };
          } else {
            const enCours = todos.find((t) => t?.status === "in_progress") ?? null;
            // Levier : le total est FIGE a sa premiere valeur des qu'il
            // grandit, donc la progression ne RECULE jamais. Un plan qui
            // s'allonge (7 puis 9 etapes) est du travail reel : l'agent a
            // decouvert deux etapes. Le masquer fabrique une monotonie qui n'a
            // pas eu lieu, et cache exactement ce que Matteo veut voir.
            const totalMesure = todos.length;
            const total = sabotaged("obs-plan-borne")
              ? Math.min(totalMesure, st.plan?.total ?? totalMesure)
              : totalMesure;
            st.plan = {
              total,
              faits: todos.filter((t) => t?.status === "completed").length,
              // `activeForm` est la formulation en cours d'action, ecrite par
              // l'agent lui-meme, en francais. C'est elle qui permet a une
              // ligne d'agent de dire "Cablage du connecteur" plutot que
              // "en cours". On ne la reformule pas, on ne la fabrique pas.
              en_cours: enCours?.activeForm ?? null,
              etape: enCours ? todos.indexOf(enCours) + 1 : null,
              mesure_a: now,
              sous_agent_masque: st.plan?.sous_agent_masque ?? false,
            };
          }
          changed.add("plan");
        }
      }

      // shell : la commande est visible, c'est ce que Matteo veut voir
      if (c.name === "Bash") {
        st.shells.push({
          id: c.id,
          command: c.input?.command ?? null,
          started_at: now,
          finished_at: null,
        });
      }
      // boucle anormale : meme outil N fois d'affilee
      st.health._lastTools = (st.health._lastTools ?? []).concat(c.name).slice(-LOOP_THRESHOLD);
      if (
        st.health._lastTools.length === LOOP_THRESHOLD &&
        new Set(st.health._lastTools).size === 1
      ) {
        st.health.repeated_tool = { tool: c.name, times: LOOP_THRESHOLD, at: now };
        if (!st.health.issues.includes("boucle-outil")) st.health.issues.push("boucle-outil");
      }
      changed.add("activity");
    }
    return [...changed];
  }

  if (msg.type === "user") {
    // un tool_result cloture l'outil en cours
    for (const c of msg.message?.content ?? []) {
      if (c.type !== "tool_result") continue;
      const sa = st.subagents.find((s) => s.id === c.tool_use_id && !s.finished_at);
      if (sa) sa.finished_at = now;
      const sh = st.shells.find((s) => s.id === c.tool_use_id && !s.finished_at);
      if (sh) sh.finished_at = now;
      if (st.current_tool?.id === c.tool_use_id) st.current_tool = null;
      changed.add("activity");
    }
    return [...changed];
  }

  if (msg.type === "result") {
    st.status = "idle";
    st.current_tool = null;
    st.health.state = msg.is_error ? "error" : "idle";
    st.health.last_activity_at = now;
    st.usage.turns += msg.num_turns ?? 0;
    // Lot 4 : duree cumulee, meme provenance que turns (le result SDK porte
    // duration_ms + num_turns top-level, sdk.d.ts:4216). Alimente le resume du
    // panneau detail-au-clic. Meme forme d'accumulation que les champs voisins.
    st.usage.duration_ms += msg.duration_ms ?? 0;

    const u = msg.usage ?? {};
    st.usage.input_tokens += u.input_tokens ?? 0;
    st.usage.output_tokens += u.output_tokens ?? 0;
    st.usage.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
    st.usage.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
    if (typeof msg.total_cost_usd === "number") st.usage.cost_usd += msg.total_cost_usd;

    // CONTEXTE. window vient de modelUsage : MESURE, pas devine.
    const mu = msg.modelUsage ?? {};

    // RECONCILIATION D1 : le REEL du modele = les CLES de modelUsage (le modele
    // effectivement monte au tour, post-resolution). On enregistre AUSSI la cle
    // PRIMAIRE (celle qui porte le gros des tokens de sortie) pour distinguer un
    // fast-model secondaire routinier du modele principal, et le `subtype` pour
    // reperer un tour en erreur (modele declare inutilisable). ATTENTION : c'est
    // volontairement decorrele de `st.model` (system/init.model = ECHO de la
    // requete) - les rapprocher rendrait D1 tautologique.
    const muKeys = Object.keys(mu);
    if (muKeys.length) {
      const primary = muKeys.reduce(
        (best, k) => ((mu[k]?.outputTokens ?? 0) > (mu[best]?.outputTokens ?? 0) ? k : best),
        muKeys[0]
      );
      st.model_usage = { keys: muKeys, primary, subtype: msg.subtype ?? null, measured_at: now };
      changed.add("model_usage");
    }

    // CONTEXTE FENETRE - SOURCE UNIQUE (Lot 3, 25/08). Le contexte ne se derive
    // PLUS ici. Il vient de getContextUsage() (methode pull du SDK), pose par
    // appliquerContexteUsage a chaque fin de tour : `totalTokens` est le CUMUL
    // REEL du contexte (prompt systeme, outils, historique, memoire), pas
    // l'occupation approchee d'un seul tour (input+cache) qui s'affichait avant
    // et sous-estimait le remplissage. `model_usage` ci-dessus reste mesure ici
    // (il sert au modele reel, Lot 2) : c'est une autre information.
    //
    // FALSIFICATION regle 9 - contexte-proxy-dernier-tour : le levier RESTAURE la
    // derivation dernier-tour retiree. La jauge affiche alors l'occupation d'UN
    // tour au lieu du cumul reel getContextUsage, et appliquerContexteUsage se
    // tait (voir plus bas) pour laisser ce proxy en place -> O5b (source
    // "mesure") rougit. C'est exactement le defaut que la source unique corrige.
    if (sabotaged("contexte-proxy-dernier-tour")) {
      const forModel = st.model && mu[st.model] ? mu[st.model] : null;
      const window = forModel?.contextWindow ?? null;
      const lastTurn =
        (u.input_tokens ?? 0) +
        (u.cache_read_input_tokens ?? 0) +
        (u.cache_creation_input_tokens ?? 0);
      st.context = {
        total_tokens: lastTurn || null,
        window,
        percent: window && lastTurn ? Math.round((lastTurn / window) * 1000) / 10 : null,
        source: "derive",
        note: "derivation dernier-tour (levier contexte-proxy-dernier-tour)",
        usage_detail: null,
      };
      changed.add("context");
    }

    changed.add("usage");
    return [...changed];
  }

  if (msg.type === "rate_limit_event") {
    if (!st.health.issues.includes("rate-limit")) st.health.issues.push("rate-limit");
    changed.add("health");
    // Le CONTENU de l'evenement (fenetre, utilisation, reinitialisation) ne
    // vit PAS ici : le quota est celui de l'abonnement, donc partage par tous
    // les agents, et le ranger dans l'etat d'un agent en ferait une valeur par
    // agent. Depuis le 06/09 il n'alimente plus AUCUN affichage : la barre haute
    // se mesure sur l'endpoint usage OAuth (observability/usage-oauth.mjs), et le
    // `rate_limit_event` du SDK ne sert plus qu'ici. Ce drapeau de sante reste,
    // parce qu'il dit autre chose : CET agent a rencontre une limite.
  }
  return [...changed];
}

/**
 * CONTEXTE FENETRE, SOURCE UNIQUE (Lot 3, 25/08). Pose `st.context` a partir de
 * la reponse de getContextUsage() (SDK, interface Query, sdk.d.ts:2403 ->
 * SDKControlGetContextUsageResponse). Methode PULL : le moteur l'appelle en fin
 * de tour (agent-child.mjs mesurerContexte) et le superviseur route le message
 * `contexte-usage` ici. Pure et testable, comme le parseur de usage-oauth.mjs.
 *
 * `percentage` vient du CLI, on ne le RE-DERIVE pas (deux calculs divergeraient).
 * `usage_detail` porte le payload ENTIER (categories, mcpTools, memoryFiles,
 * gridRows...) pour que le panneau /context (Lot 4) n'ajoute que l'affichage.
 *
 * DEGENERE : un payload sans mesure exploitable (stream absent, methode retiree,
 * reponse vide) tombe en "indisponible" (NonMesure), JAMAIS un zero affiche
 * comme mesure. FALSIFICATION regle 9 - obs-fake-context fabrique un pourcentage
 * a la place ; contexte-proxy-dernier-tour fait taire cette fonction pour laisser
 * survivre la derivation dernier-tour de applyMessage (le defaut corrige).
 *
 * @returns la liste des champs modifies (["context"] ou []), comme applyMessage.
 */
export function appliquerContexteUsage(st, payload) {
  // Sous ce levier, on ne pose RIEN : la derivation dernier-tour restauree dans
  // applyMessage survit. C'est l'etat exact d'avant la source unique.
  if (sabotaged("contexte-proxy-dernier-tour")) return [];

  const total = payload?.totalTokens;
  const max = payload?.maxTokens;
  const pct = payload?.percentage;
  const mesurable =
    typeof total === "number" && typeof max === "number" && typeof pct === "number";

  if (!mesurable) {
    if (sabotaged("obs-fake-context")) {
      // FORME DEGENEREE INTERDITE : une mesure fabriquee sans mesure.
      st.context = {
        total_tokens: total ?? 0,
        window: max ?? 200000,
        percent: pct ?? 0,
        source: "mesure",
        note: "estimation par defaut",
        usage_detail: null,
      };
      return ["context"];
    }
    st.context = {
      total_tokens: null,
      window: typeof max === "number" ? max : null,
      percent: null,
      source: "indisponible",
      note: "getContextUsage n'a pas rendu de mesure exploitable",
      usage_detail: null,
    };
    return ["context"];
  }

  st.context = {
    total_tokens: total,
    window: max,
    percent: pct,
    source: "mesure",
    note: null,
    usage_detail: payload,
  };
  return ["context"];
}

/** Vue publique : jamais de champ interne, jamais de metrique sans provenance. */
export function publicView(st) {
  const { _lastTools, ...health } = st.health;
  return {
    slug: st.slug,
    status: st.status,
    session_id: st.session_id,
    model: st.model,
    // REEL de reconciliation (pont declare-vs-reel). Exposes tels quels, sans
    // interpretation : le comparateur (reconciliation.mjs) tranche match vs
    // divergence. `model_usage` et `effort_applied` sont turn-requiring -> null
    // tant qu'aucun tour / tool-call n'a eu lieu (etat NON MESURE cote pont).
    model_usage: st.model_usage,
    effort_applied: st.effort_applied,
    rappel: st.rappel,
    busy: sabotaged("obs-never-busy") ? false : st.status === "working",
    current_tool: st.current_tool,
    subagents: {
      running: st.subagents.filter((s) => !s.finished_at),
      finished: st.subagents.filter((s) => s.finished_at).length,
    },
    shells: {
      running: st.shells.filter((s) => !s.finished_at),
      finished: st.shells.filter((s) => s.finished_at).length,
    },
    // PLAN : expose tel quel, y compris `null`. Le null est porteur - il dit
    // "aucun plan mesure", ce que l'interface doit rendre comme non mesure et
    // surtout PAS comme une barre vide, qui se lirait "zero avancement".
    // Le levier de sabotage fabrique un plan complet la ou il n'y en a aucun :
    // c'est exactement le mensonge que le vecteur de falsification doit voir.
    plan: sabotaged("obs-plan-invente")
      ? { total: 9, faits: 9, en_cours: "Finalisation", etape: 9, mesure_a: null, sous_agent_masque: false }
      : st.plan,
    tooling: {
      tools_available: st.tools_available.length,
      // NOMS des outils et skills disponibles. Deja mesures (message
      // system/init du SDK) : on cessait simplement de les transmettre, et
      // l'interface ne pouvait donc pas opposer "utilise" a "disponible".
      // Champs ADDITIFS - le compte reste un nombre pour les vecteurs O1.
      //
      // ATTENTION, propriete importante pour l'affichage : ces listes sont
      // une MESURE DE SESSION, pas une configuration. Elles n'existent
      // qu'apres le demarrage d'un agent. Pour un agent arrete, elles
      // decrivent la DERNIERE session observee - d'ou `measured_at`, que
      // l'interface doit afficher plutot que de les presenter comme l'etat
      // courant de la configuration.
      tools_available_names: [...st.tools_available],
      skills_available_names: [...st.skills_available],
      measured_at: st.health.last_activity_at,
      tools_used: sabotaged("obs-tools-all-used")
        ? st.tools_available.map((name) => ({ name, count: 1, last_at: null, by_subagent: 0 }))
        : Object.entries(st.tools_used).map(([name, v]) => ({ name, ...v })),
      mcp_servers: st.mcp_servers,
      mcp_called: st.mcp_servers.filter((m) => m.called).map((m) => m.name),
      // Le REEL, distinct du cliche. Expose tel quel, avec son etat : l'ecran
      // doit pouvoir dire "mesure en cours" plutot que de paraitre vide, et
      // "non mesure" avec sa raison plutot que d'afficher zero.
      mcp_reel: st.mcp_reel,
      skills_available: st.skills_available.length,
      skills_used: Object.keys(st.skills_used),
      // Plugins charges (D5). Meme statut de MESURE DE SESSION que les skills :
      // n'existent qu'apres le demarrage, decrivent la derniere session pour un
      // agent arrete (cf measured_at).
      plugins_names: [...st.plugins],
      slash_commands_available: st.slash_commands_available,
      slash_commands_names: st.slash_commands_names,
      source: "mesure",
    },
    usage: st.usage,
    context: st.context,
    health,
  };
}
