// VECTEUR : CYCLE DE VIE DE L'AGENT DANS LE CHAT + LES CAS D'ERREUR VISIBLES (lot D).
//
// POURQUOI IL EXISTE. Audit du 17/09 : le chip de cycle de vie de l'en-tete du
// panneau (En cours / Au repos / En pause / Erreur) n'avait AUCUN garde
// fonctionnel, et plusieurs cas d'ERREUR de message n'etaient couverts qu'en
// unitaire (jamais rendus de bout en bout). Or "une erreur muette EST le defaut"
// (regle 9) : ce vecteur prouve que l'erreur est VISIBLE a l'ecran, sur le VRAI
// pipeline (transport Bot API mocke, STT stub, bus).
//
// CE QU'IL JUGE :
//   P2. LE CHIP DE CYCLE DE VIE (en-tete du panneau, AgentPane). En cours (chip
//       "En cours" + egaliseur rk-meq), Au repos (chip "Au repos", plus
//       d'egaliseur), En pause (chip "En pause" apres arret). La falsification est
//       la DISCRIMINATION dans le meme run : un chip fige sur un etat ferait rougir
//       l'assertion de l'autre etat.
//   P4. LES ERREURS VISIBLES. Photo dont le telechargement echoue -> "image
//       indisponible" ; vocal dont la transcription echoue -> "transcription
//       impossible" ; image inter-agent rejetee -> "image non transmise". Chacune
//       avec son CONTROLE POSITIF (le cas qui reussit rend normalement) : sans lui,
//       "l'erreur est visible" serait vrai d'un fil qui n'affiche rien.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure d'enfant (berlioz-child).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";
import { CAPTURE_SOCKET, parLaPage, suivreTrames } from "./socket-page.mjs";

const { check, done } = makeCheck();
const RACINE = path.resolve(".");
const OUT = "verify/captures/chat-cas";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-chat-cas");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });
const STATE = path.join(WS, "mock-state.json");
fs.writeFileSync(STATE, JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
// Le graphe autorise l'envoyeur a ecrire a Jarvis (deny par defaut sans lui).
fs.writeFileSync(path.join(WS, "graphe.json"), JSON.stringify({ aretes: [["envoyeur", "jarvis"]] }) + "\n");

const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 222;
const TOUR_LONG = "[tour long]";
const VOCAL_ECHEC_UPDATE = "999666"; // le STT stub sort en echec sur cet update_id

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
    // Le tour reste ouvert 2,5 s sur ce marqueur : la fenetre pour observer le chip
    // "En cours" + l'egaliseur pendant que l'agent travaille.
    BERLIOZ_CHILD_TOUR_LONG_SI: TOUR_LONG,
    BERLIOZ_CHILD_TOUR_LONG_MS: "2500",
    // Le STT stub echoue sur ce vocal -> transcription impossible (erreur visible).
    BERLIOZ_STT_STUB_FAIL_UPDATE: VOCAL_ECHEC_UPDATE,
    // Grace watchdog (worktree a cache vite froid), comme fil-1a / graphe.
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

// Decor moteur AVANT la page (pont mono-client) : Jarvis + son canal Telegram,
// chat pre-appaire ; un second agent emetteur pour l'echange inter-agent.
await rpc("agent.create", { slug: "jarvis", name: "Jarvis", allowed_tools: ["Read"], claude_md: "# Jarvis\n" });
await rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" });
await rpc("channel.create", { name: "test", agent: "jarvis", token: TOKEN });
await rpc("channel.start", { connector: "test" });
await rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
await s.page.addInitScript(CAPTURE_SOCKET);
const trames = suivreTrames(s.page);
const erreurs = [];
s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
s.page.on("pageerror", (e) => erreurs.push(String(e)));

const FICHE = '[data-fiche="jarvis"]';
/** Le chip de cycle de vie de l'en-tete + la presence de l'egaliseur. */
const lireChip = () =>
  s.page.evaluate((f) => {
    const chip = document.querySelector(`${f} .rk-chip-etat`);
    return {
      etat: chip?.getAttribute("data-etat") ?? null,
      texte: chip?.textContent?.replace(/\s+/g, " ").trim() ?? null,
      meq: !!document.querySelector(`${f} .rk-meq`),
    };
  }, FICHE);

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

  // ========================================================================
  // P2 - LE CHIP DE CYCLE DE VIE (en-tete du panneau)
  // ========================================================================
  // 1. EN COURS. Un message TOUR_LONG garde le tour ouvert 2,5 s : pendant ce
  //    temps, l'en-tete doit dire "En cours" ET porter l'egaliseur (rk-meq).
  await s.page.fill(`${FICHE} textarea`, `${TOUR_LONG} travaille un moment`);
  await s.page.click(`${FICHE} button[aria-label='Envoyer']`);
  const vuTravail = await s.page
    .waitForFunction(
      (f) => {
        const chip = document.querySelector(`${f} .rk-chip-etat`);
        return chip?.getAttribute("data-etat") === "working" && !!document.querySelector(`${f} .rk-meq`);
      },
      FICHE,
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  const travail = await lireChip();
  check(
    vuTravail && /en cours/i.test(travail.texte ?? "") && travail.meq && travail.etat !== "idle",
    `P2 EN COURS : chip "En cours" + egaliseur pendant le tour (${JSON.stringify(travail)})`,
  );

  // 2. AU REPOS. Le tour se clot (2,5 s) : l'en-tete retombe a "Au repos", SANS
  //    egaliseur. La discrimination avec "En cours" est le coeur du test.
  const vuRepos = await s.page
    .waitForFunction(
      (f) => {
        const chip = document.querySelector(`${f} .rk-chip-etat`);
        return chip?.getAttribute("data-etat") === "idle" && !document.querySelector(`${f} .rk-meq`);
      },
      FICHE,
      { timeout: 20_000 },
    )
    .then(() => true)
    .catch(() => false);
  const repos = await lireChip();
  check(
    vuRepos && /au repos/i.test(repos.texte ?? "") && !repos.meq,
    `P2 AU REPOS : chip "Au repos" sans egaliseur apres le tour (${JSON.stringify(repos)})`,
  );

  // ========================================================================
  // P4 - LES ERREURS VISIBLES (chacune avec son controle positif)
  // ========================================================================
  const base = { date: 1_770_000_000, chat: { id: CHAT, type: "private" }, from: { id: CHAT, first_name: "Matteo", username: "matjussu" } };
  fs.writeFileSync(
    STATE,
    JSON.stringify({
      updates: [
        // Photo qui REUSSIT (controle positif) et photo dont le telechargement ECHOUE
        // (file_id porteur de "-echec" -> le file mock jette -> media "image indisponible").
        { update_id: 20, message: { message_id: 620, ...base, caption: "photo ok", photo: [{ file_id: "ph_ok", file_size: 5119 }] } },
        { update_id: 21, message: { message_id: 621, ...base, caption: "photo cassee", photo: [{ file_id: "ph-echec", file_size: 5119 }] } },
        // Vocal qui REUSSIT (controle positif) et vocal dont la TRANSCRIPTION echoue
        // (update_id porte par BERLIOZ_STT_STUB_FAIL_UPDATE -> le STT stub sort en 5).
        { update_id: 12, message: { message_id: 612, ...base, voice: { file_id: "vo_ok", file_size: 4096 } } },
        { update_id: Number(VOCAL_ECHEC_UPDATE), message: { message_id: 666, ...base, voice: { file_id: "vo_ok2", file_size: 4096 } } },
      ],
      calls: [],
      sent: [],
      reactions: [],
    }) + "\n",
  );
  // On attend que les DEUX etats finaux soient rendus : le succes ET l'erreur, cote
  // photo comme cote vocal. Un vide muet (regle 9) ne satisferait jamais l'erreur.
  const casVus = await s.page
    .waitForFunction(
      (f) => {
        const b = document.querySelector(f)?.innerText ?? "";
        const photoOk = !!document.querySelector(`${f} [data-kind="photo"] img`);
        return (
          photoOk &&
          b.includes("image indisponible") &&
          b.includes("un vocal de test") &&
          b.includes("transcription impossible")
        );
      },
      FICHE,
      { timeout: 30_000 },
    )
    .then(() => true)
    .catch(() => false);
  const cas = await s.page.evaluate((f) => {
    const fiche = document.querySelector(f);
    const b = fiche?.innerText ?? "";
    return {
      photoSucces: !!fiche.querySelector('[data-kind="photo"] img'),
      photoErreur: b.includes("image indisponible"),
      vocalSucces: b.includes("un vocal de test"),
      vocalErreur: b.includes("transcription impossible"),
      // L'egaliseur reste sur les DEUX vocaux (succes et echec) : un vocal en
      // erreur est toujours un vocal, il n'a pas l'air d'un texte.
      egaliseurs: fiche.querySelectorAll('[data-kind="voice"] .rk-meq--fixe').length,
    };
  }, FICHE);
  check(cas.photoSucces, `P4 photo (controle positif) : une photo recue s'affiche en vignette (${cas.photoSucces})`);
  check(
    cas.photoErreur,
    `P4 photo ERREUR VISIBLE : un telechargement echoue affiche "image indisponible", pas un vide (${cas.photoErreur})`,
  );
  check(cas.vocalSucces, `P4 vocal (controle positif) : une transcription reussie s'affiche (${cas.vocalSucces})`);
  check(
    cas.vocalErreur,
    `P4 vocal ERREUR VISIBLE : une transcription en echec affiche "transcription impossible", pas un vide (${cas.vocalErreur})`,
  );
  check(cas.egaliseurs >= 2, `P4 un vocal en erreur reste un vocal (egaliseur sur les deux : ${cas.egaliseurs})`);

  // L'IMAGE INTER-AGENT REJETEE (regle 9) : l'echange porte une image en ERREUR
  // (rejet d'entree nomme), et le fil le DIT ("image non transmise"). Controle
  // positif : une image transmise par ref se lit "image transmise <ref>".
  await parLaPage(s.page, trames, "bus.publish", {
    envelope: { from: "envoyeur", to: "jarvis", type: "info", payload: { image: { ref: "img:temoin-ok" } } },
  });
  await parLaPage(s.page, trames, "bus.publish", {
    envelope: { from: "envoyeur", to: "jarvis", type: "info", payload: { image: { error: "trop_lourde", detail: "5 Mo" } } },
  });
  const a2aVu = await s.page
    .waitForFunction(
      (f) =>
        !!document.querySelector(`${f} .rk-a2a-image[data-etat="ref"]`) &&
        !!document.querySelector(`${f} .rk-a2a-image[data-etat="error"]`),
      FICHE,
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  const a2a = await s.page.evaluate((f) => {
    const ref = document.querySelector(`${f} .rk-a2a-image[data-etat="ref"]`)?.innerText?.replace(/\s+/g, " ").trim() ?? null;
    const err = document.querySelector(`${f} .rk-a2a-image[data-etat="error"]`)?.innerText?.replace(/\s+/g, " ").trim() ?? null;
    return { ref, err };
  }, FICHE);
  check(a2aVu && /img:temoin-ok/i.test(a2a.ref ?? ""), `P4 image a2a (controle positif) : transmise par ref ("${a2a.ref}")`);
  check(
    a2aVu && /non transmise/i.test(a2a.err ?? "") && /trop_lourde/i.test(a2a.err ?? ""),
    `P4 image a2a ERREUR VISIBLE : rejet nomme "image non transmise : trop_lourde", pas un vide ("${a2a.err}")`,
  );

  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(OUT, "chat-cas.png") });

  // ========================================================================
  // P2 (suite) - EN PAUSE. On arrete Jarvis (Reglages > Moteur, ordre 2053) :
  // l'en-tete dit "En pause". Fait EN DERNIER car il coupe l'agent.
  // ========================================================================
  await s.page.click(`${FICHE} [data-action="reglages"]`);
  await s.page.click(`${FICHE} button[role="tab"][data-onglet="moteur"]`);
  await s.page.click(`${FICHE} [data-surface="reglages-agent"] [data-action="arreter"]`);
  await s.page.click(`${FICHE} [data-action="reglages"]`);
  const vuPause = await s.page
    .waitForFunction((f) => document.querySelector(`${f} .rk-chip-etat`)?.getAttribute("data-etat") === "stopped", FICHE, { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  const pause = await lireChip();
  check(
    vuPause && /en pause/i.test(pause.texte ?? "") && !pause.meq,
    `P2 EN PAUSE : chip "En pause" apres arret, sans egaliseur (${JSON.stringify(pause)})`,
  );

  check(erreurs.length === 0, `0 erreur console (${erreurs.length})`);
  if (erreurs.length) console.error(erreurs);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
