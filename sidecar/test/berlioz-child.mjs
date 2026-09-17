// Doublure d'enfant pour le VECTEUR DE CAPTURE Berlioz (verify/berlioz-surfaces.verif.mjs).
//
// Pourquoi elle existe : l'enfant espion (spy-child.mjs) repond "ready" et rien
// d'autre. Le fil de conversation reste donc vide, et un fil vide ne permet pas
// de juger la seule chose que la charte impose sur cette surface : la
// compensation du monospace sur la prose longue (13-14 px, interligne 1,7,
// colonne bloquee vers 70 caracteres). On ne peut pas verifier une largeur de
// colonne sans texte qui la depasse.
//
// Elle rejoue donc un flux CANNE au format exact du SDK, tel que agent-child le
// passe-plat (`{type:"stream", payload: msg}`). Zero session SDK, zero quota.
//
// PERIMETRE : instrument de verification uniquement. Elle n'est jamais chargee
// en usage (le superviseur ne prend ce chemin que si ROSTER_CHILD_PATH la
// designe explicitement). Le texte qu'elle emet est du decor de vecteur, pas
// une mesure : aucune valeur affichee a l'ecran ne doit en dependre.

const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

// Prose deliberement longue : elle DOIT depasser 70 caracteres par ligne pour
// que la capture montre si la colonne est bloquee ou si le paragraphe court sur
// toute la largeur de la fenetre.
// Accentuee correctement : ce texte finit sur des captures montrees a Matteo,
// et un francais sans accents y passerait pour du rendu casse plutot que pour
// du decor de vecteur.
const REPONSE = [
  "J'ai relu le chemin de reprise après crash. Le journal est bien écrit à ",
  "chaque lot, mais la relecture repartait de zéro quand le fichier existait ",
  "sans contenu : `int(\"\")` levait, l'exception était avalée, et l'index ",
  "retombait à 0 sans que personne ne le voie.\n\n",
  "Le correctif tient en une ligne de garde et une valeur par défaut. J'ai ",
  "ajouté le cas du fichier vide au vecteur, parce que c'est exactement celui ",
  "qui ne plantait pas.",
];

// REPONSE MARKDOWN, pour le vecteur du lot B (verify/messages-markdown.verif.mjs).
// Elle porte le sous-ensemble a rendre (titres, gras, italique, code inline, bloc
// de code, listes, lien) ET des charges d'injection : elles DOIVENT rester du
// texte a l'ecran, jamais un element executable. `window.__xss` ne vaut 1 que si
// l'echappement a cede. Emise en deltas, comme le vrai flux, sur marqueur.
const MARKDOWN = [
  "# Rapport de lot\n\n",
  "Voici le **resume** avec du *penché* et du `total_cost_usd` en code.\n\n",
  "## Etapes\n\n",
  "- premiere puce\n- deuxieme puce avec `git add`\n- troisieme puce\n\n",
  "1. un\n2. deux\n\n",
  "```js\nconst a = 1;\nconsole.log(a);\n```\n\n",
  "Doc : [le site](https://exemple.fr/page).\n\n",
  "Injection : <script>window.__xss=1</script> ",
  '<img src=x onerror="window.__xss=1"> ',
  '<a href="#" onclick="window.__xss=1">clic</a> ',
  "et un lien piege [danger](javascript:window.__xss=1).\n",
];

/** Tours de conversation recus : ils numerotent les identifiants d'outil. */
let tours = 0;
/** Le Bash laisse ouvert par le tour en cours, ferme au tour suivant. */
let bashOuvert = null;

/** Un bloc tool_use au format exact du flux SDK. */
const outil = (id, name, input = {}, caller = null) => ({
  type: "stream",
  payload: {
    type: "assistant",
    message: {
      content: [{ type: "tool_use", id, name, input, ...(caller ? { caller } : {}) }],
    },
  },
});

/** Ferme un tool_use : sans resultat, la trace affiche tout "en cours". */
const resultat = (id) => ({
  type: "stream",
  payload: { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id }] } },
});

const todo = (content, status, activeForm) => ({ content, status, activeForm });

// Plan de sept etapes, puis de NEUF : l'agent en decouvre deux en cours de
// route. La progression RECULE, ce qui est du travail reel et doit se rendre
// sans avoir l'air casse.
const PLAN_7 = [
  todo("Lire le contrat", "completed", "Lecture du contrat"),
  todo("Sonder le SDK", "completed", "Sondage du SDK"),
  todo("Ecrire le magasin", "completed", "Écriture du magasin"),
  todo("Cabler le superviseur", "completed", "Câblage du superviseur"),
  todo("Cabler le connecteur", "in_progress", "Câblage du connecteur"),
  todo("Rendre a l'ecran", "pending", "Rendu à l'écran"),
  todo("Verifier", "pending", "Vérification"),
];
const PLAN_9 = [
  ...PLAN_7,
  todo("Ecrire la falsification", "pending", "Écriture de la falsification"),
  todo("Relire", "pending", "Relecture"),
];

process.on("message", async (msg) => {
  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    process.send?.({ type: "session", sessionId: "berlioz-capture" });

    // QUOTA. Forme exacte de SDKRateLimitEvent (sdk.d.ts:4182). Emise ici parce
    // que le vrai SDK l'emet des que l'information est connue, et qu'une seule
    // suffit a faire passer l'ecran de "non mesure" a "mesure".
    process.send?.({
      type: "stream",
      payload: {
        type: "rate_limit_event",
        session_id: "berlioz-capture",
        rate_limit_info: {
          status: "allowed",
          rateLimitType: "five_hour",
          utilization: 68,
          resetsAt: Math.floor(Date.now() / 1000) + 3 * 3600,
        },
      },
    });
    process.send?.({
      type: "stream",
      payload: {
        type: "rate_limit_event",
        session_id: "berlioz-capture",
        rate_limit_info: {
          status: "allowed",
          rateLimitType: "seven_day",
          utilization: 41,
          resetsAt: Math.floor(Date.now() / 1000) + 4 * 86400,
        },
      },
    });

    // BANDE D'ACTIVITE : de quoi montrer les TROIS motifs. Des lectures, des
    // ecritures, et une delegation - sans elle la bande serait plate pendant
    // qu'un sous-agent travaille, ce qui se lirait "arrete".
    const appels = [
      ...Array.from({ length: 9 }, (_, i) => [`tu_r${i}`, "Read", { file_path: `/x/${i}.ts` }]),
      ...Array.from({ length: 4 }, (_, i) => [`tu_w${i}`, "Edit", { file_path: `/x/${i}.ts` }]),
      ["tu_ls", "Bash", { command: "ls -la src" }],
      ["tu_rm", "Bash", { command: "rm -rf dist" }],
      ["tu_task", "Task", { subagent_type: "verificateur" }],
      // UN COMMIT, sur demande du vecteur (lot 1d) : le jalon du sismographe.
      // Absent par defaut, pour que les autres vecteurs gardent leur salve et
      // leurs captures a l'identique.
      ...(process.env.BERLIOZ_CHILD_COMMIT ? [["tu_commit", "Bash", { command: 'git add src && git commit -m "etape"' }]] : []),
    ];
    // EMISSION SYNCHRONE, SANS ATTENTE. Mesure du 26/07 : avec un `dodo` entre
    // chaque appel, la salve du demarrage arrivait a cheval sur le premier
    // message de l'utilisateur. Or l'envoi d'un message VIDE la trace d'outils
    // (nouveau tour) : selon l'instant ou la salve tombait, la trace affichee
    // gardait cinq entrees ou sept, et trois captures bougeaient a chaque
    // execution. Emise d'un bloc, la salve est entierement consommee avant que
    // la page ne puisse envoyer quoi que ce soit.
    for (const [id, nom, entree] of appels) {
      process.send?.(outil(id, nom, entree));
      process.send?.(resultat(id));
    }

    // PROGRESSION : un plan, puis le meme plan allonge.
    process.send?.(outil("tu_todo1", "TodoWrite", { todos: PLAN_7 }));
    process.send?.(resultat("tu_todo1"));
    process.send?.(outil("tu_todo2", "TodoWrite", { todos: PLAN_9 }));
    process.send?.(resultat("tu_todo2"));
    return;
  }
  if (msg.type !== "send") return;

  // LEVIER DE CRASH (ordre 2026-09-15-2106, sous-lot 3, valide par Jarvis le 15/09).
  // Un message qui porte ce marqueur fait sortir la doublure en ECHEC (code 1). Le
  // superviseur stampe alors stopped_at et pose health.state "dead" (supervisor.mjs,
  // child.on("exit")) : c'est le chemin FRONT d'un crash qu'on rend capturable -
  // « Erreur a HH:MM » sur la flotte, ecran d'erreur de la fiche. GARDE-FOU NOMME :
  // il ne prouve rien de la semantique reelle d'un crash d'agent-child. Inerte sans
  // la variable.
  const crashSi = process.env.BERLIOZ_CHILD_CRASH_SI;
  if (crashSi && String(msg.text ?? "").includes(crashSi)) process.exit(1);

  // REPONSE MARKDOWN, sur demande du vecteur (lot B, 17/09). Un message qui porte
  // ce marqueur fait repondre la doublure en Markdown avec charges d'injection,
  // sur le VRAI chemin (texte agent en deltas -> reducteur -> bulle). Inerte sans
  // la variable ; ne touche a aucun autre vecteur.
  const markdownSi = process.env.BERLIOZ_CHILD_MARKDOWN_SI;
  if (markdownSi && String(msg.text ?? "").includes(markdownSi)) {
    for (const morceau of MARKDOWN) {
      process.send?.({
        type: "stream",
        payload: {
          type: "stream_event",
          event: { type: "content_block_delta", delta: { type: "text_delta", text: morceau } },
        },
      });
      await dodo(10);
    }
    process.send?.({ type: "stream", payload: { type: "result" } });
    process.send?.({ type: "idle" });
    return;
  }

  // DES IDENTIFIANTS UNIQUES PAR TOUR, comme le vrai flux : le SDK ne reutilise
  // jamais l'identifiant d'un bloc tool_use. Ils valaient "tu_1" et "tu_2" a
  // chaque tour, et le Bash laisse ouvert s'accumulait sous le meme
  // identifiant : six tours dans une conversation donnaient six lignes a la
  // meme cle dans ActiviteEnCours (`key={s.id}`), soit 224 avertissements
  // React en console (vecteur panneau-dock, 11/09). La doublure s'ecartait du
  // reel ; le produit, lui, ne recoit jamais deux fois le meme identifiant.
  tours += 1;
  const idLu = `tu_1_t${tours}`;
  const idOuvert = `tu_2_t${tours}`;

  // LE BASH DU TOUR PRECEDENT SE TERMINE ICI (lot 2b). La doublure le laissait
  // ouvert pour toujours : au quinzieme tour, quinze commandes "en cours"
  // s'empilaient en bas du fil (ActiviteEnCours), ce qu'aucune session reelle ne
  // fait. Mesure du 11/09 : sous ce bloc, le temoin `ancrage-ignore-activite`
  // laissait le fil a 0 px du bord, la ou une doublure fraiche le laisse a
  // 104 px (cause supposee, non mesuree : l'ancrage natif du navigateur). Un seul
  // Bash ouvert a la fois, celui du tour courant.
  if (bashOuvert) process.send?.(resultat(bashOuvert));
  bashOuvert = idOuvert;

  // 1. Un outil appele, encore en cours : la trace d'outils a un element vivant.
  process.send?.({
    type: "stream",
    payload: {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: idLu, name: "Read" }] },
    },
  });
  await dodo(30);
  process.send?.({
    type: "stream",
    payload: {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: idLu }] },
    },
  });

  // 2. Un second outil laisse OUVERT : l'etat "en cours" de la trace doit se
  //    distinguer de l'etat termine, y compris en mode clair.
  process.send?.({
    type: "stream",
    payload: {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: idOuvert, name: "Bash" }] },
    },
  });

  // 3. La reponse, en deltas comme le vrai flux.
  for (const morceau of REPONSE) {
    process.send?.({
      type: "stream",
      payload: {
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: morceau } },
      },
    });
    await dodo(15);
  }
  // DES OUTILS APRES LE TEXTE, sur demande du vecteur (lot 2b) : un agent qui
  // ecrit puis appelle des outils fait grandir le fil SANS message (la trace
  // d'outils s'allonge sous sa reponse). C'est ce qui exerce l'ancrage sur le
  // bloc d'activite. Nul par defaut : les autres vecteurs gardent leur tour.
  for (let i = 0; i < Number(process.env.BERLIOZ_CHILD_OUTILS_APRES || 0); i++) {
    const id = `tu_apres_t${tours}_${i}`;
    process.send?.(outil(id, "Read", { file_path: `/x/apres-${i}.ts` }));
    await dodo(15);
    process.send?.(resultat(id));
  }
  // TOUR LONG, sur demande du vecteur (lot 1c) : sans lui le tour dure ~105 ms,
  // et l'etat "en cours" d'une ligne de flotte ne peut pas etre observe. Nul par
  // defaut : les vecteurs qui ne le posent pas gardent le tour court.
  await dodo(Number(process.env.BERLIOZ_CHILD_TOUR_MS || 0));
  // TOUR LONG POUR UN SEUL MESSAGE, sur demande du vecteur (lot 2b) : un message
  // qui contient le marqueur garde le tour ouvert avant son `result`. C'est le
  // seul moment ou le fil grandit sans qu'aucun message ne change ensuite, donc
  // la ou l'ancrage ne tient QUE par l'observation de la hauteur. Les autres
  // messages du meme vecteur gardent leur tour court.
  const marqueur = process.env.BERLIOZ_CHILD_TOUR_LONG_SI;
  if (marqueur && String(msg.text ?? "").includes(marqueur)) {
    await dodo(Number(process.env.BERLIOZ_CHILD_TOUR_LONG_MS || 2500));
  }
  // MESURES DE SESSION, sur demande du vecteur (lot 2c) : un `result` porteur de
  // ses compteurs et de son modele, puis le contexte mesure (message
  // `contexte-usage`, que l'enfant reel envoie en FIN de tour apres
  // getContextUsage, agent-child.mjs). Formats exacts du SDK. Nul par defaut :
  // les autres vecteurs gardent leur `result` vide.
  if (process.env.BERLIOZ_CHILD_MESURES === "1") {
    // Une categorie que le SDK 0.3.215 ne rend pas (sous-lot C, 16/09), sur demande du vecteur :
    // le chemin « nom brut » de la vue /context doit etre charge par un vecteur, pas seulement teste
    // en unitaire. Ses 2 000 tokens sont pris sur le libre : les sommes du decor tiennent.
    const inconnue = process.env.BERLIOZ_CHILD_CATEGORIE_INCONNUE;
    process.send?.({
      type: "stream",
      payload: {
        type: "result",
        subtype: "success",
        num_turns: 1,
        duration_ms: 12040,
        total_cost_usd: 4.82,
        usage: {
          input_tokens: 182000,
          output_tokens: 24300,
          cache_read_input_tokens: 1200000,
          cache_creation_input_tokens: 96000,
        },
        modelUsage: { "claude-opus-4-1-20250805": { outputTokens: 24300, inputTokens: 182000 } },
      },
    });
    process.send?.({
      type: "contexte-usage",
      payload: {
        totalTokens: 124000,
        maxTokens: 200000,
        rawMaxTokens: 200000,
        percentage: 62,
        model: "claude-opus-4-1-20250805",
        // FORME REELLE (sous-lot C, 16/09), relevee dans la source de getContextUsage du
        // binaire claude du SDK 0.3.215 : ordre des categories du SDK, `color` = cle de
        // theme du CLI (jamais un hex), differees `isDeferred` HORS du total, agents,
        // tampon d'autocompactage. Occupe hors differees = 124 000 = totalTokens (62 %) ;
        // occupe + tampon + libre = 200 000. `agents[].source` et `memoryFiles[].type` :
        // valeurs non relevees dans la source, gardees plausibles.
        categories: [
          { name: "System prompt", tokens: 3000, color: "promptBorder" },
          { name: "System tools", tokens: 28000, color: "inactive" },
          { name: "MCP tools", tokens: 4000, color: "cyan_FOR_SUBAGENTS_ONLY" },
          { name: "MCP tools (deferred)", tokens: 9000, color: "inactive", isDeferred: true },
          { name: "System tools (deferred)", tokens: 17600, color: "inactive", isDeferred: true },
          { name: "Custom agents", tokens: 1000, color: "permission" },
          { name: "Memory files", tokens: 18000, color: "claude" },
          { name: "Skills", tokens: 8000, color: "warning" },
          { name: "Messages", tokens: 62000, color: "purple_FOR_SUBAGENTS_ONLY" },
          { name: "Autocompact buffer", tokens: 33000, color: "inactive" },
          ...(inconnue ? [{ name: inconnue, tokens: 2000, color: "inactive" }] : []),
          { name: "Free space", tokens: inconnue ? 41000 : 43000, color: "promptBorder" },
        ],
        mcpTools: [
          { name: "send_message", serverName: "claude-peers", tokens: 1500, isLoaded: true },
          { name: "list_peers", serverName: "claude-peers", tokens: 2500, isLoaded: true },
          { name: "query-docs", serverName: "context7", tokens: 3000, isLoaded: false },
          { name: "resolve-library-id", serverName: "context7", tokens: 3000, isLoaded: false },
          { name: "read_pdf", serverName: "pdf-reader", tokens: 3000, isLoaded: false },
        ],
        agents: [
          { agentType: "code-reviewer-dev", source: "projectSettings", tokens: 600 },
          { agentType: "test-writer", source: "projectSettings", tokens: 400 },
        ],
        memoryFiles: [{ path: "CLAUDE.md", type: "project", tokens: 18000 }],
      },
    });
  } else {
    process.send?.({ type: "stream", payload: { type: "result" } });
  }
  process.send?.({ type: "idle" });
});
