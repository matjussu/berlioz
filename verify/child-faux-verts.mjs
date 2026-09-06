// Doublure d'enfant pour le VECTEUR des faux-verts du Lot 2
// (verify/faux-verts-modele-quota.verif.mjs).
//
// Elle produit, en un seul demarrage, sans session SDK :
//  - un system/init dont `model` est l'ECHO de la requete (system/init.model) ;
//  - un result dont la cle `modelUsage` est le modele REELLEMENT monte, DIFFERENT
//    de l'echo -> D5 doit montrer le reel, pas l'echo.
//
// Le volet QUOTA de cette doublure a ete RETIRE le 06/09 : le quota ne vient
// plus d'un rate_limit_event / amorce emis par le child, mais de l'endpoint
// usage OAuth mesure cote moteur (observability/usage-oauth.mjs). Cette doublure
// ne couvre donc plus que D5.
//
// Format exact du flux tel que agent-child le passe-plat (`{type:"stream",
// payload: msg}`) pour les messages SDK.
//
// Instrument de verification uniquement : chargee seulement si ROSTER_CHILD_PATH
// la designe. Aucune valeur affichee en usage ne depend d'elle.

export const ECHO = "claude-demande-echo"; // system/init.model = echo de la requete
export const REEL = "claude-monte-reel"; // cle de result.modelUsage = modele monte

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

  process.send?.({ type: "idle" });
}

// Registree UNIQUEMENT quand on est un enfant forke (canal IPC present). Importee
// pour ses constantes par le vecteur, ce module ne doit alors rien ecouter.
if (typeof process.send === "function") {
  process.on("message", (msg) => {
    if (msg?.type === "start") emettre();
  });
}
