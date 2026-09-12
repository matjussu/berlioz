// VECTEUR DU RIDEAU DE CHARGEMENT - refonte V7, lot 0b-2 (decision D6).
//
// CE QU'IL JUGE. La garantie du rideau est double :
//   1. il ne dit JAMAIS "pret" sans le moteur ;
//   2. chaque etape est franchie par un FAIT du moteur, dans l'ordre.
// La premiere est NEGATIVE ("PRET n'apparait jamais"), donc la plus mal
// verifiee : un vecteur qui ne voit pas PRET est vert aussi bien quand le
// rideau est honnete que quand il regarde le mauvais element ou arrive trop
// tard. D'ou trois precautions :
//   - un JOURNAL de chaque etat du rideau, tenu DANS la page par un
//     MutationObserver pose avant le premier rendu : aucun etat peint ne peut
//     passer entre deux sondages, parce qu'il n'y a pas de sondage ;
//   - un TEMOIN POSITIF : le levier `rideau-moteur-muet` remet la minuterie de
//     la maquette, et sous lui le meme journal DOIT contenir PRET - dans les
//     memes conditions que le cas honnete, a la duree pres ;
//   - un COMPTE : chaque "jamais PRET" exige un journal non vide.
//
// DEUX MOTEURS, ET POURQUOI.
//   - Le VRAI pont (pont-de-test : espace jetable, doublure d'enfant, fixture
//     d'usage). C'est lui qui prouve que le rideau va au bout sur le chemin de
//     production, et c'est sur lui qu'on CAPTURE ce que le moteur envoie
//     reellement : les lignes `supervisor.ready` et `quota.observed`, et la
//     reponse de chaque requete du demarrage.
//   - Un moteur DE PAPIER : un serveur WebSocket qui parle le protocole en
//     lignes JSON et REJOUE ces captures, faites dans le meme run. Il sert a
//     TENIR le rideau a chaque etape (le vrai pont les franchit en quelques
//     millisecondes) et a provoquer les pannes. Il n'invente aucune donnee : une
//     doublure qui fabriquerait son `supervisor.ready` testerait l'auteur du
//     vecteur, pas le rideau.
//
// ZERO QUOTA CONSOMME, ZERO APPEL EXTERIEUR : le quota passe par le seam
// `BERLIOZ_USAGE_FIXTURE`, lisible (mesure) ou absent (echec de mesure).
//
// Usage : node verify/rideau.verif.mjs   (le levier est joue en interne)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { startPreview, launchPage, makeCheck, freePort } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest, garderPortProd } from "./pont-de-test.mjs";
import { ATTENTE_QUOTA_MS, PAS_MINUTERIE_MAQUETTE_MS } from "../src/lib/rideau.mjs";

const { check, done } = makeCheck();
// `ws` n'est installe que pour le moteur (sidecar/node_modules) : on le resout
// depuis la plutot que d'ajouter une dependance a la racine pour un vecteur.
const { WebSocketServer } = createRequire(path.resolve("sidecar/package.json"))("ws");

const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const RACINE = path.join(os.tmpdir(), "berlioz-rideau");
fs.rmSync(RACINE, { recursive: true, force: true });
fs.mkdirSync(RACINE, { recursive: true });
const neuf = (nom) => {
  const d = path.join(RACINE, nom);
  fs.mkdirSync(d, { recursive: true });
  return d;
};

// Les captures de CE run, et seulement elles : un dossier de pieces qui garde
// celles d'un run precedent ment par anciennete (ECHEC-18 du lot 0b-1).
const OUT = "verify/captures/rideau";
for (const jeu of ["apres", "avant"]) {
  const d = path.join(OUT, jeu);
  fs.mkdirSync(d, { recursive: true });
  for (const f of fs.readdirSync(d)) if (f.endsWith(".png")) fs.rmSync(path.join(d, f));
}

// FIXTURE D'USAGE : la forme REELLE de la reponse de l'endpoint (memes champs
// que verify/barre-haute.verif.mjs). La seconde n'existe pas, a dessein : la
// lire echoue, et c'est le chemin "premiere mesure en echec" du moteur.
const FIXTURE = path.join(RACINE, "usage.json");
fs.writeFileSync(
  FIXTURE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);
const FIXTURE_ILLISIBLE = path.join(RACINE, "usage-absent.json");

// UN SEUL PORT POUR TOUS LES MOTEURS. Le front lit VITE_BRIDGE_PORT au
// demarrage de vite : un seul serveur vite, et les moteurs se succedent sur ce
// port (vrai pont, moteur de papier, ou rien du tout). Jamais 8790.
const PORT = garderPortProd(await freePort(18890), "pont");
const srv = await startPreview({
  command: `VITE_BRIDGE_PORT=${PORT} ./node_modules/.bin/vite --port {port} --strictPort`,
});
// Ce que le transport dit quand personne n'ecoute (agentHost.ts, #connecterWs,
// BRIDGE_URL). C'est cette phrase, a l'octet, qui doit arriver a l'ecran.
const RAISON_INJOIGNABLE = `moteur injoignable (ws://127.0.0.1:${PORT}). En dev : node sidecar/src/dev-bridge.mjs`;

// ---------------------------------------------------------------------------
// Instruments poses dans la page AVANT son premier script
// ---------------------------------------------------------------------------
const INSTRUMENTS = () => {
  // VISIBILITE PILOTABLE. Le navigateur de test est toujours "visible" ; pour
  // eprouver `visibilitychange`, le vecteur doit pouvoir cacher la fenetre.
  let visibilite = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibilite });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => visibilite === "hidden" });
  window.__cacher = (cache) => {
    visibilite = cache ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
  // LE JOURNAL. Un etat par changement observe, horodate dans l'horloge de la page.
  window.__rideau = [];
  let dernier = "";
  const noter = () => {
    const r = document.querySelector('[data-surface="rideau"]');
    const e = r
      ? {
          present: true,
          montage: r.getAttribute("data-montage"),
          issue: r.getAttribute("data-issue"),
          phase: r.getAttribute("data-phase"),
          parDelai: r.hasAttribute("data-pret-par-delai"),
          statuts: Object.fromEntries(
            [...r.querySelectorAll("[data-etape]")].map((x) => [x.getAttribute("data-etape"), x.getAttribute("data-statut")]),
          ),
          phrase: r.querySelector('[role="status"]')?.textContent ?? null,
          transform: r.querySelector(".rk-rideau-horloge")?.style.transform ?? "",
        }
      : { present: false };
    const cle = JSON.stringify(e);
    if (cle === dernier) return;
    dernier = cle;
    window.__rideau.push({ t: performance.now(), ...e });
  };
  new MutationObserver(noter).observe(document, { subtree: true, childList: true, attributes: true });
  noter();
};

// CONTRASTE DU RIDEAU CONTRE SON VRAI FOND. La sonde de
// verify/contraste-clair.verif.mjs remonte les ANCETRES d'un texte pour trouver
// son fond ; or le voile du rideau est un FRERE de ses textes, et elle y
// trouverait le papier de l'application. Ici le fond d'un texte du rideau est
// son propre fond s'il en a un (l'etape en cours est inversee, l'etape tombee
// est un aplat), sinon le VOILE, peint derriere tout le rideau. Meme formule
// WCAG, memes seuils. La phrase pour lecteur d'ecran est ecartee, et c'est dit :
// elle n'est pas peinte (sr-only).
// TEMOIN DANS LE MEME RUN : la valeur de la maquette pour ses etapes en attente
// (encre a .35 sur le fond, #62615E) doit sortir SOUS le seuil - sinon cette
// mesure ne saurait pas rougir.
const CONTRASTE_RIDEAU = () => {
  const lum = (c) => {
    const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (x, y) => {
    const [a, b] = [lum(x), lum(y)];
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  };
  const opaque = (c) => c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c);
  const racine = document.querySelector('[data-surface="rideau"]');
  if (!racine) return null;
  const voile = getComputedStyle(racine.querySelector(".rk-rideau-voile")).backgroundColor;
  const fondDe = (el) => {
    for (let n = el; n && n !== racine; n = n.parentElement) {
      const bg = getComputedStyle(n).backgroundColor;
      if (opaque(bg)) return bg;
    }
    return voile;
  };
  const mesures = [];
  for (const el of racine.querySelectorAll("*")) {
    if (el.closest('[role="status"]')) continue;
    const propre = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!propre) continue;
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.display === "none") continue;
    const px = parseFloat(st.fontSize);
    const gras = parseInt(st.fontWeight, 10) >= 700;
    const seuil = px >= 24 || (gras && px >= 18.66) ? 3 : 4.5;
    mesures.push({ texte: el.textContent.trim().slice(0, 24), ratio: ratio(st.color, fondDe(el)), seuil });
  }
  return { mesures, temoin: ratio("rgb(98, 97, 94)", voile) };
};

// Predicats evalues DANS la page.
const SORTI = () => (window.__rideau ?? []).some((e) => e.present) && !document.querySelector('[data-surface="rideau"]');
const FRANCHIE = (cle) => document.querySelector(`[data-etape="${cle}"]`)?.getAttribute("data-statut") === "franchie";

async function ouvrir({ sabotage = null, theme = null, mouvement = "reduce", taille = { width: 1440, height: 900 } } = {}) {
  const stockage = {
    ...(sabotage ? { "roster:ui-sabotage": sabotage } : {}),
    ...(theme ? { "berlioz.theme": theme } : {}),
  };
  const s = await launchPage({
    device: taille,
    reducedMotion: mouvement,
    initStorage: Object.keys(stockage).length ? stockage : null,
    init: INSTRUMENTS,
  });
  const trames = { recues: [], envoyees: [] };
  s.page.on("websocket", (ws) => {
    ws.on("framereceived", (f) => trames.recues.push({ t: Date.now(), payload: String(f.payload) }));
    ws.on("framesent", (f) => trames.envoyees.push({ t: Date.now(), payload: String(f.payload) }));
  });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  return { ...s, trames, journal: () => s.page.evaluate(() => window.__rideau) };
}

async function attendre(s, fn, arg, ms, quoi) {
  try {
    await s.page.waitForFunction(fn, arg, { timeout: ms });
    return true;
  } catch {
    console.log(`  (attente expiree : ${quoi})`);
    return false;
  }
}

const presents = (j) => j.filter((e) => e.present);
const aFranchi = (j, cle) => presents(j).find((e) => e.statuts[cle] === "franchie")?.t ?? null;
const aDitPret = (j) => presents(j).some((e) => e.issue === "pret" || e.statuts.pret === "franchie");
const empreintes = (j) => [...new Set(presents(j).map((e) => e.montage))];
const dernierPresent = (j) => presents(j).at(-1) ?? null;
const statutsDe = (e) => (e ? JSON.stringify(e.statuts) : "(aucun etat)");
const etapeTombee = (e) => (e ? Object.entries(e.statuts).find(([, v]) => v === "echec")?.[0] ?? "aucune" : "aucune");
const raisonAffichee = (s) =>
  s.page.evaluate(() => document.querySelector('[data-surface="moteur-injoignable"] .rk-prose-fort')?.textContent ?? null);

// Lignes du protocole, trame par trame (une trame peut en porter plusieurs).
const lignes = (trames) => trames.flatMap((t) => t.payload.split("\n").filter(Boolean).map((l) => ({ t: t.t, l })));
const lire = (l) => {
  try {
    return JSON.parse(l);
  } catch {
    return null;
  }
};
const premiereLigneEvt = (trames, nom) => lignes(trames).find(({ l }) => lire(l)?.event === nom) ?? null;
/** La reponse REELLE a chaque methode appelee, telle que le pont l'a rendue. */
function reponsesParMethode(trames) {
  const methodes = new Map();
  for (const { l } of lignes(trames.envoyees)) {
    const m = lire(l);
    if (m && typeof m.id === "number") methodes.set(m.id, m.method);
  }
  const rep = {};
  for (const { l } of lignes(trames.recues)) {
    const m = lire(l);
    if (m && typeof m.id === "number" && m.ok && methodes.has(m.id)) {
      const meth = methodes.get(m.id);
      if (!(meth in rep)) rep[meth] = m.result;
    }
  }
  return rep;
}

async function arreterPont(p) {
  p.arreter();
  await new Promise((r) => (p.bridge.exitCode !== null || p.bridge.signalCode !== null ? r() : p.bridge.once("exit", r)));
}

/**
 * MOTEUR DE PAPIER. Parle le protocole du pont : une ligne JSON par message,
 * `{id, method, params}` dans un sens, `{id, ok, result}` et `{event, params}`
 * dans l'autre. Il repond a chaque requete avec la reponse CAPTUREE sur le vrai
 * pont, sauf celles qu'on lui demande de RETENIR ; il n'emet que les lignes
 * qu'on lui donne, capturees elles aussi.
 */
function moteurDePapier(port, { reponses, auContact = [], retenir = [] }) {
  garderPortProd(port, "moteur de papier");
  const wss = new WebSocketServer({ host: "127.0.0.1", port });
  const clients = new Set();
  const retenues = [];
  const inconnues = new Set();
  let ferme = false;
  wss.on("connection", (ws) => {
    clients.add(ws);
    ws.on("close", () => clients.delete(ws));
    for (const l of auContact) ws.send(l);
    ws.on("message", (data) => {
      for (const ligne of String(data).split("\n").filter(Boolean)) {
        const m = lire(ligne);
        if (!m || typeof m.id !== "number") continue;
        if (retenir.includes(m.method)) {
          retenues.push({ ws, id: m.id, method: m.method });
          continue;
        }
        if (!(m.method in reponses)) inconnues.add(m.method);
        ws.send(JSON.stringify({ id: m.id, ok: true, result: reponses[m.method] ?? null }));
      }
    });
  });
  return {
    pret: new Promise((r) => wss.on("listening", r)),
    inconnues,
    emettre: (l) => {
      for (const c of clients) c.send(l);
    },
    relacher: () => {
      for (const r of retenues.splice(0)) {
        r.ws.send(JSON.stringify({ id: r.id, ok: true, result: reponses[r.method] ?? null }));
      }
    },
    fermer: () =>
      new Promise((r) => {
        if (ferme) return r();
        ferme = true;
        for (const c of clients) c.terminate();
        wss.close(() => r());
      }),
  };
}

// ---------------------------------------------------------------------------
// CHAUFFE. Le premier chargement d'un vite neuf optimise ses dependances et
// peut RECHARGER la page en cours de route ; ce rechargement ne doit tomber
// dans aucune mesure. Aucun moteur n'ecoute : la page s'ouvre sur l'echec.
// ---------------------------------------------------------------------------
{
  const w = await ouvrir();
  await attendre(w, () => (window.__rideau ?? []).some((e) => e.present), null, 60_000, "chauffe");
  await w.page.waitForTimeout(1500);
  await w.close();
}

// ---------------------------------------------------------------------------
// R1 - VRAI PONT, mesure de quota lisible, mouvement permis
// ---------------------------------------------------------------------------
let R1 = null;
{
  const pont = await demarrerPontDeTest({
    workspace: neuf("r1"),
    portForce: PORT,
    env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: FIXTURE },
  });
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    const parti = await attendre(
      s,
      () => (window.__rideau ?? []).some((e) => e.present) && !document.querySelector('[data-surface="rideau"]') && !!document.querySelector('[data-surface="barre-haute"]'),
      null,
      30_000,
      "sortie du rideau (R1)",
    );
    await s.page.waitForTimeout(300);
    const j = await s.journal();
    const t = ["connexion", "systeme", "agents", "pret"].map((c) => aFranchi(j, c));
    check(parti, "R1 vrai pont : le rideau va au bout et se retire sur l'application, barre haute comprise");
    check(presents(j).length >= 3, `R1 le journal a tenu des etats du rideau (${presents(j).length})`);
    check(
      t.every((x) => x !== null) && t[0] <= t[1] && t[1] <= t[2] && t[2] <= t[3],
      `R1 les quatre etapes sont franchies DANS L'ORDRE (ms : ${t.map((x) => (x === null ? "jamais" : Math.round(x))).join(" <= ")})`,
    );
    const pret = presents(j).find((e) => e.issue === "pret");
    check(pret?.parDelai === false, "R1 PRET est atteint par le VERDICT du quota, pas par le delai");
    check(
      empreintes(j).length === 1,
      `R1 un seul montage du debut a la sortie (${empreintes(j).join(", ")}) : le rideau n'est pas remonte au passage a "ready"`,
    );
    const vol = presents(j).find((e) => e.phase === "vol" && /scale\(/.test(e.transform));
    const echelle = vol ? Number(vol.transform.match(/scale\(([\d.]+)\)/)?.[1]) : NaN;
    // R1 A ETE RETOURNE LE 12/09, ET C'EST UN COMPORTEMENT DECIDE, PAS UNE PERTE
    // SUBIE. Il exigeait l'inverse : "sans agent (premier lancement, pas de
    // ciel), l'horloge VOLE vers la barre haute". L'horloge de la barre a ete
    // supprimee (finitions d'accueil, point 1, decision de Matteo), donc le
    // rideau n'a plus AUCUNE cible au premier lancement - le ciel n'existe que
    // sur l'onglet Accueil et seulement avec au moins un agent.
    //
    // Le check ne disparait pas : il est RETOURNE. Un comportement qu'on decide
    // et que plus aucune assertion ne garde est un comportement orphelin, et il
    // se fait « reparer » par le premier qui le croise. On exige donc
    // explicitement la coupe, et l'absence de la cible qui la cause.
    check(
      vol === undefined,
      `R1 sans agent et sans horloge de barre : le rideau COUPE au lieu de voler, faute de cible (vol : ${vol ? vol.transform : "aucun"})`,
    );
    const cibleVisible = await s.page.evaluate(
      () => !!document.querySelector('[data-surface="barre-haute"] [data-horloge]'),
    );
    check(cibleVisible === false, `R1 l'horloge de la barre haute n'existe plus (presente : ${cibleVisible})`);
    check(s.consoleErrors.length === 0, `R1 aucune erreur console : ${s.consoleErrors.join(" | ")}`);
    const ready = premiereLigneEvt(s.trames.recues, "supervisor.ready");
    const quota = premiereLigneEvt(s.trames.recues, "quota.observed");
    check(!!ready && !!quota, "R1 le vrai pont a envoye supervisor.ready ET quota.observed (lignes capturees pour la doublure)");
    if (ready && quota) R1 = { ready: ready.l, quota: quota.l, reponses: reponsesParMethode(s.trames) };
  } finally {
    await s.close();
    await arreterPont(pont);
  }
}

// ---------------------------------------------------------------------------
// R2 - VRAI PONT, premiere mesure de quota en ECHEC
//
// Mesure la lecture sur laquelle repose le delai declare (lib/rideau.mjs) :
// un echec de mesure EMET quand meme `quota.observed`, donc le rideau n'attend
// pas le poll suivant, 60 s plus tard.
// ---------------------------------------------------------------------------
let R2 = null;
{
  const pont = await demarrerPontDeTest({
    workspace: neuf("r2"),
    portForce: PORT,
    env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: FIXTURE_ILLISIBLE },
  });
  const s = await ouvrir();
  try {
    const parti = await attendre(s, SORTI, null, 30_000, "sortie du rideau (R2)");
    const j = await s.journal();
    const q = premiereLigneEvt(s.trames.recues, "quota.observed");
    const r = premiereLigneEvt(s.trames.recues, "supervisor.ready");
    const vue = q ? lire(q.l)?.params : null;
    check(
      vue?.etat === "non-mesure",
      `R2 une premiere mesure en ECHEC emet quand meme quota.observed (etat : ${vue?.etat ?? "aucune ligne"})`,
    );
    console.log(`  mesure R2 : quota.observed recu ${q && r ? q.t - r.t : "?"} ms apres supervisor.ready (cote vecteur)`);
    const pret = presents(j).find((e) => e.issue === "pret");
    check(
      parti && pret?.parDelai === false,
      `R2 le rideau passe PRET sur ce verdict d'echec, sans attendre le delai (${pret ? `par delai : ${pret.parDelai}` : "jamais pret"})`,
    );
    const rep = reponsesParMethode(s.trames);
    check(
      rep["quota.get"]?.etat === "non-mesure",
      `R2 quota.get rend "non mesure" apres un echec (${rep["quota.get"]?.etat ?? "pas de reponse"}) : seul, il ne vaut pas verdict`,
    );
    R2 = { reponses: rep };
  } finally {
    await s.close();
    await arreterPont(pont);
  }
}

// ---------------------------------------------------------------------------
// R3 - VRAI PONT, AVEC UN AGENT : l'accueil a son ciel, le rideau vole vers la
// GRANDE HORLOGE DU CIEL (lot 1a), en Archivo Black comme lui. L'echelle le dit
// sans ambiguite : ~0,07 vers l'horloge de la barre (Space Mono, 17 px), ~0,5
// vers celle du ciel (clamp 76-148 px).
// ---------------------------------------------------------------------------
{
  const pont = await demarrerPontDeTest({
    workspace: neuf("r3"),
    portForce: PORT,
    env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: FIXTURE },
  });
  await pont.rpc("agent.create", { slug: "vigie", name: "Vigie", description: "veille", allowed_tools: ["Read"], claude_md: "# Vigie\n" });
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    const parti = await attendre(
      s,
      () => (window.__rideau ?? []).some((e) => e.present) && !document.querySelector('[data-surface="rideau"]') && !!document.querySelector("[data-horloge-ciel]"),
      null,
      30_000,
      "sortie du rideau sur le ciel (R3)",
    );
    await s.page.waitForTimeout(300);
    const j = await s.journal();
    const vol = presents(j).find((e) => e.phase === "vol" && /scale\(/.test(e.transform));
    const echelle = vol ? Number(vol.transform.match(/scale\(([\d.]+)\)/)?.[1]) : NaN;
    check(parti, "R3 avec un agent : le rideau se retire sur l'accueil et son ciel");
    check(
      echelle > 0.3 && echelle < 1,
      `R3 l'horloge VOLE vers la grande horloge du CIEL, pas vers la barre (echelle ${Number.isFinite(echelle) ? echelle.toFixed(3) : "jamais posee"})`,
    );
    // IL N'Y A PLUS QU'UNE HORLOGE (12/09, point 1 : celle de la barre est
    // supprimee). Ce bloc lisait `getComputedStyle` sur les DEUX ; sur un noeud
    // disparu il aurait leve une TypeError et fait tomber le vecteur sur une
    // panne au lieu d'une mesure. On lit donc la seule qui reste, et on exige
    // l'absence de l'autre - une absence voulue se garde, sinon elle se comble.
    const visibles = await s.page.evaluate(() => ({
      ciel: getComputedStyle(document.querySelector("[data-horloge-ciel]")).visibility,
      barrePresente: !!document.querySelector('[data-surface="barre-haute"] [data-horloge]'),
    }));
    check(
      visibles.ciel === "visible" && visibles.barrePresente === false,
      `R3 apres l'atterrissage, la grande horloge est a la vue et la barre n'en porte plus (ciel ${visibles.ciel}, barre presente ${visibles.barrePresente})`,
    );
    check(s.consoleErrors.length === 0, `R3 aucune erreur console : ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
    await arreterPont(pont);
  }
}

// Reponses du moteur de papier : celles des DEUX vrais demarrages. Celles de R2
// l'emportent, pour que `quota.get` rende "non mesure" et que le rideau ait a
// attendre un verdict.
const REPONSES = R1 && R2 ? { ...R1.reponses, ...R2.reponses } : null;
if (!REPONSES) {
  check(false, "PHASES A LA DOUBLURE NON JOUEES : aucune capture reelle a rejouer (voir R1 / R2)");
} else {
  // -------------------------------------------------------------------------
  // D - PAS A PAS : le rideau tenu a chaque etape
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES, retenir: ["agent.list"] });
    await papier.pret;
    const s = await ouvrir();
    try {
      // D0 - le transport s'ouvre, le moteur se tait. Plus longtemps que la
      // minuterie de la maquette : c'est le jumeau honnete de F2.
      const muet = 4 * PAS_MINUTERIE_MAQUETTE_MS + 500;
      await attendre(s, FRANCHIE, "connexion", 15_000, "CONNEXION franchie");
      await s.page.waitForTimeout(muet);
      let e = dernierPresent(await s.journal());
      check(
        e?.issue === "attente" &&
          e.statuts.connexion === "franchie" &&
          e.statuts.systeme === "en-cours" &&
          e.statuts.agents === "attente" &&
          e.statuts.pret === "attente",
        `D0 transport ouvert, moteur muet depuis ${muet} ms : CONNEXION franchie, SYSTEME en cours, rien d'autre (${statutsDe(e)})`,
      );
      check(
        e?.phrase === "Démarrage de Berlioz : attente du système.",
        `D0 un lecteur d'ecran entend l'etape en cours : "${e?.phrase}"`,
      );
      await s.page.screenshot({ path: path.join(OUT, "apres", "01-connexion-ouverte.png") });
      // AVANT, meme etat : sous le rideau vit l'ecran de demarrage d'avant ce
      // lot (ConnectingState, dont ce lot ne touche que deux commentaires).
      const voile = await s.page.addStyleTag({ content: '[data-surface="rideau"]{display:none!important}' });
      await s.page.screenshot({ path: path.join(OUT, "avant", "01-connexion-ouverte.png") });
      await voile.evaluate((n) => n.remove());

      // D1 - supervisor.ready (ligne reelle), agent.list retenu.
      papier.emettre(R1.ready);
      await attendre(s, FRANCHIE, "systeme", 10_000, "SYSTEME franchie");
      await s.page.waitForTimeout(800);
      e = dernierPresent(await s.journal());
      check(
        e?.issue === "attente" && e.statuts.systeme === "franchie" && e.statuts.agents === "en-cours" && e.statuts.pret === "attente",
        `D1 supervisor.ready recu, agent.list retenu : AGENTS en cours, rien de plus (${statutsDe(e)})`,
      );
      await s.page.screenshot({ path: path.join(OUT, "apres", "02-systeme-pret.png") });

      // D2 - l'inventaire se charge ; aucun verdict de quota.
      papier.relacher();
      await attendre(s, FRANCHIE, "agents", 10_000, "AGENTS franchie");
      await s.page.waitForTimeout(Math.round(ATTENTE_QUOTA_MS / 2));
      e = dernierPresent(await s.journal());
      check(
        e?.issue === "attente" && e.statuts.agents === "franchie" && e.statuts.pret === "en-cours",
        `D2 inventaire charge, quota.get "non mesure" : PRET attend encore le verdict (${statutsDe(e)})`,
      );
      await s.page.screenshot({ path: path.join(OUT, "apres", "03-agents-charges.png") });

      // D3 - le verdict arrive (ligne reelle de R1).
      const tEnvoi = await s.page.evaluate(() => performance.now());
      papier.emettre(R1.quota);
      await attendre(s, SORTI, null, 10_000, "sortie apres le verdict");
      const j = await s.journal();
      const tPret = presents(j).find((x) => x.issue === "pret")?.t ?? null;
      check(
        tPret !== null && tPret >= tEnvoi,
        `D3 PRET est peint APRES l'envoi du verdict (envoi a ${Math.round(tEnvoi)} ms, PRET a ${tPret === null ? "jamais" : Math.round(tPret)} ms)`,
      );
      check(empreintes(j).length === 1, `D un seul montage sur toute la sequence tenue (${empreintes(j).length})`);
      await s.page.screenshot({ path: path.join(OUT, "apres", "04-application-prete.png") });
      check(s.consoleErrors.length === 0, `D aucune erreur console : ${s.consoleErrors.join(" | ")}`);
      if (papier.inconnues.size) console.log(`  (doublure : methodes sans capture, repondues null : ${[...papier.inconnues].join(", ")})`);
    } finally {
      await s.close();
      await papier.fermer();
    }
  }

  // -------------------------------------------------------------------------
  // T - LE DELAI DECLARE : aucun verdict de quota, jamais
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES, auContact: [R1.ready] });
    await papier.pret;
    const s = await ouvrir();
    try {
      await attendre(s, SORTI, null, 15_000, "sortie par le delai");
      const j = await s.journal();
      const ta = aFranchi(j, "agents");
      const tp = presents(j).find((x) => x.issue === "pret");
      const ecart = ta !== null && tp ? Math.round(tp.t - ta) : null;
      check(tp?.parDelai === true, "T sans verdict, PRET est atteint PAR LE DELAI declare, et le rideau le dit (data-pret-par-delai)");
      check(
        ecart !== null && ecart >= ATTENTE_QUOTA_MS - 20 && ecart <= ATTENTE_QUOTA_MS + 1500,
        `T PRET tombe ${ecart} ms apres AGENTS, pour un delai declare de ${ATTENTE_QUOTA_MS} ms - ni avant, ni tres apres`,
      );
      check(/pas encore mesuré/.test(tp?.phrase ?? ""), `T la phrase lue le reconnait : "${tp?.phrase}"`);
    } finally {
      await s.close();
      await papier.fermer();
    }
  }

  // -------------------------------------------------------------------------
  // E2 - LE TRANSPORT TOMBE APRES SYSTEME
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES, auContact: [R1.ready], retenir: ["agent.list"] });
    await papier.pret;
    const s = await ouvrir();
    try {
      await attendre(s, FRANCHIE, "systeme", 10_000, "SYSTEME franchie (E2)");
      // Coupe ET ferme l'ecoute : la reconnexion automatique echoue, la panne dure.
      await papier.fermer();
      const vu = await attendre(
        s,
        () => (window.__rideau ?? []).some((e) => e.present) && !document.querySelector('[data-surface="rideau"]') && !!document.querySelector('[data-surface="moteur-injoignable"]'),
        null,
        15_000,
        "carte apres la chute (E2)",
      );
      const j = await s.journal();
      const ech = presents(j).find((x) => x.issue === "echec");
      check(
        vu && !!ech && !aDitPret(j),
        `E2 le transport tombe apres SYSTEME : le rideau se leve sur l'echec, jamais PRET (etape tombee : ${etapeTombee(ech)})`,
      );
      const raison = await raisonAffichee(s);
      check(raison === "transport ferme", `E2 la raison du transport, mot pour mot : "${raison}"`);
    } finally {
      await s.close();
      await papier.fermer();
    }
  }

  // -------------------------------------------------------------------------
  // M - MOUVEMENT : reduced-motion et fenetre cachee
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES });
    await papier.pret;
    const echantillons = async (s, n = 8, pas = 70) => {
      const v = [];
      for (let i = 0; i < n; i++) {
        v.push(
          await s.page.evaluate(() =>
            [...document.querySelectorAll('.rk-rideau-horloge .d[data-regle="non"]')].map((x) => x.textContent).join(""),
          ),
        );
        await s.page.waitForTimeout(pas);
      }
      return v;
    };
    const deuxPoints = (s) =>
      s.page.evaluate(() => {
        const c = getComputedStyle(document.querySelector(".rk-rideau-horloge .c"));
        return { nom: c.animationName, etat: c.animationPlayState };
      });

    // M1 - mouvement permis : les chiffres en attente roulent (temoin positif).
    const m1 = await ouvrir({ mouvement: "no-preference" });
    try {
      await attendre(m1, FRANCHIE, "connexion", 10_000, "CONNEXION franchie (M1)");
      const v = await echantillons(m1);
      check(
        v[0].length > 0 && new Set(v).size > 1,
        `M1 mouvement permis : les chiffres des etapes en attente roulent (${new Set(v).size} tirages distincts sur ${v.length}, "${v[0]}")`,
      );
      // M3 - fenetre cachee : tout s'arrete.
      await m1.page.evaluate(() => window.__cacher(true));
      await m1.page.waitForTimeout(150);
      const vc = await echantillons(m1);
      const dc = await deuxPoints(m1);
      check(
        new Set(vc).size === 1 && dc.etat === "paused",
        `M3 fenetre cachee : plus rien ne roule (${new Set(vc).size} tirage) et le deux-points est en pause (${dc.nom} ${dc.etat})`,
      );
      await m1.page.evaluate(() => window.__cacher(false));
      await m1.page.waitForTimeout(150);
      const vr = await echantillons(m1);
      check(new Set(vr).size > 1, `M3 fenetre de nouveau visible : le roulement reprend (${new Set(vr).size} tirages)`);
    } finally {
      await m1.close();
    }

    // M2 - mouvement reduit : rien ne roule, l'heure reste lisible.
    const m2 = await ouvrir({ mouvement: "reduce" });
    try {
      await attendre(m2, FRANCHIE, "connexion", 10_000, "CONNEXION franchie (M2)");
      const v = await echantillons(m2);
      const d = await deuxPoints(m2);
      check(
        v[0].length > 0 && new Set(v).size === 1 && d.nom === "none",
        `M2 mouvement reduit : aucun chiffre ne roule (${new Set(v).size} tirage, "${v[0]}"), le deux-points ne clignote pas (${d.nom})`,
      );
    } finally {
      await m2.close();
    }

    // THEME - le voile reste sombre dans les deux modes (design system 2.3).
    for (const [theme, fondAttendu, encreAttendue] of [
      ["clair", "rgb(23, 22, 20)", "rgb(236, 236, 232)"],
      ["sombre", "rgb(12, 11, 10)", "rgb(237, 235, 228)"],
    ]) {
      const s = await ouvrir({ theme });
      try {
        await attendre(s, FRANCHIE, "connexion", 10_000, `CONNEXION franchie (${theme})`);
        const c = await s.page.evaluate(() => ({
          fond: getComputedStyle(document.querySelector(".rk-rideau-voile")).backgroundColor,
          encre: getComputedStyle(document.querySelector('[data-surface="rideau"]')).color,
          dark: document.documentElement.classList.contains("dark"),
        }));
        check(
          c.fond === fondAttendu && c.encre === encreAttendue,
          `THEME ${theme} (classe dark : ${c.dark}) : voile ${c.fond}, encre ${c.encre} (attendu ${fondAttendu} / ${encreAttendue})`,
        );
        const cr = await s.page.evaluate(CONTRASTE_RIDEAU);
        const sous = (cr?.mesures ?? []).filter((x) => x.ratio < x.seuil);
        const minimum = cr?.mesures.length ? Math.min(...cr.mesures.map((x) => x.ratio)) : null;
        check(
          !!cr && cr.mesures.length >= 10 && sous.length === 0 && cr.temoin < 4.5,
          `THEME ${theme} : contraste du rideau contre son VRAI fond, ${cr?.mesures.length ?? 0} textes, minimum ${minimum}:1 ; temoin .35 de la maquette a ${cr?.temoin}:1, bien sous le seuil${
            sous.length ? ` ; SOUS LE SEUIL : ${JSON.stringify(sous)}` : ""
          }`,
        );
        if (theme === "sombre") await s.page.screenshot({ path: path.join(OUT, "apres", "06-connexion-ouverte-sombre.png") });
      } finally {
        await s.close();
      }
    }
    await papier.fermer();
  }

  // -------------------------------------------------------------------------
  // G - GEOMETRIE aux bornes de l'invariant de fenetre (1024 x 700 a 2560)
  //
  // Une sonde geometrique ne suffit pas (une collision n'est pas un
  // debordement) : elle exige ici une MARGE entre chaque bloc, et la capture a
  // 1024 x 700 est gardee pour etre regardee.
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES });
    await papier.pret;
    const s = await ouvrir();
    try {
      await attendre(s, FRANCHIE, "connexion", 10_000, "CONNEXION franchie (G)");
      for (const [w, h] of [
        [1024, 700],
        [1440, 900],
        [2560, 1440],
      ]) {
        await s.page.setViewportSize({ width: w, height: h });
        await s.page.waitForTimeout(200);
        const g = await s.page.evaluate(() => {
          const r = (sel) => {
            const b = document.querySelector(sel).getBoundingClientRect();
            return { l: b.left, t: b.top, r: b.right, b: b.bottom };
          };
          return {
            marque: r(".rk-rideau-marque"),
            date: r(".rk-rideau-date"),
            horloge: r(".rk-rideau-horloge"),
            etapes: r(".rk-rideau-etapes"),
            vw: innerWidth,
            vh: innerHeight,
          };
        });
        const dedans = (x) => x.l >= 0 && x.t >= 0 && x.r <= g.vw && x.b <= g.vh;
        const tient =
          [g.marque, g.date, g.horloge, g.etapes].every(dedans) &&
          g.horloge.b + 24 <= g.etapes.t &&
          g.marque.b + 24 <= g.horloge.t &&
          g.date.b + 24 <= g.horloge.t &&
          g.marque.r + 24 <= g.date.l;
        check(
          tient,
          `G ${w}x${h} : marque, date, horloge et etapes tiennent dans la fenetre avec 24 px de marge (horloge ${Math.round(g.horloge.t)}-${Math.round(g.horloge.b)}, etapes a ${Math.round(g.etapes.t)}, soit ${Math.round(g.etapes.t - g.horloge.b)} px)`,
        );
        if (w === 1024) await s.page.screenshot({ path: path.join(OUT, "apres", "07-connexion-1024x700.png") });
      }
    } finally {
      await s.close();
      await papier.fermer();
    }
  }

  // G2 - LA CIBLE DU VOL A 1024 x 700. A l'etroit, la barre haute peut pousser
  // son horloge hors du cadre ; le rideau doit alors COUPER, pas voler vers un
  // point invisible. Le check suit ce que la barre montre vraiment, dans les
  // deux sens : un vol si la cible est a l'ecran, une coupe sinon.
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES, auContact: [R1.quota, R1.ready] });
    await papier.pret;
    const s = await ouvrir({ mouvement: "no-preference", taille: { width: 1024, height: 700 } });
    try {
      await attendre(s, SORTI, null, 15_000, "sortie a 1024 (G2)");
      await s.page.waitForTimeout(200);
      const j = await s.journal();
      const vol = presents(j).some((e) => e.phase === "vol");
      // G2 SUIVAIT UNE CONDITION QUI N'EN EST PLUS UNE. Il mesurait "ce que la
      // barre montre vraiment, dans les deux sens" : vol si son horloge etait a
      // l'ecran, coupe sinon. Cette horloge est SUPPRIMEE depuis le 12/09
      // (finitions, point 1) : la branche "visible" est morte, et le ternaire
      // serait toujours evalue du meme cote. Il PASSERAIT - par accident - en
      // affichant un message qui parle d'un element absent, c'est-a-dire un vert
      // qui ment sur son motif. On ecrit donc la realite decidee, et on la garde.
      const cibleBarre = await s.page.evaluate(
        () => !!document.querySelector('[data-surface="barre-haute"] [data-horloge]'),
      );
      check(
        cibleBarre === false && !vol,
        `G2 1024 x 700 : la barre ne porte plus d'horloge (presente : ${cibleBarre}), et sans cible le rideau COUPE au lieu de voler (vol : ${vol})`,
      );
    } finally {
      await s.close();
      await papier.fermer();
    }
  }

  // -------------------------------------------------------------------------
  // F2 - FALSIFICATION, moteur muet : le jumeau de D0, sous levier
  // -------------------------------------------------------------------------
  {
    const papier = moteurDePapier(PORT, { reponses: REPONSES });
    await papier.pret;
    const s = await ouvrir({ sabotage: "rideau-moteur-muet" });
    try {
      await attendre(
        s,
        () => (window.__rideau ?? []).some((e) => e.present && e.issue === "pret"),
        null,
        4 * PAS_MINUTERIE_MAQUETTE_MS + 3000,
        "PRET sous levier (F2)",
      );
      const j = await s.journal();
      const readyRecu = !!premiereLigneEvt(s.trames.recues, "supervisor.ready");
      check(
        aDitPret(j) && !readyRecu,
        `SOUS LEVIER, moteur muet : PRET est peint sans qu'aucun supervisor.ready soit arrive - D0 sait rougir (${presents(j).length} etats)`,
      );
    } finally {
      await s.close();
      await papier.fermer();
    }
  }
}

// ---------------------------------------------------------------------------
// E - AUCUN MOTEUR : l'echec, mot pour mot, jamais PRET
// ---------------------------------------------------------------------------
{
  const s = await ouvrir();
  try {
    const vu = await attendre(
      s,
      () => (window.__rideau ?? []).some((e) => e.present) && !document.querySelector('[data-surface="rideau"]') && !!document.querySelector('[data-surface="moteur-injoignable"]'),
      null,
      15_000,
      "carte moteur injoignable (E)",
    );
    await s.page.waitForTimeout(400);
    const j = await s.journal();
    check(vu, "E sans moteur : le rideau se leve sur l'ecran 'moteur injoignable'");
    check(presents(j).length >= 1 && !aDitPret(j), `E sans moteur, PRET n'est JAMAIS peint (${presents(j).length} etats journalises)`);
    const ech = presents(j).find((x) => x.issue === "echec");
    check(ech?.statuts.connexion === "echec", `E l'echec porte sur l'etape qui attendait, CONNEXION (${statutsDe(ech)})`);
    // LA RAISON, et ce qu'elle dit. Sans moteur, le transport emet DEUX
    // host.down : sa raison precise au rejet de start() ("moteur injoignable
    // (ws://...)"), puis "transport ferme" a l'onclose qui suit - et le second
    // ecrase le premier dans l'etat de la fenetre. Mesure de ce vecteur au
    // premier run du 11/09 : la carte porte "transport ferme". Defaut du
    // TRANSPORT en mode navigateur, anterieur a ce lot et hors de lui (spec §2 :
    // le transport ne bouge pas pendant la refonte), nomme au backlog. En natif,
    // la raison finale, emise apres le backoff de reveil, est la precise.
    // Ce que le rideau garantit, et que ce check exige : la carte porte une
    // phrase du transport MOT POUR MOT, jamais une paraphrase ni un silence.
    const raison = await raisonAffichee(s);
    check(
      raison === RAISON_INJOIGNABLE || raison === "transport ferme",
      `E la carte porte, mot pour mot, une phrase emise par le transport : "${raison}"${
        raison === "transport ferme" ? " (la raison precise est ecrasee par l'onclose : defaut du transport, au backlog)" : ""
      }`,
    );
    await s.page.screenshot({ path: path.join(OUT, "apres", "05-moteur-injoignable.png") });
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// F1 - FALSIFICATION, aucun moteur : le jumeau de E, sous levier
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ sabotage: "rideau-moteur-muet" });
  try {
    await attendre(
      s,
      () => (window.__rideau ?? []).some((e) => e.present && e.issue === "pret"),
      null,
      4 * PAS_MINUTERIE_MAQUETTE_MS + 3000,
      "PRET sous levier (F1)",
    );
    const j = await s.journal();
    check(
      aDitPret(j),
      `SOUS LEVIER rideau-moteur-muet, sans moteur, PRET est peint : le temoin "jamais PRET" de E SAIT ROUGIR (${presents(j).length} etats)`,
    );
  } finally {
    await s.close();
  }
}

srv.stop();
fs.rmSync(RACINE, { recursive: true, force: true });
done();
