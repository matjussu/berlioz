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

/** Tours de conversation recus : ils numerotent les identifiants d'outil. */
let tours = 0;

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
  // TOUR LONG, sur demande du vecteur (lot 1c) : sans lui le tour dure ~105 ms,
  // et l'etat "en cours" d'une ligne de flotte ne peut pas etre observe. Nul par
  // defaut : les vecteurs qui ne le posent pas gardent le tour court.
  await dodo(Number(process.env.BERLIOZ_CHILD_TOUR_MS || 0));
  process.send?.({ type: "stream", payload: { type: "result" } });
  process.send?.({ type: "idle" });
});
