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

// ---------- Le transport tombe : l'interface ne doit PLUS annoncer "pret" ----------
// Trouve au re-test de plantage en conditions app : apres kill -9 du
// superviseur, la fenetre affichait toujours "Main / pret / session xxx".
// L'agent n'existait plus. Pire que l'erreur precedente : ce mensonge-la
// rassure.
{
  /** Reduction du couple transport -> interface. */
  const fabriquerVue = ({ notifie }) => {
    const listeners = new Set();
    let vue = { status: "idle", session_id: "d4bbbfd5", pid: 4242 };
    const failPending = (reason) => {
      // (les requetes en vol sont rejetees ici dans le vrai code)
      if (notifie) for (const fn of listeners) fn({ event: "host.down", params: { reason } });
    };
    listeners.add((msg) => {
      if (msg.event === "host.down") {
        vue = { ...vue, status: "stopped", pid: null, session_id: null };
      }
    });
    return { failPending, lire: () => vue };
  };

  const sans = fabriquerVue({ notifie: false });
  sans.failPending("agent-host ferme");
  check(
    sans.lire().status === "idle" && sans.lire().session_id === "d4bbbfd5",
    "FALSIFIABLE: sans notification, l'interface annonce encore un agent pret et une session vivante (le bug est reproduit)"
  );

  const avec = fabriquerVue({ notifie: true });
  avec.failPending("agent-host ferme");
  check(avec.lire().status === "stopped", "HOST.DOWN: l'agent repasse a l'arret");
  check(
    avec.lire().session_id === null && avec.lire().pid === null,
    "HOST.DOWN: session et pid sont EFFACES - aucun reste d'un agent disparu"
  );
}

console.log(
  failures === 0
    ? "\nDOUBLE START : PASS (deduplique, et le verrou se relache)"
    : `\nDOUBLE START : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
