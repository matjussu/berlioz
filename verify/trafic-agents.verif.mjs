// VECTEUR FIL DE VISIBILITE (C6) - la bande "Trafic inter-agents" de l'Accueil.
//
// CE QUE CE VECTEUR PROTEGE. La bande montre le trafic AGENT->AGENT au vol : qui
// ecrit a qui, quand. Etat vide honnete quand rien n'est passe. Elle DERIVE des
// evenements bus.message (une vue), elle ne re-route rien.
//
// Le fil est LIVE + le pont mono-client : on ne peut PAS publier par rpc apres
// que la page est connectee (ca lui volerait le pont). On demarre donc l'agent
// AVANT la page ; son enfant publie apres un delai (via IPC, pas le WS de la
// page), et la page - connectee entre-temps - capte l'evenement en direct.
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ecrireGraphe } from "../sidecar/src/graphe.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/trafic-child.mjs");
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-trafic");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// L'enfant publie vers "cible". emetteur -> cible ; cible -> cible (soi-meme)
// sera refuse (pas d'auto-arete), donc une seule ligne de trafic.
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_TRAFIC_TO: "cible" },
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

// TOUT le rpc se fait quand AUCUNE page n'est connectee (sinon on lui vole le
// pont). On decouple donc VIDE (rien de demarre) de PLEIN (emetteur demarre) :
// deux pages, jamais de rpc pendant qu'une page tient le pont.
await rpc("agent.create", { slug: "emetteur", name: "Emetteur", claude_md: "# E\n" });
await rpc("agent.create", { slug: "cible", name: "Cible", claude_md: "# C\n" });
ecrireGraphe(WS, [["emetteur", "cible"]]); // sans arete, l'enforcement C1 refuserait l'envoi

const srv = await startPreview({ command: pont.viteCommand() });
const erreursConsole = [];
const nouvellePage = async (sabotage = null) => {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(sabotage ? { initStorage: { "roster:ui-sabotage": sabotage } } : {}),
  });
  s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
  s.page.on("pageerror", (e) => erreursConsole.push(String(e)));
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="trafic-agents"]') !== null);
  return s;
};

try {
  // ------ PHASE VIDE : aucun agent demarre -> aucun trafic ------
  {
    const s = await nouvellePage();
    check((await s.page.$('[data-surface="trafic-agents"]')) !== null, "PRESENT : la bande Trafic inter-agents est dans l'Accueil");
    const vide = await s.page.$eval('[data-surface="trafic-agents"]', (el) => el.innerText);
    check(/aucun échange/i.test(vide), "VIDE : etat vide honnete quand rien n'est passe entre agents");
    await s.page.screenshot({ path: path.join(OUT, "trafic-vide.png") });
    await s.close();
  }

  // ------ PHASE PLEIN : on demarre emetteur (page fermee), il publie a 5 s ------
  await rpc("agent.start", { agent: "cible" }); // abonne, pour que bus.message vers elle soit emis
  await rpc("agent.start", { agent: "emetteur" }); // son enfant publiera vers cible apres 5 s
  {
    const s = await nouvellePage(); // se connecte AVANT la publication (delai 5 s)
    const ligne = await s.page
      .waitForFunction(
        () => {
          const l = document.querySelector('[data-surface="trafic-agents"] [data-trafic-ligne]');
          return l ? l.textContent : null;
        },
        null,
        { timeout: 15_000 },
      )
      .then((h) => h.jsonValue())
      .catch(() => null);
    check(!!ligne, "LIVE : un message agent->agent capte au vol apparait dans la bande");
    check(
      ligne != null && /Emetteur/.test(ligne) && /Cible/.test(ligne) && /info/.test(ligne),
      `CONTENU : la ligne dit qui -> qui et le type (lu : "${(ligne ?? "").replace(/\s+/g, " ").trim()}")`,
    );
    const compte = await s.page.$eval('[data-surface="trafic-agents"] [data-compte-trafic]', (el) =>
      Number(el.getAttribute("data-compte-trafic")),
    );
    check(compte === 1, `SCOPE : exactement 1 echange (emetteur->cible) ; l'auto-envoi de cible est refuse, pas compte (${compte})`);
    await s.page.screenshot({ path: path.join(OUT, "trafic-plein.png") });
    await s.close();
  }

  // ------ PHASE FALSIF : sous "trafic-non-capte", la bande reste VIDE ------
  // Meme scenario (emetteur republie), mais la page porte le levier. Si la bande
  // se remplit quand meme, c'est que "l'echange apparait" ne mesure pas la capture.
  const inboxCible = () => {
    try {
      return fs
        .readFileSync(path.join(WS, "agents", "cible", "bus", "inbox.jsonl"), "utf8")
        .split("\n")
        .filter(Boolean).length;
    } catch {
      return 0;
    }
  };
  const avant = inboxCible();
  await rpc("agent.stop", { agent: "emetteur" });
  await rpc("agent.start", { agent: "emetteur" }); // republie vers cible apres 5 s
  {
    const s = await nouvellePage("trafic-non-capte");
    await new Promise((r) => setTimeout(r, 9000)); // au-dela du delai de publication
    // CONTROLE POSITIF, dans le meme run : le message a REELLEMENT ete livre
    // (l'inbox de cible a grossi). Sans lui, "la bande est vide" et "aucun
    // message n'est parti" rendraient le meme resultat - un faux vert.
    check(inboxCible() > avant, `POSITIF-FALSIF : l'echange a bien eu lieu (inbox cible ${avant} -> ${inboxCible()})`);
    const ligne = await s.page.$('[data-surface="trafic-agents"] [data-trafic-ligne]');
    check(
      ligne === null,
      "FALSIF : sous trafic-non-capte, la bande reste VIDE malgre l'echange livre (c'est bien la capture qui alimente le fil)",
    );
    await s.close();
  }

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await srv.stop?.();
  pont.arreter();
}

done();
