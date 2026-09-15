// VECTEUR "METTRE EN PAUSE" (C4, puis la pause de l'ordre 2026-09-15-2053) - le
// bouton de l'entete AgentPane.
//
// CE QUE CE VECTEUR PROTEGE. Le bouton "Mettre en pause" n'apparait QUE quand
// l'agent tourne, et il doit produire un agent QUI DORT : il rend sa RAM (statut
// arrete) ET son sommeil est persiste (services/sommeil.json), donc il se reveille
// au premier message meme apres un redemarrage de Berlioz.
//
// POURQUOI LE SOMMEIL, ET PAS SEULEMENT LE REVEIL. Depuis la fusion, un agent
// endormi et un agent arrete s'affichent tous deux "En pause" : un bouton cable sur
// l'arret dur serait invisible a l'ecran. Et le reveil par message ne les distingue
// pas non plus : depuis le 22/08, maybeDemarrerParPair (supervisor.mjs
// l.1101-1125) redemarre a froid un agent ARRETE sur un message d'un pair, et le
// `bus.publish` de ce vecteur passe par la RPC, qui n'applique pas le graphe
// (l.4701-4740). Seul le disque discrimine. La page temoin le mesure.
//
// LEVIER `endormi-comme-arrete`, REDEFINI le 15/09 (uiSabotage.ts) : le bouton de
// pause appelle agent.stop. Prediction ecrite AVANT le code (scratchpad du 15/09,
// predictions-A.md) : SOMMEIL rougit ; REVEIL reste vert, non discriminant.
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-endormir-ui");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 20_000);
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

const endormisSurDisque = () => {
  try {
    return new Set(JSON.parse(fs.readFileSync(path.join(WS, "services", "sommeil.json"), "utf8")).endormis ?? []);
  } catch {
    return new Set();
  }
};
const attendreStatut = async (slug, cible, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await rpc("agent.status", { agent: slug })).status === cible) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};

await rpc("agent.create", { slug: "vigie", name: "Vigie", claude_md: "# Vigie\n" });
await rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" }); // identite d'emetteur
await rpc("agent.start", { agent: "vigie" });
await attendreStatut("vigie", "idle");

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

// Mono-client : apres tout rpc(), recharger la page avant de lui redemander qqch.
const rechargerEtOuvrir = async () => {
  await s.page.reload();
  await s.page.waitForFunction(() => document.querySelector('[data-surface="barre-haute"]') !== null, null, {
    timeout: 20_000,
  });
  await ouvrirAgent(s.page, "Vigie");
};

const boutonPause = () => s.page.$('[data-action="endormir"]');

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Vigie");

  // 1. AGENT VIVANT -> le bouton EST la, sous son nom.
  const libelle = await s.page.$eval('[data-action="endormir"]', (b) => b.textContent.trim()).catch(() => null);
  check(libelle === "Mettre en pause", `PRESENT : le bouton "Mettre en pause" est visible quand l'agent tourne ("${libelle}")`);
  await s.page.screenshot({ path: path.join(OUT, "endormir-present.png") });

  // 2. CLIC -> l'agent s'endort (statut arrete).
  await s.page.click('[data-action="endormir"]');
  const arrete = await s.page
    .waitForFunction(() => document.querySelector('[data-action="endormir"]') === null, null, { timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(arrete, "ENDORT : apres le clic, l'agent est arrete (le bouton disparait, il ne tourne plus)");

  // 3. BOUTON ABSENT en pause ; l'ecran d'etat porte la reprise.
  check((await boutonPause()) === null, "ABSENT : le bouton Mettre en pause n'apparait PAS quand l'agent est en pause");
  const reprise = await s.page.$eval('[data-ecran-etat="pause"] [data-action="reprendre"]', (b) => b.textContent.trim()).catch(() => null);
  check(reprise === "Reprendre Vigie", `ECRAN : la reprise est le bouton du corps ("${reprise}")`);
  await s.page.screenshot({ path: path.join(OUT, "endormir-absent.png") });

  // 4. C'est un SOMMEIL, pas un arret : etat persiste + reveil sur message.
  check(endormisSurDisque().has("vigie"), "SOMMEIL : l'etat endormi est persiste (services/sommeil.json), pas un simple arret");
  const statutApres = (await rpc("agent.status", { agent: "vigie" })).status;
  check(statutApres === "stopped", `l'agent est bien arrete cote moteur (${statutApres})`);

  await rpc("bus.publish", {
    envelope: { from: "envoyeur", to: "vigie", type: "info", payload: { text: "reveille-toi" } },
  });
  check(await attendreStatut("vigie", "idle", 8000), "REVEIL : un message reveille l'agent en pause");

  // 5. Reveille -> le bouton de pause est de retour (l'agent tourne a nouveau).
  await rechargerEtOuvrir();
  check((await boutonPause()) !== null, "RETOUR : l'agent reveille tourne, le bouton Mettre en pause est de nouveau la");

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
}

// ==========================================================================
// PAGE TEMOIN : sous `endormi-comme-arrete` (redefini le 15/09), la pause COUPE.
// ==========================================================================
{
  const t = await launchPage({ device: "desktop", reducedMotion: "reduce", initStorage: { "roster:ui-sabotage": "endormi-comme-arrete" } });
  const erreurs = [];
  t.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  t.page.on("pageerror", (e) => erreurs.push(String(e)));
  try {
    await t.page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithRetry(t.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
    await ouvrirAgent(t.page, "Vigie");
    // Precondition positive : sans elle, "rien dans sommeil.json" serait vrai par construction.
    check(!endormisSurDisque().has("vigie") && (await t.page.$('[data-action="endormir"]')) !== null, "TEMOIN decor : Vigie tourne et n'est pas dans sommeil.json avant le geste");
    await t.page.click('[data-action="endormir"]');
    const coupe = await t.page
      .waitForFunction(() => document.querySelector('[data-ecran-etat="pause"]') !== null, null, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    check(coupe, "TEMOIN : sous le levier, l'ecran dit aussi \"En pause\" - l'ecran ne voit pas le defaut");
    const statut = (await rpc("agent.status", { agent: "vigie" })).status;
    check(statut === "stopped" && !endormisSurDisque().has("vigie"), `TEMOIN : sous endormi-comme-arrete, l'agent est coupe (${statut}) et rien n'est persiste dans sommeil.json - le check SOMMEIL rougit`);
    // MESURE, pas garantie : ce que le reveil par message dit d'un agent coupe.
    await rpc("bus.publish", { envelope: { from: "envoyeur", to: "vigie", type: "info", payload: { text: "reveille-toi" } } });
    const repart = await attendreStatut("vigie", "idle", 8000);
    check(
      repart,
      repart
        ? "MESURE : l'agent COUPE redemarre quand meme sur le message (demarrage a froid par pair, 22/08) - REVEIL ne discrimine pas la pause de l'arret, SOMMEIL seul le fait"
        : "l'agent coupe ne redemarre PAS sur le message : la prediction 'REVEIL non discriminant' est fausse, a investiguer avant toute conclusion",
    );
    check(erreurs.length === 0, `page temoin : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await t.close();
    await srv.stop?.();
    pont.arreter();
  }
}

done();
