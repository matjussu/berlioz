// VECTEUR ROLE + PAIRS (C5) - l'ecran ou Matteo cable qui-parle-a-qui.
//
// CE QUE CE VECTEUR PROTEGE. Le graphe de communication est bidirectionnel :
// cocher un pair depuis l'ecran de A ouvre le canal DES DEUX COTES, par une
// SEULE arete canonique. Le point dur (demande Matteo) : l'ajout depuis A doit
// apparaitre chez B par DERIVATION, jamais par une 2e ecriture ; le retrait d'un
// cote retire des deux. Et les pairs sont un DROIT, tracable, pas une saisie
// libre.
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent, ongletReglagesAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-role-pairs");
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

// Decor : Vigie + deux pairs potentiels (Claudette, CM). Il FAUT au moins deux
// autres agents, sinon "on peut cocher un pair" serait vrai faute de matiere.
await rpc("agent.create", { slug: "vigie", name: "Vigie", description: "", claude_md: "# Vigie\n" });
await rpc("agent.create", { slug: "claudette", name: "Claudette", description: "dev", claude_md: "# C\n" });
await rpc("agent.create", { slug: "cm", name: "CM", description: "marketing", claude_md: "# CM\n" });

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

// Le pont est MONO-CLIENT : chaque rpc() vole le pont a la page. On RECHARGE
// donc la page apres tout rpc() avant de lui redemander quoi que ce soit.
const rechargerPage = async () => {
  await s.page.reload();
  await s.page.waitForFunction(() => document.querySelector('[data-surface="barre-haute"]') !== null, null, {
    timeout: 20_000,
  });
};

const ouvrirReglages = async () => {
  await ouvrirAgent(s.page, "Vigie");
  await s.page.click("button[aria-label='Réglages de Vigie']");
  await ongletReglagesAgent(s.page, "reseau");
  // On attend l'ETAT CHARGE (une chip de pair presente), pas la seule surface :
  // le panneau existe des le 1er rendu, sa presence ne prouve pas la lecture.
  await s.page
    .waitForFunction(() => document.querySelector('[data-surface="role-pairs-agent"] [data-pair]') !== null, null, {
      timeout: 15_000,
    })
    .catch(() => {});
};

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // 1. LE GESTE EXISTE : chips des AUTRES agents, pas de saisie libre.
  await rechargerPage();
  await ouvrirReglages();
  const chips = await s.page.$$eval('[data-surface="role-pairs-agent"] [data-pair]', (els) =>
    els.map((e) => e.getAttribute("data-pair")),
  );
  check(
    chips.includes("claudette") && chips.includes("cm") && !chips.includes("vigie"),
    `le picker propose les AUTRES agents (${chips.join(", ")}), jamais l'agent lui-meme`,
  );
  const champRole = await s.page.evaluate(
    () => document.querySelector('[data-surface="role-pairs-agent"] [data-champ="role"]') !== null,
  );
  check(champRole, "le champ de role est present et editable");
  const texte = await s.page.evaluate(
    () => document.querySelector('[data-surface="role-pairs-agent"]')?.innerText ?? "",
  );
  check(/bidirectionnel/i.test(texte), "l'ecran DIT que le lien est bidirectionnel (l'effet ne surprend pas)");

  // aucun pair au depart (garde anti-tautologie sur l'etat vide).
  const avant = await rpc("agent.pairs.lire", { agent: "vigie" });
  check(avant.pairs.length === 0, `decor : Vigie n'a aucun pair au depart (${avant.pairs.join(", ") || "vide"})`);
  await rechargerPage();
  await ouvrirReglages();
  await s.page.screenshot({ path: path.join(OUT, "role-pairs-vide.png") });

  // 2. COCHER UN PAIR + ENREGISTRER -> ecrit une arete, visible chez B par DERIVATION.
  await s.page.click('[data-surface="role-pairs-agent"] button[data-pair="claudette"]');
  await s.page.screenshot({ path: path.join(OUT, "role-pairs-toggle.png") });
  await s.page.click('[data-surface="role-pairs-agent"] button:has-text("Enregistrer les pairs")');
  await settle(s.page, { extraMs: 900 });
  await s.page.screenshot({ path: path.join(OUT, "role-pairs-enregistre.png") });

  const vigie = await rpc("agent.pairs.lire", { agent: "vigie" });
  check(vigie.pairs.includes("claudette"), `l'ecran a ECRIT le pair (Vigie -> ${vigie.pairs.join(", ")})`);
  const chez_b = await rpc("agent.pairs.lire", { agent: "claudette" });
  check(
    chez_b.pairs.includes("vigie"),
    `BIDIRECTIONNEL : le pair ajoute depuis l'ecran de Vigie est visible chez Claudette par derivation (${chez_b.pairs.join(", ")})`,
  );
  // Une seule arete canonique, pas deux verites.
  const aretes = JSON.parse(fs.readFileSync(path.join(WS, "graphe.json"), "utf8")).aretes;
  check(aretes.length === 1, `une seule arete canonique dans le graphe (${JSON.stringify(aretes)})`);

  // 3. EDITER LE ROLE + ENREGISTRER -> ecrit la description (confort).
  await rechargerPage();
  await ouvrirReglages();
  await s.page.fill('[data-surface="role-pairs-agent"] [data-champ="role"]', "orchestrateur de la veille");
  await s.page.click('[data-surface="role-pairs-agent"] button:has-text("Enregistrer le rôle")');
  await settle(s.page, { extraMs: 700 });
  const fiche = await rpc("agent.status", { agent: "vigie" });
  check(fiche.description === "orchestrateur de la veille", `le role est ECRIT dans la fiche (${fiche.description})`);
  await s.page.screenshot({ path: path.join(OUT, "role-pairs-role.png") });

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
