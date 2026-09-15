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
// LOT 2a DE LA REFONTE V7 (11/09) : LA PORTE A CHANGE, PAR DECISION. La colonne
// d'avatars est remplacee par le dock des fiches (D4, spec §1 ; la colonne,
// canva 1y, etait l'alternative ecartee). Basculer, c'est desormais : ouvrir un
// autre agent PAR LE FOND, qui reste cliquable (option 1w), ce qui replie la
// fiche precedente en bande ; puis cliquer la bande, qui porte le nom de son
// agent (`button[aria-label="Claudette"]`, le meme selecteur que la colonne).
// Ce qui ne change pas, c'est ce que le vecteur garde : l'en-tete nomme le
// nouvel agent, et la position de lecture survit a l'aller-retour. Les
// selecteurs de saisie sont scopes a la fiche LUE : les fiches repliees gardent
// leur contenu monte, cache, et `main textarea` tomberait sur la premiere.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-bascule");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

// Le pont est MONO-CLIENT : toutes les connexions ephemeres AVANT que la page
// ne prenne sa place. Lecon payee cette nuit sur le vecteur des droits.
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
  command: pont.viteCommand(),
});
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

const NB_TOURS = 6;
// La saisie et le fil de la fiche LUE : la seule qui declare `conversation-agent`.
const SAISIE = '[data-surface="conversation-agent"] textarea';
const ENVOYER = "[data-surface=\"conversation-agent\"] button[aria-label='Envoyer']";
const geometrie = () =>
  s.page.evaluate(() => {
    const f = document.querySelector('[data-fiche="claudette"] [data-fil="conversation"]');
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
    `decor valide : les TROIS agents sont dans le registre (${presents.map(([, n]) => n).join(", ")}) - avec un seul, la bascule ne prouverait rien`,
  );
  if (presents.length !== 3) throw new Error("decor insuffisant : NON MESURE");

  await ouvrirAgent(s.page, "Vigie");

  // -------------------------------------------------------------------
  // 1. LES AUTRES AGENTS S'OUVRENT PAR LE FOND, ET SE REPLIENT EN BANDE
  //
  // Clic sur le NOM de la ligne, a gauche : le centre de la ligne peut etre
  // sous le dock, et c'est a gauche que l'utilisateur clique.
  // -------------------------------------------------------------------
  for (const [, nom] of AGENTS.slice(1)) {
    await s.page.click(`[data-surface="accueil"] button:has-text('${nom}')`, { position: { x: 40, y: 12 } });
    await settle(s.page, { extraMs: 300 });
  }
  const bandes = await s.page.evaluate(() => {
    const p = document.querySelector('[data-surface="panneau-agent"]');
    if (!p) return null;
    return [...p.querySelectorAll("button[data-bande]")].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.getAttribute("aria-label"), visible: r.width > 0 && r.height > 0 };
    });
  });
  check(bandes !== null, "le dock des fiches est ouvert");
  const noms = (bandes ?? []).map((c) => c.label);
  check(
    noms.includes("Vigie") && noms.includes("Claudette"),
    `les AUTRES fiches ouvertes sont repliees en bande, a leur nom (${noms.join(", ") || "aucune"})`,
  );
  check(
    (bandes ?? []).length > 0 && (bandes ?? []).every((c) => c.visible),
    "et elles sont visibles, pas seulement presentes dans le DOM",
  );
  const lue = await s.page.evaluate(
    () => document.querySelector('[data-fiche][data-lue="oui"]')?.getAttribute("data-fiche") ?? null,
  );
  check(lue === "intendance", `la derniere ouverte est la fiche lue - sans quoi on ne sait pas ou on est (${lue})`);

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
    `cliquer la bande d'un agent ouvre SA conversation (en-tete : "${enTete.replace(/\s+/g, " ")}")`,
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
  await s.page.click("button:has-text('Reprendre Claudette')");
  await s.page.waitForFunction(
    (sel) => {
      const t = document.querySelector(sel);
      return t && !t.disabled;
    },
    SAISIE,
    { timeout: 30_000 },
  );
  for (let i = 0; i < NB_TOURS; i++) {
    await s.page.fill(SAISIE, `Tour ${i + 1} chez Claudette.`);
    await s.page.click(ENVOYER);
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
    const f = document.querySelector('[data-fiche="claudette"] [data-fil="conversation"]');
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
  pont.arreter();
}

done();
