// VECTEUR DES DROITS D'UN AGENT.
//
// `agent.droits` existait cote moteur - verbe distinct de `agent.confort`
// depuis la scission du 22/07 - et AUCUN ecran ne l'appelait. Le seul champ
// classe "droit" est `allowed_tools`, et il n'apparaissait dans `src/` que
// dans un commentaire. Cinquieme cas du motif "moteur complet, injoignable
// par l'humain".
//
// ------------------------------------------------------------------------
// CE QUE CE VECTEUR PROTEGE, ET CE N'EST PAS "LE BOUTON MARCHE"
//
// `allowed_tools` NE DIT PAS ce qu'un agent a le droit de faire : il dit ce
// qui passe SANS APPROBATION. Ce qui n'y figure pas n'est pas interdit, il est
// GATE.
//
// Un ecran qui laisserait croire l'inverse serait pire que pas d'ecran : on
// retirerait `Bash` en pensant l'avoir interdit, on verrait la liste sans
// `Bash`, et on se croirait protege alors qu'on aurait seulement demande a
// etre reveille. Une garantie qu'on croit avoir est le defaut le plus cher de
// ce depot, et c'est celui-la que les assertions de vocabulaire tiennent.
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

const WS = path.join(os.tmpdir(), "berlioz-droits");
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

await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "droits",
  allowed_tools: ["Read", "Glob", "Grep"],
  claude_md: "# Vigie\n",
});

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

// LE PONT EST MONO-CLIENT : "le dernier client connecte recoit tout".
//
// Chaque appel `rpc()` ouvre une connexion ephemere et VOLE donc le pont a la
// page. C'est documente en tete de berlioz-surfaces et je l'ai ignore : mes
// lectures de controle laissaient la page sans pont, sa requete de droits ne
// revenait jamais, et l'ecran restait sur "Lecture des droits...". Le vecteur
// accusait alors le produit d'une porte absente qui existait.
//
// Regle tenue ici : apres tout appel `rpc()`, la page doit etre RECHARGEE
// avant qu'on lui redemande quoi que ce soit.
const rechargerPage = async () => {
  await s.page.reload();
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
    null,
    { timeout: 20_000 },
  );
};

const ouvrirReglages = async () => {
  await ouvrirAgent(s.page, "Vigie");
  await s.page.click("button[aria-label='Réglages de Vigie']");
  // ON ATTEND L'ETAT CHARGE, pas la presence du panneau.
  //
  // Depuis que la surface existe des le premier rendu - correction voulue, un
  // panneau qui disparait quand il ne sait pas est la pire facon de ne pas
  // savoir - attendre la surface ne prouve plus que les droits sont lus. Le
  // vecteur lisait alors "Lecture des droits..." et jugeait un ecran en train
  // de charger. La presence d'un bouton d'outil est le signe de l'etat charge.
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="droits-agent"] [data-outil]') !== null,
      null,
      { timeout: 15_000 },
    )
    .catch(() => {});
};

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, sur le DECOR
  //
  // L'agent doit vraiment porter une liste de droits NON VIDE et NON
  // COMPLETE : sans quoi "on peut en retirer" ou "on peut en ajouter" serait
  // vrai faute de matiere.
  // -------------------------------------------------------------------
  const avant = await rpc("agent.droits.lire", { agent: "vigie" });
  check(
    avant.allowed_tools.length === 3 && !avant.allowed_tools.includes("Bash"),
    `decor valide : Vigie porte ${avant.allowed_tools.length} outils sans approbation et PAS Bash (${avant.allowed_tools.join(", ")})`,
  );
  if (avant.allowed_tools.length !== 3) throw new Error("decor insuffisant : NON MESURE");

  // -------------------------------------------------------------------
  // 1. LE GESTE EXISTE
  // -------------------------------------------------------------------
  await rechargerPage();
  await ouvrirReglages();
  const present = await s.page.evaluate(
    () => document.querySelector('[data-surface="droits-agent"] [data-outil]') !== null,
  );
  check(
    present,
    present
      ? "le geste des droits est atteignable depuis les reglages de l'agent"
      : "aucune porte vers les droits : agent.droits reste injoignable par un humain",
  );
  if (!present) throw new Error("porte absente : la suite ne mesurerait rien");

  // -------------------------------------------------------------------
  // 2. L'ECRAN NE DIT JAMAIS "AUTORISE"
  //
  // L'assertion la plus importante du fichier, et c'est une assertion de
  // VOCABULAIRE - inhabituel, mais ici le vocabulaire EST la garantie. Un
  // ecran qui dit "autorise" fabrique une securite qui n'existe pas.
  // -------------------------------------------------------------------
  const texte = await s.page.evaluate(
    () => document.querySelector('[data-surface="droits-agent"]')?.innerText ?? "",
  );
  check(
    /sans approbation/i.test(texte),
    "l'ecran dit SANS APPROBATION - ce que la liste veut reellement dire",
  );
  // ON INTERDIT LE VOCABULAIRE AFFIRMATIF, PAS LE MOT "interdit".
  //
  // Premiere version : cette assertion bannissait aussi "interdit" - et elle
  // rougissait donc sur la phrase "retirer un outil ne l'interdit pas", qui
  // est precisement la protection que l'assertion suivante EXIGE. Les deux
  // assertions se contredisaient : l'ecran ne pouvait pas les satisfaire
  // ensemble. Ce n'etait pas un defaut du produit, c'etait un test incoherent.
  //
  // Le danger reel est le vocabulaire AFFIRMATIF : "autorises", "permis". Il
  // fabrique une securite qui n'existe pas. Une negation explicite, elle, la
  // dissipe.
  const affirmatif = texte.match(/\b(autoris|permis)\w*/gi) ?? [];
  check(
    affirmatif.length === 0,
    affirmatif.length === 0
      ? "l'ecran n'emploie AUCUN vocabulaire d'autorisation - la liste ne se lit pas comme une permission"
      : `l'ecran emploie un vocabulaire d'autorisation (${affirmatif.join(", ")}) : il fabrique une securite qui n'existe pas`,
  );
  check(
    /ne l’interdit pas|ne l'interdit pas/i.test(texte),
    "l'avertissement est lisible SANS RIEN OUVRIR - c'est ce qui rend le repli acceptable",
  );

  // REPLIEE EST ACCEPTABLE, SUPPRIMEE NE L'EST PAS.
  //
  // L'assertion precedente lit `innerText`, qui ignore le contenu d'un
  // `<details>` ferme : elle passerait donc a l'identique si l'explication du
  // MECANISME avait ete supprimee, puisque le libelle du depliant suffit a la
  // satisfaire. Elle garde l'avertissement, pas l'explication. On mesure donc
  // separement que le mecanisme est toujours la, DANS LE DOM, meme replie.
  const mecanisme = await s.page.evaluate(
    () => document.querySelector('[data-surface="droits-agent"] details')?.textContent ?? "",
  );
  check(
    /centre d’approbation|centre d'approbation/i.test(mecanisme),
    `l'explication du mecanisme est REPLIEE, pas supprimee (${mecanisme.replace(/\s+/g, " ").slice(0, 90)})`,
  );

  // -------------------------------------------------------------------
  // 3. LE GESTE ECRIT REELLEMENT, ET PAR LE BON VERBE
  // -------------------------------------------------------------------
  await s.page.click('[data-surface="droits-agent"] button[data-outil="Bash"]');
  await s.page.click('[data-surface="droits-agent"] button:has-text("Enregistrer les droits")');
  await settle(s.page, { extraMs: 800 });

  const apres = await rpc("agent.droits.lire", { agent: "vigie" });
  check(
    apres.allowed_tools.includes("Bash"),
    `le geste ECRIT reellement dans la fiche de l'agent (${apres.allowed_tools.join(", ")})`,
  );

  // Le verbe employe doit etre `agent.droits`, pas `agent.update`. On le
  // mesure par son EFFET observable : `agent.update` accepte le champ mais le
  // classe en confort et le REFUSE, donc la fiche n'aurait pas bouge. Le fait
  // que la fiche ait bouge prouve le verbe.
  const refuse = await rpc("agent.confort", { agent: "vigie", allowed_tools: ["Read"] });
  check(
    (refuse?.refuses ?? []).some((r) => r.champ === "allowed_tools"),
    `le verbe de CONFORT refuse explicitement les droits (${JSON.stringify(refuse?.refuses ?? [])}) - ce sont bien deux chemins distincts`,
  );
  const inchange = await rpc("agent.droits.lire", { agent: "vigie" });
  check(
    inchange.allowed_tools.includes("Bash"),
    "et ce refus n'a rien modifie - un refus muet aurait laisse croire a un reglage applique",
  );

  await s.page.screenshot({ path: path.join(OUT, "droits-agent.png") });

  // -------------------------------------------------------------------
  // 4. L'EFFET EST DIFFERE, ET L'ECRAN LE DIT
  //
  // Une session tourne avec les droits qu'elle avait AU DEMARRAGE. Afficher
  // la liste du disque sans le dire laisserait croire qu'elle s'applique a
  // l'agent en train de travailler.
  // -------------------------------------------------------------------
  await rpc("agent.start", { agent: "vigie" });
  await new Promise((r) => setTimeout(r, 1500));
  const enCours = await rpc("agent.droits.lire", { agent: "vigie" });
  check(
    enCours.session_en_cours && Array.isArray(enCours.actifs),
    `une session vivante expose les droits qu'elle a REELLEMENT recus (${JSON.stringify(enCours.actifs)})`,
  );

  // On modifie pendant que l'agent tourne : la divergence doit se voir.
  await rpc("agent.droits", { agent: "vigie", origine: "bureau", allowed_tools: ["Read"] });
  await rechargerPage();
  await ouvrirReglages();
  await settle(s.page, { extraMs: 600 });
  const divergence = await s.page.evaluate(
    () => document.querySelector('[data-surface="droits-agent"] [data-divergence]')?.innerText ?? "",
  );
  check(
    /prochain démarrage/i.test(divergence),
    `l'ecran DIT que la session en cours ne tourne pas avec ces droits (lu : "${divergence.replace(/\n/g, " ").slice(0, 110)}")`,
  );
  await s.page.screenshot({ path: path.join(OUT, "droits-agent-divergence.png") });

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.kill();
  tuerPont();
}

done();
