// L'ACCORD DES DEUX SURFACES SUR LE MEME ORDRE (lot 5, 01/08).
//
// CE QU'AUCUN VECTEUR NE FAISAIT AVANT CELUI-CI : lever le BUREAU et le
// TELEPHONE dans le meme run, sur le MEME espace de travail, et exiger qu'ils
// disent la meme chose. Chacun avait ses vecteurs, chacun etait vert, et ils
// se contredisaient - le bureau affichait « 2 ouvertes » quand le telephone
// affichait « 1 ouverte », sur les memes donnees, pendant douze heures.
//
// DEUX ASSERTIONS SEPAREES PEUVENT DIVERGER SANS QUE RIEN NE ROUGISSE. C'est
// exactement le defaut repare ici, et c'est pourquoi ce vecteur ne verifie pas
// deux compteurs cote a cote : il verifie leur EGALITE.
//
// LE REPLI QU'ON A REFUSE, et il faut qu'il reste refuse : lire le digest une
// fois et verifier que les deux ecrans en derivent « logiquement ». Ce serait
// comparer la donnee a elle-meme, et ca resterait vert le jour ou une surface
// la lit de travers - c'est-a-dire le jour du defaut. Ce qui tranche, c'est ce
// qui est RENDU, aux deux endroits.
//
// ET L'EGALITE NE SUFFIT PAS. Deux surfaces qui se trompent de la MEME facon
// s'accordent parfaitement. Le vecteur exige donc aussi la valeur ATTENDUE,
// connue du decor : trois ordres, dont un clos-non-livre, un livre, un ouvert.
//
// FALSIFICATION : par rejeu sur le code fautif.
//   git stash push src/components/roster/dashboard/ProjectDashboard.tsx
//   node verify/accord-surfaces.verif.mjs   # A2 doit rougir (bureau 2, mobile 1)
//
// Usage : node verify/accord-surfaces.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  freePort,
  startPreview,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { garnir } from "./decor-tableau-bord.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-accord-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);
const { buildDigest, tousLesOrdres } = await import(
  path.join(RACINE, "sidecar/src/projects/aggregate.mjs")
);
const { previewAsset } = await import(path.join(RACINE, "sidecar/src/projects/preview.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

// UN SEUL DECOR, UN SEUL ESPACE. Si chaque surface avait le sien, on
// comparerait deux mondes et l'accord ne voudrait plus rien dire.
garnir(WS, ensureProject);

// LA VERITE DU DECOR, ecrite ici et pas deduite de ce que les ecrans rendent.
// Trois ordres : `ord-clos` (acked PUIS clos par l'humain), `ord-livre`
// (done), `ord-ouvert` (acked). Un seul est donc encore ouvert.
const ATTENDU_OUVERTES = 1;
const ATTENDU_CLOS = 1;

let bridge = null;
let srvMobile = null;
let vite = null;
let s = null;
try {
  // ---------- le BUREAU : pont de dev + serveur Vite ----------
  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* port libre */
  }
  bridge = spawn("node", [path.join(RACINE, "sidecar/src/dev-bridge.mjs")], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge : pas pret")), 15_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
  vite = await startPreview({
    command: "./node_modules/.bin/vite --port {port}",
    cwd: RACINE,
    timeoutMs: 60_000,
  });

  // ---------- le TELEPHONE : serveur mobile sur le MEME espace ----------
  srvMobile = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    listerOrdres: () => tousLesOrdres(WS),
    apercuAsset: (slug, chemin) => previewAsset(WS, slug, chemin),
    etatAgents: () => [{ slug: "dev", name: "Dev", color: "#8a7f6a", status: "idle" }],
    sentinelleUrl: null,
  });
  const portMobile = await freePort(4671);
  await new Promise((r) => srvMobile.listen(portMobile, "127.0.0.1", r));
  const BASE_MOBILE = `http://127.0.0.1:${portMobile}`;
  const { code } = ouvrirAppairage(WS);
  const jeton = appairer(WS, { code, appareil: { nom: "telephone d'accord" } }).jeton;

  s = await launchPage({ initStorage: { roster_jeton: jeton } });

  // ---------- LE BUREAU REND SON COMPTE ----------
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await s.page.goto(vite.baseUrl);
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
    { timeout: 45_000 }
  );
  await s.page.click("[data-surface='barre-haute'] button:text-is('Projets')");
  await s.page.waitForFunction(
    () => document.querySelector("button[data-projet='plein']") !== null,
    { timeout: 20_000 }
  );
  await s.page.click("button[data-projet='plein']");
  // PRECONDITION : l'ecran juge s'est bien charge. Sans elle, une falsification
  // rougirait pour une raison etrangere - un ecran absent rend « 0 » comme un
  // ecran faux rend « 2 », et on corrigerait le mauvais defaut.
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="tableau-bord-projet"] [data-compteur="ouvertes"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s.page);
  const lireBureau = (nom) =>
    s.page.$eval(`[data-compteur="${nom}"]`, (e) => Number(e.textContent.match(/\d+/)?.[0]));
  const bureauOuvertes = await lireBureau("ouvertes");
  const bureauClos = await lireBureau("clos").catch(() => null);

  check(
    Number.isInteger(bureauOuvertes),
    `A0 (precondition): le tableau de bord du BUREAU s'est charge et rend un compte (${bureauOuvertes})`
  );

  // ---------- LE TELEPHONE REND SON COMPTE ----------
  await s.page.setViewportSize({ width: 390, height: 844 });
  await s.page.goto(BASE_MOBILE);
  await s.page.waitForFunction(
    () => document.querySelector("button.liste-projets__item[data-slug='plein']") !== null,
    { timeout: 30_000 }
  );
  await s.page.click("button.liste-projets__item[data-slug='plein']");
  await s.page.waitForFunction(
    () => document.querySelector('[data-pouls="ouvertes"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s.page);
  const lireMobile = (nom) =>
    s.page.$eval(`[data-pouls="${nom}"]`, (e) => Number(e.textContent.match(/\d+/)?.[0]));
  const mobileOuvertes = await lireMobile("ouvertes");
  const mobileClos = await lireMobile("clos");

  check(
    Number.isInteger(mobileOuvertes),
    `A1 (precondition): l'ecran projet du TELEPHONE s'est charge et rend un compte (${mobileOuvertes})`
  );

  // ---------- L'ACCORD, qui est tout l'objet du vecteur ----------
  check(
    bureauOuvertes === mobileOuvertes,
    `A2: les deux surfaces comptent le MEME nombre d'ordres ouverts ` +
      `(bureau=${bureauOuvertes}, telephone=${mobileOuvertes})`
  );
  check(
    bureauClos === mobileClos,
    `A3: les deux surfaces comptent le MEME nombre d'ordres clos ` +
      `(bureau=${bureauClos}, telephone=${mobileClos})`
  );

  // ---------- ET ELLES ONT RAISON ----------
  // L'egalite seule serait satisfaite par deux surfaces fausses de la meme
  // facon. La verite vient du DECOR, pas de ce que les ecrans affichent.
  check(
    bureauOuvertes === ATTENDU_OUVERTES,
    `A4: et le compte est JUSTE - un ordre clos-non-livre n'est pas ouvert ` +
      `(rendu=${bureauOuvertes}, attendu=${ATTENDU_OUVERTES})`
  );
  check(
    bureauClos === ATTENDU_CLOS,
    `A5: le geste de cloture est compte sur les deux surfaces ` +
      `(rendu=${bureauClos}, attendu=${ATTENDU_CLOS})`
  );

  check(s.consoleErrors.length === 0, `A6: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srvMobile) await new Promise((r) => srvMobile.close(r));
  if (vite) vite.stop();
  bridge?.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
