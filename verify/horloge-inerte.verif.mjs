// L'HORLOGE EPINGLABLE EST INERTE HORS HARNAIS.
//
// Ce que ce vecteur garde : un ecran qui affiche le temps affiche l'heure
// REELLE. L'epinglage introduit au lot du 26/07 sert a rendre les captures
// reproductibles ; s'il fuyait en usage, une frise afficherait l'instant du
// test, et personne ne le verrait - c'est un mensonge silencieux de plus.
//
// -------------------------------------------------------------------------
// LE PIEGE PROPRE A CE VECTEUR, ET POURQUOI IL EST ECRIT COMME CA
//
// Regle du jour : un test differentiel doit se demander PAR QUEL CHEMIN ses
// deux observations pourraient etre contaminees ENSEMBLE. Ici le chemin est
// evident et il est de ma main : l'horloge epinglee elle-meme. Si les deux
// cotes partageaient l'epinglage, ils liraient le meme instant, ils seraient
// identiques, et la comparaison ne mesurerait plus rien sur ce qui depend du
// temps - l'instrument livre pour rendre les captures comparables serait
// devenu le canal qui vide leur preuve.
//
// Ce vecteur N'EPINGLE DONC RIEN. Les deux pages ont des horloges DISTINCTES
// par construction : la page honnete lit l'heure reelle, la page sabotee lit
// une epoque figee que le levier lui impose. C'est la difference entre les
// deux qui est mesuree, jamais un etat absolu.
//
// Usage : node verify/horloge-inerte.verif.mjs
// Zero quota.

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

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-horloge-"));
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
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const l of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(l);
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
  description: "veille",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

// DECOR TEMPOREL, pose relativement a l'heure REELLE. Trois instants dans la
// fenetre de dix minutes que la bande montre, etales pour que leurs positions
// soient distinctes. Une page qui lit l'heure reelle les placera a l'interieur
// de la frise ; une page dont l'horloge est bloquee en 2001 les verra
// vingt-cinq ans dans le futur et les rabattra toutes sur le bord.
const MAINTENANT = Date.now();
{
  const dossier = path.join(WS, "agents", "vigie");
  fs.mkdirSync(dossier, { recursive: true });
  const trait = (ilyaSec, outil, sens) => ({
    at: new Date(MAINTENANT - ilyaSec * 1000).toISOString(),
    outil,
    sens,
    id: `h-${ilyaSec}`,
  });
  fs.writeFileSync(
    path.join(dossier, "activite.jsonl"),
    [trait(480, "Read", "lecture"), trait(300, "Edit", "ecriture"), trait(60, "Task", "delegation")]
      .map((e) => JSON.stringify(e))
      .join("\n") + "\n",
  );
}

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});

/**
 * Observe les positions des traits de la bande. C'est l'observable qui depend
 * du temps : chaque trait est place par rapport a l'instant present.
 */
async function observerBande(initStorage) {
  const s = await launchPage({ device: "desktop", initStorage });
  try {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithRetry(
      s.page,
      srv.baseUrl,
      () => document.querySelector('[data-surface="barre-haute"]') !== null,
    );
    await settle(s.page, { extraMs: 500 });
    const positions = await s.page.evaluate(() => {
      const bandes = [...document.querySelectorAll('[role="img"][aria-label^="Activité"]')];
      if (!bandes.length) return null;
      return [...bandes[0].querySelectorAll("span")]
        .map((n) => n.style.left)
        .filter(Boolean)
        .map((v) => Math.round(parseFloat(v)));
    });
    return { positions, erreurs: s.consoleErrors.length };
  } finally {
    await s.close();
  }
}

try {
  // ---- Page HONNETE : aucune cle. Elle lit l'heure reelle.
  const honnete = await observerBande(undefined);
  check(
    Array.isArray(honnete.positions) && honnete.positions.length === 3,
    `HONNETE : les trois traits du decor sont places (${JSON.stringify(honnete.positions)})`,
  );
  check(
    new Set(honnete.positions).size === 3,
    "HONNETE : leurs positions sont DISTINCTES - la frise place bien par le temps",
  );
  check(
    Math.max(...honnete.positions) < 100,
    "HONNETE : aucun trait n'est rabattu sur le bord - l'horloge lue est la vraie",
  );

  // ---- Page SABOTEE : le levier force une epoque figee MEME sans cle du
  // harnais. C'est ce que ferait un epinglage qui aurait fuit en production.
  const sabote = await observerBande({ "roster:ui-sabotage": "horloge-epinglee-en-production" });

  // CONDITION 1, la protection contre la preuve vide. Les deux observations
  // viennent d'horloges DISTINCTES : si elles se ressemblent, c'est que
  // l'epinglage n'a rien change, donc que ce vecteur ne prouve rien.
  const a = JSON.stringify(honnete.positions);
  const b = JSON.stringify(sabote.positions);
  if (
    !check(
      a !== b,
      `le levier CHANGE l'observation (${a} -> ${b})`,
    )
  ) {
    console.log(
      "     ATTENTION : le levier n'a rien change, la preuve est VIDE. " +
        "Verifier que les deux pages n'ont pas partage la meme horloge.",
    );
  }

  // CONDITION 2 : le mensonge attendu. Avec une horloge bloquee en 2001, les
  // instants du decor sont dans le futur : ils se rabattent tous sur le bord.
  check(
    Array.isArray(sabote.positions) && sabote.positions.every((p) => p === 100),
    `sous levier, tous les traits sont rabattus sur le bord (${b}) - une horloge fausse ecrase la frise`,
  );

  check(
    honnete.erreurs === 0 && sabote.erreurs === 0,
    `0 erreur console sur les deux pages (${honnete.erreurs} / ${sabote.erreurs})`,
  );
} finally {
  srv.stop();
  pont.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
