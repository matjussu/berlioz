// VECTEUR DU FIL 1a ET DU COMPOSEUR (refonte V7, lot 2b).
//
// Ce qu'il protege, dans l'ordre de l'ordre du 11/09 et de l'arbitrage de 15h27 :
//   - LES BULLES 1a : vous a droite en encre pleine, l'agent a gauche sur feuille
//     bordee, l'echange entre agents en double cadre ;
//   - L'HEURE ET LE CANAL de chaque message : "bureau" pour la saisie de cette
//     fenetre, "via Telegram" pour ce qui arrive du telephone par Telegram
//     (pipeline reel : transport Bot API mocke, STT stub, fixture JPEG) ;
//   - RIEN D'INVENTE : l'argument et la duree d'un outil termine, le texte d'une
//     commande inconnue, le corps d'un echange entre agents s'ecrivent "non
//     mesure" (le rendu du systeme), jamais un creux muet ni une valeur ;
//   - LE COMPOSEUR A 480 PX : la palette tient dans la fiche, Echap la ferme
//     SANS fermer la fiche, le texte d'attente tient dans la saisie ;
//   - LES ANIMATIONS DU FIL coupees sous mouvement reduit, en pause fenetre cachee.
//
// Proprietes STRUCTURELLES (le code n'a aucune valeur a afficher a la place du
// non mesure) : verifiees en direct, sans levier fabrique (regle 9). L'ancrage,
// garantie nouvelle du lot, a ses deux leviers et leurs temoins dans
// verify/defilement-conversation.verif.mjs.
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure (berlioz-child).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";
import { CAPTURE_SOCKET, parLaPage, suivreTrames } from "./socket-page.mjs";

const { check, done } = makeCheck();
const RACINE = path.resolve(".");
const OUT = "verify/captures/fil";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-fil-1a");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });
const STATE = path.join(WS, "mock-state.json");
fs.writeFileSync(STATE, JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
// Le graphe autorise l'envoyeur a ecrire a Jarvis (deny par defaut sans lui).
fs.writeFileSync(path.join(WS, "graphe.json"), JSON.stringify({ aretes: [["envoyeur", "jarvis"]] }) + "\n");

const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: path.join(RACINE, "sidecar/test/berlioz-child.mjs"),
    ROSTER_TG_TRANSPORT: path.join(RACINE, "sidecar/test/telegram-mock.mjs"),
    ROSTER_TG_FILE_TRANSPORT: path.join(RACINE, "sidecar/test/telegram-file-mock.mjs"),
    ROSTER_TG_MOCK_STATE: STATE,
    BERLIOZ_STT_BIN: path.join(RACINE, "sidecar/test/berlioz-stt-stub.mjs"),
    BERLIOZ_STT_MODEL: path.join(RACINE, "sidecar/test/fixtures/photo.jpg"),
    ROSTER_POLL_INTERVAL_MS: "200",
    // Watchdog de fin de vie du pont : defaut 10 s apres le depart du dernier
    // client desktop. Sur un worktree a cache vite FROID, la premiere compile
    // vite dev depasse ces 10 s -> le moteur est tue avant que la page atteigne
    // barre-haute, puis "chargement suspendu, reload" + timeout gotoWithRetry
    // (mesure du 17/09, ce worktree). On etend la grace, comme graphe.verif.mjs
    // et reglages-hub.verif.mjs (pont-de-test.mjs ne la regle pas).
    ROSTER_WATCHDOG_GRACE_MS: "60000",
  },
});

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

// Decor moteur, AVANT la page (le pont est mono-client) : un agent et son canal
// Telegram sur le transport mocke, chat pre-appaire ; un second agent emetteur.
await rpc("agent.create", { slug: "jarvis", name: "Jarvis", allowed_tools: ["Read"], claude_md: "# Jarvis\n" });
await rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" });
await rpc("channel.create", { name: "test", agent: "jarvis", token: TOKEN });
await rpc("channel.start", { connector: "test" });
await rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop" });
await s.page.addInitScript(CAPTURE_SOCKET);
const trames = suivreTrames(s.page);
const erreurs = [];
s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
s.page.on("pageerror", (e) => erreurs.push(String(e)));

const FICHE = '[data-fiche="jarvis"]';
const reponses = (n) =>
  s.page.waitForFunction(
    ({ f, n }) => (document.querySelector(f)?.innerText.match(/le correctif tient en une ligne de garde/gi) ?? []).length >= n,
    { f: FICHE, n },
    { timeout: 30_000 },
  );

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Jarvis");
  await s.page.click("button:has-text('Reprendre Jarvis')");
  await s.page.waitForFunction(
    (f) => {
      const t = document.querySelector(`${f} textarea`);
      return t && !t.disabled;
    },
    FICHE,
    { timeout: 30_000 },
  );

  // ------------------------------------------------------------------------
  // 1. LA SAISIE DU BUREAU, ET LA REPONSE
  // ------------------------------------------------------------------------
  await s.page.fill(`${FICHE} textarea`, "Message du bureau.");
  await s.page.click(`${FICHE} button[aria-label='Envoyer']`);
  await reponses(1);
  await settle(s.page, { extraMs: 300 });
  const bureau = await s.page.evaluate((f) => {
    const col = document.querySelector(`${f} [data-fil="conversation"]`).firstElementChild;
    const rc = col.getBoundingClientRect();
    const moi = [...col.querySelectorAll('[data-role="user"]')].find((n) => n.innerText.includes("Message du bureau."));
    const agent = col.querySelector('[data-role="agent"]');
    const bm = moi?.querySelector(".rk-bulle-moi");
    const ba = agent?.querySelector(".rk-bulle-agent");
    return {
      metaMoi: moi?.querySelector(".rk-fil-meta")?.innerText.replace(/\s+/g, " ").trim() ?? null,
      metaAgent: agent?.querySelector(".rk-fil-meta")?.innerText.replace(/\s+/g, " ").trim() ?? null,
      moiADroite: !!moi && Math.abs(moi.getBoundingClientRect().right - rc.right) <= 2,
      agentAGauche: !!agent && Math.abs(agent.getBoundingClientRect().left - rc.left) <= 2,
      encre: bm ? getComputedStyle(bm).backgroundColor : null,
      fondFil: getComputedStyle(document.querySelector(`${f} [data-fil="conversation"]`)).backgroundColor,
      cadreAgent: ba ? getComputedStyle(ba).borderTopStyle : null,
    };
  }, FICHE);
  check(/^Vous \d\d:\d\d bureau$/i.test(bureau.metaMoi ?? ""), `VOUS : heure et canal "bureau" ("${bureau.metaMoi}")`);
  check(/^Jarvis \d\d:\d\d$/i.test(bureau.metaAgent ?? ""), `AGENT : nom et heure ("${bureau.metaAgent}")`);
  check(bureau.moiADroite && bureau.agentAGauche, "1a : vous a droite, l'agent a gauche");
  check(!!bureau.encre && bureau.encre !== bureau.fondFil && bureau.encre !== "rgba(0, 0, 0, 0)", `1a : votre bulle est en encre pleine (${bureau.encre})`);
  check(bureau.cadreAgent === "solid", `1a : la bulle de l'agent est bordee (${bureau.cadreAgent})`);

  // ------------------------------------------------------------------------
  // 2. RIEN D'INVENTE DANS LA TRACE ET LA COMMANDE
  // ------------------------------------------------------------------------
  const trace = await s.page.evaluate((f) => {
    const lignes = [...document.querySelectorAll(`${f} [data-trace-outil]`)];
    return {
      lignes: lignes.map((l) => ({
        etat: l.getAttribute("data-etat"),
        nm: [...l.querySelectorAll(".rk-nm-creux")].map((n) => n.getAttribute("aria-label")),
        texte: l.innerText.replace(/\s+/g, " ").trim(),
      })),
      shell: [...document.querySelectorAll(`${f} [data-shell] .rk-nm-creux`)].map((n) => n.getAttribute("aria-label")),
    };
  }, FICHE);
  const termines = trace.lignes.filter((l) => l.etat === "termine");
  const enCours = trace.lignes.filter((l) => l.etat === "en-cours");
  check(trace.lignes.length >= 2 && termines.length >= 1, `decor : la trace a un outil termine et un en cours (${trace.lignes.map((l) => l.etat).join(",")})`);
  // LOT C (retrait demande par Matteo) : l'argument d'un outil, et la duree d'un
  // outil TERMINE, ne sont pas mesures (le reducteur ne garde que {id, nom,
  // termine}) et ne s'affichent plus EN "non mesure" partout - on les RETIRE. Une
  // ligne d'outil ne porte donc plus aucun creux : elle dit le nom, et pour
  // l'outil COURANT seulement, sa duree en direct (ou "en cours").
  check(
    trace.lignes.every((l) => l.nm.length === 0),
    `TRACE : plus de creux "non mesuré" sur les outils (Argument/Durée retires au lot C) : ${trace.lignes.map((l) => l.nm.join("+") || "aucun").join(" | ")}`,
  );
  check(
    termines.every((l) => l.texte.length > 0),
    `un outil termine dit son nom (${termines.map((l) => l.texte).join(" | ")})`,
  );
  check(
    enCours.every((l) => /en cours/i.test(l.texte) || /\d/.test(l.texte)),
    `un outil en cours dit son etat ou sa duree en direct (${enCours.map((l) => l.texte).join(" | ")})`,
  );
  check(trace.shell.includes("Texte de la commande : non mesuré"), "NON MESURE : une commande dont le texte n'est pas connu le dit");

  // ------------------------------------------------------------------------
  // 3. TELEGRAM : texte, vocal, photo, par le pipeline reel
  // ------------------------------------------------------------------------
  const base = { date: 1_770_000_000, chat: { id: CHAT, type: "private" }, from: { id: CHAT, first_name: "Matteo", username: "matjussu" } };
  fs.writeFileSync(
    STATE,
    JSON.stringify({
      updates: [
        { update_id: 10, message: { message_id: 610, ...base, text: "tu peux regarder ce point ?" } },
        { update_id: 11, message: { message_id: 611, ...base, caption: "le schema", photo: [{ file_id: "ph_big", file_size: 5119 }] } },
        { update_id: 12, message: { message_id: 612, ...base, voice: { file_id: "vo_1", file_size: 4096 } } },
      ],
      calls: [],
      sent: [],
      reactions: [],
    }) + "\n",
  );
  const telegramVu = await s.page
    .waitForFunction(
      (f) => {
        const fiche = document.querySelector(f);
        const b = fiche?.innerText ?? "";
        return b.includes("tu peux regarder ce point ?") && b.includes("un vocal de test") && !!fiche.querySelector('[data-kind="photo"] img');
      },
      FICHE,
      { timeout: 30_000 },
    )
    .then(() => true)
    .catch(() => false);
  check(telegramVu, "decor : les trois messages Telegram sont dans le fil (texte, vocal transcrit, photo)");
  const tg = await s.page.evaluate((f) => {
    const bulles = [...document.querySelectorAll(`${f} [data-role="user"]`)].filter((n) => n.innerText.includes("via Telegram") || n.querySelector('[data-kind]'));
    const parKind = (k) => document.querySelector(`${f} [data-role="user"][data-kind="${k}"]`);
    return {
      tags: ["text", "voice", "photo"].map((k) => {
        const n = [...document.querySelectorAll(`${f} [data-role="user"][data-kind="${k}"]`)].pop();
        return n?.querySelector(".rk-fil-meta")?.innerText.replace(/\s+/g, " ").trim() ?? null;
      }),
      egaliseur: !!parKind("voice")?.querySelector(".rk-meq--fixe"),
      nb: bulles.length,
    };
  }, FICHE);
  check(tg.tags.every((t) => /via Telegram/i.test(t ?? "")), `CANAL : les trois arrivees portent "via Telegram" (${tg.tags.join(" | ")})`);
  check(tg.egaliseur, "1a : le vocal porte l'egaliseur fige");

  // ------------------------------------------------------------------------
  // 4. L'ECHANGE ENTRE AGENTS, AVEC SON CORPS (refonte chat, lot A)
  //
  // Le bus PORTE un payload (mesure au gate du 17/09) : la bulle projette le
  // texte en prose et l'image en indicateur par ref (les octets ne traversent
  // pas le bus, cf agent-input.mjs). Forme V2 : cadre simple + barre relais
  // orange a gauche, plus de double cadre "non mesure". La falsification "corps
  // cache sous levier" est le temoin trafic-corps-vide, en bas de ce fichier.
  // ------------------------------------------------------------------------
  const CORPS_A2A = "le correctif est pousse, tu peux relire";
  await parLaPage(s.page, trames, "bus.publish", {
    envelope: { from: "envoyeur", to: "jarvis", type: "info", payload: { text: CORPS_A2A } },
  });
  const pairVu = await s.page
    .waitForFunction(
      (arg) => {
        const n = document.querySelector(`${arg.f} [data-role="peer"]`);
        return !!n && n.innerText.includes(arg.corps);
      },
      { f: FICHE, corps: CORPS_A2A },
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  const pair = await s.page.evaluate((f) => {
    const n = document.querySelector(`${f} [data-role="peer"]`);
    const b = n?.querySelector(".rk-bulle-a2a");
    const cs = n ? getComputedStyle(n) : null;
    return {
      meta: n?.querySelector(".rk-fil-meta")?.innerText.replace(/\s+/g, " ").trim() ?? null,
      corps: b?.innerText.replace(/\s+/g, " ").trim() ?? null,
      barreW: cs ? Math.round(parseFloat(cs.borderLeftWidth)) : null,
      barreCouleur: cs ? cs.borderLeftColor : null,
      double: b ? getComputedStyle(b).outlineStyle : null,
      creuxCorps: [...(n?.querySelectorAll(".rk-nm-creux") ?? [])]
        .map((x) => x.getAttribute("aria-label"))
        .filter((x) => /Contenu du message/.test(x ?? "")).length,
    };
  }, FICHE);
  // `innerText` rend les capitales du CSS : les comparaisons ignorent la casse.
  check(pairVu, `A2A : le corps de l'echange est AFFICHE dans la bulle ("${pair.corps}")`);
  check(
    /envoyeur/i.test(pair.meta ?? "") && /jarvis/i.test(pair.meta ?? "") && /\binfo\b/i.test(pair.meta ?? "") && /\d\d:\d\d/.test(pair.meta ?? ""),
    `A2A : en-tete from->to · type · heure ("${pair.meta}")`,
  );
  check(pair.barreW === 4 && pair.barreCouleur && pair.barreCouleur !== "rgba(0, 0, 0, 0)", `1a V2 : barre relais 4 px coloree a gauche (${pair.barreW} px, ${pair.barreCouleur})`);
  check(pair.creuxCorps === 0, "1a V2 : plus de creux 'Contenu du message' (le bus porte le corps, il est affiche)");
  check(pair.double === "none", `1a V2 : cadre simple, plus de double cadre (outline ${pair.double})`);

  // L'INDICATEUR D'IMAGE : une image transmise par REF (les octets ne traversent
  // pas le bus). Un rejet d'entree resterait visible (regle 9) - meme surface.
  await parLaPage(s.page, trames, "bus.publish", {
    envelope: { from: "envoyeur", to: "jarvis", type: "info", payload: { image: { ref: "img:temoin-42" } } },
  });
  const refTexte = await s.page
    .waitForFunction((f) => document.querySelector(`${f} .rk-a2a-image[data-etat="ref"] .rk-a2a-image-ref`)?.textContent ?? null, FICHE, { timeout: 10_000 })
    .then((h) => h.jsonValue())
    .catch(() => null);
  check(/img:temoin-42/.test(refTexte ?? ""), `A2A : image transmise rendue en indicateur par ref ("${refTexte}")`);

  // La bulle d'echange entre en fondu (.3 s) : la capture attend qu'il soit fini.
  await settle(s.page, { extraMs: 400 });
  await s.page.screenshot({ path: path.join(OUT, "fil-1440.png") });

  // ------------------------------------------------------------------------
  // 5. LES ANIMATIONS : fenetre cachee (pause), mouvement reduit (coupees)
  // ------------------------------------------------------------------------
  const anim = () =>
    s.page.evaluate((f) => {
      const c = document.querySelector(`${f} .rk-carre-cours`);
      if (!c) return null;
      const cs = getComputedStyle(c);
      return { nom: cs.animationName, jeu: cs.animationPlayState };
    }, FICHE);
  const avant = await anim();
  await s.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await s.page.waitForTimeout(150);
  const cachee = await anim();
  await s.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await s.page.emulateMedia({ reducedMotion: "reduce" });
  await s.page.waitForTimeout(150);
  const reduit = await anim();
  await s.page.emulateMedia({ reducedMotion: "no-preference" });
  check(avant?.nom === "rk-carre-bat" && avant.jeu === "running", `decor : le carre ORANGE d'un outil en cours bat (${JSON.stringify(avant)})`);
  check(cachee?.jeu === "paused", `FENETRE CACHEE : l'animation du fil est en pause (${JSON.stringify(cachee)})`);
  check(reduit?.nom === "none", `MOUVEMENT REDUIT : l'animation du fil est coupee (${JSON.stringify(reduit)})`);

  // ------------------------------------------------------------------------
  // 6. LE COMPOSEUR A 480 PX : palette, Echap, texte d'attente
  // ------------------------------------------------------------------------
  const largeurFiche = await s.page.$eval(FICHE, (e) => Math.round(e.getBoundingClientRect().width));
  check(Math.abs(largeurFiche - 480) <= 1, `decor : la fiche fait 480 px (${largeurFiche})`);
  // La palette se reconnait a son attribut, pas a son texte : `innerText` rend
  // les capitales du CSS ("COMMANDES"), et la premiere version, qui cherchait
  // "Commandes", ne la trouvait jamais - sa verification d'Echap etait donc
  // verte sans rien mesurer (run du 11/09).
  await s.page.fill(`${FICHE} textarea`, "/");
  const palette = await s.page
    .waitForFunction(
      (f) => {
        const fiche = document.querySelector(f);
        const p = fiche?.querySelector("[data-palette]");
        if (!p) return null;
        const rp = p.getBoundingClientRect();
        const rf = fiche.getBoundingClientRect();
        return { dedans: rp.left >= rf.left - 1 && rp.right <= rf.right + 1 && rp.width > 0, largeur: Math.round(rp.width) };
      },
      FICHE,
      { timeout: 5000 },
    )
    .then((h) => h.jsonValue())
    .catch(() => null);
  check(palette?.dedans === true, `PALETTE : elle tient dans la fiche de 480 px (${JSON.stringify(palette)})`);
  await s.page.keyboard.press("Escape");
  await s.page.waitForTimeout(250);
  const apresEchap = await s.page.evaluate((f) => ({
    palette: !!document.querySelector(`${f} [data-palette]`),
    fiche: !!document.querySelector(f),
    saisie: document.querySelector(`${f} textarea`)?.value ?? null,
  }), FICHE);
  // Precondition positive : sans palette ouverte avant, "Echap l'a fermee" est
  // vrai par construction.
  check(
    palette !== null && !apresEchap.palette && apresEchap.fiche && apresEchap.saisie === "",
    palette === null
      ? "ECHAP NON MESURABLE : la palette ne s'est pas ouverte"
      : `ECHAP ferme la palette SANS fermer la fiche (${JSON.stringify(apresEchap)})`,
  );
  await s.page.screenshot({ path: path.join(OUT, "composeur-480.png"), clip: await s.page.$eval(FICHE, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.bottom - 220, width: r.width, height: 220 }; }) });

  // Le texte d'attente d'un agent en pause tient dans la saisie. Arreter vit dans
  // Reglages > Moteur depuis l'ordre 2053 : on y va, on arrete, on referme.
  await s.page.click(`${FICHE} [data-action="reglages"]`);
  await s.page.click(`${FICHE} button[role="tab"][data-onglet="moteur"]`);
  await s.page.click(`${FICHE} [data-surface="reglages-agent"] [data-action="arreter"]`);
  await s.page.click(`${FICHE} [data-action="reglages"]`);
  await s.page.waitForFunction((f) => document.querySelector(`${f} textarea`)?.disabled === true, FICHE, { timeout: 12_000 });
  const attente = await s.page.evaluate((f) => {
    const t = document.querySelector(`${f} textarea`);
    const cs = getComputedStyle(t, "::placeholder");
    const sonde = document.createElement("span");
    sonde.textContent = t.placeholder.toUpperCase();
    sonde.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font-family:${cs.fontFamily};font-size:${cs.fontSize};letter-spacing:${cs.letterSpacing};font-weight:${cs.fontWeight}`;
    document.body.appendChild(sonde);
    const w = sonde.getBoundingClientRect().width;
    sonde.remove();
    const st = getComputedStyle(t);
    const utile = t.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    return { texte: t.placeholder, largeurTexte: Math.round(w), largeurSaisie: Math.round(utile) };
  }, FICHE);
  check(
    attente.largeurTexte <= attente.largeurSaisie,
    `TEXTE D'ATTENTE a 480 px : "${attente.texte}" tient (${attente.largeurTexte} px pour ${attente.largeurSaisie})`,
  );

  check(erreurs.length === 0, `0 erreur console (${erreurs.length})`);
  if (erreurs.length) console.error(erreurs);

  // TEMOIN trafic-corps-vide (regle 9), dans le meme run. Appele ICI, dans le
  // try, pour que le nettoyage srv/pont ci-dessous s'execute MEME si le scenario
  // principal jette (sinon srv + pont fuient sur un rouge du main).
  const tc = await temoinCorps();
  check(
    tc.vu && !tc.corpsPresent,
    tc.vu
      ? "TEMOIN trafic-corps-vide : la bulle d'echange apparait mais SANS son corps - l'assertion 4 'le corps est affiche' rougirait sous le levier"
      : "TEMOIN NON MESURABLE : aucune bulle peer sous le levier, le controle positif manque",
  );
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

// ------------------------------------------------------------------------
// TEMOIN trafic-corps-vide (regle 9). La garantie du lot A est "l'echange
// inter-agent AFFICHE son contenu". Sous ce levier, capterTrafic projette la
// bulle SANS corps malgre un payload reel (le defaut d'avant, ou le bus etait
// cru sans corps). Dans une seconde page : la bulle doit apparaitre (controle
// positif, l'event est bien recu) MAIS son corps doit etre ABSENT - l'assertion
// 4 "le corps est affiche" rougirait alors. Sans ce temoin, un vert ne
// distinguerait pas "la bulle montre le corps" de "il n'y a pas de corps".
// Jarvis est arrete a la fin du scenario (section 6) : on n'attend donc pas la
// saisie, on ouvre la fiche et on projette dans son fil.
// ------------------------------------------------------------------------
async function temoinCorps() {
  const t = await launchPage({ device: "desktop", initStorage: { "roster:ui-sabotage": "trafic-corps-vide" } });
  await t.page.addInitScript(CAPTURE_SOCKET);
  const tr = suivreTrames(t.page);
  try {
    await t.page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithRetry(t.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
    await ouvrirAgent(t.page, "Jarvis");
    await t.page.waitForSelector(FICHE, { timeout: 30_000 });
    const CORPS = "corps-a-cacher-sous-levier";
    await parLaPage(t.page, tr, "bus.publish", {
      envelope: { from: "envoyeur", to: "jarvis", type: "info", payload: { text: CORPS } },
    });
    const vu = await t.page
      .waitForFunction((f) => !!document.querySelector(`${f} [data-role="peer"]`), FICHE, { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    await settle(t.page, { extraMs: 300 });
    const corpsPresent = await t.page.evaluate(
      (arg) => {
        const n = document.querySelector(`${arg.f} [data-role="peer"]`);
        return !!n && n.innerText.includes(arg.corps);
      },
      { f: FICHE, corps: CORPS },
    );
    return { vu, corpsPresent };
  } finally {
    await t.close();
  }
}

done();
