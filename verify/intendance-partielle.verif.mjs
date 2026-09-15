// VECTEUR : UN IMPORT QUI ECHOUE A MOITIE, ET L'ECRAN QUI LE DIT.
//
// C'est la demande explicite de l'ordre du 31/07, et c'est le cas qui commande
// toute la conception de l'intendance. Un import est une operation longue qui
// touche de VRAIS fichiers : elle peut s'arreter apres avoir cree le projet et
// avant d'avoir range les documents. Un ecran binaire - reussi ou echoue -
// obligerait alors a aller lire le disque pour savoir ou on en est, c'est-a-dire
// a faire a la main exactement ce qu'on venait d'automatiser.
//
// ------------------------------------------------------------------------
// PERIMETRE, ET IL EST ETROIT - a lire avant de croire ce vecteur
//
// La doublure remplace le SDK, PAS le canal IPC : elle emet les messages
// `projet-out` exactement comme l'outil MCP les emet. Sont donc reellement
// exerces : le handler du superviseur, l'execution du verbe, le journal, la
// derivation de l'etat, l'evenement pousse, et le RENDU.
//
// N'EST PAS EXERCE ICI : qu'un vrai agent, lisant un vrai dossier, decide
// d'appeler ces outils avec des arguments senses. Aucune doublure ne peut le
// montrer - c'est la partie qu'elle remplace. Cette garantie se paie en quota
// et vit dans l'e2e reel (verify/intendance-reelle.verif.mjs).
//
// L'ECHEC N'EST PAS SIMULE. La troisieme ecriture vise un fichier qui n'existe
// pas, et c'est le MOTEUR qui refuse en essayant de le lire. Un echec annonce
// par la doublure n'aurait prouve que la doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirCreationProjet } from "./portes.mjs";
import { consigneImport } from "../sidecar/src/projects/intendance.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/intendance-child.mjs");

// LEVIER D'INTERFACE, injecte par l'operateur (meme idiome que
// faux-verts-modele-quota.verif.mjs). Sans lui, l'assertion de PROVENANCE
// n'aurait rien pour rougir : elle affirmerait "on voit d'ou vient la
// consigne" sans qu'on ait jamais vu ce verdict tomber.
//   BERLIOZ_SABOTAGE=consigne-sans-provenance node verify/intendance-partielle.verif.mjs
const UI_SABOTAGE = process.env.BERLIOZ_SABOTAGE ?? "";
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);
// UN RUN SABOTE N'ECRASE PAS LES CAPTURES DU RUN HONNETE.
//
// Mesure du 10/09, et l'erreur etait a moi : apres avoir falsifie le vecteur,
// j'ai relu `intendance-consigne-provenance.png` en croyant lire le rendu
// reel. C'etait le rendu SABOTE - provenance retiree - et la capture ne
// portait aucune trace de ce qu'elle etait. Une image ne dit pas dans quel
// mode elle a ete prise ; c'est donc au nom de fichier de le dire.
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });
/** Nom de capture, suffixe quand un levier est actif. */
const capture = (nom) =>
  path.join(OUT, UI_SABOTAGE ? nom.replace(/\.png$/, `.sabote-${UI_SABOTAGE}.png`) : nom);

const WS = path.join(os.tmpdir(), "berlioz-intendance");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// Le dossier "source" de l'import. Il EXISTE, contrairement au fichier que la
// troisieme ecriture vise : sans ca, on ne saurait pas si l'echec vient du
// fichier ou du dossier.
const SOURCE = path.join(os.tmpdir(), "berlioz-source-atelier");
fs.rmSync(SOURCE, { recursive: true, force: true });
fs.mkdirSync(SOURCE, { recursive: true });
fs.writeFileSync(path.join(SOURCE, "CLAUDE.md"), "# Atelier\n");
fs.writeFileSync(path.join(SOURCE, "BACKLOG.md"), "- Reprendre la migration des vues\n");

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT },
});

async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 30_000);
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

const srv = await startPreview({
  command: pont.viteCommand(),
});
const s = await launchPage({
  device: "desktop",
  reducedMotion: "reduce",
  initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
});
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

  // ---------------------------------------------------------------------
  // LE GESTE EXISTE, ET IL EST ATTEIGNABLE
  //
  // Premiere assertion, et elle n'est pas de forme : le registre du 21/07
  // recense quatre cas de "moteur complet, injoignable par l'humain". Un
  // verbe sans porte est un verbe mort.
  // ---------------------------------------------------------------------
  await s.page.click(`[data-surface="barre-haute"] button:text-is('Projets')`);
  await s.page.waitForTimeout(200);
  await ouvrirCreationProjet(s.page);
  // On attend, PUIS on mesure. Le garde d'absence de verdict du harnais rend
  // desormais visible un vecteur qui meurt sur une attente ; ici on va plus
  // loin et on le fait ROUGIR, parce que c'est la premiere porte du lot et
  // qu'un rouge nomme vaut mieux qu'un "aucun verdict" a interpreter.
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="intendance"]') !== null,
      null,
      { timeout: 15_000 },
    )
    .catch(() => {});
  const gesteOuvert = await s.page.evaluate(
    () => document.querySelector('[data-surface="intendance"]') !== null,
  );
  check(
    gesteOuvert,
    gesteOuvert
      ? "le geste d'intendance est atteignable depuis l'onglet Projets"
      : "la porte d'intendance n'ouvre RIEN : le geste de projet est injoignable depuis l'onglet Projets",
  );
  if (!gesteOuvert) throw new Error("porte d'intendance injoignable : la suite ne mesurerait rien");

  const gestes = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="intendance"] [data-geste]')].map((e) =>
      e.getAttribute("data-geste"),
    ),
  );
  check(
    gestes.includes("import") && gestes.includes("creation"),
    `les DEUX entrees d'un projet sont offertes (${gestes.join(", ")})`,
  );

  // ---------------------------------------------------------------------
  // L'IMPORT PART, ET IL PART VERS UN AGENT
  // ---------------------------------------------------------------------
  // ON PASSE PAR LE REPLI, ET ON LE DIT.
  //
  // En application, le dossier se choisit par le selecteur natif ; le champ de
  // saisie de chemin a ete retire (lot 3b). Ce selecteur n'existe pas en mode
  // navigateur, ou tourne ce vecteur : l'ecran le DETECTE et ouvre la saisie.
  // C'est donc le repli qui est exerce ici, pas le geste de production.
  //
  // CE QUI RESTE NON COUVERT EN HEADLESS : que le selecteur natif rende bien
  // un chemin utilisable. Ca se verifie en application, a la main. On le note
  // au lieu de laisser croire que ce vecteur couvre le geste reel.
  await s.page.click('[data-surface="intendance"] button[aria-label="Choisir le dossier du projet à importer"]');
  const SAISIE_REPLI =
    '[data-surface="intendance"] input[aria-label="Dossier du projet à importer"]';
  await s.page
    .waitForFunction((sel) => document.querySelector(sel) !== null, SAISIE_REPLI, {
      timeout: 10_000,
    })
    .catch(() => {});
  const repliOuvert = await s.page.evaluate(
    (sel) => document.querySelector(sel) !== null,
    SAISIE_REPLI,
  );
  check(
    repliOuvert,
    repliOuvert
      ? "le selecteur natif est ABSENT en navigateur, l'ecran le DETECTE et ouvre la saisie de repli"
      : "aucun repli : le selecteur natif est indisponible et l'ecran n'offre rien d'autre, le dossier est inchoisissable",
  );
  await s.page.fill('[data-surface="intendance"] input[aria-label="Dossier du projet à importer"]', SOURCE);
  // SELECTEUR PRECIS. `has-text("Importer")` matchait AUSSI l'onglet
  // "Importer un dossier" : le vecteur cliquait l'onglet, aucun import ne
  // partait, et il echouait plus loin sur un symptome sans rapport. Le geste
  // porte la classe du rang plein, qui est reservee au geste principal.
  await s.page.click('[data-surface="intendance"] button.rk-btn');

  // La fenetre de l'agent s'ouvre : c'est LA qu'on le voit travailler, et
  // c'est la surface existante, pas une surface neuve.
  // On ATTEND la fenetre, puis on MESURE sa presence. Premiere version :
  // l'attente etait suivie de `check(true, ...)`, c'est-a-dire d'une
  // assertion qui ne peut pas rougir. Elle affirmait "le geste ouvre la
  // fenetre" quoi qu'il arrive, y compris quand la fenetre ne s'ouvrait pas -
  // le vecteur echouait alors plus loin, sur un symptome sans rapport avec la
  // cause.
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="panneau-agent"]') !== null,
      null,
      { timeout: 20_000 },
    )
    .catch(() => {});
  const paneauOuvert = await s.page.evaluate(
    () => document.querySelector('[data-surface="panneau-agent"]') !== null,
  );
  check(
    paneauOuvert,
    paneauOuvert
      ? "le geste ouvre la fenetre de l'agent : on le VOIT travailler"
      : "le geste n'ouvre AUCUNE fenetre d'agent : l'operation se ferait sans qu'on puisse la regarder",
  );
  await settle(s.page, { extraMs: 1500 });
  await s.page.screenshot({ path: capture("intendance-agent-au-travail.png") });

  // ---------------------------------------------------------------------
  // C6 - L'ORDRE D'IMPORT EST VISIBLE, ET L'AGENT EST VU TRAVAILLER
  //
  // Le panneau s'ouvrait sur un fil VIDE. La consigne d'import part par
  // `chatSend`, qui envoie le texte a l'enfant et n'emet AUCUN evenement de
  // message : la bulle "Vous" du fil est posee par l'ecran (`user-msg` dans
  // useRoster.send), et l'import ne passe pas par cette porte. Personne ne
  // mentait - le fil disait vrai, il n'avait simplement rien recu.
  //
  // On mesure donc les DEUX moities separement, parce qu'elles tombent pour
  // des raisons differentes et qu'un seul verdict global ne dirait pas
  // laquelle : la CONSIGNE (ce qu'on a demande) et la REPONSE (l'agent au
  // travail). Un fil qui porte l'une sans l'autre reste a moitie aveugle.
  // ---------------------------------------------------------------------
  await s.page
    .waitForFunction(
      () =>
        !!document.querySelector('[data-surface="panneau-agent"] [data-role="user"]') &&
        !!document.querySelector('[data-surface="panneau-agent"] [data-role="agent"]'),
      null,
      { timeout: 20_000 },
    )
    .catch(() => {});

  const filPanneau = await s.page.evaluate(() => {
    const p = document.querySelector('[data-surface="panneau-agent"]');
    if (!p) return null;
    return {
      roles: [...p.querySelectorAll("[data-role]")].map((e) => e.getAttribute("data-role")),
      user: [...p.querySelectorAll('[data-role="user"]')].map((e) => e.innerText),
      agent: [...p.querySelectorAll('[data-role="agent"]')].map((e) => e.innerText),
    };
  });
  console.log("    [releve C6] fil du panneau :", JSON.stringify(filPanneau));

  // OPTION B (arbitrage Matteo du 10/09) : ce qui se LIT en tete de fil est le
  // resume court, pas le pave. La propriete mesuree ici a change avec lui - on
  // ne la laisse pas verte sur le verbatim d'avant.
  const RESUME = `Importer le projet ${SOURCE}`;
  const consigneVisible = (filPanneau?.user ?? []).some((t) => t.includes(RESUME));
  check(
    consigneVisible,
    consigneVisible
      ? `l'ordre d'import se lit en tete de fil, en une ligne ("${RESUME}")`
      : `l'ordre d'import n'apparait NULLE PART dans le fil : le panneau s'ouvre sur ${(filPanneau?.user ?? []).length} bulle(s) "Vous", on ne sait pas ce qui a ete demande`,
  );

  // ET LE PAVE N'EST PAS LA. C'est l'autre moitie de l'arbitrage, et sans elle
  // "le resume s'affiche" serait satisfait par une bulle qui montrerait LES
  // DEUX - c'est-a-dire par le pave qu'on vient de retirer, precede d'une
  // ligne. `innerText` ne rend pas le contenu d'un <details> ferme : ce que
  // cette assertion lit est bien ce qui est A L'ECRAN.
  const paveEnTete = (filPanneau?.user ?? []).some((t) =>
    t.includes("il est gate et suspendrait ton tour"),
  );
  check(
    !paveEnTete,
    paveEnTete
      ? "le pave technique est deploye en tete de fil : l'option A est de retour, la conversation est noyee"
      : "le pave technique n'est PAS deploye en tete de fil - il attend qu'on le demande",
  );

  // La consigne ne doit pas etre livree DEUX fois. L'ecran pose une bulle
  // optimiste sur la saisie locale ; si le moteur en emettait une pour le meme
  // texte sur ce chemin-la, le fil doublerait. Ici le compte se juge sur le
  // resume, pas sur le total (l'agent ordinaire de la fin du vecteur ecrit lui
  // aussi dans son propre fil).
  const consignesEnDouble = (filPanneau?.user ?? []).filter((t) =>
    t.includes(RESUME),
  ).length;
  check(
    consignesEnDouble <= 1,
    `la consigne est posee UNE fois, pas en double (${consignesEnDouble} occurrence(s))`,
  );

  const travailVisible = (filPanneau?.agent ?? []).some((t) => /Je lis le dossier/i.test(t));
  check(
    travailVisible,
    travailVisible
      ? "l'activite de l'agent arrive dans le panneau ouvert a l'import"
      : `le panneau ouvert a l'import ne montre AUCUN tour d'agent (${(filPanneau?.agent ?? []).length} bulle(s) agent) : on ne le voit pas travailler`,
  );

  // L'ORDRE COMPTE. Une consigne qui arriverait APRES la reponse se lirait
  // comme une reponse a autre chose. La bulle de l'agent ne peut pas preceder
  // la demande qui l'a provoquee.
  const iConsigne = (filPanneau?.roles ?? []).indexOf("user");
  const iAgent = (filPanneau?.roles ?? []).indexOf("agent");
  check(
    iConsigne >= 0 && iAgent > iConsigne,
    `la consigne precede la reponse dans le fil (consigne en ${iConsigne}, agent en ${iAgent})`,
  );

  // LA PROVENANCE EST VUE, PAS SEULEMENT PRESENTE.
  //
  // Le releve ci-dessus lit `innerText` : il prouve que "via l'intendance" est
  // dans le DOM, pas qu'un humain le voit. La premiere capture de ce lot l'a
  // montre - la consigne fait vingt lignes, le fil s'ouvre colle en bas, et son
  // propre en-tete etait sorti du cadre. Un temoin doit mesurer ce que Matteo
  // voit, pas ce que la couche la plus proche rapporte.
  //
  // On teste donc par HIT-TEST : on amene la bulle dans le champ, puis on
  // demande au document quel element occupe le centre du libelle. Un libelle
  // hors cadre, masque, ou recouvert par un autre calque echoue - ce qu'aucune
  // lecture de innerText ne verrait.
  await s.page.evaluate(() => {
    document
      .querySelector('[data-surface="panneau-agent"] [data-role="user"]')
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  });
  await settle(s.page, { extraMs: 400 });
  const provenance = await s.page.evaluate(() => {
    const el = document.querySelector('[data-surface="panneau-agent"] [data-provenance="moteur"]');
    if (!el) return { present: false };
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { present: true, visible: false, texte: el.innerText };
    const dedans =
      r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
    const au = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      present: true,
      visible: dedans && !!au && (au === el || el.contains(au)),
      texte: el.innerText,
    };
  });
  check(
    provenance.present && provenance.visible && /intendance/i.test(provenance.texte ?? ""),
    provenance.visible
      ? `la provenance de la consigne est VUE a l'ecran ("${provenance.texte}") - la bulle ne s'attribue pas a Matteo`
      : `la provenance de la consigne n'est pas visible (${JSON.stringify(provenance)}) : un prompt compose par le moteur se lirait comme une phrase tapee par Matteo`,
  );
  await s.page.screenshot({ path: capture("intendance-consigne-provenance.png") });

  // ---------------------------------------------------------------------
  // L'INTEGRALE RESTE CONSULTABLE (option B, 10/09)
  //
  // C'est le prix du resume, et la seule chose qui distingue un resume honnete
  // d'un ecran qui parle a la place du moteur : ce qui est REELLEMENT parti a
  // l'agent doit rester atteignable depuis la conversation. On ne se contente
  // pas de verifier que le depli EXISTE - un depli qui s'ouvrirait sur autre
  // chose, ou sur un resume de plus, satisferait "il existe". On l'OUVRE et on
  // compare au texte que le moteur a compose.
  // ---------------------------------------------------------------------
  const depliOuvert = await s.page.evaluate(() => {
    const d = document.querySelector('[data-surface="panneau-agent"] [data-consigne-depli]');
    if (!d) return null;
    d.open = true;
    return (
      d.querySelector("[data-consigne-integrale]")?.innerText ?? ""
    );
  });
  const attendue = consigneImport(SOURCE);
  // Deux fragments ECARTES du texte : le debut, et une phrase de la fin. Un
  // depli tronque (une seule ligne rendue, un resume de plus) passerait le
  // premier controle et pas le second.
  const integraleLisible =
    typeof depliOuvert === "string" &&
    depliOuvert.includes("Importe le projet situe dans") &&
    depliOuvert.includes(attendue.split("\n").filter(Boolean).at(-1).slice(0, 40));
  check(
    integraleLisible,
    integraleLisible
      ? "le depli rend la consigne INTEGRALE : ce qui est parti a l'agent reste verifiable depuis le fil"
      : `la consigne integrale n'est pas consultable (${depliOuvert === null ? "aucun depli" : `${depliOuvert.length} caractere(s) rendus`}) : le fil ne montre qu'un resume compose ailleurs`,
  );
  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: capture("intendance-consigne-depliee.png") });

  // ---------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, portee par le DECOR
  //
  // Elle verifie que la doublure a bien produit un cas MIXTE : des ecritures
  // qui passent ET une qui echoue. Sans melange, "partielle" ne peut pas
  // apparaitre et toutes les assertions suivantes verdiraient sur un cas qui
  // ne pose pas la question.
  //
  // Elle lit le journal du MOTEUR, ce qui est un compromis assume : c'est la
  // seule trace de ce que la doublure a emis. Elle est donc formulee sur le
  // MELANGE (au moins un de chaque), pas sur l'etat derive - l'etat, lui, est
  // la propriete du produit, jugee juste apres.
  // ---------------------------------------------------------------------
  let op = null;
  for (let i = 0; i < 40 && !(op && op.close_a); i++) {
    op = await rpc("intendance.operations", undefined).then((l) => l?.[0] ?? null);
    if (op?.close_a) break;
    await s.page.waitForTimeout(500);
  }
  check(op !== null, "une operation d'intendance a bien ete ouverte");
  const reussies = op?.ecritures.filter((e) => e.ok).length ?? 0;
  const echouees = op?.ecritures.filter((e) => !e.ok).length ?? 0;
  check(
    reussies >= 1 && echouees >= 1,
    `decor valide : la doublure a produit un cas MIXTE (${reussies} ecriture(s) passee(s), ${echouees} refusee(s)) - sans melange, "partielle" ne peut pas se poser`,
  );
  if (!(reussies >= 1 && echouees >= 1)) throw new Error("decor insuffisant : NON MESURE");

  // ---------------------------------------------------------------------
  // L'INTENDANT CAPTURE LES LIENS UTILES (chantier C3, 10/09)
  //
  // Le parametre `links` de `projet_creer` doit ARRIVER SUR LE DISQUE, dans la
  // forme normalisee, et ressortir par le digest. Sans cette assertion, le
  // parametre pourrait etre declare, accepte, et jete en silence par le handler -
  // un chemin vert de bout en bout qui ne transporte rien.
  // ---------------------------------------------------------------------
  const digestAtelier = await rpc("project.digest", { slug: "atelier", refresh: true }).catch(
    () => null,
  );
  const lienIntendant = (digestAtelier?.links ?? []).find(
    (l) => l.url === "https://atelier.exemple.fr",
  );
  check(
    !!lienIntendant && lienIntendant.label === "Site en production",
    `le lien donne par l'intendant est ecrit et relu (${JSON.stringify(digestAtelier?.links ?? null)})`,
  );

  // ---------------------------------------------------------------------
  // L'ETAT EST "PARTIELLE", ET IL EST DERIVE
  // ---------------------------------------------------------------------
  check(
    op.etat === "partielle",
    op.etat === "partielle"
      ? "l'operation est PARTIELLE : ni un succes, ni un echec"
      : `l'operation se rend comme "${op.etat}" alors que ${reussies} ecritures ont abouti et ${echouees} ont echoue`,
  );
  // LE MOTIF VIENT DU MOTEUR, ET C'EST STRUCTUREL : la doublure emet
  // `{verbe, params, cible}` et RIEN d'autre (sidecar/test/intendance-child.mjs)
  // - le champ `detail` n'existe que parce que le superviseur l'a compose en
  // refusant. Un echec "annonce par la doublure" ne pourrait donc pas porter de
  // detail du tout. On exige en plus que le motif NOMME la cause reelle, sinon
  // un "echec" generique satisferait la meme assertion.
  //
  // RE-POINTEE LE 10/09 (C6). Elle cherchait /inexistant|ENOENT|introuvable/,
  // c'est-a-dire l'ancien scenario : une attache d'asset vers un fichier absent.
  // Le chantier reflet-du-dossier (27/08) a RETIRE l'attache d'asset, et la
  // doublure provoque depuis un autre refus tout aussi reel - une decision sans
  // titre (supervisor.mjs:5043). L'assertion nommait donc un scenario qui
  // n'existe plus : elle rougissait sur main depuis le 27/08 en laissant croire
  // a une regression du moteur. La propriete protegee, elle, n'a pas bouge.
  const echecReel = op.ecritures.find((e) => !e.ok);
  check(
    !!echecReel?.detail && /titre/i.test(echecReel.detail),
    `l'echec porte un motif REEL venu du moteur (${echecReel?.detail ?? "aucun"}) - pas un echec annonce par la doublure`,
  );

  // ---------------------------------------------------------------------
  // ET SURTOUT : L'ECRAN LE DIT
  //
  // C'est la demande de l'ordre. Un moteur qui sait qu'un import est partiel
  // et un ecran qui affiche "termine" seraient le pire des deux mondes.
  // ---------------------------------------------------------------------
  await s.page.keyboard.press("Escape");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="intendance-operation"]') !== null,
    null,
    { timeout: 15_000 },
  );
  const ecran = await s.page.evaluate(
    () => document.querySelector('[data-surface="intendance-operation"]')?.innerText ?? "",
  );
  check(/partielle/i.test(ecran), `l'ecran nomme l'etat PARTIELLE (lu : ${ecran.slice(0, 80).replace(/\n/g, " ")})`);
  check(
    /migration des vues/i.test(ecran),
    "l'ecran nomme ce qui a REELLEMENT ete ecrit - un compte seul ne permettrait pas de reprendre",
  );
  // CE QUI A ECHOUE EST NOMME A L'ECRAN. On ne compare plus a un literal :
  // la cible attendue est LUE DANS LE JOURNAL du moteur, donc l'assertion suit
  // le scenario au lieu de le figer. Elle cherchait /schema\.png/ - le nom du
  // fichier de l'ancienne attache d'asset, retiree le 27/08 - et rougissait
  // depuis, sur un decor qui ne produit plus ce nom. Une assertion qui nomme un
  // decor perime ne protege plus rien et fait passer un vecteur sain pour rouge.
  const cibleEchouee = echecReel?.cible ?? "";
  check(
    !!cibleEchouee && ecran.includes(cibleEchouee),
    `l'ecran nomme ce qui n'a PAS pu etre ecrit (${cibleEchouee || "aucune cible"}) - sinon il faut aller lire le disque`,
  );
  check(
    /fichiers ont été touchés|touchés/i.test(ecran),
    "l'ecran dit que de vrais fichiers ont ete touches, au lieu de laisser croire a un echec propre",
  );
  await s.page.screenshot({ path: capture("intendance-import-partiel.png") });

  // ---------------------------------------------------------------------
  // LE PERIMETRE DES OUTILS EST TENU
  //
  // Un agent ORDINAIRE ne doit pas pouvoir ecrire dans les projets. Le droit
  // est monte depuis le slug, cote superviseur ; on verifie que le refus est
  // reel et pas seulement documente.
  // ---------------------------------------------------------------------
  const refus = await rpc("agent.create", {
    slug: "ordinaire",
    name: "Ordinaire",
    allowed_tools: ["Read"],
    claude_md: "# Ordinaire\n",
  })
    .then(() => rpc("agent.start", { agent: "ordinaire" }))
    .then(() => rpc("chat.send", { agent: "ordinaire", text: "essaie" }))
    .then(() => s.page.waitForTimeout(2000))
    .then(() => rpc("intendance.operations", undefined))
    .then((l) => l ?? []);
  const ecrituresOrdinaire = refus
    .flatMap((o) => o.ecritures)
    .filter((e) => e.ok && /ordinaire/i.test(e.cible ?? ""));
  check(
    ecrituresOrdinaire.length === 0,
    `aucune ecriture de projet n'est imputee a un agent ordinaire (${ecrituresOrdinaire.length})`,
  );

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
