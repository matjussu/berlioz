// VECTEUR DE LA BASCULE D'UN AGENT A L'AUTRE.
//
// Demande de Matteo au reveil du 31/07 : changer d'agent sans repasser par
// l'accueil, "comme dans les messageries".
//
// CE VECTEUR A D'ABORD ETE ECRIT POUR MESURER, PAS POUR GARDER. La colonne
// reduite de `PanneauAgent` liste deja tous les agents depuis le lot
// navigation du 26/07 : l'hypothese etait que la fonction existait et que mes
// captures de la nuit ne la MONTRAIENT pas, parce qu'elles tournaient avec un
// seul agent. Une fonction qu'une capture ne montre pas se demande comme si
// elle manquait - c'est un cout de decor, pas un cout de produit.
//
// LE POINT QUI COMPTE VRAIMENT EST AILLEURS, et c'est Jarvis qui l'a nomme :
// changer d'agent ne doit pas perdre la position de lecture du fil qu'on
// quitte. `AgentPane` est monte avec `key={agent.slug}`, donc basculer le
// REMONTE et l'ancrage conditionnel du lot 1 repart a "colle en bas". Revenir
// sur un agent dont on avait remonte le fil ramenerait donc en bas : c'est le
// defaut du lot 1 sous une autre forme, et invisible cette fois puisque le fil
// defile.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure.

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
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-bascule");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const tuerPont = () => {
  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* port libre */
  }
};

tuerPont();
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: ENFANT },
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

// Le pont est MONO-CLIENT : toutes les connexions ephemeres AVANT que la page
// ne prenne sa place. Lecon payee cette nuit sur le vecteur des droits.
async function rpc(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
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

// TROIS agents. C'est le decor qui manquait a mes captures de la nuit : avec
// un seul, la colonne ne montre qu'une vignette et la fonction est invisible.
const AGENTS = [
  ["vigie", "Vigie"],
  ["claudette", "Claudette"],
  ["intendance", "Intendance"],
];
for (const [slug, name] of AGENTS) {
  await rpc("agent.create", {
    slug,
    name,
    description: "decor de bascule",
    allowed_tools: ["Read"],
    claude_md: `# ${name}\n`,
  });
}

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

const NB_TOURS = 6;
const geometrie = () =>
  s.page.evaluate(() => {
    const f = document.querySelector('[data-fil="conversation"]');
    return f
      ? {
          scrollTop: Math.round(f.scrollTop),
          course: Math.round(f.scrollHeight - f.clientHeight),
        }
      : null;
  });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, sur le DECOR
  // -------------------------------------------------------------------
  const equipe = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil"]')?.innerText ?? "",
  );
  const presents = AGENTS.filter(([, n]) => equipe.toLowerCase().includes(n.toLowerCase()));
  check(
    presents.length === 3,
    `decor valide : les TROIS agents sont dans le registre (${presents.map(([, n]) => n).join(", ")}) - avec un seul, la colonne ne prouverait rien`,
  );
  if (presents.length !== 3) throw new Error("decor insuffisant : NON MESURE");

  await ouvrirAgent(s.page, "Vigie");

  // -------------------------------------------------------------------
  // 1. LES AUTRES AGENTS SONT DANS LA COLONNE, ET ILS SONT CLIQUABLES
  // -------------------------------------------------------------------
  const colonne = await s.page.evaluate(() => {
    const p = document.querySelector('[data-surface="panneau-agent"]');
    if (!p) return null;
    const boutons = [...p.querySelectorAll("button[aria-label]")].filter((b) => {
      const r = b.getBoundingClientRect();
      // La colonne reduite est a gauche du panneau et fait 64 px de large.
      return r.width > 0 && r.width <= 80 && r.left < 500;
    });
    return boutons.map((b) => ({
      label: b.getAttribute("aria-label"),
      courant: b.getAttribute("aria-current"),
      visible: b.getBoundingClientRect().height > 0,
    }));
  });
  check(colonne !== null, "le panneau d'agent est ouvert");
  const noms = (colonne ?? []).map((c) => c.label);
  check(
    noms.includes("Claudette") && noms.includes("Intendance"),
    `les AUTRES agents apparaissent sous la vignette (${noms.join(", ") || "aucun"})`,
  );
  check(
    (colonne ?? []).every((c) => c.visible),
    "et ils sont visibles, pas seulement presents dans le DOM",
  );
  check(
    (colonne ?? []).some((c) => c.label === "Vigie" && c.courant === "true"),
    "l'agent ouvert est marque comme courant - sans quoi on ne sait pas ou on est",
  );

  // -------------------------------------------------------------------
  // 2. CLIQUER CHANGE REELLEMENT DE CONVERSATION
  //
  // On ne se contente pas de "le panneau est toujours la" : on verifie que
  // l'en-tete nomme le NOUVEL agent. Un clic qui ne changerait rien
  // laisserait le panneau ouvert et passerait une assertion de presence.
  // -------------------------------------------------------------------
  await s.page.click('[data-surface="panneau-agent"] button[aria-label="Claudette"]');
  await settle(s.page, { extraMs: 500 });
  // ON LIT L'EN-TETE ENTIER, pas son premier `span`.
  //
  // Premiere version : `querySelector("span")` sur la surface, ce qui tombait
  // sur un span de l'avatar, vide. L'assertion rougissait donc en annoncant
  // "en-tete vide" alors que le nom etait bien rendu deux noeuds plus loin.
  // Mesurer a cote fait accuser le produit d'une faute qui n'existe pas.
  const enTete = await s.page.evaluate(() => {
    const pane = document.querySelector('[data-surface="conversation-agent"]');
    return pane?.firstElementChild?.innerText ?? "";
  });
  check(
    /claudette/i.test(enTete),
    `cliquer un agent de la colonne ouvre SA conversation (en-tete : "${enTete}")`,
  );
  await s.page.screenshot({ path: path.join(OUT, "bascule-agents.png") });

  // -------------------------------------------------------------------
  // 3. LA POSITION DE LECTURE SURVIT A UN ALLER-RETOUR
  //
  // Le point que Jarvis a nomme, et le seul qui pouvait etre un vrai defaut.
  // On remonte le fil de Claudette, on part chez Vigie, on revient : si on
  // atterrit en bas, on a rejoue le defaut du lot 1 sous une autre forme -
  // ce qui a ete dit redevient inaccessible, sauf qu'on peut y retourner a la
  // main, donc personne ne le signalera jamais.
  // -------------------------------------------------------------------
  await s.page.click("button:has-text('Relancer Claudette')");
  await s.page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    null,
    { timeout: 30_000 },
  );
  for (let i = 0; i < NB_TOURS; i++) {
    await s.page.fill("main textarea", `Tour ${i + 1} chez Claudette.`);
    await s.page.click("button[aria-label='Envoyer']");
    await s.page.waitForFunction(
      (n) =>
        (document.body.innerText.match(/le correctif tient en une ligne de garde/gi) ?? []).length >=
        n,
      i + 1,
      { timeout: 30_000 },
    );
  }
  await settle(s.page, { extraMs: 500 });

  const gAvant = await geometrie();
  check(
    (gAvant?.course ?? 0) > 300,
    `decor valide : le fil de Claudette a une course de ${gAvant?.course ?? 0} px - sans debordement, "la position est perdue" n'a pas de sens`,
  );

  // On remonte franchement, puis on bascule et on revient.
  await s.page.evaluate(() => {
    const f = document.querySelector('[data-fil="conversation"]');
    f.scrollTop = 0;
    f.dispatchEvent(new Event("scroll"));
  });
  await settle(s.page, { extraMs: 300 });
  await s.page.click('[data-surface="panneau-agent"] button[aria-label="Vigie"]');
  await settle(s.page, { extraMs: 500 });
  await s.page.click('[data-surface="panneau-agent"] button[aria-label="Claudette"]');
  await settle(s.page, { extraMs: 700 });

  const gApres = await geometrie();
  check(
    (gApres?.course ?? 0) > 300,
    `on est bien revenu sur le fil charge de Claudette (course ${gApres?.course ?? 0} px)`,
  );
  check(
    (gApres?.scrollTop ?? 9999) <= 64,
    (gApres?.scrollTop ?? 9999) <= 64
      ? `la position de lecture SURVIT a l'aller-retour (scrollTop ${gApres?.scrollTop})`
      : `la position de lecture est PERDUE : on avait remonte en haut, on revient a ${gApres?.scrollTop} px. C'est le defaut du lot 1 sous une autre forme, et invisible puisqu'on peut y retourner a la main.`,
  );

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.kill();
  tuerPont();
}

done();
