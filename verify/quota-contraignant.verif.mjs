// VECTEUR DE LA FENETRE DE QUOTA CONTRAIGNANTE.
//
// POURQUOI IL EXISTE. Le 26/07, la barre haute affichait 1 % de consommation
// hebdomadaire alors que le compte de Matteo etait a 98 %. L'ecran n'a jamais
// menti : il rendait fidelement `seven_day`, une fenetre retenue d'avance,
// pendant que la limite qui le contraignait etait `seven_day_opus`. Un chiffre
// juste sur la mauvaise grandeur est plus dangereux qu'une absence de chiffre,
// parce qu'il inspire confiance.
//
// AUCUN VECTEUR NE POUVAIT LE VOIR, et c'est le point de methode : la doublure
// existante (`berlioz-child`) n'emet que deux fenetres, dont la contraignante.
// Le decor ne produisait que le cas facile. Ce vecteur utilise une doublure qui
// emet LES QUATRE, avec la contraignante EN DERNIER et la generique a 1 % -
// le chiffre exact du defaut. Une jauge testee avec une seule fenetre, ou avec
// la contraignante deja en tete, passerait sans rien prouver.
//
// CE QU'IL JUGE : ce qui est A L'ECRAN, pas ce que le moteur calcule. Le
// calcul est deja verifie a sec (sidecar/test-donnees-observables.mjs, A1b et
// A1c). Ici on verifie que le bon nombre arrive jusqu'a l'oeil.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure. Aucune session SDK.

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
import { FENETRES_DECOR } from "../sidecar/test/quota-fenetres-decor.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/quota-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-quota");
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
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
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
  description: "vecteur de quota",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // Demarrer l'agent : c'est le demarrage qui fait emettre les quatre
  // fenetres par la doublure.
  await s.page.click(`[data-surface="accueil"] button:has-text('Vigie')`);
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="panneau-agent"]') !== null,
    null,
    { timeout: 15_000 },
  );
  await s.page.click("button:has-text('Relancer Vigie')");
  await s.page.waitForFunction(
    () => /\d+\s*%/.test(document.querySelector('[data-surface="barre-haute"]')?.innerText ?? ""),
    null,
    { timeout: 30_000 },
  );
  await settle(s.page, { extraMs: 600 });

  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, ET OU ELLE DOIT S'ARRETER
  //
  // Premiere version : elle lisait `quota.get` et exigeait quatre fenetres.
  // Or `quota.get` est une surface du PRODUIT. Rejouee avec le defaut du 26/07
  // remis en place, elle rougissait la premiere en annoncant "decor
  // insuffisant : NON MESURE" - alors que le decor etait parfait et que
  // c'etait le produit qui jetait deux mesures. Le vecteur accusait le
  // harnais, et le prochain lecteur serait alle reparer le mauvais fichier.
  //
  // Elle porte donc sur le seul objet que le decor controle : le jeu de
  // fenetres que la doublure emet, declare a cote d'elle. Ce que le moteur en
  // garde et ce que l'ecran en montre sont des proprietes du produit, jugees
  // par les assertions suivantes.
  // -------------------------------------------------------------------
  check(
    FENETRES_DECOR.length === 4 &&
      FENETRES_DECOR[FENETRES_DECOR.length - 1][0] === "seven_day_opus" &&
      FENETRES_DECOR.some(([, u]) => u === 1),
    `decor valide : la doublure emet ${FENETRES_DECOR.length} fenetres, la contraignante en dernier, et la generique a 1 % (le chiffre du defaut)`,
  );

  // -------------------------------------------------------------------
  // 0. LE MOTEUR NE JETTE PLUS RIEN
  //
  // Assertion PRODUIT, et c'est celle qui rougit si le filtrage a la source
  // revient. Elle est distincte de l'affichage : le magasin garde les quatre,
  // l'ecran en montre deux, et ce sont deux proprietes differentes.
  // -------------------------------------------------------------------
  const vue = await rpc("quota.get", undefined);
  const types = (vue?.fenetres ?? []).map((f) => f.type).sort();
  check(
    types.length === 4,
    types.length === 4
      ? `le moteur conserve les QUATRE fenetres du SDK (${types.join(", ")})`
      : `le moteur en a JETE : il n'expose que ${types.join(", ") || "aucune"}. C'est le filtrage a la source qui a produit le defaut du 26/07`,
  );

  // -------------------------------------------------------------------
  // 1. C'EST LA PLUS CONTRAIGNANTE QUI EST A L'ECRAN
  //
  // L'assertion qui porte le defaut du 26/07. On lit le texte RENDU de la
  // barre haute, pas l'etat React : c'est ce que Matteo a sous les yeux.
  // -------------------------------------------------------------------
  const barre = await s.page.evaluate(
    () => document.querySelector('[data-surface="barre-haute"]')?.innerText ?? "",
  );
  const pourcentages = [...barre.matchAll(/(\d+)\s*%/g)].map((m) => Number(m[1]));
  check(
    pourcentages.includes(98),
    `la fenetre la plus contraignante est affichee : 98 % present dans la barre haute (lu : ${pourcentages.join(", ") || "aucun"})`,
  );
  check(
    !pourcentages.includes(1),
    pourcentages.includes(1)
      ? "REGRESSION du 26/07 : la barre affiche 1 %, c'est-a-dire la fenetre generique, pendant que le compte est a 98 %"
      : "la fenetre generique a 1 % n'est PAS affichee a la place de la contraignante",
  );
  check(
    !pourcentages.includes(12),
    "la fenetre Sonnet a 12 % n'est pas affichee non plus - une seule sort par horizon, la plus proche de sa limite",
  );

  // -------------------------------------------------------------------
  // 2. LE LIBELLE DIT LAQUELLE
  //
  // Sans cela, "Quota semaine 98 %" ne dit pas de quoi, et le jour ou Matteo
  // change de modele le chiffre bougerait sans explication.
  // -------------------------------------------------------------------
  check(
    /opus/i.test(barre),
    `le libelle nomme la fenetre retenue (Opus) : sinon un chiffre qui change avec le modele est incomprehensible`,
  );
  check(
    !/sonnet/i.test(barre),
    "le libelle ne nomme pas une fenetre ecartee",
  );

  // -------------------------------------------------------------------
  // 3. LES DEUX HORIZONS RESTENT DISTINCTS
  //
  // Prendre le maximum des quatre ferait disparaitre le rythme a 5 h des que
  // la semaine monte. Or "puis-je travailler maintenant" n'est pas "puis-je
  // travailler jusqu'a lundi".
  // -------------------------------------------------------------------
  check(
    pourcentages.includes(43),
    `l'horizon 5 h survit a une semaine a 98 % (43 % affiche)`,
  );
  check(
    /5\s*h/i.test(barre) && /semaine/i.test(barre),
    "les deux horizons sont nommes (5 h et semaine)",
  );

  // -------------------------------------------------------------------
  // 4. LES DEUX JAUGES SUR UNE MEME LIGNE, REMPLIES EN VERMILLON
  //
  // Demande de Matteo du 26/07. On mesure la GEOMETRIE rendue, pas les
  // classes : deux elements peuvent porter la meme classe et se retrouver
  // empiles par leur conteneur.
  // -------------------------------------------------------------------
  const jauges = await s.page.evaluate(() => {
    const barreEl = document.querySelector('[data-surface="barre-haute"]');
    // Les remplissages : un span a largeur en pourcentage dans une piste.
    const remplissages = [...barreEl.querySelectorAll("span > span")].filter(
      (e) => /%$/.test(e.style.width ?? ""),
    );
    return remplissages.map((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return { top: Math.round(r.top), largeur: e.style.width, fond: cs.backgroundColor };
    });
  });
  check(jauges.length === 2, `deux jauges rendues (${jauges.length})`);
  check(
    jauges.length === 2 && jauges[0].top === jauges[1].top,
    jauges.length === 2
      ? `les deux jauges sont sur la MEME ligne (y = ${jauges[0].top} et ${jauges[1].top})`
      : "les deux jauges ne sont pas mesurables",
  );

  // VERMILLON : on compare a la valeur REELLEMENT calculee pour le jeton
  // d'accent, au lieu d'ecrire une couleur en dur ici. Un vecteur qui porte sa
  // propre copie de la palette rougit a la prochaine repalettisation pour une
  // raison qui n'est pas un defaut.
  const vermillon = await s.page.evaluate(() => {
    const sonde = document.createElement("span");
    sonde.className = "bg-rk-accent";
    document.body.appendChild(sonde);
    const c = getComputedStyle(sonde).backgroundColor;
    sonde.remove();
    return c;
  });
  check(
    jauges.every((j) => j.fond === vermillon),
    `les barres sont remplies en VERMILLON (${jauges.map((j) => j.fond).join(" / ")} contre ${vermillon} attendu)`,
  );

  // -------------------------------------------------------------------
  // 5. L'HEURE DE LA MESURE EST A COTE DE LA VALEUR
  //
  // Le pourcentage ne bouge qu'a la reception d'un `rate_limit_event` : il
  // date du dernier tour d'agent, pas de l'instant du regard. On ne corrige
  // pas un retard, on cesse de promettre du temps reel.
  // -------------------------------------------------------------------
  const heures = [...barre.matchAll(/à\s+(\d{2}:\d{2})/g)].map((m) => m[1]);
  check(
    heures.length === 2,
    `chaque jauge porte SON heure de mesure (${heures.join(", ") || "aucune"}) - une heure globale attribuerait a l'une la fraicheur de l'autre`,
  );
  check(
    !barre.includes("à —"),
    "l'heure de mesure est renseignee, pas un tiret de valeur absente",
  );

  await s.page.screenshot({ path: path.join(OUT, "quota-fenetre-contraignante.png") });
  // Cadrage serre sur la barre haute : c'est la piece a conviction lisible.
  await s.page
    .locator('[data-surface="barre-haute"]')
    .screenshot({ path: path.join(OUT, "quota-barre-haute.png") });

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.kill();
  tuerPont();
}

done();
