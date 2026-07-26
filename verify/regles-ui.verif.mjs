// Vecteur REGLES DURABLES PAR LES VRAIS GESTES.
//
// Le moteur est couvert par sidecar/test-regles-durables.mjs. Ici on part de
// l'ECRAN : "Toujours autoriser" sur une demande reelle, puis le panneau
// Regles, puis "Revoquer". Derriere chaque geste on lit l'etat REEL sur le
// disque du moteur - pas ce que la page affiche.
//
// C'est la lecon repetee depuis le 21/07 : "prouve jusqu'au moteur" n'est
// pas "atteignable par l'utilisateur". Le moteur savait deja creer et
// revoquer une regle ; personne ne pouvait le declencher.
//
// Usage : node verify/regles-ui.verif.mjs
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
import { ouvrirReglage, ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-regles-ui-"));
const AGENT = "agent-regles";
const REGLES = path.join(WS, "agents", AGENT, "allowrules.json");

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Agent Règles", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");
fs.mkdirSync("verify/captures", { recursive: true });

const lireRegles = () => {
  if (!fs.existsSync(REGLES)) return [];
  try {
    return JSON.parse(fs.readFileSync(REGLES, "utf8")).rules ?? [];
  } catch {
    return [];
  }
};

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    // Enfant ESPION : repond "ready" sans ouvrir de session SDK, donc zero
    // quota. La carte d'approbation ne se rend que pour un agent qui tourne
    // (un agent arrete affiche StoppedState avec l'explication, sans geste
    // de decision) : le geste Relancer du vecteur doit mener a la carte,
    // pas a un vrai tour SDK, qui n'est pas ce que ce vecteur juge.
    ROSTER_CHILD_PATH: path.resolve("sidecar/test/spy-child.mjs"),
  },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
  bridge.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

/**
 * Pose du decor moteur, par une connexion EPHEMERE au dev-bridge.
 *
 * Le pont est MONO-CLIENT : "le dernier client connecte recoit tout". Une
 * connexion gardee ouverte pendant que la page charge se fait donc voler sa
 * place, et l'appel reste en l'air pour toujours - constate ici, le vecteur
 * s'est suspendu au lieu de rougir. On ouvre, on demande, on referme.
 */
async function rpcEphemere(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const minuteur = setTimeout(() => reject(new Error(`${method} sans reponse`)), 10_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(minuteur);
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

const DEMANDE = {
  agent: AGENT,
  tool: "Bash",
  target: "ls -la",
  title: "lister un dossier",
  risk: "low",
};

// Le decor est pose AVANT que la page ne prenne la place de client unique :
// la demande en file, agent ARRETE. C'est l'etat d'apres-redemarrage (file
// restauree au boot, agents arretes) : l'ecran doit d'abord EXPLIQUER
// pourquoi aucune decision n'est possible (arbitrage Matteo 22/07, choix
// assume V1), et c'est le geste Relancer - le chemin que cette explication
// indique - qui menera a la carte de decision.
const seed = await rpcEphemere("approval.seed", DEMANDE);

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- G0 : compteur a vide ----------
  check(lireRegles().length === 0, "G0: aucune regle sur le disque au depart");

  // Le panneau doit le DIRE, pas laisser une zone vide ambigue.
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("règles"), {
    timeout: 30_000,
  });
  // text-is, pas has-text : la ligne d'agent "Agent Règles" CONTIENT "Règles"
  // et arrive avant dans le DOM - has-text cliquait l'agent, pas le panneau.
  await ouvrirReglage(s.page, "regles");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("règles d’autorisation"),
    { timeout: 10_000 }
  );
  const vide = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /Aucune règle durable/i.test(vide),
    "G0: l'ecran dit qu'il n'y a aucune regle, il ne laisse pas un vide ambigu"
  );
  check(
    /n’expire pas|n'expire pas/i.test(vide),
    "G0: il dit aussi qu'une regle N'EXPIRE PAS - aucune permission temporaire promise"
  );
  await s.page.click("button[aria-label='Fermer']");

  // ---------- G1 : une demande reelle, posee par le moteur ----------
  // On l'amorce par le verbe du moteur (approval.seed) via le dev-bridge :
  // l'arrivee d'une demande n'est pas un geste humain, c'est un agent qui la
  // provoque. TOUT le reste - decider, lister, revoquer - se fait a la
  // souris, et c'est cela qui est juge ici.
  check(Boolean(seed), "G1: une demande d'approbation reelle est en file");

  // ---------- G2a : agent ARRETE, l'ecran explique au lieu de taire ----------
  // La demande s'affiche dans la fenetre de SON agent : il faut donc
  // l'ouvrir. Sans ce clic le vecteur attendait un bouton qui existe mais
  // qui n'est pas a l'ecran - encore un scenario faux sur du code juste.
  await ouvrirAgent(s.page, "Agent Règles");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("est arrêté"), {
    timeout: 30_000,
  });
  const arrete = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /ne peut pas être décidée tant/i.test(arrete),
    "G2a: agent arrete + demande en attente -> l'ecran EXPLIQUE (pas de geste, pas de silence)"
  );
  check(
    !arrete.includes("toujours autoriser"),
    "G2a: et aucun geste de decision n'est offert dans cet etat (choix assume V1)"
  );

  // ---------- G2b : Relancer, le chemin que l'explication indique ----------
  // Le geste part de l'ECRAN. L'enfant espion repond "ready" sans session
  // SDK : zero quota, et la carte de decision doit apparaitre.
  await s.page.click("button:has-text('Relancer Agent Règles')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("toujours autoriser"),
    { timeout: 30_000 }
  );
  check(true, "G2: le geste 'Toujours autoriser' est present sur la demande");
  check(
    lireRegles().length === 0,
    "G2: et rien n'a encore ete accorde - il n'est pas le geste par defaut"
  );
  await s.page.screenshot({ path: "verify/captures/regles-demande.png" });

  await s.page.click("button:has-text('Toujours autoriser')");
  const t0 = Date.now();
  while (lireRegles().length === 0 && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const creees = lireRegles();
  check(creees.length === 1, "G2: le geste cree UNE regle durable sur le disque du moteur");

  // ---------- G3 : elle est VISIBLE dans son gouvernail ----------
  // Falsification demandee : une regle accordee et invisible dans la liste
  // est un echec. On lit l'ecran, pas l'etat interne.
  await ouvrirReglage(s.page, "regles");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("règles d’autorisation"),
    { timeout: 10_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const listee = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    listee.includes(creees[0].rule.toLowerCase()),
    `G3: la regle accordee APPARAIT dans la liste (${creees[0].rule})`
  );
  check(!/Aucune règle durable/i.test(listee), "G3: l'ecran ne dit plus qu'il n'y en a aucune");
  await s.page.screenshot({ path: "verify/captures/regles-liste.png" });

  // ---------- G4 : revoquer, et prouver la CESSATION DE L'EFFET ----------
  await s.page.click("button:has-text('Révoquer')");
  const t1 = Date.now();
  while (lireRegles().length > 0 && Date.now() - t1 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(lireRegles().length === 0, "G4: la regle a disparu du disque apres le geste");

  check(s.consoleErrors.length === 0, `G5: 0 erreur console (${s.consoleErrors.join(" | ")})`);

  // LE POINT DUR. Une liste vide ne prouve rien : on REDEMANDE l'action au
  // moteur et on exige qu'il la remette en file au lieu de l'auto-approuver.
  // On rend d'abord la place de client unique en fermant la page.
  await s.page.close();
  const rejeu = await rpcEphemere("approval.seed", DEMANDE);
  check(
    rejeu?.auto !== true,
    "G4: LA MEME ACTION EST DE NOUVEAU DEMANDEE - l'effet a cesse, pas seulement l'affichage"
  );
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
