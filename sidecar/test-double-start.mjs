// Vecteur : deux appels CONCURRENTS a start() ne doivent produire qu'UN
// seul spawn. Regression reelle trouvee a la premiere ouverture de la
// fenetre native : React StrictMode monte le composant deux fois, le garde
// `if (this.child)` n'etait arme qu'APRES l'await, les deux appels le
// franchissaient, le second superviseur trouvait le verrou pris et son
// `close` affichait "agent-host ferme" alors que le premier tournait.
//
// A SEC : aucun process reel, on compte les spawns sur un transport factice.
// Le mode navigateur ne pouvait pas attraper ce bug (meme connexion
// partagee) - le vecteur reproduit donc la semantique NATIVE : un spawn =
// un process.
//
// Usage : node test-double-start.mjs

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

/**
 * Reduction fidele de AgentHost : meme forme de garde, meme ordre
 * d'affectation. `dedupe` permet de retirer la parade et de verifier que le
 * vecteur SAIT echouer - sans quoi il ne prouverait rien.
 */
function fabriquerHote({ dedupe, spawnEchoue = false }) {
  const etat = { spawns: 0, child: null, starting: null };

  const doStart = async () => {
    if (etat.child) return;
    await new Promise((r) => setTimeout(r, 10)); // latence du spawn reel
    etat.spawns++;
    if (spawnEchoue) throw new Error("spawn refuse");
    etat.child = { pid: 1000 + etat.spawns };
  };

  const start = () => {
    if (!dedupe) return doStart();
    etat.starting ??= doStart().catch((e) => {
      etat.starting = null; // relache : une relance reste possible
      throw e;
    });
    return etat.starting;
  };

  return { start, etat };
}

// ---------- Le vecteur SAIT echouer (parade retiree) ----------
{
  const h = fabriquerHote({ dedupe: false });
  await Promise.all([h.start(), h.start()]);
  check(
    h.etat.spawns === 2,
    "FALSIFIABLE: sans deduplication, deux appels concurrents = 2 spawns (le bug est reproduit)"
  );
}

// ---------- La parade tient ----------
{
  const h = fabriquerHote({ dedupe: true });
  await Promise.all([h.start(), h.start()]);
  check(h.etat.spawns === 1, "DEDUP: deux appels concurrents = 1 seul spawn");

  await h.start();
  check(h.etat.spawns === 1, "DEDUP: un appel tardif ne respawn pas");
}

// ---------- Un demarrage rate ne condamne pas l'application ----------
{
  const h = fabriquerHote({ dedupe: true, spawnEchoue: true });
  await Promise.all([
    h.start().catch(() => {}),
    h.start().catch(() => {}),
  ]);
  check(h.etat.spawns === 1, "ECHEC: deux appels concurrents rates = 1 tentative");
  check(
    h.etat.starting === null,
    "ECHEC: le verrou de demarrage est RELACHE apres un echec - " +
      "sinon il survivrait a l'evenement qu'il decrit et interdirait toute relance"
  );

  // la relance doit reellement repartir
  await h.start().catch(() => {});
  check(h.etat.spawns === 2, "ECHEC: une nouvelle tentative est bien possible");
}

console.log(
  failures === 0
    ? "\nDOUBLE START : PASS (deduplique, et le verrou se relache)"
    : `\nDOUBLE START : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
