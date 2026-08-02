// LES SURFACES QUI FILTRENT, ET LES DEUX TROUS QU'ELLES PORTAIENT - lot 5.
//
// CE LOT MELE DEUX NATURES sur les memes ecrans : des ORDRES et des
// ARBITRAGES. C'est defendable puisque la surface est la meme, mais un vecteur
// qui ne le dirait pas laisserait croire qu'une garantie porte sur les deux
// quand elle n'en couvre qu'un. **Chaque assertion nomme donc l'objet qu'elle
// juge**, entre crochets : [ORDRE] ou [ARBITRAGE].
//
// LE PIEGE DU LOT, ET C'EST LUI QUI COMMANDE LES LEVIERS. Sur une surface qui
// filtre, l'absence est LEGITIME : un arbitrage sans projet n'a rien a faire
// sur une page projet. Un levier qui le ferait disparaitre ne prouverait rien -
// il rougirait sur du correct. Les deux leviers font donc disparaitre un objet
// **qui aurait du PASSER le filtre** :
//
//   planning-agent-sans-ordre-muet  [ORDRE]     - un agent qui EXISTE et n'a pas
//                                                 d'ordre quitte le planning
//   projet-arbitrage-rattache-muet  [ARBITRAGE] - un arbitrage qui PORTE bien
//                                                 l'attribut projet quitte la vue
//
// ET LE CONTROLE POSITIF DU FILTRE vit dans le meme run : un arbitrage SANS
// projet doit rester absent de la vue projet, dans le run normal comme sous
// levier. Sans lui, « la vue projet filtre » serait indistinguable de « la vue
// projet perd des choses ».
//
// ZERO QUOTA.
//
// Usage : node verify/surfaces-filtrantes.verif.mjs
//   ROSTER_SABOTAGE=projet-arbitrage-rattache-muet node verify/surfaces-filtrantes.verif.mjs
//   (le levier d'affichage `planning-agent-sans-ordre-muet` est pose PAR le
//   vecteur sur le bras qui en a besoin)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  settle,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { announceSabotage } from "../sidecar/src/sabotage.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

const { MagasinArbitrages } = await import(path.join(RACINE, "sidecar/src/decisions/magasin.mjs"));
const { buildDigest, tousLesOrdres, retoursRejetes } = await import(
  path.join(RACINE, "sidecar/src/projects/aggregate.mjs")
);
const { ensureProject, listProjects } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { poserEnveloppe, enveloppe } = await import("./decor-ordres.mjs");

// ---------------------------------------------------------------------------
// LE DECOR
// ---------------------------------------------------------------------------
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-filtres-"));
ensureProject(WS, "berlioz", { name: "Berlioz" });

// LES DOSSIERS DE BUS D'ABORD. Le decor refuse de poser une enveloppe chez un
// destinataire qui n'existe pas - « le decor pose ses meubles dans une piece
// qui n'existe pas, et le vecteur mesurerait l'absence de sa propre donnee ».
// Il a raison, et c'est exactement ce qu'il vient de m'eviter.
for (const slug of ["avec-ordre", "sans-ordre", "jarvis"])
  fs.mkdirSync(path.join(WS, "agents", slug, "bus"), { recursive: true });

// [ORDRE] un ordre pour UN SEUL agent : c'est ce qui rendait l'autre invisible.
await poserEnveloppe(
  WS,
  enveloppe({
    id: "ord-1",
    ts: new Date().toISOString(),
    from: "jarvis",
    to: "avec-ordre",
    type: "order",
    payload: { order_id: "o-1", title: "Un ordre pour celui-ci", project: "berlioz" },
  })
);

// [ORDRE] un retour ORPHELIN : il ne se rattache a aucun ordre connu, donc il
// alimente le bloc « Non rattache ». C'est le cas grave - une raison de blocage
// qui n'existe pour personne.
await poserEnveloppe(
  WS,
  enveloppe({
    id: "ret-orphelin",
    ts: new Date().toISOString(),
    from: "avec-ordre",
    to: "jarvis",
    type: "order-blocked",
    // `reason`, pas `raison` : c'est le CONTRAT (`CONTRACT.md`, order-blocked
    // porte `{order_id, reason}`) et c'est ce que le moteur lit. Mon premier
    // jet ecrivait le mot francais - le rejet etait bien collecte, sa raison
    // valait `null`, et l'assertion « la raison survit » rougissait sur MON
    // decor. Un test qui invente sa donnee d'entree teste son auteur.
    payload: { order_id: "o-inconnu", reason: "attend un arbitrage sur le schema" },
  })
);

const magasin = new MagasinArbitrages({ dir: path.join(WS, "services", "decisions") });
// [ARBITRAGE] rattache au projet : il DOIT passer le filtre de la vue projet.
const rattache = magasin.poser({
  agent: "sans-ordre",
  question: "Quel format pour le journal des relevements ?",
  recommandation: "JSONL, comme le reste.",
  projet: "berlioz",
  bloquant: true,
});
// [ARBITRAGE] sans projet : il doit RESTER ABSENT de la vue projet. C'est le
// controle positif du filtre - sans lui, « la vue filtre » et « la vue perd »
// seraient indistinguables.
const orphelin = magasin.poser({
  agent: "sans-ordre",
  question: "Faut-il un arbre de production separe ?",
  recommandation: "Oui, mais c'est un arbitrage de Matteo.",
});

// ---------------------------------------------------------------------------
// A - LE MOTEUR
// ---------------------------------------------------------------------------
console.log("\n--- A. ce que le moteur rend ---");

const digest = buildDigest(WS, "berlioz", { withGit: false });
check(
  (digest.arbitrages ?? []).some((a) => a.id === rattache.id),
  "A1 [ARBITRAGE] : celui qui PORTE le projet passe le filtre de la vue projet"
);
check(
  !(digest.arbitrages ?? []).some((a) => a.id === orphelin.id),
  "A2 [ARBITRAGE] : CONTROLE POSITIF DU FILTRE - celui qui n'a pas de projet reste absent, et c'est correct"
);
const rejets = retoursRejetes(WS);
check(
  rejets.count > 0 && rejets.rejets.some((r) => r.raison),
  `A3 [ORDRE] : le retour orphelin est collecte AVEC sa raison (${rejets.count})`
);

// ---------------------------------------------------------------------------
// B - LE TELEPHONE
// ---------------------------------------------------------------------------
console.log("\n--- B. le telephone ---");

const port = await freePort(4627);
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  listerOrdres: () => tousLesOrdres(WS),
  listerArbitrages: () => magasin.liste(),
  listerRejets: () => retoursRejetes(WS),
  // DEUX AGENTS, et c'est tout le point : l'un a un ordre, l'autre n'en a
  // aucun. Le second n'existait pas sur le planning avant ce lot.
  etatAgents: () => [
    { slug: "avec-ordre", name: "Avec ordre", color: "#8a7f6a", status: "idle" },
    { slug: "sans-ordre", name: "Sans ordre", color: "#7a6a8a", status: "working" },
  ],
  sentinelleUrl: null,
});
await new Promise((r) => srv.listen(port, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${port}`;
const { code } = ouvrirAppairage(WS);
const jeton = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } }).jeton;

/** Ouvre le planning du telephone et rend son texte plus ses groupes. */
async function planningMobile(sabotage = null) {
  const s = await launchPage({
    device: "mobile",
    initStorage: { roster_jeton: jeton, ...(sabotage ? { "roster:ui-sabotage": sabotage } : {}) },
  });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.goto(BASE, { waitUntil: "networkidle" });
  await s.page.waitForFunction(() => document.querySelector("#ouvrir-planning") !== null, {
    timeout: 20_000,
  });
  await s.page.click("#ouvrir-planning");
  await s.page.waitForFunction(
    () => document.querySelectorAll("[data-groupe-agent]").length >= 1,
    { timeout: 20_000 }
  );
  await settle(s.page, { extraMs: 200 });
  return {
    s,
    erreurs,
    groupes: await s.page.evaluate(() =>
      [...document.querySelectorAll("[data-groupe-agent]")].map((e) => e.dataset.groupeAgent)
    ),
    texte: await s.page.evaluate(() => document.body.innerText),
  };
}

const p1 = await planningMobile();
check(
  p1.groupes.includes("sans-ordre"),
  `B1 [ORDRE] : un agent SANS ORDRE a son groupe sur le planning (${p1.groupes.join(", ")})`
);
check(
  p1.groupes.includes("avec-ordre"),
  "B2 [ORDRE] : TEMOIN - celui qui a un ordre y est toujours, le lot n'a rien casse"
);
check(
  /Quel format pour le journal/.test(p1.texte),
  "B3 [ARBITRAGE] : son arbitrage bloquant est montre dans son groupe"
);
check(p1.erreurs.length === 0, `B4 : 0 erreur console (${p1.erreurs.length})`);
await p1.s.page.screenshot({ path: `${OUT}/planning-agent-sans-ordre.png`, fullPage: true });
await p1.s.close();

// LE LEVIER [ORDRE] : l'agent qui EXISTE et n'a pas d'ordre doit disparaitre.
const p2 = await planningMobile("planning-agent-sans-ordre-muet");
check(
  !p2.groupes.includes("sans-ordre"),
  `B5 [ORDRE] : LEVIER - sous « planning-agent-sans-ordre-muet », il disparait (${p2.groupes.join(", ")})`
);
check(
  p2.groupes.includes("avec-ordre"),
  "B6 [ORDRE] : et celui qui a un ordre reste - c'est bien l'objet SANS CLE qui se perd, pas l'ecran qui meurt"
);
await p2.s.close();

// LE BLOC « NON RATTACHE » [ORDRE], second trou du 6.1.
const s3 = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
try {
  await s3.page.goto(BASE, { waitUntil: "networkidle" });
  await s3.page.waitForFunction(
    () => document.querySelector("button.liste-projets__item[data-slug='berlioz']") !== null,
    { timeout: 20_000 }
  );
  await s3.page.click("button.liste-projets__item[data-slug='berlioz']");
  await s3.page.waitForFunction(
    () => document.querySelector('[data-section="rejets"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s3.page, { extraMs: 200 });
  const bloc = await s3.page.evaluate(
    () => document.querySelector('[data-section="rejets"]')?.innerText ?? ""
  );
  check(
    /Non rattaché/i.test(bloc),
    "B7 [ORDRE] : le bloc « Non rattaché » existe enfin sur le telephone"
  );
  check(
    /attend un arbitrage sur le schema/.test(bloc),
    "B8 [ORDRE] : LA RAISON SURVIT AU REJET - sans elle on saurait qu'on a perdu quelque chose sans savoir quoi"
  );
  const arbitragesProjet = await s3.page.evaluate(
    () => document.querySelector('[data-section="arbitrages"]')?.innerText ?? ""
  );
  check(
    /Quel format pour le journal/.test(arbitragesProjet),
    "B9 [ARBITRAGE] : la page projet montre celui qui porte son projet"
  );
  check(
    !/arbre de production separe/.test(arbitragesProjet),
    "B10 [ARBITRAGE] : CONTROLE POSITIF DU FILTRE - celui sans projet n'y est pas, et c'est correct"
  );
  await s3.page.screenshot({ path: `${OUT}/projet-non-rattache.png`, fullPage: true });
} finally {
  await s3.close().catch(() => {});
}

await new Promise((r) => srv.close(r));

// ---------------------------------------------------------------------------
// C - LE BUREAU
//
// Sans ce bras, le rendu du bureau et son levier seraient une surface qu'aucun
// vecteur ne charge : le code existerait, personne ne l'aurait jamais execute.
// ---------------------------------------------------------------------------
console.log("\n--- C. le bureau ---");

const { spawn, execSync } = await import("node:child_process");
const { startPreview, gotoWithRetry } = await import(
  "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs"
);

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  cwd: RACINE,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ROSTER_CHILD_PATH: path.join(RACINE, "sidecar/test/berlioz-child.mjs"),
  },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 15_000);
  pont.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

/** Appel du moteur par le pont. */
async function rpc(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

// LES DEUX AGENTS EXISTENT POUR LE MOTEUR, pas seulement sur le disque. Le
// decor avait cree leurs dossiers de bus a la main - suffisant pour poser une
// enveloppe, insuffisant pour que `agent.list` les connaisse. La ligne du
// planning affichait alors le SLUG au lieu du nom, et mon assertion cherchait
// le nom : elle rougissait sur mon decor, pas sur le produit.
await rpc("agent.create", { slug: "avec-ordre", name: "Avec ordre" });
await rpc("agent.create", { slug: "sans-ordre", name: "Sans ordre" });

const vite = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});

/** Ouvre le planning du bureau, rend les lignes d'agent et le texte. */
async function planningBureau(sabotage = null) {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(sabotage ? { initStorage: { "roster:ui-sabotage": sabotage } } : {}),
  });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    vite.baseUrl,
    () => document.querySelector('[data-surface="accueil"], [data-surface="planning"]') !== null
  );
  await s.page.click("text=Planning");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="planning"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s.page, { extraMs: 400 });
  return {
    s,
    texte: await s.page.evaluate(
      () => document.querySelector('[data-surface="planning"]')?.innerText ?? ""
    ),
    marques: await s.page.evaluate(() =>
      [...document.querySelectorAll("[data-arbitrages-de]")].map((e) => e.dataset.arbitragesDe)
    ),
  };
}

try {
  const c1 = await planningBureau();
  check(
    /Sans ordre/i.test(c1.texte),
    "C1 [ORDRE] : l'agent sans ordre a sa ligne sur le planning du bureau"
  );
  check(
    c1.marques.includes("sans-ordre"),
    `C2 [ARBITRAGE] : sa ligne porte le marqueur d'arbitrage (${c1.marques.join(", ") || "aucun"})`
  );
  await c1.s.page.screenshot({ path: `${OUT}/planning-bureau-sans-ordre.png` });
  await c1.s.close();

  const c2 = await planningBureau("planning-agent-sans-ordre-muet");
  check(
    /Avec ordre/i.test(c2.texte),
    "C3 [ORDRE] : TEMOIN - sous levier, celui qui a un ordre reste (l'ecran n'est pas mort)"
  );
  await c2.s.close();
} finally {
  vite.stop();
  pont.kill("SIGTERM");
}

fs.rmSync(WS, { recursive: true, force: true });
done();
