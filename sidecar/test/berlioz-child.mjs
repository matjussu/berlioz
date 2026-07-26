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

process.on("message", async (msg) => {
  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    process.send?.({ type: "session", sessionId: "berlioz-capture" });
    return;
  }
  if (msg.type !== "send") return;

  // 1. Un outil appele, encore en cours : la trace d'outils a un element vivant.
  process.send?.({
    type: "stream",
    payload: {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "tu_1", name: "Read" }] },
    },
  });
  await dodo(30);
  process.send?.({
    type: "stream",
    payload: {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "tu_1" }] },
    },
  });

  // 2. Un second outil laisse OUVERT : l'etat "en cours" de la trace doit se
  //    distinguer de l'etat termine, y compris en mode clair.
  process.send?.({
    type: "stream",
    payload: {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "tu_2", name: "Bash" }] },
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
  process.send?.({ type: "stream", payload: { type: "result" } });
  process.send?.({ type: "idle" });
});
