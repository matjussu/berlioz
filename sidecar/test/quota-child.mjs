// Doublure d'enfant pour le VECTEUR DE QUOTA (verify/quota-contraignant.verif.mjs).
//
// Elle emet LES QUATRE fenetres du contrat SDK, ce qu'aucune autre doublure ne
// fait : `berlioz-child` n'en emet que deux, et c'est exactement pour ca que le
// defaut du 26/07 n'a jamais ete vu par un vecteur. Un decor qui ne produit que
// le cas facile ne peut pas attraper une erreur de choix.
//
// LE CAS EST CONSTRUIT POUR QUE LES MAUVAISES REPONSES SOIENT DISCERNABLES.
// La fenetre contraignante (`seven_day_opus`, 98 %) arrive EN DERNIER, donc ce
// n'est pas celle qu'un code "prends la premiere" sortirait. La generique
// `seven_day` est a 1 % : c'est le chiffre exact qui s'affichait a Matteo le
// 26/07 pendant que son compte etait a 98 %. Si l'ecran affiche 1 %, le defaut
// est revenu, et le vecteur le nomme.
//
// PERIMETRE : instrument de verification uniquement. Elle n'est jamais chargee
// en usage - le superviseur ne prend ce chemin que si ROSTER_CHILD_PATH la
// designe explicitement.

const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

/** Forme exacte de SDKRateLimitEvent (sdk.d.ts:4182). */
const quota = (rateLimitType, utilization, heures) => ({
  type: "stream",
  payload: {
    type: "rate_limit_event",
    session_id: "quota-vecteur",
    rate_limit_info: {
      status: "allowed",
      rateLimitType,
      utilization,
      resetsAt: Math.floor(Date.now() / 1000) + heures * 3600,
    },
  },
});

// Ordre d'emission DELIBERE : la contraignante en dernier.
const FENETRES = [
  ["five_hour", 43, 3],
  ["seven_day", 1, 96],
  ["seven_day_sonnet", 12, 96],
  ["seven_day_opus", 98, 96],
];

process.on("message", async (msg) => {
  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    process.send?.({ type: "session", sessionId: "quota-vecteur" });
    for (const [type, utilisation, heures] of FENETRES) {
      process.send?.(quota(type, utilisation, heures));
      await dodo(10);
    }
    return;
  }
  if (msg.type !== "send") return;
  process.send?.({
    type: "stream",
    payload: {
      type: "stream_event",
      event: { type: "content_block_delta", delta: { type: "text_delta", text: "Reçu." } },
    },
  });
  process.send?.({ type: "stream", payload: { type: "result" } });
  process.send?.({ type: "idle" });
});
