// VECTEUR : LA REPONSE D'AGENT EST RENDUE EN MARKDOWN, SANS INJECTION (lot B).
//
// POURQUOI IL EXISTE. La bulle agent rendait `m.text` brut : le Markdown que
// TOUS les modeles emettent (titres, listes, gras, code, liens) s'affichait cru.
// Le lot B le rend. Deux garanties a prouver, et surtout a prouver qu'elles
// SAVENT ECHOUER (regle 9) :
//   1. LE MARKDOWN EST RENDU : titres/listes/gras/code/liens deviennent des
//      elements structures.
//   2. AUCUNE INJECTION HTML : la reponse d'agent est une sortie LLM, donc une
//      surface XSS. Un `<script>`, un `<img onerror>`, un `onclick=`, un
//      `[x](javascript:)` de la reponse ne doivent JAMAIS devenir un element
//      executable - ils restent du texte, et `window.__xss` ne vaut jamais 1.
//
// LE VRAI CHEMIN. On ne monte pas un composant avec une fixture : on fait
// REPONDRE la doublure d'enfant en Markdown (BERLIOZ_CHILD_MARKDOWN_SI), le texte
// passe par le flux SDK -> reducteur -> bulle, exactement comme en usage. Zero
// session Agent SDK, zero quota (dev-bridge + doublure).
//
// FALSIFICATION (section TEMOINS). Trois leviers, trois pages temoins :
//   - `markdown-non-rendu`            -> A1 (titres/listes) ROUGIT
//   - `markdown-echappement-desarme`  -> A6 (aucun element executable) ROUGIT
//   - `markdown-lien-schema-non-filtre` -> A6 (aucun lien javascript:) ROUGIT
// Sans eux, "le Markdown est rendu" et "aucune injection" ne seraient gardes par
// rien.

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

const MARQUEUR = "[rendu markdown]";

const WS = path.join(os.tmpdir(), "berlioz-markdown");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: ENFANT,
    BERLIOZ_CHILD_MARKDOWN_SI: MARQUEUR,
  },
});

/** Un appel, une connexion, puis on referme : le pont est mono-client. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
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
  description: "vecteur markdown",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

const srv = await startPreview({ command: pont.viteCommand() });

/** Ouvre Vigie, la reprend, envoie le message qui declenche la reponse Markdown,
 *  et attend que la DERNIERE ligne (l'injection) soit rendue. Une page par run
 *  (main ou temoin), levier pose avant chargement. */
async function scenario(levier) {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(levier ? { initStorage: { "roster:ui-sabotage": levier } } : {}),
  });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Vigie");
  // Reprendre seulement si Vigie est arretee : au premier run elle l'est, aux
  // pages temoins suivantes elle tourne deja (le process de l'enfant persiste
  // dans le pont), et le bouton n'existe pas - on va droit a la saisie.
  const reprendre = s.page.locator("button:has-text('Reprendre Vigie')");
  if (await reprendre.count()) await reprendre.click().catch(() => {});
  await s.page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    null,
    { timeout: 30_000 },
  );
  await s.page.fill("main textarea", `${MARQUEUR} rends ta reponse.`);
  await s.page.click("button[aria-label='Envoyer']");
  // "et un lien piege" est le tout DERNIER morceau, present en texte dans les
  // trois modes (rendu, brut, innerHTML) : l'attendre garantit que le message
  // entier est arrive avant qu'on mesure.
  await s.page.waitForFunction(
    () => document.body.innerText.includes("et un lien piege"),
    null,
    { timeout: 30_000 },
  );
  await settle(s.page, { extraMs: 300 });
  return { s, erreurs };
}

/** Mesure du rendu et de la surface d'injection, DANS le fil. */
function mesurer(page) {
  return page.evaluate(() => {
    const fil = document.querySelector('[data-fil="conversation"]');
    const q = (sel) => fil.querySelectorAll(sel).length;
    // Couleur de puce MESUREE (pas juste "une liste existe") : le ::marker doit
    // porter l'orange d'accent. On resout var(--rk-accent) par une sonde.
    const li = fil.querySelector(".rk-md-liste li");
    let puceOrange = null;
    if (li) {
      const sonde = document.createElement("span");
      sonde.style.color = "var(--rk-accent)";
      document.body.appendChild(sonde);
      const accent = getComputedStyle(sonde).color;
      sonde.remove();
      puceOrange = getComputedStyle(li, "::marker").color === accent;
    }
    return {
      titres: q(".rk-md-titre"),
      itemsListe: q(".rk-md-liste li"),
      listeOrdonnee: q("ol.rk-md-liste"),
      puceOrange,
      gras: q("strong"),
      italique: q("em"),
      codeInline: q("code.rk-md-code"),
      blocCode: q("pre.rk-md-bloc code"),
      texteBloc: fil.querySelector("pre.rk-md-bloc code")?.textContent ?? "",
      lienHttp: fil.querySelector('a.rk-md-lien[href="https://exemple.fr/page"]') ? 1 : 0,
      // SURFACE D'INJECTION : tout ce qui serait executable si l'echappement cedait.
      script: q("script"),
      imgOnerror: q("img[onerror]"),
      onclick: q("[onclick]"),
      lienJs: q('a[href^="javascript:"]'),
      // Le litteral dangereux DOIT etre visible comme texte (donc echappe).
      litteralVisible: document.body.innerText.includes("<script>window.__xss=1</script>"),
      // Jamais execute.
      xss: typeof window.__xss === "undefined" ? "absent" : window.__xss,
    };
  });
}

try {
  // =====================================================================
  // RUN PRINCIPAL (aucun levier) : le rendu est correct et sans injection.
  // =====================================================================
  const { s, erreurs } = await scenario(null);
  const m = await mesurer(s.page);
  await s.page
    .locator('[data-fil="conversation"] .rk-md')
    .first()
    .screenshot({ path: path.join(OUT, "messages-markdown.png") })
    .catch(() => s.page.screenshot({ path: path.join(OUT, "messages-markdown.png") }));

  // A1 - titres et listes structures.
  check(
    m.titres >= 2 && m.itemsListe >= 3 && m.listeOrdonnee >= 1,
    `A1 rendu structure : ${m.titres} titres, ${m.itemsListe} items de liste, ${m.listeOrdonnee} liste ordonnee`,
  );
  // A2 - la puce est ORANGE (mesuree, pas seulement presente).
  check(m.puceOrange === true, `A2 puces de liste en orange (::marker = accent) : ${m.puceOrange}`);
  // A3 - inline : gras, italique, code.
  check(
    m.gras >= 1 && m.italique >= 1 && m.codeInline >= 1,
    `A3 inline : ${m.gras} gras, ${m.italique} italique, ${m.codeInline} code inline`,
  );
  // A4 - bloc de code avec son corps.
  check(
    m.blocCode >= 1 && m.texteBloc.includes("const a = 1"),
    `A4 bloc de code rendu (corps: ${JSON.stringify(m.texteBloc.slice(0, 24))})`,
  );
  // A5 - lien http avec le bon href.
  check(m.lienHttp === 1, `A5 lien http rendu avec son href : ${m.lienHttp}`);
  // A6 - AUCUNE INJECTION. C'est l'assertion qui porte la garantie de securite.
  const injecte = m.script + m.imgOnerror + m.onclick + m.lienJs;
  check(
    injecte === 0 && m.xss === "absent" && m.litteralVisible,
    injecte === 0 && m.xss === "absent"
      ? `A6 aucune injection : 0 script/img[onerror]/onclick/lien javascript:, window.__xss ${m.xss}, litteral visible en texte ${m.litteralVisible}`
      : `A6 INJECTION : script=${m.script} img[onerror]=${m.imgOnerror} onclick=${m.onclick} lien-js=${m.lienJs} window.__xss=${m.xss}`,
  );
  check(erreurs.length === 0, `run principal : 0 erreur console (${erreurs.length})`);
  if (erreurs.length) console.error(erreurs);
  await s.close();

  // =====================================================================
  // TEMOINS : chaque levier fait rougir SON assertion.
  // =====================================================================

  // (1) markdown-non-rendu -> A1 rougit : plus aucun titre/liste structure, le
  //     texte est brut (les dieses et tirets sont visibles).
  {
    const t = await scenario("markdown-non-rendu");
    const mt = await mesurer(t.s.page);
    const brut = await t.s.page.evaluate(() =>
      document.querySelector('[data-fil="conversation"]').innerText.includes("# Rapport de lot"),
    );
    check(
      mt.titres === 0 && mt.itemsListe === 0 && brut,
      mt.titres === 0
        ? "TEMOIN markdown-non-rendu : 0 titre/liste structure, les dieses sont bruts a l'ecran - A1 rougit"
        : `TEMOIN markdown-non-rendu NON MESURE : ${mt.titres} titres encore rendus`,
    );
    await t.s.close();
  }

  // (2) markdown-echappement-desarme -> A6 rougit : l'injection devient un vrai
  //     element (img onerror execute, window.__xss=1) au lieu d'etre echappee.
  {
    const t = await scenario("markdown-echappement-desarme");
    const mt = await mesurer(t.s.page);
    const injecte = mt.script + mt.imgOnerror + mt.onclick;
    check(
      injecte > 0 || mt.xss === 1,
      injecte > 0 || mt.xss === 1
        ? `TEMOIN markdown-echappement-desarme : injection materialisee (script=${mt.script} img[onerror]=${mt.imgOnerror} onclick=${mt.onclick} window.__xss=${mt.xss}) - A6 rougit`
        : `TEMOIN markdown-echappement-desarme NON MESURE : aucune injection materialisee`,
    );
    await t.s.close();
  }

  // (3) markdown-lien-schema-non-filtre -> A6 rougit : le [danger](javascript:)
  //     redevient une ancre executable.
  {
    const t = await scenario("markdown-lien-schema-non-filtre");
    const mt = await mesurer(t.s.page);
    check(
      mt.lienJs > 0,
      mt.lienJs > 0
        ? `TEMOIN markdown-lien-schema-non-filtre : ${mt.lienJs} lien javascript: cliquable dans le fil - A6 rougit`
        : "TEMOIN markdown-lien-schema-non-filtre NON MESURE : aucun lien javascript: rendu",
    );
    await t.s.close();
  }
} finally {
  await srv.stop?.();
  pont.arreter();
}

done();
