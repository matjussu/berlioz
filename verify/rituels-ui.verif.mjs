// Vecteur RITUELS PAR LES VRAIS GESTES.
//
// Le moteur est couvert par sidecar/test-rituels.mjs (R1-R8). Ici on part de
// l'ECRAN : creer (manuel nominal, programmation en option explicite,
// automatisme jamais par omission), lister, voir le retard, declencher avec
// le CHOIX DU MODE AU GESTE. Derriere chaque geste on lit l'etat REEL sur le
// disque du moteur (services/rituals/rituals.json).
//
// Usage : node verify/rituels-ui.verif.mjs
// Falsification : ROSTER_SABOTAGE=rituel-actif-par-omission
//   -> U2 doit rougir (disque ET ecran), le reste tenir.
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
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirReglage } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-rituels-ui-"));
const PROJET = "projet-test";
const FICHIER = path.join(WS, "services", "rituals", "rituals.json");

// Un run SABOTE ne doit jamais ecraser les captures nominales : ses ecrans
// montrent l'etat volontairement casse, et les relire plus tard comme preuve
// serait un mensonge d'artefact (constate le 22/07 : la capture commitee
// montrait "actif" sur un rituel que le nominal prouvait inactif).
const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-rituels-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

const lireRituels = () => {
  if (!fs.existsSync(FICHIER)) return [];
  try {
    return JSON.parse(fs.readFileSync(FICHIER, "utf8")).rituals ?? [];
  } catch {
    return [];
  }
};
const rituel = (slug) => lireRituels().find((r) => r.slug === slug) ?? null;

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS },
});

let srv = null;
let s = null;
try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });

  // Decor par le moteur, en connexion EPHEMERE (le pont est mono-client) :
  // un projet, car un rituel porte sur un projet. Le reste - creer, lister,
  // declencher - se fait a la souris, et c'est cela qui est juge.
  await (async function rpcEphemere() {
    const ws = new WebSocket("ws://localhost:8790");
    await new Promise((r, j) => {
      const t = setTimeout(() => j(new Error("ouverture du pont sans reponse")), 5_000);
      ws.addEventListener("open", () => {
        clearTimeout(t);
        r();
      });
      ws.addEventListener("error", () => {
        clearTimeout(t);
        j(new Error("pont injoignable"));
      });
    });
    try {
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("project.create sans reponse")), 10_000);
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
        ws.send(
          JSON.stringify({
            id: 1,
            method: "project.create",
            params: { slug: PROJET, name: "Projet Test" },
          })
        );
      });
    } finally {
      ws.close();
    }
  })();

  srv = await startPreview({
    command: "./node_modules/.bin/vite --port {port} --strictPort",
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- U0 : le geste existe, l'etat vide est DIT ----------
  // L'attente sur le mot "rituels" a saute : depuis la refonte du 26/07, la
  // porte est dans l'onglet Reglages, donc le mot n'apparait qu'APRES
  // l'ouverture. `ouvrirReglage` attend deja la surface Reglages puis la
  // surface visee - l'attente d'avant verifiait la presence d'un bouton de
  // colonne laterale qui n'existe plus.
  await ouvrirReglage(s.page, "rituels");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("rituels existants"),
    { timeout: 10_000 }
  );
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("aucun rituel pour l’instant."),
    { timeout: 10_000 }
  );
  check(true, "U0: le panneau Rituels s'ouvre et DIT qu'il n'y a aucun rituel");
  check(lireRituels().length === 0, "U0: le disque confirme (compteur a vide)");

  // ---------- U1 : creer un rituel MANUEL (le mode nominal) ----------
  await s.page.fill("input[aria-label='Slug du rituel']", "digest-soir");
  await s.page.fill("input[aria-label='Libellé du rituel']", "Digest du soir");
  await s.page.click("button:has-text('Créer le rituel')");
  const t0 = Date.now();
  while (!rituel("digest-soir") && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const manuel = rituel("digest-soir");
  check(Boolean(manuel), "U1: le rituel cree a l'ecran EXISTE sur le disque du moteur");
  check(manuel?.at === null, "U1: sans heure demandee, il est MANUEL (at=null)");
  check(manuel?.actif === true, "U1: manuel et actif : utilisable a la demande");
  await settle(s.page, { extraMs: 300 });
  const apresManuel = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(apresManuel.includes("manuel"), "U1: l'ecran le montre comme Manuel");

  // ---------- U2 : rituel PROGRAMME sans demande d'automatisme ----------
  // LE point du lot : l'automatisme se demande, il ne s'obtient pas par
  // omission. On programme une heure SANS cocher l'activation.
  await s.page.fill("input[aria-label='Slug du rituel']", "brief-matin");
  await s.page.fill("input[aria-label='Libellé du rituel']", "Brief du matin");
  await s.page.check("input[aria-label='Programmer une heure']");
  await s.page.fill("input[aria-label='Heure programmée']", "07:30");
  const avertissement = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /ne s’obtient pas par omission|ne s'obtient pas par omission/i.test(avertissement),
    "U2: l'ecran AVERTIT que sans activation le rituel restera inactif"
  );
  await s.page.click("button:has-text('Créer le rituel')");
  const t1 = Date.now();
  while (!rituel("brief-matin") && Date.now() - t1 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const programme = rituel("brief-matin");
  check(programme?.at === "07:30", "U2: l'heure demandee est sur le disque");
  check(
    programme?.actif === false,
    "U2: PROGRAMME SANS DEMANDE D'AUTOMATISME -> INACTIF sur le disque"
  );
  await settle(s.page, { extraMs: 300 });
  const apresProgramme = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /INACTIF \(automatisme non demandé\)/i.test(apresProgramme),
    "U2: et l'ecran le dit en toutes lettres"
  );

  // ---------- U3 : le mode ne se configure PAS a la creation ----------
  check(
    !/Rapide : données seules/i.test(apresProgramme),
    "U3: aucun choix rapide/complet dans la creation - c'est un choix du geste"
  );
  check(
    lireRituels().every((r) => !("mode" in r)),
    "U3: aucun champ mode persiste dans la config des rituels"
  );

  // ---------- U4 : le retard est VISIBLE (ritual.due consomme) ----------
  // Un rituel programme a minuit, ACTIVE explicitement, jamais reussi : du.
  await s.page.fill("input[aria-label='Slug du rituel']", "digest-du");
  await s.page.fill("input[aria-label='Libellé du rituel']", "Digest en retard");
  await s.page.check("input[aria-label='Programmer une heure']");
  await s.page.fill("input[aria-label='Heure programmée']", "00:00");
  await s.page.check("input[aria-label=\"Activer l'exécution automatique\"]");
  await s.page.click("button:has-text('Créer le rituel')");
  const t2 = Date.now();
  while (!rituel("digest-du") && Date.now() - t2 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    rituel("digest-du")?.actif === true,
    "U4: la demande EXPLICITE d'automatisme est honoree sur le disque"
  );
  await settle(s.page, { extraMs: 300 });
  const avecRetard = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(avecRetard.includes("en retard"), "U4: l'ecran montre le retard (ritual.due)");
  await s.page.screenshot({ path: path.join(CAPTURES, "rituels-liste.png") });

  // ---------- U5 : declencher, mode choisi AU GESTE ----------
  await s.page.click("button[aria-label='Déclencher digest-soir']");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("rapide : données seules"),
    { timeout: 10_000 }
  );
  const choix = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    choix.includes("un tour par agent"),
    "U5: le mode complet AFFICHE SON COUT au moment du choix"
  );
  check(
    rituel("digest-soir")?.last_success_at === null,
    "U5: ouvrir le choix n'execute rien - aucun marqueur avance"
  );
  await s.page.click("button[aria-label='Déclencher digest-soir en mode rapide']");
  const t3 = Date.now();
  while (!rituel("digest-soir")?.last_success_at && Date.now() - t3 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    Boolean(rituel("digest-soir")?.last_success_at),
    "U5: apres le geste rapide, le marqueur a avance sur le DISQUE"
  );
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("résultat : digest-soir"),
    { timeout: 10_000 }
  );
  const resultat = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(/mode rapide/i.test(resultat), "U5: le resultat affiche le mode reellement execute");
  await s.page.screenshot({ path: path.join(CAPTURES, "rituels-resultat.png") });

  check(s.consoleErrors.length === 0, `U6: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
