// Enfant de test pour le LOT VISION : aucune session SDK, zero quota. Il fait
// deux choses :
//   1. il CONSIGNE chaque bus-in verbatim (from, type, ref image du payload, et
//      surtout __vision : le champ de LIVRAISON pose par le superviseur a la
//      resolution de la ref -> c'est LUI qui prouve que l'enfant recoit les
//      PIXELS et pas une ref texte). Il consigne aussi les bus-result.
//   2. si ROSTER_TEST_FORWARD_TO est defini, quand il recoit une image ENTRANTE
//      (channel-in porteur d'une ref), il la TRANSMET a ce pair par le VRAI
//      chemin IPC bus-out - celui de l'outil bus_publish. Seules les images
//      entrantes declenchent un forward : un agent qui RECOIT un forward (type
//      info) ne le repropage pas (pas de boucle).
//
// Journal : WORKSPACE/vision-<slug>.jsonl (append).

import fs from "node:fs";
import path from "node:path";

let journal = null;
let mySlug = null;
let callId = 9000;
const forwardTo = process.env.ROSTER_TEST_FORWARD_TO || null;

function consigner(entree) {
  if (journal) fs.appendFileSync(journal, JSON.stringify(entree) + "\n");
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    mySlug = msg.slug ?? null;
    journal = path.join(msg.workspaceDir, `vision-${mySlug}.jsonl`);
    consigner({ type: "start", slug: mySlug });
    process.send?.({ type: "ready" });
  } else if (msg.type === "bus-in") {
    const lot = Array.isArray(msg.envelopes) ? msg.envelopes : [msg.envelope];
    for (const env of lot) {
      const img = env?.payload?.image;
      const v = env?.__vision;
      consigner({
        type: "bus-in",
        from: env?.from,
        etype: env?.type,
        ref: img?.ref ?? null,
        imgErr: img?.error ?? null,
        visionData: v?.data ?? null,
        visionErr: v?.error ?? null,
      });
      if (forwardTo && forwardTo !== mySlug && env?.type === "channel-in" && img?.ref) {
        process.send?.({
          type: "bus-out",
          callId: callId++,
          to: forwardTo,
          msgType: "info",
          payload: { text: "je te transmets cette image", image: { ref: img.ref } },
          replyTo: null,
        });
      }
    }
    // Fin de tour : repasse IDLE pour que le superviseur flush la file
    // (le channel-in #2 image arrive pendant qu'on traite le #1 legende).
    process.send?.({ type: "idle" });
  } else if (msg.type === "bus-result") {
    consigner({ type: "bus-result", ok: msg.ok, error: msg.error ?? null });
  } else if (msg.type === "send") {
    consigner({ type: "send" });
  }
});
