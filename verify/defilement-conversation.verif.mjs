// VECTEUR DU DEFILEMENT DU FIL DE CONVERSATION.
//
// POURQUOI IL EXISTE. Le 26/07, Matteo a constate en usage reel que le fil de
// conversation ne defile pas : des que l'echange depasse la hauteur de
// l'ecran, ce qui a ete dit devient inaccessible. AUCUN vecteur ne l'avait vu.
// `roster-ui` ecrit un message et verifie que la reponse arrive ; il ne fait
// jamais defiler. Il prouvait que le moteur repond, pas qu'on peut lire la
// conversation - c'est la difference entre "le moteur repond" et "l'utilisateur
// peut lire", et elle a coute un defaut en production de recette.
//
// Ce vecteur FAIT defiler. Il n'inspecte pas des classes CSS : une assertion
// sur `min-h-0` passerait le jour ou la regression viendrait d'ailleurs, et
// c'est exactement le genre de preuve qui rassure sans rien garantir.
//
// CAUSE MESUREE LE 31/07, pour que la garde soit lisible : le <main> de
// `AgentPane` est un element flex d'une colonne sans `min-height: 0`. Sa taille
// minimale automatique vaut donc la hauteur de son CONTENU. Il gonflait a
// 2191 px dans un parent de 848, la contrainte de hauteur cessait de descendre,
// le fil recevait 2009 px de place, n'avait rien a faire defiler, et le premier
// message se retrouvait a -1195 px du haut de la fenetre.
//
// FALSIFICATION (regle 9 du CLAUDE.md). Rejoue sur le commit fautif - c'est-a-
// dire avec le `min-h-0` de `AgentPane` retire - ce vecteur DOIT rougir. Trace
// du rejeu dans le resume de la PR. Il porte aussi sa propre garde
// anti-tautologie : si le decor ne produit pas un fil qui deborde, il declare
// NON MESURE et echoue, au lieu de verdir sur un fil court qui ne prouve rien.
//
// ZERO QUOTA : dev-bridge sur un espace de travail jetable + doublure
// d'enfant (sidecar/test/berlioz-child.mjs). Aucune session Agent SDK.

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

// Espace de travail a chemin FIXE : un `mkdtemp` different a chaque execution
// se retrouverait dans les captures, que l'ecran des reglages affiche
// fidelement (meme raison que dans berlioz-surfaces).
const WS = path.join(os.tmpdir(), "berlioz-defilement");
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

/** Un appel, une connexion, puis on referme : le pont est mono-client. */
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
  description: "vecteur de defilement",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
// `reducedMotion: reduce` : le defilement devient instantane, donc mesurable
// sans attendre une animation. C'est du reglage de harnais - le produit garde
// son defilement doux pour qui n'a pas demande moins de mouvement.
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

/** Geometrie du fil, prise a l'instant ou on la demande. */
const geometrie = () =>
  s.page.evaluate(() => {
    const fil = document.querySelector('[data-fil="conversation"]');
    if (!fil) return null;
    return {
      scrollTop: Math.round(fil.scrollTop),
      scrollHeight: Math.round(fil.scrollHeight),
      clientHeight: Math.round(fil.clientHeight),
      restant: Math.round(fil.scrollHeight - fil.scrollTop - fil.clientHeight),
      // Hauteur du CONTENU, mesuree sur la colonne interne. Elle ne depend
      // PAS de la place que le fil a recue, donc elle survit au defaut : c'est
      // elle qui dit si le decor a produit assez de conversation.
      contenu: Math.round(fil.firstElementChild?.getBoundingClientRect().height ?? 0),
      fenetre: window.innerHeight,
    };
  });

const NB_TOURS = 6;

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );
  await ouvrirAgent(s.page, "Vigie");
  await s.page.click("button:has-text('Relancer Vigie')");
  await s.page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    null,
    { timeout: 30_000 },
  );

  // Le premier message est REPERABLE nommement : c'est lui qu'on ira chercher
  // apres avoir remonte le fil. Un texte generique ne prouverait pas qu'on a
  // atteint le HAUT, seulement qu'on voit du texte.
  const PREMIER = "PREMIER-MESSAGE-REPERE";
  for (let i = 0; i < NB_TOURS; i++) {
    await s.page.fill("main textarea", i === 0 ? PREMIER : `Tour numero ${i + 1}.`);
    await s.page.click("button[aria-label='Envoyer']");
    await s.page.waitForFunction(
      (n) =>
        (document.body.innerText.match(/le correctif tient en une ligne de garde/gi) ?? [])
          .length >= n,
      i + 1,
      { timeout: 30_000 },
    );
  }
  await settle(s.page, { extraMs: 600 });

  // ---------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, ET POURQUOI ELLE NE PORTE PAS SUR LE DEBORDEMENT
  //
  // Premiere version de ce vecteur : la garde mesurait `scrollHeight -
  // clientHeight` du fil. Rejoue sur le commit fautif, il rougissait bien -
  // mais SUR LA GARDE, en annoncant "decor insuffisant : NON MESURE". C'est
  // le pire des rouges : il accuse le harnais quand le produit est casse, et
  // l'auteur du prochain rejeu ira epaissir le decor au lieu de regarder
  // l'application. Un troisieme etat ne doit jamais avaler un vrai rouge.
  //
  // La garde porte donc sur ce que le DECOR controle et que le defaut ne
  // touche pas : la hauteur du CONTENU par rapport a la fenetre. Le contenu
  // fait la meme hauteur que le produit soit sain ou casse - ce qui change,
  // c'est la place qu'on lui donne. Assez de conversation pour deborder est
  // une propriete du decor ; deborder effectivement est une propriete du
  // produit, et c'est l'assertion 1 qui la juge.
  // ---------------------------------------------------------------------
  const g0 = await geometrie();
  if (!g0) {
    check(false, "NON MESURE : le fil de conversation est introuvable dans le DOM");
    throw new Error("fil absent");
  }
  check(
    g0.contenu > g0.fenetre + 300,
    `decor valide : ${NB_TOURS} tours produisent ${g0.contenu} px de conversation pour une fenetre de ${g0.fenetre} px`,
  );
  if (g0.contenu <= g0.fenetre + 300) throw new Error("decor insuffisant : NON MESURE");

  // ---------------------------------------------------------------------
  // 1. LE FIL DEFILE
  //
  // C'EST L'ASSERTION QUI PORTE LE DEFAUT. Le contenu depasse la fenetre (on
  // vient de le mesurer) : si le fil n'a pas de course de defilement, c'est
  // que la contrainte de hauteur ne lui est pas descendue.
  // ---------------------------------------------------------------------
  const deborde = g0.scrollHeight - g0.clientHeight;
  check(
    deborde > 300,
    deborde > 300
      ? `le fil a une course de defilement de ${deborde} px`
      : `le fil n'a AUCUNE course de defilement (${deborde} px) alors que la conversation fait ${g0.contenu} px : la contrainte de hauteur ne descend pas jusqu'a lui`,
  );
  await s.page.evaluate(() => {
    document.querySelector('[data-fil="conversation"]').scrollTop = 0;
  });
  await settle(s.page, { extraMs: 200 });
  const gHaut = await geometrie();
  check(gHaut.scrollTop === 0 && deborde > 0, "le fil accepte de remonter (scrollTop = 0)");

  // ---------------------------------------------------------------------
  // 2. CE QUI A ETE DIT EST REELLEMENT ATTEIGNABLE
  //
  // L'assertion qui porte le defaut. On ne demande pas "le conteneur a un
  // scrollTop" mais "le premier message est visible dans la fenetre". Avant
  // le correctif il etait a -1195 px du haut.
  // ---------------------------------------------------------------------
  const premierVisible = await s.page.evaluate((repere) => {
    const n = [...document.querySelectorAll('[data-fil="conversation"] .rk-prose')].find((e) =>
      e.textContent.includes(repere),
    );
    if (!n) return { trouve: false };
    const r = n.getBoundingClientRect();
    // ON COMPARE A LA FENETRE, PAS AU FIL. Premiere version : la comparaison
    // se faisait au rectangle du fil - or c'est justement le fil qui gonfle
    // hors de l'ecran quand le defaut est la. Rejoue sur le commit fautif,
    // l'assertion passait au VERT avec un message a -855 px : elle affirmait
    // "visible" pour quelque chose que personne ne pouvait voir. L'instrument
    // mentait exactement sur le defaut qu'il devait attraper.
    return {
      trouve: true,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      visible: r.top >= 0 && r.bottom <= window.innerHeight,
    };
  }, PREMIER);
  check(premierVisible.trouve, "le premier message est toujours dans le DOM");
  check(
    premierVisible.visible,
    premierVisible.visible
      ? `le premier message est VISIBLE a l'ecran apres remontee (haut a ${premierVisible.top} px)`
      : `le premier message est HORS DE L'ECRAN (haut a ${premierVisible.top} px, fenetre de 0 a 900) : ce qui a ete dit est perdu`,
  );
  await s.page.screenshot({ path: path.join(OUT, "defilement-fil-remonte.png") });

  // ---------------------------------------------------------------------
  // 3. AUCUN MAILLON DE LA CHAINE NE DEBORDE SON PARENT
  //
  // Assertion de CONCEPTION, qui nomme la cause au lieu de la deviner. Elle
  // rougit sur la forme exacte du defaut du 26/07 : un ancetre du fil qui
  // gonfle a la hauteur de son contenu et cesse de transmettre la contrainte.
  // ---------------------------------------------------------------------
  const debordants = await s.page.evaluate(() => {
    const out = [];
    let n = document.querySelector('[data-fil="conversation"]');
    while (n && n !== document.body) {
      const p = n.parentElement;
      if (p && n.offsetHeight > p.clientHeight + 1) {
        out.push({
          tag: n.tagName.toLowerCase(),
          classe: n.getAttribute("class") ?? "",
          hauteur: n.offsetHeight,
          place: p.clientHeight,
        });
      }
      n = p;
    }
    return out;
  });
  check(
    debordants.length === 0,
    debordants.length === 0
      ? "aucun ancetre du fil ne deborde son parent (la contrainte de hauteur descend jusqu'au fil)"
      : `un ancetre gonfle a la hauteur de son contenu : ${JSON.stringify(debordants)}`,
  );

  // ---------------------------------------------------------------------
  // 4. L'ANCRAGE EN BAS EST CONSERVE A L'ARRIVEE D'UN MESSAGE
  // ---------------------------------------------------------------------
  await s.page.evaluate(() => {
    const f = document.querySelector('[data-fil="conversation"]');
    f.scrollTop = f.scrollHeight;
    f.dispatchEvent(new Event("scroll"));
  });
  await settle(s.page, { extraMs: 200 });
  await s.page.fill("main textarea", "Message d'ancrage, envoye depuis le bas.");
  await s.page.click("button[aria-label='Envoyer']");
  await s.page.waitForFunction(
    (n) =>
      (document.body.innerText.match(/le correctif tient en une ligne de garde/gi) ?? []).length >=
      n,
    NB_TOURS + 1,
    { timeout: 30_000 },
  );
  await settle(s.page, { extraMs: 400 });
  const gBas = await geometrie();
  // PRECONDITION POSITIVE. Sans course de defilement, "on est reste en bas"
  // est vrai par construction : il n'y a pas d'ailleurs ou etre. L'assertion
  // verdirait sur un produit casse. On exige donc que la course existe, et on
  // le dit dans le libelle plutot que de laisser croire a une mesure.
  check(
    gBas.scrollHeight - gBas.clientHeight > 300 && gBas.restant <= 64,
    gBas.scrollHeight - gBas.clientHeight > 300
      ? `ancrage conserve : a l'arrivee du message on est reste en bas (${gBas.restant} px sous le bord)`
      : "ancrage NON MESURABLE : le fil n'a pas de course de defilement, etre 'en bas' ne veut rien dire",
  );
  await s.page.screenshot({ path: path.join(OUT, "defilement-fil-ancre-bas.png") });

  // ---------------------------------------------------------------------
  // 5. ... ET IL NE S'IMPOSE PAS QUAND ON LIT PLUS HAUT
  //
  // Sans cette assertion, un ancrage inconditionnel passerait la 4 et
  // rejouerait le defaut sous une autre forme : la conversation redeviendrait
  // illisible pendant qu'un agent ecrit, puisque chaque delta arracherait la
  // vue. On perdrait a nouveau l'acces a ce qui a ete dit, par un autre
  // chemin que celui du 26/07.
  // ---------------------------------------------------------------------
  await s.page.evaluate(() => {
    const f = document.querySelector('[data-fil="conversation"]');
    f.scrollTop = 0;
    f.dispatchEvent(new Event("scroll"));
  });
  await settle(s.page, { extraMs: 200 });
  await s.page.fill("main textarea", "Message envoye pendant qu'on relit le haut.");
  await s.page.click("button[aria-label='Envoyer']");
  await s.page.waitForFunction(
    (n) =>
      (document.body.innerText.match(/le correctif tient en une ligne de garde/gi) ?? []).length >=
      n,
    NB_TOURS + 2,
    { timeout: 30_000 },
  );
  await settle(s.page, { extraMs: 400 });
  const gLecture = await geometrie();
  // Meme precondition que ci-dessus : "on n'a pas ete arrache du haut" est
  // vrai gratuitement quand on ne peut pas quitter le haut.
  check(
    gLecture.scrollHeight - gLecture.clientHeight > 300 && gLecture.scrollTop <= 64,
    gLecture.scrollHeight - gLecture.clientHeight > 300
      ? `lecture preservee : un message qui arrive n'arrache pas la vue (scrollTop reste a ${gLecture.scrollTop})`
      : "lecture NON MESURABLE : sans course de defilement, rester en haut n'est pas un choix",
  );

  // ---------------------------------------------------------------------
  // 6. LE FIL EST ATTEIGNABLE AU CLAVIER
  //
  // Une zone qui defile et qu'on ne peut pas atteindre sans pointeur perd son
  // contenu deborde pour qui navigue au clavier - le meme defaut, pour une
  // partie des utilisateurs seulement.
  // ---------------------------------------------------------------------
  const clavier = await s.page.evaluate(() => {
    const f = document.querySelector('[data-fil="conversation"]');
    f.focus();
    return {
      focusable: document.activeElement === f,
      role: f.getAttribute("role"),
      etiquette: f.getAttribute("aria-label"),
    };
  });
  check(clavier.focusable, "le fil prend le focus clavier (son contenu deborde reste atteignable)");
  check(
    clavier.role === "log" && Boolean(clavier.etiquette),
    `le fil est annonce (role=${clavier.role}, etiquette presente)`,
  );

  // ---------------------------------------------------------------------
  // 7. CONFORT DE LECTURE - la compensation du tout-monospace
  //
  // Arbitrage du 25/07, reaffirme dans l'ordre du 31/07 : elle n'est pas
  // optionnelle. On mesure le RENDU, pas la feuille de style : c'est la
  // largeur reellement occupee par un paragraphe qui fatigue l'oeil, et elle
  // depend de la fenetre autant que du CSS.
  // ---------------------------------------------------------------------
  const prose = await s.page.evaluate(() => {
    const n = [...document.querySelectorAll('[data-fil="conversation"] .rk-prose')].find(
      (e) => e.textContent.length > 200,
    );
    if (!n) return null;
    const cs = getComputedStyle(n);
    const corps = parseFloat(cs.fontSize);
    // Largeur d'un caractere DANS LA POLICE RENDUE : en monospace, la
    // conversion px -> caracteres est exacte, ce qui rend la mesure lisible.
    const sonde = document.createElement("span");
    sonde.textContent = "0".repeat(100);
    sonde.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${cs.font}`;
    n.appendChild(sonde);
    const parCar = sonde.getBoundingClientRect().width / 100;
    sonde.remove();
    return {
      corps,
      interligne: parseFloat(cs.lineHeight) / corps,
      largeurCar: n.getBoundingClientRect().width / parCar,
    };
  });
  check(prose !== null, "un paragraphe de prose longue est present et mesurable");
  check(
    prose.corps >= 13 && prose.corps <= 14,
    `corps de la prose a ${prose.corps.toFixed(1)} px (attendu 13-14)`,
  );
  check(
    prose.interligne >= 1.65 && prose.interligne <= 1.75,
    `interligne a ${prose.interligne.toFixed(2)} (attendu 1,7)`,
  );
  check(
    prose.largeurCar <= 78,
    `colonne rendue a ${prose.largeurCar.toFixed(0)} caracteres (bornee vers 70, jamais toute la fenetre)`,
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
