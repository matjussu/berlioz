// Vecteur CANAL TELEGRAM DEPUIS LE TELEPHONE.
//
// Demande de Matteo, 31/07 a 14h49 : "Telegram est ma facon de communiquer
// avec l'agent, si ce dernier a un probleme je perds le contact sans rien
// pouvoir faire."
//
// LE PRINCIPE QU'IL A NOMME SANS LE NOMMER : le canal qui repare ne doit pas
// etre le canal casse. La page mobile ne depend pas de Telegram, elle est donc
// le bon endroit pour le reparer.
//
// CE QUE CE VECTEUR REFUSE : verifier qu'on affiche "canal configure". Le mode
// de panne classique d'un bot Telegram est une ECOUTE MORTE QUI GARDE TOUTES
// LES APPARENCES D'UN CANAL CONFIGURE - boucle endormie, ou deux ecoutes
// concurrentes sur le meme jeton. Dans les deux cas la configuration est
// parfaite et le contact est perdu. Un ecran qui dit "configure" ment au seul
// moment ou on le regarde.
//
// Usage : node verify/mobile-canaux.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer, listerAppareils, accorderAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { verdictEcoute, SEUIL_SOMMEIL_MS, PLAFOND_TOUR_MS } = await import(
  path.join(RACINE, "sidecar/src/telegram/sante.mjs")
);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-canaux-"));
ensureProject(WS, "atelier", { name: "Atelier" });

// ============ LE VERDICT, A SEC : c'est lui qui porte le lot ============
{
  const t = Date.now();
  const vivante = verdictEcoute({ running: true, lastHeartbeat: new Date(t - 5_000).toISOString(), maintenant: t });
  check(vivante.etat === "vivante", `S1: un battement recent = ecoute vivante (${vivante.etat})`);

  // LE CONTROLE QUI PORTE TOUT : `running` vaut true, et pourtant l'ecoute est
  // morte. C'est le mode de panne reel - la boucle s'endort, le drapeau reste.
  const endormie = verdictEcoute({
    running: true,
    lastHeartbeat: new Date(t - SEUIL_SOMMEIL_MS - 1_000).toISOString(),
    maintenant: t,
  });
  check(
    endormie.etat === "endormie",
    `S2: running=true MAIS battement vieux = ENDORMIE - le drapeau ne fait pas le verdict (${endormie.etat})`
  );
  check(
    /boucle ne tourne plus|autre process/i.test(endormie.raison),
    `S2: et la raison nomme les deux causes vecues (${endormie.raison.slice(0, 60)}...)`
  );

  const jamais = verdictEcoute({ running: true, lastHeartbeat: null, maintenant: t });
  check(
    jamais.etat === "non-mesuree",
    `S3: lancee mais jamais battue = NON MESUREE, ni vivante ni endormie (${jamais.etat})`
  );
  const arretee = verdictEcoute({ running: false, lastHeartbeat: null, maintenant: t });
  check(arretee.etat === "arretee", `S3: non lancee = arretee (${arretee.etat})`);

  // Le seuil DERIVE du plafond du long-poll, il n'est pas choisi.
  check(
    SEUIL_SOMMEIL_MS === 3 * PLAFOND_TOUR_MS,
    `S4: le seuil de sommeil derive du plafond du long-poll (${SEUIL_SOMMEIL_MS} = 3 x ${PLAFOND_TOUR_MS})`
  );
}

// ============ L'ECRAN ============
const CANAUX = [
  {
    slug: "tg:jarvis",
    agent: "jarvis",
    running: true,
    ecoute: verdictEcoute({ running: true, lastHeartbeat: new Date(Date.now() - 4_000).toISOString() }),
    dernier_message: new Date(Date.now() - 900_000).toISOString(),
    derniere_erreur: null,
  },
  {
    slug: "tg:dev",
    agent: "dev",
    running: true,
    ecoute: verdictEcoute({
      running: true,
      lastHeartbeat: new Date(Date.now() - SEUIL_SOMMEIL_MS - 5_000).toISOString(),
    }),
    dernier_message: null,
    derniere_erreur: {
      at: new Date(Date.now() - 60_000).toISOString(),
      stage: "conflit",
      message: "un autre process interroge ce bot sur le meme jeton (409) : les messages peuvent partir chez lui",
    },
  },
];

const relances = [];
let relanceEchoue = false;

const port = await freePort(4711);
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  etatAgents: () => [],
  listerCanaux: () => CANAUX,
  relancerCanal: (slug) => {
    if (relanceEchoue) throw new Error("jeton invalide : Telegram refuse ce bot (401)");
    relances.push(slug);
    return { ok: true, slug };
  },
  sentinelleUrl: null,
});
let s = null;
try {
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;
  const { code } = ouvrirAppairage(WS);
  const app = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  accorderAgir(WS, listerAppareils(WS)[0].id, { permanent: true });

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: app.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });
  await s.page.waitForFunction(() => document.getElementById("ouvrir-canaux") !== null, { timeout: 15_000 });
  await s.page.click("#ouvrir-canaux");
  await s.page.waitForFunction(() => document.querySelector("[data-canal]") !== null, { timeout: 15_000 });

  const ecran = await s.page.evaluate(() => document.body.innerText);
  check(
    !/canal configur/i.test(ecran),
    "E1: l'ecran n'affiche PAS 'canal configure' - une valeur non mesuree rendue comme mesuree"
  );
  check(/écoute vivante/i.test(ecran), "E1: il rend le verdict d'ecoute (vivante)");
  check(/écoute endormie/i.test(ecran), "E1: et il DISTINGUE le canal endormi, dont running vaut pourtant true");
  check(
    /Dernier message/i.test(ecran) && /il y a 15 min/i.test(ecran),
    "E2: il porte la date du dernier message"
  );
  check(
    /aucun depuis le démarrage/i.test(ecran),
    "E2: et il dit 'aucun' plutot que de laisser un vide quand rien n'est arrive"
  );
  check(
    /409/.test(ecran) && /Dernière erreur/i.test(ecran),
    "E3: il rend la derniere erreur TELLE QUE le connecteur l'a nommee (le 409 des deux ecoutes)"
  );
  await s.page.screenshot({ path: "verify/captures/mobile-b-canaux.png" });

  // ---------- G : le geste, et son echec ----------
  relances.length = 0;
  await s.page.click("[data-relancer='tg:dev']");
  let t0 = Date.now();
  while (!relances.length && Date.now() - t0 < 8000) await s.page.waitForTimeout(100);
  check(relances.includes("tg:dev"), `G1: relancer atteint le moteur (${JSON.stringify(relances)})`);

  relanceEchoue = true;
  await s.page.waitForFunction(() => document.querySelector("[data-relancer]") !== null, { timeout: 15_000 });
  relances.length = 0;
  await s.page.click("[data-relancer='tg:jarvis']");
  const ditEchec = await s.page
    .waitForFunction(() => /jeton invalide/i.test(document.body.innerText), { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(ditEchec, "G2: une relance REFUSEE se dit - pas de retour sur un ecran vert");
  check(relances.length === 0, "G2: et rien n'a abouti cote moteur (le refus est reel)");
  relanceEchoue = false;

  check(
    s.consoleErrors.every((e) => /status of 400/.test(String(e))),
    `Z: pas d'erreur console hors les 400 provoques (${s.consoleErrors.join(" | ") || "aucune"})`
  );
} finally {
  if (s) await s.close();
  await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
