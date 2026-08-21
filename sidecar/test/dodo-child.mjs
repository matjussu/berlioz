// Enfant de test pour le DODO / PLAFOND / SOMMEIL (C3) : ne demarre aucune
// session SDK. Au `start`, il annonce `ready` (le superviseur le passe alors
// IDLE = eveille) et RESTE VIVANT sans rien faire. Il compte donc comme un
// agent eveille et occupe un slot, sans consommer de quota.
//
// A la suspension le superviseur lui envoie SIGTERM (kill par defaut, aucun
// handler ici) : il sort proprement. Au reveil il est refork et re-annonce
// `ready` - c'est ce respawn que le vecteur sommeil observe.

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });
});
