// VECTEUR DU BANDEAU D'ACCORD - refonte V7, lot 1b.
//
// CE QU'IL JUGE, et le temoin de chaque garantie.
//  1. LA FORME ET LA PLACE : a la charniere (sous le ciel, au-dessus des
//     arbitrages et du registre), "[ Accord requis ] · agent", la phrase, le
//     verbe REEL et Detail ; aucun "tests". Les arbitrages, dessous, dans la
//     meme forme.
//  2. LE BLOC "POURQUOI MAINTENANT" DIT CE QUE LE MOTEUR MESURE : ses lignes
//     sont comparees a celles que lib/accord.mjs tire de la VRAIE demande et du
//     VRAI etat observe, lus par le vecteur a cote de l'ecran ; la commande et
//     le motif du decor y sont a la lettre. Temoin : sous `pourquoi-invente`,
//     une ligne de plan apparait sans plan mesure, et la comparaison DIVERGE.
//  3. DETAIL ouvre la file depliee, et Refuser y est (D7 : aucun geste perdu).
//  4. L'ARRIVEE : une demande posee pendant que la page est ouverte se deroule
//     (data-arrive, animation rk-accord-arrive) ; celle qui etait la, non.
//  5. LA SORTIE DIT LA DECISION DU MOTEUR : une demande refusee HORS DU
//     BANDEAU, sans aucun clic, s'efface en "Refusé" ; celle qu'on autorise au
//     bouton, en "Autorisé" ; puis elles partent. Temoin : sous
//     `accord-issue-toujours-autorise`, le refus s'efface en "Autorisé".
//  6. MOUVEMENT REDUIT et FENETRE CACHEE : ni deroule, ni fantome.
//  7. A 1024 x 700 : rien ne deborde, les gestes sont a l'ecran.
//
// LE PONT EST MONO-CLIENT, et c'est ce qui dicte la forme de ce vecteur. Chaque
// connexion devient LE client du pont, et a sa fermeture le pont ne rend pas la
// main a la precedente (sidecar/src/dev-bridge.mjs l.78-79 et l.184-197, lu le
// 11/09) : un `rpc` ephemere pendant qu'une page est ouverte la rend SOURDE -
// plus d'evenement, plus de reponse. Tout le decor passe donc par `rpc` AVANT
// d'ouvrir chaque page ; pendant la page, les demandes et decisions passent par
// SA propre socket, capturee par un script d'init. Une reponse a un id que
// l'application n'a pas demande y est ignoree en silence (agentHost.ts
// l.1338-1340).
//
// ZERO QUOTA : doublure d'enfant, fixture d'usage, decor d'arbitrages du
// produit (verify/decor-arbitrages.mjs).
// Usage : node verify/accord.verif.mjs   (les leviers sont joues en interne)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { garnir, ATTENDU } from "./decor-arbitrages.mjs";
import { lignesPourquoi } from "../src/lib/accord.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures/accord";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));

const { MagasinArbitrages } = await import(path.resolve("sidecar/src/decisions/magasin.mjs"));
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-accord-"));
garnir(WS, MagasinArbitrages);
const USAGE = path.join(WS, "usage.json");
fs.writeFileSync(
  USAGE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: USAGE } });
// L'accueil ne s'ouvre qu'avec au moins un agent ; l'intendant porte deux
// arbitrages du decor.
for (const [slug, name] of [
  ["claudette", "Claudette"],
  ["intendant", "Intendant"],
]) {
  await pont.rpc("agent.create", { slug, name, description: "decor de l'accord", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
const srv = await startPreview({ command: pont.viteCommand() });

// LE DECOR D'UNE DEMANDE, en litteraux : le vecteur compare a ces valeurs.
const COMMANDE = "git push origin main";
const MOTIF = "la branche porte le correctif de reprise";
const demande = (titre, risk = "high") => ({ agent: "claudette", tool: "Bash", target: COMMANDE, title: titre, risk, context: MOTIF });
/** Pose une demande AVANT d'ouvrir une page (connexion ephemere). */
const semer = async (titre, risk) => (await pont.rpc("approval.seed", demande(titre, risk))).approval_id;

// Script d'init : la socket de l'application capturee, la visibilite
// pilotable (comme verify/ciel.verif.mjs), et un journal de tout ce qui a
// porte data-arrive ou data-issue, ne serait-ce qu'une image.
const INSTRUMENTS = () => {
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    constructor(...a) {
      super(...a);
      window.__socketApp = this;
    }
  };
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
  window.__vus = [];
  const noter = () => {
    for (const e of document.querySelectorAll("[data-accord][data-arrive], [data-accord][data-issue]")) {
      const id = e.getAttribute("data-accord");
      if (e.hasAttribute("data-arrive"))
        window.__vus.push({ id, quoi: "arrive", animation: getComputedStyle(e).animationName });
      if (e.hasAttribute("data-issue"))
        window.__vus.push({ id, quoi: "issue", valeur: e.getAttribute("data-issue"), texte: e.querySelector(".rk-accord-issue")?.textContent ?? "" });
    }
  };
  new MutationObserver(noter).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-arrive", "data-issue"] });
};

async function ouvrir({ mouvement = "reduce", sabotage = null, taille = { width: 1440, height: 900 } } = {}) {
  const s = await launchPage({
    device: taille,
    reducedMotion: mouvement,
    initStorage: sabotage ? { "roster:ui-sabotage": sabotage } : null,
    init: INSTRUMENTS,
  });
  s.trames = [];
  s.page.on("websocket", (ws) => ws.on("framereceived", (f) => s.trames.push(String(f.payload))));
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(
    () => !!document.querySelector('[data-surface="tableau-de-bord"]') && !document.querySelector('[data-surface="rideau"]'),
    null,
    { timeout: 30_000 },
  );
  return s;
}

let idAppel = 900_000;
/** Une requete par la socket de la PAGE ; sa reponse est lue dans ses trames. */
async function parLaPage(s, method, params) {
  const id = ++idAppel;
  await s.page.evaluate(({ id, method, params }) => window.__socketApp.send(JSON.stringify({ id, method, params }) + "\n"), { id, method, params });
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

const attendre = (s, fn, arg, ms = 10_000) =>
  s.page
    .waitForFunction(fn, arg, { timeout: ms })
    .then(() => true)
    .catch(() => false);
const present = (id) => !!document.querySelector(`[data-accord="${id}"]`);
const absent = (id) => !document.querySelector(`[data-accord="${id}"]`);

const LIRE = (id) => {
  const b = document.querySelector(`[data-accord="${id}"]`);
  if (!b) return null;
  return {
    lbl: b.querySelector(".rk-accord-lbl")?.textContent.trim() ?? "",
    msg: b.querySelector(".rk-accord-msg")?.textContent.trim() ?? "",
    boutons: [...b.querySelectorAll("button")].map((x) => x.textContent.trim()),
    lignes: [...b.querySelectorAll("[data-pourquoi] dd[data-ligne]")].map((d) => d.dataset.ligne),
    commande: b.querySelector('dd[data-ligne="commande"]')?.textContent ?? "",
    risque: b.querySelector('dd[data-ligne="risque"]')?.textContent ?? "",
    texte: b.innerText,
  };
};
const PLACE = () => {
  const r = (el) => el?.getBoundingClientRect() ?? null;
  // LE REPERE DU REGISTRE A CHANGE LE 12/09. Il etait la legende "Agents · N"
  // de la tete de flotte ; cette legende a ete retiree (retouches d'accueil,
  // point 3). La porte stable est `[data-flotte]`, que la flotte porte depuis le
  // lot 1c et que verify/flotte.verif.mjs tient deja. Sans cette re-visee, les
  // trois mesures de placement ci-dessous auraient rougi sur un motif faux :
  // "le registre n'est pas la" alors qu'il n'avait pas bouge d'un pixel.
  const registre = document.querySelector("[data-flotte]");
  return {
    ciel: r(document.querySelector('[data-surface="tableau-de-bord"]'))?.bottom ?? null,
    bandeau: r(document.querySelector("[data-bandeau-accords]")),
    arbitrages: r(document.querySelector('[data-surface="arbitrages"]')),
    registre: r(registre)?.top ?? null,
  };
};
const vus = (s) => s.page.evaluate(() => window.__vus);
const sansErreur = (s, quoi) => check(s.consoleErrors.length === 0, `${quoi} : aucune erreur console ${s.consoleErrors.join(" | ")}`);

// ---------------------------------------------------------------------------
// 0 - LE DECOR ET SA LECTURE PAR LE MOTEUR, avant toute page
// ---------------------------------------------------------------------------
const TITRE_A = "pousser la branche de correctif sur main";
const A = await semer(TITRE_A, "high");
const entreeA = ((await pont.rpc("approval.list", { status: "pending" })) ?? []).find((e) => e.approval_id === A);
const observeC = ((await pont.rpc("agent.observe.all")) ?? []).find((o) => o.slug === "claudette");
const ATTENDUES = lignesPourquoi(entreeA, observeC).map((l) => l.cle);
check(
  ["commande", "risque", "expiration"].every((c) => ATTENDUES.includes(c)) && !ATTENDUES.includes("plan"),
  `D0 le moteur donne a lire ${ATTENDUES.length} lignes (${ATTENDUES.join(", ")}), et aucun plan : le levier du bloc aura quelque chose a inventer`,
);

// ---------------------------------------------------------------------------
// 1, 2, 3 - la forme, la place, le bloc, Detail
// ---------------------------------------------------------------------------
{
  const s = await ouvrir();
  try {
    const vu = await attendre(s, present, A);
    const a = await s.page.evaluate(LIRE, A);
    check(vu && a?.lbl === "[ Accord requis ] · Claudette", `1 le libelle dit qui demande (${a?.lbl})`);
    check(a?.msg === TITRE_A, `1 la phrase de l'action est celle du moteur (${a?.msg})`);
    // action_kind "other" : le hub ne classe pas une demande semee (hub.mjs l.85),
    // et verbeDecision rend alors le verbe NEUTRE, "Autoriser".
    check(JSON.stringify(a?.boutons) === JSON.stringify(["Autoriser", "Détail"]), `1 les gestes : le verbe reel puis Detail (${JSON.stringify(a?.boutons)})`);
    check(!!a && !/\btests?\b/i.test(a.texte), `1 aucune mention de tests : la donnee n'existe pas (decision du 25/07)`);
    check(
      JSON.stringify(a?.lignes) === JSON.stringify(ATTENDUES),
      `2 le bloc "pourquoi maintenant" rend EXACTEMENT les lignes que le moteur permet (${JSON.stringify(a?.lignes)} contre ${JSON.stringify(ATTENDUES)})`,
    );
    check(a?.commande.includes(COMMANDE) && a?.risque.includes("Action sensible") && a?.risque.includes(MOTIF), `2 la commande et le motif du decor y sont a la lettre`);
    // LA PLACE SE MESURE CONTRE LA ZONE QUI DEFILE, PAS CONTRE SON CONTENU. Au
    // premier run, ce check comparait le bas de la section des arbitrages au
    // registre et rougissait (971 contre 761) : la section vit dans la
    // charniere qui DEFILE, sa boite depasse donc legitimement la partie
    // visible. La propriete est : bandeau puis arbitrages sous le ciel, la zone
    // s'arrete au-dessus du registre, et le registre recoit le clic - c'est ce
    // dernier point que le premier run de ce vecteur avait trouve casse.
    const p = await s.page.evaluate(() => {
      const r = (el) => el?.getBoundingClientRect() ?? null;
      // LE REPERE DU REGISTRE A CHANGE LE 12/09. Il etait la legende "Agents · N"
  // de la tete de flotte ; cette legende a ete retiree (retouches d'accueil,
  // point 3). La porte stable est `[data-flotte]`, que la flotte porte depuis le
  // lot 1c et que verify/flotte.verif.mjs tient deja. Sans cette re-visee, les
  // trois mesures de placement ci-dessous auraient rougi sur un motif faux :
  // "le registre n'est pas la" alors qu'il n'avait pas bouge d'un pixel.
  const registre = document.querySelector("[data-flotte]");
      const zone = document.querySelector("[data-charniere]");
      const reg = r(registre);
      // LE POINT SONDE EST PRIS DANS LA FLOTTE, a 5 px de son bord gauche et a
      // mi-hauteur de sa PREMIERE ligne (64 px au plus, la hauteur minimale
      // d'une ligne d'agent) : c'est la que la charniere viendrait la couvrir si
      // elle debordait. Avant le 12/09 c'etait le milieu de la legende
      // "Agents · N", au meme endroit a quelques pixels pres ; la legende a ete
      // retiree, le point de mesure descend d'autant.
      const au = reg ? document.elementFromPoint(reg.left + 5, reg.top + Math.min(reg.height, 64) / 2) : null;
      return {
        ciel: r(document.querySelector('[data-surface="tableau-de-bord"]'))?.bottom ?? null,
        bandeau: r(document.querySelector("[data-bandeau-accords]")),
        arbitrages: r(document.querySelector('[data-surface="arbitrages"]')),
        zone: r(zone),
        defile: !!zone && zone.scrollHeight > zone.clientHeight,
        registre: reg?.top ?? null,
        registreLibre: !!au && !!registre && registre.contains(au),
      };
    });
    check(
      p.ciel !== null && p.bandeau && p.arbitrages && p.zone && p.registre !== null &&
        p.bandeau.top >= p.ciel - 1 && p.bandeau.bottom <= p.arbitrages.top + 1 &&
        p.zone.top >= p.ciel - 1 && p.zone.bottom <= p.registre + 1 && p.registreLibre,
      `1 a la charniere : ciel ${Math.round(p.ciel)} <= bandeau ${Math.round(p.bandeau?.top)}-${Math.round(p.bandeau?.bottom)} <= arbitrages des ${Math.round(p.arbitrages?.top)} ; la zone s'arrete a ${Math.round(p.zone?.bottom)} <= registre ${Math.round(p.registre)} (${p.defile ? "elle defile" : "sans defiler"}), et le registre recoit le clic (${p.registreLibre})`,
    );
    const arb = await s.page.evaluate(() =>
      [...document.querySelectorAll('[data-surface="arbitrages"] [data-arbitrage]')].map((e) => ({
        forme: e.classList.contains("rk-accord"),
        lbl: e.querySelector(".rk-accord-lbl")?.textContent.trim() ?? "",
      })),
    );
    check(
      arb.length === ATTENDU.enAttente && arb.every((x) => x.forme && x.lbl.startsWith("[ Arbitrage ] · ")),
      `1 les ${ATTENDU.enAttente} arbitrages du decor, dessous, dans la meme forme (${JSON.stringify(arb)})`,
    );
    await s.page.screenshot({ path: path.join(OUT, "accord-1440.png") });

    await s.page.locator(`[data-accord="${A}"]`).getByRole("button", { name: "Détail" }).click();
    const deplie = await attendre(s, () => [...document.querySelectorAll('[data-surface="accueil"] button')].some((b) => b.textContent.trim() === "Replier la file"));
    const refuser = await s.page.evaluate(() => [...document.querySelectorAll('[data-surface="accueil"] button')].some((b) => b.textContent.trim() === "Refuser"));
    check(deplie && refuser, `3 Detail ouvre la file depliee, et Refuser y est (depliee ${deplie}, Refuser ${refuser})`);
    await s.page.locator('[data-surface="accueil"]').getByRole("button", { name: "Replier la file" }).click();
    check(await attendre(s, present, A), `3 Replier la file rend le bandeau`);
    sansErreur(s, "1-3");
  } finally {
    await s.close();
  }
}

// TEMOIN DE 2 : sous `pourquoi-invente`, le bloc ecrit un plan qui n'existe pas.
{
  const s = await ouvrir({ sabotage: "pourquoi-invente" });
  try {
    await attendre(s, present, A);
    const a = await s.page.evaluate(LIRE, A);
    check(
      a?.lignes.includes("plan") && JSON.stringify(a.lignes) !== JSON.stringify(ATTENDUES),
      `SOUS LEVIER pourquoi-invente, le bloc ecrit une ligne sans source (${JSON.stringify(a?.lignes)}) : la comparaison de 2 SAIT ROUGIR`,
    );
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 4, 5 - l'arrivee et la sortie, mouvement permis
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    await attendre(s, present, A);
    const B = (await parLaPage(s, "approval.seed", demande("fusionner la branche de reprise", "medium"))).approval_id;
    const arrivee = await attendre(s, present, B);
    let j = await vus(s);
    check(
      arrivee && j.some((x) => x.id === B && x.quoi === "arrive" && x.animation === "rk-accord-arrive"),
      `4 une demande posee page ouverte se DEROULE (${JSON.stringify(j.filter((x) => x.id === B))})`,
    );
    check(!j.some((x) => x.id === A && x.quoi === "arrive"), `4 celle qui etait deja la ne se deroule pas`);

    // LE REFUS SANS CLIC : la decision est posee hors du bandeau, par la socket.
    await parLaPage(s, "approval.decide", { approval_id: B, decision: "denied", by: "mobile" });
    const partiB = await attendre(s, absent, B, 5_000);
    j = await vus(s);
    check(
      partiB && j.some((x) => x.id === B && x.quoi === "issue" && x.valeur === "refuse" && x.texte === "Refusé") && !j.some((x) => x.id === B && x.valeur === "autorise"),
      `5 un refus pris HORS du bandeau s'efface en "Refusé", puis part (${JSON.stringify(j.filter((x) => x.id === B && x.quoi === "issue").slice(0, 1))})`,
    );

    await s.page.locator(`[data-accord="${A}"]`).getByRole("button", { name: "Autoriser" }).click();
    if (await attendre(s, () => !!document.querySelector("[data-accord][data-issue]"), null, 3_000))
      await s.page.screenshot({ path: path.join(OUT, "accord-sortie.png") });
    const partiA = await attendre(s, absent, A, 5_000);
    j = await vus(s);
    check(
      partiA && j.some((x) => x.id === A && x.quoi === "issue" && x.valeur === "autorise" && x.texte === "Autorisé"),
      `5 l'accord donne au bouton s'efface en "Autorisé", puis part`,
    );
    check(await attendre(s, () => !document.querySelector("[data-bandeau-accords]"), null, 3_000), `5 plus rien n'attend : le bandeau s'est retire`);
    sansErreur(s, "4-5");
  } finally {
    await s.close();
  }
}

// TEMOIN DE 5 : sous `accord-issue-toujours-autorise`, le refus s'efface en accord.
{
  const C = await semer("supprimer le dossier de build", "high");
  const s = await ouvrir({ mouvement: "no-preference", sabotage: "accord-issue-toujours-autorise" });
  try {
    await attendre(s, present, C);
    await parLaPage(s, "approval.decide", { approval_id: C, decision: "denied", by: "mobile" });
    await attendre(s, absent, C, 5_000);
    const j = await vus(s);
    check(
      j.some((x) => x.id === C && x.quoi === "issue" && x.valeur === "autorise"),
      `SOUS LEVIER accord-issue-toujours-autorise, un refus s'efface en "Autorisé" : le check de 5 SAIT ROUGIR`,
    );
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 6 - mouvement reduit, puis fenetre cachee : ni deroule ni fantome
// ---------------------------------------------------------------------------
const D = await semer("publier la version", "high");
let E = null;
{
  const s = await ouvrir({ mouvement: "reduce" });
  try {
    await attendre(s, present, D);
    E = (await parLaPage(s, "approval.seed", demande("relire le journal de reprise", "low"))).approval_id;
    await attendre(s, present, E);
    await s.page.locator(`[data-accord="${D}"]`).getByRole("button", { name: "Autoriser" }).click();
    const parti = await attendre(s, absent, D, 5_000);
    const j = await vus(s);
    check(parti && j.length === 0, `6 mouvement reduit : une arrivee et une sortie, en coupe franche (${JSON.stringify(j)})`);
    sansErreur(s, "6 reduit");
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 7 - a 1024 x 700 : rien ne deborde, les gestes sont a l'ecran
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1024, height: 700 } });
  try {
    await attendre(s, present, E);
    const g = await s.page.evaluate((id) => {
      const b = document.querySelector(`[data-accord="${id}"]`);
      const boutons = [...b.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
      // LE REPERE DU REGISTRE A CHANGE LE 12/09. Il etait la legende "Agents · N"
  // de la tete de flotte ; cette legende a ete retiree (retouches d'accueil,
  // point 3). La porte stable est `[data-flotte]`, que la flotte porte depuis le
  // lot 1c et que verify/flotte.verif.mjs tient deja. Sans cette re-visee, les
  // trois mesures de placement ci-dessous auraient rougi sur un motif faux :
  // "le registre n'est pas la" alors qu'il n'avait pas bouge d'un pixel.
  const registre = document.querySelector("[data-flotte]");
      return {
        debord: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        boutonsVisibles: boutons.length === 2 && boutons.every((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight),
        registre: registre?.getBoundingClientRect().top ?? null,
        vh: innerHeight,
      };
    }, E);
    check(g.debord <= 0, `7 la page ne deborde pas (${g.debord} px)`);
    check(g.boutonsVisibles, `7 le verbe et Detail sont a l'ecran`);
    check(g.registre !== null && g.registre < g.vh, `7 le registre commence encore dans la fenetre (${Math.round(g.registre)} sur ${g.vh})`);
    await s.page.screenshot({ path: path.join(OUT, "accord-1024x700.png") });
  } finally {
    await s.close();
  }
}

// Fenetre cachee, mouvement permis : la decision part en coupe franche aussi.
{
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    await attendre(s, present, E);
    await s.page.evaluate(() => window.__cacher(true));
    await parLaPage(s, "approval.decide", { approval_id: E, decision: "approved", by: "mobile" });
    const parti = await attendre(s, absent, E, 5_000);
    const j = await vus(s);
    check(parti && !j.some((x) => x.quoi === "issue"), `6 fenetre cachee : la sortie se fait sans fantome (${JSON.stringify(j)})`);
    sansErreur(s, "6 cachee");
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
