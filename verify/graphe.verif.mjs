// VECTEUR GRAPHE - la page GRAPHE : refonte V7 lot 5 (15/09) posee sur le graphe
// livre le 08/09 (lots 1 a 4).
//
//   node verify/graphe.verif.mjs
//
// CE QU'IL JUGE (ordre 2026-09-15-1528, conception §2 et §5).
//  A. LES PORTES ET GESTES DE L'APP, inchanges depuis le 08/09 : la surface
//     atteignable depuis la barre haute, un noeud par agent, trois aretes pour
//     l'etoile, aucune arete pleine au repos, drag, pan, zoom molette, recentrer,
//     clic qui ouvre la fiche. Ces controles sont ceux d'avant le lot, a la lettre.
//  B. CE QUE LE LOT AJOUTE OU REND VERIFIABLE :
//     - la carte V7 tient dans son cadre fixe (le routage part de ses bords), avec
//       son ombre dure, et chaque fil a un port a chaque bout ;
//     - Entree au clavier ouvre la fiche, et les positions survivent au rechargement ;
//     - LE PREMIER VRAI bus.message montre dans le harnais. Publie par la socket DE
//       LA PAGE, qui reste le client du pont mono-client, il rend le fil plein et
//       fait courir UN paquet qui porte l'id de l'enveloppe, de l'emetteur vers le
//       destinataire. C'etait le point "NON VERIFIE EN HARNAIS" du 08/09 : les rpc
//       ephemeres volaient le flux a la page (BACKLOG 4.7) ;
//     - au repos, aucun paquet ;
//     - le clignotement du pip et les paquets s'arretent en fenetre cachee et sous
//       reduced-motion ; sous reduced-motion un echange se lit encore par le fil
//       plein, qui redevient pointille apres la fenetre de fraicheur ;
//     - des liaisons non mesurees (graphe.lire en echec) se disent, et aucun fil
//       n'est invente a leur place.
//  Il ne juge pas le pixel : D8, les references au pixel sont regenerees au lot 7.
//
// TROIS PAGES, qui se succedent sans se chevaucher (le pont est MONO-CLIENT : tout
// le decor est pose par rpc AVANT la premiere page, et pendant une page les
// requetes passent par sa propre socket) :
//  P1 reduced-motion : A, la forme de la carte, la persistance, le clavier,
//     l'echange sans mouvement ;
//  P2 mouvement permis : le repos, le vrai bus.message, la veille ;
//  P3 graphe.lire DETOURNE par la socket de la page : le non-mesure.
//
// FALSIFICATION (leviers de src/lib/uiSabotage.ts) :
//   ROSTER_SABOTAGE=graphe-paquets-sans-echange    -> P2 "au repos, aucun paquet" ROUGIT
//   ROSTER_SABOTAGE=graphe-animations-sans-veille  -> P2 "fenetre cachee" ROUGIT
//   ROSTER_SABOTAGE=graphe-mouvement-reduit-ignore -> P1 "reduced-motion" ROUGIT (pip et paquet)
//   ROSTER_SABOTAGE=graphe-non-mesure-muet         -> P3 "liaisons non mesurees" ROUGIT
//   ROSTER_SABOTAGE=avatar-pause-dessine-disponible -> B3b "avatar des cartes en pause" ROUGIT
//
// ZERO QUOTA : le superviseur tourne sur un workspace jetable avec la doublure
// d'enfant (sidecar/test/berlioz-child.mjs). Aucune session Agent SDK ouverte.
// La flotte est creee par le VERBE du produit (agent.create), jamais par une
// arborescence inventee.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ongletHaut } from "./portes.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

// LES LEVIERS DE CE VECTEUR N'EXISTENT QUE DANS LA PAGE. Meme garde que
// liens-projet-geste.verif.mjs : la variable est retiree de l'environnement avant
// de charger le moteur (sabotage.mjs leve sur un nom qu'il ne connait pas), et un
// nom connu NI du moteur NI de la page arrete le run - un levier qui ne s'active
// pas produirait un faux vert. Temoin de lecture du catalogue de la page : il
// doit contenir un levier propre a ce vecteur.
const SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
delete process.env.ROSTER_SABOTAGE;
const { SABOTAGES } = await import("../sidecar/src/sabotage.mjs");
const CATALOGUE_UI = [
  ...fs
    .readFileSync(path.join(RACINE, "src/lib/uiSabotage.ts"), "utf8")
    .matchAll(/^ {2}"([a-z0-9-]+)":/gm),
].map((m) => m[1]);
if (!CATALOGUE_UI.includes("graphe-paquets-sans-echange")) {
  throw new Error(`catalogue des leviers de la page illisible (${CATALOGUE_UI.length} nom(s) lus) : run interrompu`);
}
const NOMS = SABOTAGE.split(",").map((x) => x.trim()).filter(Boolean);
const INCONNUS = NOMS.filter((x) => !Object.hasOwn(SABOTAGES, x) && !CATALOGUE_UI.includes(x));
if (INCONNUS.length) {
  throw new Error(
    `ROSTER_SABOTAGE : levier(s) inconnu(s) du moteur ET de la page : ${INCONNUS.join(", ")}. ` +
      `Run interrompu : un levier qui ne s'active pas produirait un faux vert.`
  );
}
const SABOTAGE_PONT = NOMS.filter((x) => Object.hasOwn(SABOTAGES, x)).join(",");
if (SABOTAGE) console.log(`[SABOTAGE] page=${SABOTAGE} pont=${SABOTAGE_PONT || "(aucun)"}`);

const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-graphe-"));
const OUT = "verify/captures/graphe";
fs.mkdirSync(OUT, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
// WATCHDOG allonge : la doublure cree la flotte par rpc AVANT la page (chaque
// rpc est un client ephemere), et le PREMIER lancement de chromium (a froid) peut
// depasser la grace de 10s pendant laquelle plus aucun client n'est connecte -> le
// moteur s'auto-terminerait avant que la page arrive. On elargit la grace pour ce
// contexte de test lent ; on ne desarme PAS le watchdog (ce n'est pas ce qu'on juge).
const pont = await demarrerPontDeTest({
  workspace: WS,
  sabotage: SABOTAGE_PONT || null,
  // BERLIOZ_CHILD_CRASH_SI : cm sera crashe (lot D, crash != pause sur le GRAPHE) -
  // un message porteur du marqueur fait sortir la doublure en echec (health "dead").
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_WATCHDOG_GRACE_MS: "60000", BERLIOZ_CHILD_CRASH_SI: "[plante]" },
});

const AGENTS = [
  { slug: "jarvis", name: "Jarvis", description: "coordinateur" },
  { slug: "claudette", name: "Claudette", description: "dev" },
  { slug: "cm", name: "CM", description: "marketing" },
  { slug: "vera", name: "Vera", description: "veille X" },
];
for (const a of AGENTS) await pont.rpc("agent.create", a);
// Topologie CONNUE : etoile depuis Jarvis (orchestrateur) -> trois aretes. Ecrite
// par le VERBE du produit (agent.pairs), source unique - graphe.lire les relira.
await pont.rpc("agent.pairs", { agent: "jarvis", pairs: ["claudette", "cm", "vera"] });
// Un agent qui ATTEND une decision : le seul pip orange, le seul qui clignote.
await pont.rpc("approval.seed", {
  agent: "claudette",
  tool: "Bash",
  target: "git push",
  title: "pousser",
  risk: "medium",
  context: null,
});
// Les deux bouts du fil qui portera le vrai echange sont DEMARRES (doublure) : le
// bus ne pousse bus.message que pour un destinataire ABONNE, et on ne s'abonne
// qu'en demarrant (bus.mjs `publish`, supervisor.mjs : write "bus.message" dans le
// rappel de livraison).
const statut = async (slug) => (await pont.rpc("agent.status", { agent: slug }))?.status ?? null;
async function attendreStatut(slug, predicat, ms = 15_000) {
  const fin = Date.now() + ms;
  let s = null;
  while (Date.now() < fin) {
    s = await statut(slug);
    if (predicat(s)) return s;
    await new Promise((r) => setTimeout(r, 150));
  }
  return s;
}
for (const slug of ["jarvis", "claudette"]) {
  await pont.rpc("agent.start", { agent: slug });
  await attendreStatut(slug, (s) => s === "idle");
}
// cm CRASHE (lot D) : demarre puis sorti en echec -> health "dead" -> role "Erreur"
// et ligne d'heure "erreur HH:MM", JAMAIS "En pause" (crash != pause, lecon #217/#218).
// vera reste "En pause" (jamais demarre). Le PIP des DEUX vaut "arrete" (il ne
// distingue pas) : c'est le role/heure qui porte la difference.
await pont.rpc("agent.start", { agent: "cm" });
await attendreStatut("cm", (s) => s === "idle");
await pont.rpc("chat.send", { agent: "cm", text: "[plante] tombe" });
await attendreStatut("cm", (s) => s === "stopped");

const srv = await startPreview({ command: pont.viteCommand() });

// Script d'init : la socket de l'application capturee, la visibilite pilotable,
// et un verbe qu'on peut DETOURNER. La socket du client HMR de vite (protocole
// "vite-hmr") n'est jamais prise pour celle de l'application.
//
// DETOURNER, PAS RETENIR. Mesure du 15/09 (premier run de ce vecteur) : une page
// dont graphe.lire ne recoit JAMAIS de reponse ne demarre pas du tout - la barre
// haute n'apparait pas en 90 s. `loadLists` (useRoster.ts) attend graphe.lire en
// serie avant de poser la liste des agents, et une requete du transport n'a pas
// de delai. Defaut anterieur au lot, nomme au BACKLOG. Le vecteur renomme donc le
// verbe en un verbe que le moteur ne connait pas : le VRAI moteur repond par une
// erreur, loadGraphe la rattrape, et l'etat reste `null` - le cas que l'ecran
// doit dire.
const INSTRUMENTS = () => {
  let detourner = null;
  try {
    detourner = JSON.parse(localStorage.getItem("verif:detourner") ?? "null");
  } catch {
    detourner = null;
  }
  window.__detournes = [];
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    constructor(...a) {
      super(...a);
      if (a[1] !== "vite-hmr") window.__socketApp = this;
    }
    send(data) {
      if (detourner) {
        try {
          const m = JSON.parse(String(data));
          if (detourner.includes(m.method)) {
            window.__detournes.push({ method: m.method, id: m.id });
            return super.send(JSON.stringify({ ...m, method: `${m.method}:detourne-par-le-vecteur` }) + "\n");
          }
        } catch {
          /* pas du JSON-RPC : on transmet */
        }
      }
      return super.send(data);
    }
  };
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
};

async function ouvrir({ mouvement, detourner = null }) {
  const stockage = {};
  if (SABOTAGE) stockage["roster:ui-sabotage"] = SABOTAGE;
  if (detourner) stockage["verif:detourner"] = JSON.stringify(detourner);
  const s = await launchPage({
    device: { width: 1440, height: 900 },
    reducedMotion: mouvement,
    init: INSTRUMENTS,
    initStorage: Object.keys(stockage).length ? stockage : null,
  });
  s.trames = [];
  s.page.on("websocket", (ws) => ws.on("framereceived", (f) => s.trames.push(String(f.payload))));
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  return s;
}

let idAppel = 900_000;
/** Une requete par la socket de la PAGE ; sa reponse est lue dans ses trames. */
async function parLaPage(s, method, params) {
  const id = ++idAppel;
  await s.page.evaluate(
    ({ id, method, params }) => window.__socketApp.send(JSON.stringify({ id, method, params }) + "\n"),
    { id, method, params },
  );
  const fin = Date.now() + 10_000;
  while (Date.now() < fin) {
    for (const t of s.trames)
      for (const l of t.split("\n")) {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          continue;
        }
        if (m.id === id) {
          if (!m.ok) throw new Error(`${method} : ${m.error?.message ?? "echec"}`);
          return m.result;
        }
      }
    await s.page.waitForTimeout(50);
  }
  throw new Error(`${method} : aucune reponse par la socket de la page`);
}

/** Publie un VRAI echange jarvis -> claudette par la socket de la page. */
let numero = 0;
async function publier(s) {
  const id = `verif-graphe-${Date.now()}-${++numero}`;
  await parLaPage(s, "bus.publish", {
    envelope: { id, from: "jarvis", to: "claudette", type: "info", payload: { texte: "echange du vecteur graphe" } },
  });
  return id;
}
/** Le moteur a-t-il pousse CET echange a la page ? (temoin : ce n'est pas l'ecran qui l'invente) */
const trameRecue = (s, id) => s.trames.some((t) => t.includes('"bus.message"') && t.includes(id));

const attendre = (s, fn, arg, ms = 10_000) =>
  s.page
    .waitForFunction(fn, arg, { timeout: ms })
    .then(() => true)
    .catch(() => false);

const CLE_FIL = "claudette\tjarvis"; // paire canonique triee, comme graphe.lire
/** L'etat d'un fil, lu sans selecteur d'attribut (la cle contient une tabulation). */
const TRAFIC_DU_FIL = (cle) =>
  [...document.querySelectorAll("[data-arete]")]
    .find((g) => g.getAttribute("data-arete") === cle)
    ?.querySelector("polyline")
    ?.getAttribute("data-trafic") ?? null;
/** Le pip d'un noeud et son animation, tels que le moteur de rendu les applique. */
const PIP = (slug) => {
  const pip = document.querySelector(`[data-noeud="${slug}"] [data-etat]`);
  if (!pip) return null;
  const cs = getComputedStyle(pip);
  return {
    etat: pip.getAttribute("data-etat"),
    nom: cs.animationName,
    joue: cs.animationPlayState,
    anime: document.querySelector('[data-surface="graphe"]')?.hasAttribute("data-anime") ?? null,
  };
};
const NB_PAQUETS = () => document.querySelectorAll("[data-pulse]").length;

// ============================================================================
// P1 - REDUCED-MOTION
// ============================================================================
{
  const s = await ouvrir({ mouvement: "reduce" });
  try {
    // 1. L'onglet Graphe est atteignable et rend sa surface.
    await ongletHaut(s.page, "Graphe");
    await s.page.waitForFunction(
      () => document.querySelector('[data-surface="graphe"]') !== null,
      null,
      { timeout: 15_000 },
    );
    check(true, "surface graphe atteinte depuis la barre haute");

    // 2. Un noeud par agent du roster (miroir du reel, aucun invente).
    await s.page.waitForFunction(
      (n) => document.querySelectorAll("[data-noeud]").length === n,
      AGENTS.length,
      { timeout: 15_000 },
    );
    const noeuds = await s.page.$$eval("[data-noeud]", (els) =>
      els.map((e) => e.getAttribute("data-noeud")).sort(),
    );
    check(
      noeuds.length === AGENTS.length && AGENTS.every((a) => noeuds.includes(a.slug)),
      `un noeud par agent : [${noeuds.join(", ")}]`,
    );

    // 2b. Les aretes du graphe de communication (graphe.lire), trois pour l'etoile.
    await s.page.waitForFunction(
      () => document.querySelectorAll("[data-arete]").length === 3,
      null,
      { timeout: 15_000 },
    );
    const aretes = await s.page.$$eval("[data-arete]", (els) =>
      els.map((e) => e.getAttribute("data-arete")).sort(),
    );
    check(aretes.length === 3, `trois aretes routees (etoile depuis jarvis) : [${aretes.join(", ")}]`);

    await settle(s.page, { extraMs: 300 });
    await s.page.screenshot({ path: path.join(OUT, "graphe-clair.png") });
    // Capture SOMBRE pour lecture (aucun verdict : D8, le pixel attend le lot 7).
    // Le theme est une classe sur la racine (src/lib/mode.ts), posee puis retiree.
    await s.page.evaluate(() => document.documentElement.classList.add("dark"));
    await settle(s.page, { extraMs: 200 });
    await s.page.screenshot({ path: path.join(OUT, "graphe-sombre.png") });
    await s.page.evaluate(() => document.documentElement.classList.remove("dark"));

    // 2c. AU REPOS : aucune arete n'est PLEINE (aucun echange).
    const pleinAuRepos = await s.page.$$eval(
      '[data-couche="graphe"] polyline[data-trafic="recent"]',
      (els) => els.length,
    );
    check(pleinAuRepos === 0, `au repos (aucun echange) toutes les aretes sont pointillees (plein=${pleinAuRepos})`);

    // B1. LA CARTE TIENT DANS SON CADRE. Temoin d'abord : l'instrument doit voir
    //     une carte qu'on gonfle expres, sinon un 0 debordement ne prouverait rien.
    const temoinDebord = await s.page.evaluate(() => {
      const carte = document.querySelector('[data-noeud="jarvis"]');
      const cale = document.createElement("span");
      cale.style.cssText = "display:block;height:200px";
      carte.querySelector(".rk-graphe-kpi").after(cale);
      const vu = carte.scrollHeight > carte.clientHeight;
      cale.remove();
      return vu;
    });
    check(temoinDebord, `temoin : l'instrument de debordement voit une carte gonflee expres (${temoinDebord})`);
    const cadres = await s.page.$$eval("[data-noeud]", (els) =>
      els.map((e) => ({
        slug: e.getAttribute("data-noeud"),
        cadre: `${e.clientWidth}x${e.clientHeight}`,
        deborde: e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth,
        contenu: `${e.scrollWidth}x${e.scrollHeight}`,
      })),
    );
    const debordent = cadres.filter((c) => c.deborde);
    check(
      cadres.length === AGENTS.length && debordent.length === 0,
      `aucune carte ne deborde de son cadre (${cadres.map((c) => `${c.slug} ${c.cadre}`).join(", ")}` +
        `${debordent.length ? ` ; DEBORDENT : ${debordent.map((c) => `${c.slug} ${c.contenu}`).join(", ")}` : ""})`,
    );

    // B2. Un port a chaque bout de chaque fil, et l'ombre dure de la carte V7.
    const ports = await s.page.$$eval("[data-arete]", (gs) => gs.map((g) => g.querySelectorAll("[data-port]").length));
    check(ports.length === 3 && ports.every((n) => n === 2), `deux ports par fil (${ports.join(", ")})`);
    // Dans l'etoile, jarvis envoie deux fils par son flanc droit (vers cm et vera) :
    // s'ils partageaient leur port, on ne lirait plus lequel porte un echange.
    const coords = await s.page.$$eval("[data-port]", (rs) => rs.map((r) => `${r.getAttribute("x")},${r.getAttribute("y")}`));
    check(
      coords.length === 6 && new Set(coords).size === 6,
      `aucun port n'est partage entre deux fils (${new Set(coords).size} positions distinctes pour ${coords.length} ports)`,
    );
    const ombre = await s.page.$eval('[data-noeud="jarvis"]', (e) => getComputedStyle(e).boxShadow);
    check(/6px 6px 0px/.test(ombre), `la carte porte l'ombre dure de 6 px (${ombre})`);

    // B3. Les etats des pips : attente (claudette, une decision semee), vivant
    //     (jarvis, demarre), arrete (cm CRASHE et vera jamais demarre). Le PIP vaut
    //     "arrete" pour les deux : il NE distingue PAS un crash d'une pause - c'est
    //     precisement pourquoi le role/heure doit le faire (P3, lot D, plus bas).
    const etats = await s.page.$$eval("[data-noeud] [data-etat]", (els) =>
      Object.fromEntries(els.map((e) => [e.closest("[data-noeud]").getAttribute("data-noeud"), e.getAttribute("data-etat")])),
    );
    check(
      etats.claudette === "attente" && etats.jarvis === "actif" && etats.cm === "arrete" && etats.vera === "arrete",
      `pips d'etat : ${JSON.stringify(etats)}`,
    );

    // B3b. L'AVATAR DE LA CARTE (micro-fix de l'ordre 2053, 16/09) : celui de l'agent sur
    //      toutes ses surfaces (etat-avatar.mjs). cm (crashe) et vera (jamais demarre) sont
    //      en pause a l'avatar - erreur ET arrete se dessinent "pause" (ETATS_PAUSE) : filet
    //      plein, opacite .7, gris - lu dans le style CALCULE du cadre. Le pip garde son
    //      vocabulaire (B3). jarvis, vivant, est le controle positif (opacite 1).
    const avatars = await s.page.$$eval("[data-noeud] [data-avatar-cadre]", (els) =>
      Object.fromEntries(
        els.map((e) => {
          const c = getComputedStyle(e);
          return [e.closest("[data-noeud]").getAttribute("data-noeud"), `${c.borderTopStyle} ${c.opacity} ${c.filter}`];
        }),
      ),
    );
    const enPause = (v) => /^solid 0\.7 grayscale\(1\)$/.test(v ?? "");
    check(/^solid 1 none$/.test(avatars.jarvis ?? ""), `avatar de la carte, controle positif : jarvis vivant a opacite 1 (${avatars.jarvis})`);
    check(enPause(avatars.cm) && enPause(avatars.vera), `B3b avatar des cartes en pause : cm et vera en filet plein, .7, gris (${JSON.stringify(avatars)})`);

    // B3c. CRASH != PAUSE SUR LE GRAPHE (P3, lot D ; lecon #217/#218). Le PIP est
    //      "arrete" pour cm (crashe) COMME pour vera (en pause) : il ne les distingue
    //      pas. C'est le ROLE ("Erreur" vs description/"En pause") et la ligne d'heure
    //      (.rk-graphe-kpi : "erreur HH:MM" vs "en pause ...") qui portent la difference.
    //      La falsification est la comparaison croisee dans le meme run : un crash rendu
    //      "en pause" (le defaut #217/#218) ferait rougir "cm ne dit jamais En pause".
    const distinct = await s.page.evaluate(() => {
      const lire = (slug) => {
        const n = document.querySelector(`[data-noeud="${slug}"]`);
        return {
          pip: n?.querySelector("[data-etat]")?.getAttribute("data-etat") ?? null,
          role: n?.querySelector(".rk-graphe-role")?.textContent?.trim() ?? null,
          kpi: n?.querySelector(".rk-graphe-kpi")?.innerText?.replace(/\s+/g, " ").trim() ?? null,
        };
      };
      return { cm: lire("cm"), vera: lire("vera") };
    });
    check(
      distinct.cm.pip === "arrete" && distinct.vera.pip === "arrete",
      `B3c le PIP ne distingue pas crash de pause (cm ${distinct.cm.pip}, vera ${distinct.vera.pip}) : c'est le role/heure qui doit`,
    );
    check(
      /erreur/i.test(distinct.cm.role ?? "") && /erreur/i.test(distinct.cm.kpi ?? "") && !/en pause/i.test(`${distinct.cm.role} ${distinct.cm.kpi}`),
      `B3c crash : cm dit "Erreur" et "erreur HH:MM", JAMAIS "En pause" (role ${JSON.stringify(distinct.cm.role)}, kpi ${JSON.stringify(distinct.cm.kpi)})`,
    );
    check(
      /en pause/i.test(distinct.vera.kpi ?? "") && !/erreur/i.test(distinct.vera.kpi ?? ""),
      `B3c pause : vera dit "en pause" dans sa ligne d'heure, pas "erreur" (kpi ${JSON.stringify(distinct.vera.kpi)})`,
    );

    // B4. REDUCED-MOTION : le pip d'attente ne clignote pas.
    const pipReduit = await s.page.evaluate(PIP, "claudette");
    check(
      pipReduit?.nom === "none" && pipReduit?.anime === false,
      `reduced-motion : le pip d'attente ne clignote pas (${JSON.stringify(pipReduit)})`,
    );

    // A. LES GESTES DU 08/09. On agit APRES la capture (etat au repos).
    //    DRAG : jarvis se deplace du delta (a zoom 1, delta ecran = delta monde).
    const boiteAvant = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
    await s.page.mouse.move(boiteAvant.x + 20, boiteAvant.y + 20);
    await s.page.mouse.down();
    await s.page.mouse.move(boiteAvant.x + 20 + 130, boiteAvant.y + 20 + 90, { steps: 6 });
    await s.page.mouse.up();
    const boiteApres = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
    check(
      Math.abs(boiteApres.x - boiteAvant.x - 130) < 20 && Math.abs(boiteApres.y - boiteAvant.y - 90) < 20,
      `drag deplace le noeud du delta (dx=${Math.round(boiteApres.x - boiteAvant.x)}, dy=${Math.round(boiteApres.y - boiteAvant.y)})`,
    );

    // PAN : glisser un coin VIDE (haut-gauche) deplace la couche transformee. On
    //   mesure le CADRE (le svg le remplit ; `... svg` matcherait aussi les avatars).
    const svgBoite = await s.page.locator('[data-surface="graphe"]').boundingBox();
    await s.page.mouse.move(svgBoite.x + 40, svgBoite.y + 40);
    await s.page.mouse.down();
    await s.page.mouse.move(svgBoite.x + 40 + 90, svgBoite.y + 40 + 50, { steps: 5 });
    await s.page.mouse.up();
    const tPan = await s.page.getAttribute('[data-couche="graphe"]', "transform");
    check(/translate\((?!0 0\))/.test(tPan ?? ""), `pan deplace la couche (${tPan})`);

    // ZOOM molette : l'echelle passe au-dessus de 1.
    await s.page.mouse.move(svgBoite.x + svgBoite.width / 2, svgBoite.y + svgBoite.height / 2);
    await s.page.mouse.wheel(0, -120);
    const tZoom = await s.page.getAttribute('[data-couche="graphe"]', "transform");
    check(/scale\((1\.[1-9]\d*|[2-9])/.test(tZoom ?? ""), `zoom molette agrandit l'echelle (${tZoom})`);

    // RECENTRER : la vue revient a l'origine (les positions memorisees restent).
    await s.page.click("[data-recentrer]");
    const tRecentre = await s.page.getAttribute('[data-couche="graphe"]', "transform");
    check(/translate\(0 0\)\s*scale\(1\)/.test(tRecentre ?? ""), `recentrer remet la vue a l'origine (${tRecentre})`);

    // B5. PERSISTANCE : apres la memorisation (debounce 300 ms), un rechargement
    //     rend jarvis a la place ou le drag l'a pose.
    await s.page.waitForTimeout(600);
    const boiteMemo = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
    await s.page.reload({ waitUntil: "domcontentloaded" });
    await s.page.waitForFunction(() => document.querySelector('[data-surface="barre-haute"]') !== null, null, {
      timeout: 30_000,
    });
    await ongletHaut(s.page, "Graphe");
    await s.page.waitForFunction(
      (n) => document.querySelectorAll("[data-noeud]").length === n && document.querySelectorAll("[data-arete]").length === 3,
      AGENTS.length,
      { timeout: 15_000 },
    );
    const boiteRecharge = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
    check(
      Math.abs(boiteRecharge.x - boiteMemo.x) < 2 && Math.abs(boiteRecharge.y - boiteMemo.y) < 2,
      `la position glissee survit au rechargement (avant ${Math.round(boiteMemo.x)},${Math.round(boiteMemo.y)} ; apres ${Math.round(boiteRecharge.x)},${Math.round(boiteRecharge.y)})`,
    );

    // 3. Clic sur un noeud (sans drag) = ouverture de l'agent, comme la flotte
    //    de l'accueil. Le PanneauAgent est monte par RosterWindow.
    await s.page.click('[data-noeud="claudette"]');
    await s.page.waitForFunction(
      () => document.querySelector('[data-surface="panneau-agent"]') !== null,
      null,
      { timeout: 15_000 },
    );
    check(true, "clic sur un noeud ouvre le PanneauAgent de l'agent");

    // B6. CLAVIER : Entree sur un noeud ouvre SA fiche (celle de cm, pas encore ouverte).
    await s.page.focus('[data-noeud="cm"]');
    await s.page.keyboard.press("Enter");
    const ficheClavier = await attendre(s, () => document.querySelector('[data-fiche="cm"]') !== null);
    check(ficheClavier, `Entree au clavier sur un noeud ouvre la fiche de cet agent (${ficheClavier})`);

    // B7. Liaisons MESUREES : le creux du non-mesure n'est pas la.
    const nmP1 = await s.page.$$eval("[data-liaisons-non-mesurees]", (els) => els.length);
    check(nmP1 === 0, `liaisons mesurees : aucun creux "non mesure" (${nmP1})`);

    // B8. UN VRAI ECHANGE SOUS REDUCED-MOTION : il se lit au fil plein, et aucun
    //     paquet ne court.
    const idReduit = await publier(s);
    const pleinReduit = await attendre(s, (cle) => {
      const g = [...document.querySelectorAll("[data-arete]")].find((x) => x.getAttribute("data-arete") === cle);
      return g?.querySelector("polyline")?.getAttribute("data-trafic") === "recent";
    }, CLE_FIL);
    const paquetsReduit = await s.page.evaluate(NB_PAQUETS);
    check(trameRecue(s, idReduit), `temoin : le moteur a pousse le bus.message ${idReduit} a la page`);
    check(
      pleinReduit && paquetsReduit === 0,
      `reduced-motion : l'echange se lit au fil plein (${pleinReduit}) et aucun paquet ne court (${paquetsReduit})`,
    );

    // B9. Le fil redevient pointille a la fin de la fenetre de fraicheur (8 s) :
    //     sans image par image, c'est le minuteur qui doit le rendre.
    const redevientSilencieux = await attendre(s, (cle) => {
      const g = [...document.querySelectorAll("[data-arete]")].find((x) => x.getAttribute("data-arete") === cle);
      return g?.querySelector("polyline")?.getAttribute("data-trafic") === "silencieux";
    }, CLE_FIL, 12_000);
    check(
      redevientSilencieux,
      `le fil redevient pointille apres la fenetre de fraicheur (${await s.page.evaluate(TRAFIC_DU_FIL, CLE_FIL)})`,
    );

    // 4. Aucune erreur console sur tout le scenario de la page.
    check(s.consoleErrors.length === 0, `P1 : 0 erreur console (${s.consoleErrors.length}) ${s.consoleErrors.slice(0, 2).join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ============================================================================
// P2 - MOUVEMENT PERMIS
// ============================================================================
{
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    await ongletHaut(s.page, "Graphe");
    await s.page.waitForFunction(
      (n) => document.querySelectorAll("[data-noeud]").length === n && document.querySelectorAll("[data-arete]").length === 3,
      AGENTS.length,
      { timeout: 15_000 },
    );

    // C1. Controle positif : fenetre visible, mouvement permis, le pip d'attente clignote.
    const pipLibre = await s.page.evaluate(PIP, "claudette");
    check(
      pipLibre?.nom === "rk-graphe-clignote" && pipLibre?.joue === "running" && pipLibre?.anime === true,
      `controle positif : mouvement permis et fenetre visible, le pip d'attente clignote (${JSON.stringify(pipLibre)})`,
    );

    // C2. AU REPOS, AUCUN PAQUET. Six releves sur 1,5 s : une boucle decorative
    //     (celle de la maquette) serait vue a l'un d'eux.
    const releves = [];
    for (let i = 0; i < 6; i++) {
      releves.push(await s.page.evaluate(NB_PAQUETS));
      await s.page.waitForTimeout(250);
    }
    check(releves.every((n) => n === 0), `au repos, aucun paquet ne court (releves : ${releves.join(", ")})`);

    // C3. LE VRAI bus.message : un paquet qui porte l'id de l'enveloppe.
    const id = await publier(s);
    const paquetVu = await attendre(s, (id) => document.querySelector(`[data-pulse="${id}"]`) !== null, id, 5_000);
    check(trameRecue(s, id), `temoin : le moteur a pousse le bus.message ${id} a la page`);
    check(paquetVu, `un vrai bus.message fait courir UN paquet qui porte l'id de son enveloppe (${paquetVu})`);
    // Capture pour lecture : le fil plein et le paquet en course (aucun verdict).
    await s.page.screenshot({ path: path.join(OUT, "graphe-echange.png") });

    // C4. SENS : le paquet s'eloigne de l'emetteur (jarvis) vers le destinataire.
    const position = () =>
      s.page.evaluate((id) => {
        const p = document.querySelector(`[data-pulse="${id}"]`)?.getBoundingClientRect();
        const j = document.querySelector('[data-noeud="jarvis"]')?.getBoundingClientRect();
        const c = document.querySelector('[data-noeud="claudette"]')?.getBoundingClientRect();
        if (!p || !j || !c) return null;
        const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
        const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        return { versJarvis: d(centre(p), centre(j)), versClaudette: d(centre(p), centre(c)) };
      }, id);
    const p0 = await position();
    await s.page.waitForTimeout(600);
    const p1 = await position();
    check(
      !!p0 && !!p1 && p1.versJarvis > p0.versJarvis && p1.versClaudette < p0.versClaudette,
      `le paquet va de jarvis vers claudette (distance a jarvis ${Math.round(p0?.versJarvis)} -> ${Math.round(p1?.versJarvis)}, ` +
        `a claudette ${Math.round(p0?.versClaudette)} -> ${Math.round(p1?.versClaudette)})`,
    );

    // C5. LA VEILLE : un paquet en course, puis la fenetre se cache. Plus de paquet,
    //     plus de clignotement.
    const idCache = await publier(s);
    await attendre(s, (id) => document.querySelector(`[data-pulse="${id}"]`) !== null, idCache, 5_000);
    const enCourseAvant = await s.page.evaluate(NB_PAQUETS);
    await s.page.evaluate(() => window.__cacher(true));
    const plusDePaquet = await attendre(s, () => document.querySelectorAll("[data-pulse]").length === 0, null, 2_000);
    const pipCache = await s.page.evaluate(PIP, "claudette");
    check(
      enCourseAvant > 0 && plusDePaquet && pipCache?.nom === "none" && pipCache?.anime === false,
      `fenetre cachee : les paquets cessent (${enCourseAvant} avant, plus aucun : ${plusDePaquet}) et le pip ne clignote plus (${JSON.stringify(pipCache)})`,
    );

    // C6. Retour au premier plan : le clignotement repart. Vrai des deux cotes sur
    //     un code sans veille (il ne s'arrete jamais) : n'a de sens que si C5 est vert.
    await s.page.evaluate(() => window.__cacher(false));
    const repart = await attendre(s, () => {
      const pip = document.querySelector('[data-noeud="claudette"] [data-etat]');
      return pip && getComputedStyle(pip).animationName === "rk-graphe-clignote";
    }, null, 2_000);
    check(repart, `au retour de la fenetre, le pip d'attente clignote a nouveau (${repart})`);

    check(s.consoleErrors.length === 0, `P2 : 0 erreur console (${s.consoleErrors.length}) ${s.consoleErrors.slice(0, 2).join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ============================================================================
// P3 - LIAISONS NON MESUREES (graphe.lire detourne par la socket de la page)
// ============================================================================
{
  const s = await ouvrir({ mouvement: "reduce", detourner: ["graphe.lire"] });
  try {
    await ongletHaut(s.page, "Graphe");
    await s.page.waitForFunction(
      (n) => document.querySelectorAll("[data-noeud]").length === n,
      AGENTS.length,
      { timeout: 15_000 },
    );
    // Temoin : graphe.lire a bien ete demande, et le MOTEUR a repondu par une
    // erreur a cet id (ce n'est pas la page qui s'est tue toute seule).
    const detournes = await s.page.evaluate(() => window.__detournes);
    const idLire = detournes.find((d) => d.method === "graphe.lire")?.id;
    const refus = s.trames
      .flatMap((t) => t.split("\n"))
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .find((m) => m && idLire != null && m.id === idLire);
    check(
      idLire != null && refus?.ok === false,
      `temoin : graphe.lire demande (id ${idLire}) et refuse par le moteur (${refus ? JSON.stringify(refus.error ?? refus) : "aucune reponse"})`,
    );
    await s.page.waitForTimeout(500);
    const nm = await s.page.evaluate(() => ({
      creux: document.querySelectorAll("[data-liaisons-non-mesurees] .rk-nm-creux").length,
      texte: document.querySelector("[data-liaisons-non-mesurees]")?.textContent?.trim() ?? null,
      aretes: document.querySelectorAll("[data-arete]").length,
    }));
    check(
      nm.creux === 1 && nm.aretes === 0,
      `liaisons non mesurees : le creux le dit, et aucun fil n'est invente (${JSON.stringify(nm)})`,
    );
    check(s.consoleErrors.length === 0, `P3 : 0 erreur console (${s.consoleErrors.length}) ${s.consoleErrors.slice(0, 2).join(" | ")}`);
  } finally {
    await s.close();
  }
}

pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
