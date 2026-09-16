// Enfant de test pour la GARDE MEMOIRE (ordre 2026-09-16-1350, PR 3) : comme
// dodo-child.mjs (annonce `ready` au start, reste vivant, aucune session SDK), mais
// il met ROSTER_TEST_SORTIE_LENTE_MS (defaut 1500) a sortir sur SIGTERM. Un vrai
// agent SDK ne rend pas sa memoire en 2 ms : cette doublure ouvre la fenetre ou
// l'on peut voir si un demarrage attend la sortie effective, ou part avant.

const DELAI = Number(process.env.ROSTER_TEST_SORTIE_LENTE_MS) || 1500;

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });
});

process.on("SIGTERM", () => {
  setTimeout(() => process.exit(0), DELAI);
});
