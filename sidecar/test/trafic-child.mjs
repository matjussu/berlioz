// Enfant de test pour le FIL DE VISIBILITE (C6) : ne demarre aucune session SDK.
// Au start, il annonce `ready`, puis publie UNE fois, apres un delai genereux,
// un message `info` vers un pair (env ROSTER_TRAFIC_TO), sur le VRAI chemin IPC
// `bus-out`.
//
// POURQUOI LE DELAI. Le fil est LIVE (il capte les evenements bus.message au vol)
// et le pont de dev est mono-client : si on publiait au start, la page de test
// n'aurait pas encore eu le temps de se connecter au pont et raterait
// l'evenement. Le delai laisse la page se connecter AVANT la publication, pour
// qu'elle capte le trafic en direct - la publication passe par le canal IPC de
// l'enfant, jamais par le WS de la page, donc elle ne lui vole pas le pont.

const cible = process.env.ROSTER_TRAFIC_TO;

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });
  if (!cible) return;
  setTimeout(() => {
    process.send?.({
      type: "bus-out",
      callId: 5501,
      to: cible,
      msgType: "info",
      payload: { text: "coucou" },
    });
  }, 5000);
});
