// Vecteur OCTROI DU DROIT D'AGIR PAR LE VRAI GESTE BUREAU.
//
// Le moteur savait deja accorder / retirer le droit d'agir (accorderAgir /
// retirerAgir), et la frontiere LIRE/AGIR est couverte cote mobile. Mais AUCUN
// geste bureau ne le declenchait : recette-tailnet notait "pas encore de bouton
// bureau", l'octroi se faisait par un fichier-signal a la main. Lecon repetee :
// "le moteur repond" n'est pas "l'utilisateur peut declencher".
//
// Ce vecteur part de l'ECRAN (panneau Vue mobile) : clic "Accorder le droit
// d'agir" sur un appareil appaire, puis on lit l'effet REEL - une requete
// mobile /api/agents avec le jeton de cet appareil renvoie peut_agir=true. Puis
// on REPREND (retirer) et on prouve la CESSATION de l'effet, et l'EXPIRATION
// (le TTL se consomme seul, sans revocation). La garde tient : un appareil
// revoque ne peut pas etre accorde, meme par le verbe.
//
// Falsification par REJEU (les composants React sont bundles ; git-stash du
// cablage onClick -> le clic devient no-op, l'octroi echoue -> ce vecteur
// rougit). Plus une garde mesuree ici (revoque -> {ok:false}).
//
// Usage : node verify/mobile-octroi-agir-ui.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirReglage } from "./portes.mjs";

const { check, done } = makeCheck();
const RACINE = process.cwd();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-octroi-agir-"));
fs.mkdirSync("verify/captures", { recursive: true });

const { ouvrirAppairage, appairer, etatAppairage } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));

const APPAREILS = path.join(WS, "services", "mobile", "appareils.json");
const lireAppareils = () => JSON.parse(fs.readFileSync(APPAREILS, "utf8")).appareils;
const ecrireAppareils = (appareils) => {
  const data = JSON.parse(fs.readFileSync(APPAREILS, "utf8"));
  data.appareils = appareils;
  fs.writeFileSync(APPAREILS, JSON.stringify(data, null, 2));
};

// ---- Decor moteur : un VRAI appairage (jeton issu du moteur), LECTURE seule ----
const { code } = ouvrirAppairage(WS);
const app = appairer(WS, { code, appareil: { nom: "telephone de Matteo" } });
const JETON = app.jeton;
const DEV = etatAppairage(WS).appareils[0];

// ---- Effet REEL cote mobile : la meme /api/agents que le telephone appelle ----
const portMobile = await freePort(4601);
const srvMobile = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  etatAgents: () => [],
  sentinelleUrl: null,
});
await new Promise((r) => srvMobile.listen(portMobile, "127.0.0.1", r));
const peutAgirMobile = async () => {
  const r = await fetch(`http://127.0.0.1:${portMobile}/api/agents`, {
    headers: { "x-roster-appareil": JETON },
  });
  return Boolean((await r.json()).peut_agir);
};

// ---- dev-bridge : le VRAI moteur derriere le bureau (comme regles-ui) ----
try { execSync("fuser -k 8790/tcp 2>/dev/null"); } catch { /* libre */ }
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: path.resolve("sidecar/test/spy-child.mjs") },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
  bridge.stdout.on("data", (d) => { if (String(d).includes("ws://")) { clearTimeout(t); resolve(); } });
});

// Appel ephemere au dev-bridge (mono-client : ouvrir, demander, refermer).
async function rpcEphemere(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", () => j(new Error("bridge injoignable"))); });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 10_000);
      ws.addEventListener("message", (e) => {
        for (const l of String(e.data).split("\n").filter(Boolean)) {
          let m; try { m = JSON.parse(l); } catch { continue; }
          if (m.id === 1) { clearTimeout(t); m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec")); }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally { ws.close(); }
}

const srv = await startPreview({ command: "./node_modules/.bin/vite --port {port} --strictPort" });
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- P0 : depart LECTURE seule (frontiere fermee) ----------
  check((await peutAgirMobile()) === false, "P0: avant tout geste, /api/agents renvoie peut_agir=false (lecture seule)");
  await ouvrirReglage(s.page, "mobile");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("appareils autorisés"), { timeout: 30_000 });
  const av = await s.page.evaluate(() => document.body.innerText);
  check(/telephone de Matteo/.test(av) && /Lecture seule/.test(av), "P0: l'appareil appaire s'affiche en Lecture seule");
  // Depuis le lot droit-permanent, l'octroi temporel est le bouton "Accorder
  // 12 h" (l'illimite a le sien). Ce vecteur teste le TEMPOREL.
  check(/Accorder 12\s?h/.test(av), "P0: le bouton d'octroi temporel est present (le geste existe cote bureau)");
  await s.page.screenshot({ path: "verify/captures/octroi-lecture-seule.png" });

  // ---------- P1 : ACCORDER par le clic -> effet mobile REEL ----------
  await s.page.click("button:has-text('Accorder 12 h')");
  let t0 = Date.now();
  while (!lireAppareils()[0].agir_jusqu_a && Date.now() - t0 < 15_000) await s.page.waitForTimeout(200);
  check(Boolean(lireAppareils()[0].agir_jusqu_a), "P1: le clic pose agir_jusqu_a sur le disque du moteur");
  check((await peutAgirMobile()) === true, "P1: EFFET REEL - /api/agents renvoie desormais peut_agir=true (les boutons apparaissent au telephone)");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("peut agir jusqu"), { timeout: 10_000 });
  await s.page.screenshot({ path: "verify/captures/octroi-accorde.png" });

  // ---------- P2 (c3) : RETIRER -> CESSATION de l'effet ----------
  await s.page.click("button:has-text('Retirer le droit d’agir'), button:has-text(\"Retirer le droit d'agir\")");
  t0 = Date.now();
  while (lireAppareils()[0].agir_jusqu_a && Date.now() - t0 < 15_000) await s.page.waitForTimeout(200);
  check(!lireAppareils()[0].agir_jusqu_a, "P2: le clic Retirer efface agir_jusqu_a sur le disque");
  check((await peutAgirMobile()) === false, "P2: l'effet a CESSE - /api/agents repasse peut_agir=false (on sait REPRENDRE, pas juste donner)");

  // ---------- P3 (c4) : EXPIRATION - le TTL se consomme seul ----------
  // On reaccorde, puis on force agir_jusqu_a DANS LE PASSE : sans revocation
  // explicite, le droit doit s'eteindre. Un octroi qui survivrait a son TTL
  // agirait en silence - l'etat ne survit pas a son evenement.
  const ap = lireAppareils();
  ap[0].agir_jusqu_a = new Date(Date.now() - 60_000).toISOString();
  ecrireAppareils(ap);
  check((await peutAgirMobile()) === false, "P3: agir_jusqu_a dans le passe -> peut_agir=false SANS revocation (le TTL se consomme seul)");

  // ---------- P4 (garde) : un appareil REVOQUE ne peut pas etre accorde ----------
  const ap2 = lireAppareils();
  ap2[0].agir_jusqu_a = null; // repart LECTURE seule : l'absence d'octroi apres l'attaque devient lisible
  ap2[0].revoque = true;
  ecrireAppareils(ap2);
  const refuse = await rpcEphemere("mobile.agir.accorder", { id: DEV.id }).catch((e) => ({ ok: false, err: String(e) }));
  check(refuse?.ok === false, "P4: accorder un appareil REVOQUE est REFUSE ({ok:false}) - un geste n'accorde pas si la garde echoue");
  check(!lireAppareils()[0].agir_jusqu_a, "P4: et rien n'a ete pose - la garde tient au niveau du verbe");

  check(s.consoleErrors.length === 0, `P5: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
  await new Promise((r) => srvMobile.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
