// Vecteur DROIT D'AGIR PERMANENT (ILLIMITE) PAR LE VRAI GESTE BUREAU.
//
// Ordre direct Matteo (23/07) : son telephone doit avoir un droit d'agir SANS
// timeout. Implementation : un droit PERMANENT par appareil, distinct du grant
// temporel 12h, accordable/revocable depuis le bureau. Ce vecteur part de
// l'ECRAN (panneau Vue mobile) et prouve l'effet REEL cote mobile.
//
// Ce qu'il exige, au-dela du temporel deja couvert (mobile-octroi-agir-ui) :
//   - le permanent ne s'EXPIRE PAS : peut_agir reste true AU-DELA de ce qui
//     aurait ete le TTL (mesure a maintenant + 24h > 12h) ;
//   - il reste REVOCABLE : Retirer coupe un permanent (true -> false), le filet
//     lost/stolen ;
//   - le temporel des autres appareils reste INCHANGE : un grant 12h expire
//     toujours a +24h (non-regression).
//
// Falsification par unwire (bouton "Accorder (illimite)" debranche -> P1 rouge).
//
// Usage : node verify/mobile-droit-permanent-ui.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirReglage } from "./portes.mjs";

const { check, done } = makeCheck();
const RACINE = process.cwd();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-permanent-"));
fs.mkdirSync("verify/captures", { recursive: true });

const { ouvrirAppairage, appairer, etatAppairage, appareilPeutAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));

const APPAREILS = path.join(WS, "services", "mobile", "appareils.json");
const lireAppareils = () => JSON.parse(fs.readFileSync(APPAREILS, "utf8")).appareils;
const DANS_24H = 24 * 60 * 60_000;

const { code } = ouvrirAppairage(WS);
const app = appairer(WS, { code, appareil: { nom: "telephone de Matteo" } });
const JETON = app.jeton;

const portMobile = await freePort(4611);
const srvMobile = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  etatAgents: () => [],
  sentinelleUrl: null,
});
await new Promise((r) => srvMobile.listen(portMobile, "127.0.0.1", r));
const peutAgirMobile = async () => {
  const r = await fetch(`http://127.0.0.1:${portMobile}/api/agents`, { headers: { "x-roster-appareil": JETON } });
  return Boolean((await r.json()).peut_agir);
};
// Le meme predicat que /api/agents, mais date-able : sert a prouver l'absence
// (ou la presence) d'expiration a une date future.
const peutAgirA = (maintenant) => Boolean(appareilPeutAgir(WS, JETON, { maintenant }));

try { execSync("fuser -k 8790/tcp 2>/dev/null"); } catch { /* libre */ }
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: path.resolve("sidecar/test/spy-child.mjs") },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
  bridge.stdout.on("data", (d) => { if (String(d).includes("ws://")) { clearTimeout(t); resolve(); } });
});

const srv = await startPreview({ command: "./node_modules/.bin/vite --port {port} --strictPort" });
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  await ouvrirReglage(s.page, "mobile");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("appareils autorisés"), { timeout: 30_000 });

  // ---------- Q0 : depart lecture seule, les DEUX boutons d'octroi ----------
  check((await peutAgirMobile()) === false, "Q0: avant tout geste, /api/agents peut_agir=false");
  const av = await s.page.evaluate(() => document.body.innerText);
  check(/Lecture seule/.test(av), "Q0: l'appareil est en Lecture seule");
  check(/Accorder 12\s?h/.test(av) && /Accorder \(illimité\)/.test(av), "Q0: les DEUX boutons sont offerts (12 h ET illimité)");

  // ---------- Q1 : ACCORDER ILLIMITE -> effet reel + type honnete ----------
  await s.page.click("button:has-text('Accorder (illimité)')");
  let t0 = Date.now();
  while (!lireAppareils()[0].agir_illimite && Date.now() - t0 < 15_000) await s.page.waitForTimeout(200);
  check(lireAppareils()[0].agir_illimite === true, "Q1: le clic pose agir_illimite=true sur le disque");
  check(!lireAppareils()[0].agir_jusqu_a, "Q1: et agir_jusqu_a=null (on ne melange pas les deux formes)");
  check((await peutAgirMobile()) === true, "Q1: EFFET REEL - /api/agents peut_agir=true (le telephone peut agir)");
  await s.page.waitForFunction(() => /Peut agir \(illimité\)/.test(document.body.innerText), { timeout: 10_000 });
  check(true, "Q1: l'UI affiche 'Peut agir (illimité)' - le TYPE reel, pas une fausse echeance");
  await s.page.screenshot({ path: "verify/captures/permanent-accorde.png" });

  // ---------- Q2 : PAS D'EXPIRATION - vrai au-dela du TTL ----------
  check(peutAgirA(Date.now() + DANS_24H) === true, "Q2: le permanent reste peut_agir=true a +24h (> TTL 12h) : AUCUNE expiration");

  // ---------- Q3 : REVOCABLE - Retirer coupe un permanent ----------
  await s.page.click("button:has-text('Retirer le droit d’agir'), button:has-text(\"Retirer le droit d'agir\")");
  t0 = Date.now();
  while (lireAppareils()[0].agir_illimite && Date.now() - t0 < 15_000) await s.page.waitForTimeout(200);
  check(!lireAppareils()[0].agir_illimite, "Q3: Retirer efface agir_illimite (le filet lost/stolen coupe meme l'illimite)");
  check((await peutAgirMobile()) === false, "Q3: l'effet a CESSE - /api/agents peut_agir=false apres revocation du permanent");

  // ---------- Q4 : NON-REGRESSION du temporel - il expire toujours ----------
  await s.page.click("button:has-text('Accorder 12 h'), button:has-text('Accorder 12 h')");
  t0 = Date.now();
  while (!lireAppareils()[0].agir_jusqu_a && Date.now() - t0 < 15_000) await s.page.waitForTimeout(200);
  check(Boolean(lireAppareils()[0].agir_jusqu_a) && !lireAppareils()[0].agir_illimite, "Q4: Accorder 12 h pose agir_jusqu_a (temporel), pas illimite");
  check((await peutAgirMobile()) === true, "Q4: le temporel donne peut_agir=true maintenant");
  check(peutAgirA(Date.now() + DANS_24H) === false, "Q4: mais le temporel EXPIRE a +24h (modele temporel INCHANGE, non-regression)");

  check(s.consoleErrors.length === 0, `Q5: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
  await new Promise((r) => srvMobile.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
