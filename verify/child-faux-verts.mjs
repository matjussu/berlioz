// Doublure d'enfant pour le VECTEUR des faux-verts du Lot 2
// (verify/faux-verts-modele-quota.verif.mjs).
//
// Elle produit, en un seul demarrage, sans session SDK ni quota reel :
//  - un system/init dont `model` est l'ECHO de la requete (system/init.model) ;
//  - un result dont la cle `modelUsage` est le modele REELLEMENT monte, DIFFERENT
//    de l'echo -> D5 doit montrer le reel, pas l'echo ;
//  - un rate_limit_event five_hour MESURE (contrat stable) -> un vrai % ;
//  - un quota-amorce seven_day_opus (usage_EXPERIMENTAL, API instable) -> une
//    fenetre AMORCEE, qui doit se rendre NON MESUREE, jamais un %.
//
// Format exact du flux tel que agent-child le passe-plat (`{type:"stream",
// payload: msg}`) pour les messages SDK, et les IPC de controle (`quota-amorce`)
// tels que le superviseur les attend (supervisor.mjs).
//
// Instrument de verification uniquement : chargee seulement si ROSTER_CHILD_PATH
// la designe. Aucune valeur affichee en usage ne depend d'elle.

export const ECHO = "claude-demande-echo"; // system/init.model = echo de la requete
export const REEL = "claude-monte-reel"; // cle de result.modelUsage = modele monte
export const AMORCE_TYPE = "seven_day_opus";
export const AMORCE_UTIL = 88;
export const MESURE_TYPE = "five_hour";
export const MESURE_UTIL = 50;

function emettre() {
  process.send?.({ type: "ready" });
  process.send?.({ type: "session", sessionId: "faux-verts" });

  // D5 : l'echo (system/init.model) puis le reel (cle modelUsage), differents.
  process.send?.({
    type: "stream",
    payload: { type: "system", subtype: "init", session_id: "faux-verts", model: ECHO },
  });
  process.send?.({
    type: "stream",
    payload: {
      type: "result",
      subtype: "success",
      modelUsage: { [REEL]: { outputTokens: 120, inputTokens: 20 } },
    },
  });

  // QUOTA : une fenetre MESUREE (rate_limit_event, contrat stable) ...
  process.send?.({
    type: "stream",
    payload: {
      type: "rate_limit_event",
      session_id: "faux-verts",
      rate_limit_info: {
        status: "allowed",
        rateLimitType: MESURE_TYPE,
        utilization: MESURE_UTIL,
        resetsAt: Math.floor(Date.now() / 1000) + 3 * 3600,
      },
    },
  });
  // ... et une fenetre AMORCEE (usage_EXPERIMENTAL), sur un AUTRE horizon.
  process.send?.({
    type: "quota-amorce",
    session_id: "faux-verts",
    payload: {
      rate_limits_available: true,
      rate_limits: { [AMORCE_TYPE]: { utilization: AMORCE_UTIL, resets_at: null } },
    },
  });

  process.send?.({ type: "idle" });
}

// Registree UNIQUEMENT quand on est un enfant forke (canal IPC present). Importee
// pour ses constantes par le vecteur, ce module ne doit alors rien ecouter.
if (typeof process.send === "function") {
  process.on("message", (msg) => {
    if (msg?.type === "start") emettre();
  });
}
