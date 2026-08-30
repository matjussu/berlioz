// Enfant de test pour la LIVRAISON TELEGRAM PROACTIVE d'un resultat d'automatisation.
// Aucune session SDK. Sur reception d'un `order` (bus-in), il emet un `order-done`
// dont le `summary` porte un contenu reconnaissable -> c'est ce summary que le
// supervisor doit pousser proactivement au chat appaire.

let mySlug = null;
let callId = 8000;

process.on("message", (msg) => {
  if (msg.type === "start") {
    mySlug = msg.slug ?? null;
    process.send?.({ type: "ready" });
  } else if (msg.type === "bus-in") {
    const lot = Array.isArray(msg.envelopes) ? msg.envelopes : [msg.envelope];
    for (const e of lot) {
      if (e?.type === "order" && e?.payload?.order_id) {
        // le VRAI chemin d'un agent qui livre : order-done avec reply_to sur
        // l'ordre, et un summary qui porte le contenu utile.
        process.send?.({
          type: "bus-out",
          callId: callId++,
          to: e.from, // le poste (emetteur de l'ordre d'automatisation)
          msgType: "order-done",
          payload: {
            order_id: e.payload.order_id,
            summary: `RESUME NEWS TECH livre par ${mySlug} (${e.payload.order_id})`,
          },
          replyTo: e.id,
        });
      }
    }
    process.send?.({ type: "idle" });
  }
});
