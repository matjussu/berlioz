// VECTEUR ENDORMIR MAINTENANT (C4) - le bouton de l'entete AgentPane.
//
// CE QUE CE VECTEUR PROTEGE. Le bouton "Endormir" ne doit apparaitre QUE quand
// l'agent tourne (endormir un arrete n'a pas de sens), et il doit produire un
// agent QUI DORT : il rend sa RAM (statut arrete) ET se reveille au premier
// message. Un bouton qui ferait un arret simple laisserait un agent muet.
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

const boutonEndormir = () => s.page.$('[data-action="endormir"]');

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Vigie");

  // 1. AGENT VIVANT -> le bouton EST la.
  check((await boutonEndormir()) !== null, "PRESENT : le bouton Endormir est visible quand l'agent tourne");
  await s.page.screenshot({ path: path.join(OUT, "endormir-present.png") });

  // 2. CLIC -> l'agent s'endort (statut arrete).
  await s.page.click('[data-action="endormir"]');
  const arrete = await s.page
    .waitForFunction(() => document.querySelector('[data-action="endormir"]') === null, null, { timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(arrete, "ENDORT : apres le clic, l'agent est arrete (le bouton disparait, il ne tourne plus)");

  // 3. BOUTON ABSENT quand arrete (endormir un arrete n'a pas de sens).
  check((await boutonEndormir()) === null, "ABSENT : le bouton Endormir n'apparait PAS quand l'agent est arrete");
  await s.page.screenshot({ path: path.join(OUT, "endormir-absent.png") });

  // 4. C'est un SOMMEIL, pas un arret : etat persiste + reveil sur message.
  check(endormisSurDisque().has("vigie"), "SOMMEIL : l'etat endormi est persiste (services/sommeil.json), pas un simple arret");
  const statutApres = (await rpc("agent.status", { agent: "vigie" })).status;
  check(statutApres === "stopped", `l'agent est bien arrete cote moteur (${statutApres})`);

  await rpc("bus.publish", {
    envelope: { from: "envoyeur", to: "vigie", type: "info", payload: { text: "reveille-toi" } },
  });
  check(await attendreStatut("vigie", "idle", 8000), "REVEIL : un message REVEILLE l'agent endormi (endormi != arrete)");

  // 5. Reveille -> le bouton Endormir est de retour (l'agent tourne a nouveau).
  await rechargerEtOuvrir();
  check((await boutonEndormir()) !== null, "RETOUR : l'agent reveille tourne, le bouton Endormir est de nouveau la");

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
