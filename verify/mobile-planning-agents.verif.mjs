// Vecteur PLANNING GROUPE PAR AGENT (lot B) - et les demandes a leur place.
//
// CE QU'IL JUGE :
//   A  le planning est GROUPE PAR AGENT et plus une liste plate. Une liste
//      plate ne repond a aucune des trois questions de Matteo du 01/08 09h50
//      (« sur quoi chaque agent travaille, ou il en est, les taches par agent
//      qui vont venir »).
//   B  les demandes en attente sont sur la LIGNE D'AGENT, et JAMAIS sur une
//      carte d'ordre. Mesure du 01/08 : une entree du hub ne porte aucun
//      `order_id`, le rattachement demande -> ordre n'existe pas dans la
//      donnee. L'assertion la plus importante de ce vecteur est donc une
//      assertion NEGATIVE : aucune carte d'ordre ne porte de bouton de
//      decision.
//   C  un agent SANS ordre apparait s'il a une demande. C'est le cas courant
//      du telephone - on allume un agent a distance, il n'a pas d'ordre.
//   D  LE TEMOIN A TROIS ETATS : une demande presente, zero demande MESUREE,
//      et la source NON BRANCHEE. Les deux derniers rendent le meme vide si
//      on ne les distingue pas, et le vide est le cas NOMINAL du decor reel
//      (les 6 entrees du hub de production sont toutes `approved` au 01/08).
//      Un vert sur le vide serait donc la conclusion par defaut.
//   E  un refus de lecture des demandes se rend comme un REFUS, pas comme une
//      absence de demandes. Defaut du 31/07 au matin.
//
// FALSIFICATION. Le temoin D porte sur une propriete a cheval sur les deux
// bords : le serveur MESURE (`approbations_mesurees`), l'ecran DISTINGUE. Le
// levier `attente-mesure-toujours-vraie` casse la moitie serveur - le drapeau
// annonce une mesure qui n'a pas eu lieu - et les etats 2 et 3 redeviennent
// indistinguables, c'est-a-dire l'etat d'avant le 31/07. Le levier ne mime pas
// le defaut, il le remet en place.
//
// Le levier se lit au chargement du module, donc la falsification passe par un
// SECOND PROCESSUS, et le parent exige d'abord que les deux observations
// DIFFERENT : une assertion qui juge l'etat sabote dans l'absolu continue de
// passer le jour ou l'honnete vaut deja le mensonge.
//
// Usage : node verify/mobile-planning-agents.verif.mjs
//         node verify/mobile-planning-agents.verif.mjs --observer   (interne)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const __filename = fileURLToPath(import.meta.url);
const ICI = path.dirname(__filename);
const RACINE = path.join(ICI, "..");

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer, listerAppareils, accorderAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { STATUS } = await import(path.join(RACINE, "src/lib/status-agent.mjs"));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-planning-agents-"));
ensureProject(WS, "atelier", { name: "Atelier" });

const AGENTS = [
  { slug: "forge", name: "Forge", status: STATUS.WORKING, color: "#131316", model: "opus" },
  { slug: "vigie", name: "Vigie", status: STATUS.IDLE, color: "#131316", model: null },
  // L'AGENT SANS ORDRE. Il n'a rien au bus et il demande quelque chose : sans
  // lui, le cas que ce lot ouvre ne serait jamais exerce.
  { slug: "eclaireur", name: "Éclaireur", status: STATUS.IDLE, color: "#131316", model: null },
];

const ORDRES = [
  {
    order_id: "OR-201",
    title: "Reprendre le pipeline",
    agent: "forge",
    project: "atelier",
    status: "blocked",
    priority: "high",
    dispatched_at: new Date(Date.now() - 3600_000).toISOString(),
    raison_blocage: "deux montants contradictoires, arbitrage attendu",
  },
  {
    order_id: "OR-202",
    title: "Refonte du selecteur",
    agent: "forge",
    project: "atelier",
    status: "done",
    priority: "normal",
    dispatched_at: new Date(Date.now() - 10800_000).toISOString(),
    raison_blocage: null,
  },
  {
    order_id: "OR-203",
    title: "Collecte des sources",
    agent: "vigie",
    project: "atelier",
    status: "acked",
    priority: "normal",
    dispatched_at: new Date(Date.now() - 7200_000).toISOString(),
    raison_blocage: null,
  },
];

// Le serveur mobile projette lui-meme : on lui donne la forme du MOTEUR.
const versMoteur = (o) => ({
  order_id: o.order_id,
  title: o.title,
  to: o.agent,
  project: o.project,
  status: o.status,
  priority: o.priority,
  deadline: null,
  dispatched_at: o.dispatched_at,
  acked_at: null,
  blocked: o.raison_blocage ? { reason: o.raison_blocage, at: o.dispatched_at } : null,
  done_at: null,
  summary: null,
  clos: null,
  cycle: null,
  amont_inconnu: [],
  aval_bloque: 0,
  from: "poste",
  depends_on: [],
  aval_ids: [],
  artifacts: [],
});

const DEMANDES = [
  {
    approval_id: "AP-1",
    agent: "eclaireur",
    tool: "Bash",
    title: "Bash rm -rf ./cache",
    target: "rm -rf ./cache",
    risk: "high",
    created_at: new Date(Date.now() - 300_000).toISOString(),
    status: "pending",
  },
  {
    approval_id: "AP-2",
    agent: "vigie",
    tool: "Write",
    title: "Write notes/veille.md",
    target: "notes/veille.md",
    risk: "low",
    created_at: new Date(Date.now() - 120_000).toISOString(),
    status: "pending",
  },
];

const appels = [];

/**
 * `approbations` : la liste, `[]`, ou `null` pour « source non branchee ».
 * `digestCasse` : /api/attente leve, pour exercer le chemin de refus.
 *
 * On casse le DIGEST et pas la liste des projets : /api/attente agrege les
 * blocages de chaque projet par le digest, alors que /api/projets ne s'en sert
 * pas. Casser les projets emporterait l'accueil et on n'atteindrait jamais le
 * planning - le vecteur mesurerait alors un ecran qu'il n'a pas ouvert.
 */
function monter({ approbations = DEMANDES, digestCasse = false } = {}) {
  return creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => {
      if (digestCasse) throw new Error("agregation indisponible");
      return buildDigest(WS, slug, { withGit: false });
    },
    etatAgents: () => AGENTS,
    listerOrdres: () => ORDRES.map(versMoteur),
    listerApprobations: approbations ? () => approbations : null,
    deciderApprobation: ({ approval_id, decision }) => {
      appels.push([approval_id, decision]);
      return { approval_id, decision, ok: true };
    },
    sentinelleUrl: null,
  });
}

/**
 * Appaire un telephone neuf et rend son jeton. Un jeton PAR etat : la page lit
 * `roster_jeton` une seule fois au chargement, il doit donc etre en place
 * avant que le navigateur ne demarre.
 */
function appairerTelephone(nom) {
  const { code } = ouvrirAppairage(WS);
  const app = appairer(WS, { code, appareil: { nom } });
  if (!app.ok) throw new Error(`appairage refuse : ${app.raison}`);
  accorderAgir(WS, listerAppareils(WS).at(-1).id, { permanent: true });
  return app.jeton;
}

/** Ouvre le planning et rend ce que l'ecran montre. */
async function lirePlanning(s, BASE) {
  await s.page.goto(BASE, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(() => document.getElementById("ouvrir-planning") !== null, {
    timeout: 15_000,
  });
  await s.page.click("#ouvrir-planning");
  await s.page.waitForFunction(
    () => document.querySelector("[data-groupe-agent]") !== null || /impossible/i.test(document.body.innerText),
    { timeout: 15_000 }
  );
  return s.page.evaluate(() => ({
    groupes: [...document.querySelectorAll("[data-groupe-agent]")].map((g) => ({
      agent: g.dataset.groupeAgent,
      ordres: [...g.querySelectorAll(".ligne-ordre")].map((l) => l.dataset.ordre),
      statuts: [...g.querySelectorAll(".ligne-ordre")].map((l) => l.dataset.statut),
      demandes: [...g.querySelectorAll("[data-demande]")].map((d) => d.dataset.demande),
      texte: g.innerText,
    })),
    // L'ASSERTION NEGATIVE : une carte d'ordre qui porterait un bouton de
    // decision aurait rattache une demande a un ordre - rattachement qui
    // n'existe pas dans la donnee.
    boutonsDansUneCarte: document.querySelectorAll(".ligne-ordre [data-approbation]").length,
    boutonsTotal: document.querySelectorAll("[data-approbation]").length,
    etatAttente: document.querySelector(".resume-planning")?.dataset.attente ?? null,
    resume: document.querySelector(".resume-planning")?.textContent?.trim() ?? "",
    repartition: document.querySelector(".resume-planning")?.dataset.repartition ?? null,
    ordresDom: [...document.querySelectorAll(".ligne-ordre")].map((l) => l.dataset.statut),
    texte: document.body.innerText,
  }));
}

// ---------------------------------------------------------------------------
// Observateur : les trois etats du temoin, rendus par le vrai ecran.
// ---------------------------------------------------------------------------

async function observer() {
  const vue = {};
  for (const [nom, opts] of [
    ["presente", { approbations: DEMANDES }],
    ["vide", { approbations: [] }],
    ["nonBranchee", { approbations: null }],
  ]) {
    const port = await freePort(4671);
    const srv = monter(opts);
    await new Promise((r) => srv.listen(port, "127.0.0.1", r));
    const jeton = appairerTelephone(`telephone ${nom}`);
    const s = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
    try {
      vue[nom] = await lirePlanning(s, `http://127.0.0.1:${port}`);
    } finally {
      await s.close?.();
      await new Promise((r) => srv.close(r));
    }
  }
  return vue;
}

if (process.argv.includes("--observer")) {
  const vue = await observer();
  process.stdout.write("\n@@VUE@@" + JSON.stringify(vue) + "@@FIN@@\n");
  fs.rmSync(WS, { recursive: true, force: true });
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Parent
// ---------------------------------------------------------------------------

const { check, done } = makeCheck();

function lancer(sabotage) {
  const env = { ...process.env };
  if (sabotage) env.ROSTER_SABOTAGE = sabotage;
  else delete env.ROSTER_SABOTAGE;
  const r = spawnSync("node", [__filename, "--observer"], {
    encoding: "utf8",
    env,
    timeout: 180_000,
  });
  const m = /@@VUE@@([\s\S]*?)@@FIN@@/.exec(r.stdout ?? "");
  if (!m) {
    console.error(r.stdout, r.stderr);
    throw new Error(`observateur muet (sabotage=${sabotage ?? "aucun"})`);
  }
  return JSON.parse(m[1]);
}

const h = lancer(null);
const p = h.presente;

// ============================ A - LE GROUPEMENT ============================
const parAgent = Object.fromEntries(p.groupes.map((g) => [g.agent, g]));
check(p.groupes.length === 3, `A1: un groupe par agent concerne (${p.groupes.map((g) => g.agent).join(", ")})`);
check(
  parAgent.forge?.ordres.join(",") === "OR-201,OR-202",
  `A2: les ordres d'un agent sont sous SON groupe (forge: ${parAgent.forge?.ordres.join(", ")})`
);
check(
  parAgent.vigie?.ordres.join(",") === "OR-203",
  `A3: et pas sous celui d'un autre (vigie: ${parAgent.vigie?.ordres.join(", ")})`
);
check(
  parAgent.forge?.statuts[0] === "blocked",
  `A4: dans un groupe, ce qui est BLOQUE vient en tete (${parAgent.forge?.statuts.join(", ")})`
);
check(
  p.ordresDom[0] === "blocked" || p.groupes[0].demandes.length > 0,
  `A5: le premier groupe rendu est celui qui reclame quelque chose (1er: ${p.groupes[0]?.agent}, ${p.groupes[0]?.demandes.length} demande(s))`
);

// ================= B - LES DEMANDES SUR LA LIGNE D'AGENT ===================
check(
  parAgent.vigie?.demandes.includes("AP-2"),
  `B1: la demande d'un agent est dans SON groupe (vigie: ${parAgent.vigie?.demandes.join(", ")})`
);
check(
  p.boutonsTotal === 4,
  `B2: chaque demande porte ses deux boutons de decision (${p.boutonsTotal} pour 2 demandes)`
);
// L'ASSERTION QUI PORTE LE LOT. Le rattachement demande -> ordre n'existe pas
// dans la donnee : aucune carte d'ordre ne doit porter de geste de decision.
check(
  p.boutonsDansUneCarte === 0,
  `B3: AUCUNE carte d'ordre ne porte de bouton de decision (${p.boutonsDansUneCarte} trouve(s)) - le lien demande -> ordre n'existe pas dans la donnee`
);

// ================= C - L'AGENT SANS ORDRE ==================================
check(!!parAgent.eclaireur, "C1: un agent SANS ordre apparait s'il a une demande");
check(
  parAgent.eclaireur?.ordres.length === 0 && parAgent.eclaireur?.demandes.includes("AP-1"),
  `C2: son groupe porte sa demande et aucun ordre (${parAgent.eclaireur?.ordres.length} ordre(s))`
);
check(
  /Aucun ordre au bus pour cet agent/.test(parAgent.eclaireur?.texte ?? ""),
  "C3: et il DIT pourquoi il est la, au lieu de presenter un groupe vide sans explication"
);

// ================= D - LE TEMOIN A TROIS ETATS =============================
check(p.etatAttente === "presente", `D1: etat 1 - une demande presente (${p.etatAttente})`);
check(h.vide.etatAttente === "mesuree-vide", `D2: etat 2 - zero demande MESUREE (${h.vide.etatAttente})`);
check(
  h.nonBranchee.etatAttente === "non-mesuree",
  `D3: etat 3 - source NON BRANCHEE (${h.nonBranchee.etatAttente})`
);
// LA CONDITION QUI COMPTE : les deux etats vides ne se ressemblent pas. Sans
// elle, « rien en attente » et « je n'ai pas su chercher » rendent le meme
// ecran, et le vide est le cas nominal du decor reel.
check(
  h.vide.texte !== h.nonBranchee.texte,
  "D4: les DEUX etats vides rendent des ecrans DIFFERENTS"
);
check(
  /elle est vide/.test(h.vide.texte) && /on ne sait pas/.test(h.nonBranchee.texte),
  "D5: et chacun dit lequel il est - une file qui a repondu, ou une mesure qui n'a pas eu lieu"
);
check(
  h.vide.boutonsTotal === 0 && h.nonBranchee.boutonsTotal === 0,
  "D6: TEMOIN NEGATIF - aucun bouton de decision quand il n'y a rien a decider"
);
// Le groupement survit a l'absence de demandes : sinon D2/D3 passeraient sur
// un ecran casse plutot que sur un ecran vide.
check(
  h.vide.groupes.length === 2 && h.nonBranchee.groupes.length === 2,
  `D7: sans demande, les agents qui ont des ordres restent groupes (${h.vide.groupes.length})`
);

// ================= E - UN REFUS N'EST PAS UNE ABSENCE ======================
// Monte a part : le refus doit emporter l'ecran vers « lecture impossible »,
// et surtout PAS rendre un planning sans sa section de demandes.
{
  const port = await freePort(4691);
  const srv = monter({ digestCasse: true });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const jeton = appairerTelephone("telephone refus");
  const s = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
  try {
    const vue = await lirePlanning(s, `http://127.0.0.1:${port}`);
    check(
      vue.groupes.length === 0 && /impossible/i.test(vue.texte),
      `E1: un refus de lecture des demandes rend un REFUS, pas un planning ampute (groupes: ${vue.groupes.length})`
    );
  } finally {
    await s.close?.();
    await new Promise((r) => srv.close(r));
  }
}

// ================= H - LE RESUME BOUGE AVEC L'ETAT ========================
//
// Demande de Matteo apres usage reel (01/08) : le resume annoncait « N ordres »
// et ne changeait pas apres une cloture. Exact, et inerte - l'ecran ne rendait
// aucun retour sur le seul geste qu'il puisse faire ici.
//
// Le decor porte trois etats distincts (bloque, en cours, livre), donc la
// repartition doit en montrer trois. Un resume qui n'annoncerait que le total
// passerait H1 mais pas H2.
check(
  /3 ordres/.test(p.resume),
  `H1: le resume porte toujours le total (${p.resume})`
);
check(
  p.repartition === "acked:1,blocked:1,done:1",
  `H2: et la REPARTITION par etat, qui est ce qui bouge (${p.repartition})`
);
check(
  /1 bloqué/.test(p.resume) && /1 en cours/.test(p.resume) && /1 livré/.test(p.resume),
  `H3: les trois etats du decor sont NOMMES, pas seulement comptes (${p.resume})`
);
// TEMOIN : un etat absent ne s'affiche pas. Un « 0 clos » permanent serait du
// bruit, et surtout il rendrait le compteur insensible - il afficherait la
// meme chose quel que soit l'etat reel.
check(
  !/clos/.test(p.resume),
  `H4: TEMOIN - un etat ABSENT du decor n'apparait pas dans le resume (${p.resume})`
);

// ================= J - LE RESUME A CINQ ETATS, SUR 390 PX =================
//
// LA BORNE QUI MANQUAIT A MA FORME, et c'est moi qui l'ai signalee : le resume
// porte autant de segments qu'il y a d'etats presents. A trois etats il tient
// sur une ligne - mesure. A CINQ, personne ne l'avait regarde, et « je ne l'ai
// pas mesure » n'est pas « ca marche ».
//
// Arbitrage de Jarvis pose d'avance en cas de degradation : on garde le TOTAL
// et on tronque les etats, jamais l'inverse. « 7 ordres » seul reste vrai ; une
// liste d'etats amputee est fausse.
{
  const CINQ = [
    { ...ORDRES[0], order_id: "OR-501", agent: "forge", status: "blocked" },
    { ...ORDRES[0], order_id: "OR-502", agent: "forge", status: "dispatched", raison_blocage: null },
    { ...ORDRES[0], order_id: "OR-503", agent: "vigie", status: "acked", raison_blocage: null },
    { ...ORDRES[0], order_id: "OR-504", agent: "vigie", status: "done", raison_blocage: null },
    { ...ORDRES[0], order_id: "OR-505", agent: "eclaireur", status: "done", raison_blocage: null },
  ];
  const port = await freePort(4751);
  const srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    etatAgents: () => AGENTS,
    // Le cinquieme etat est CLOS, qui n'est pas un statut de bus mais une
    // couche humaine : on le pose comme le moteur le pose.
    listerOrdres: () =>
      CINQ.map((o, i) => ({
        ...versMoteur(o),
        clos: i === 4 ? { at: new Date().toISOString(), note: null } : null,
      })),
    listerApprobations: () => [],
    sentinelleUrl: null,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const jeton = appairerTelephone("telephone cinq etats");
  const s5 = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
  try {
    await lirePlanning(s5, `http://127.0.0.1:${port}`);
    const m = await s5.page.evaluate(() => {
      const e = document.querySelector(".resume-planning");
      const c = getComputedStyle(e);
      return {
        texte: e.textContent.trim(),
        repartition: e.dataset.repartition,
        deborde: e.scrollWidth > e.clientWidth + 1,
        hauteur: Math.round(e.getBoundingClientRect().height),
        ligne: Math.round(parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.2),
        largeurPage: document.documentElement.scrollWidth,
        fenetre: window.innerWidth,
      };
    });
    check(
      m.repartition === "acked:1,blocked:1,clos:1,dispatched:1,done:1",
      `J1: les CINQ etats coexistent bien dans le decor (${m.repartition})`
    );
    check(!m.deborde, `J2: le resume ne DEBORDE pas de son cadre (${m.texte})`);
    check(
      m.largeurPage <= m.fenetre,
      `J3: et la PAGE ne defile pas horizontalement (${m.largeurPage}px pour ${m.fenetre}px)`
    );
    console.log(
      `     mesure : « ${m.texte} » sur ${m.hauteur}px (${Math.round(m.hauteur / m.ligne)} ligne(s) de ${m.ligne}px)`
    );
  } finally {
    await s5.close?.();
    await new Promise((r) => srv.close(r));
  }
}

// ================= G - L'EN-TETE NE PROMET PAS UN GESTE ====================
//
// Arbitrage Jarvis du 01/08 : l'en-tete de groupe reste un TITRE, il ne mene
// nulle part - l'ecran Agents sert deja cette destination, et une seconde
// porte serait un second chemin de navigation vers la meme chose.
//
// La contrepartie, et c'est ce qui se mesure ici : il ne doit pas RESSEMBLER a
// une ligne cliquable, sinon c'est une interface qui ment (defaut du 21/07,
// bouton « Relancer » qui appelait rafraichir).
//
// ON COMPARE DEUX ELEMENTS RENDUS, dans le meme navigateur et le meme run, au
// lieu de relire la feuille de style : ce qui compte est ce que l'oeil recoit,
// pas ce que la regle declare.
{
  const port = await freePort(4711);
  const srv = monter();
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const jeton = appairerTelephone("telephone apparence");
  const s = await launchPage({ device: "mobile", initStorage: { roster_jeton: jeton } });
  try {
    const BASE = `http://127.0.0.1:${port}`;
    await lirePlanning(s, BASE);
    const entete = await s.page.evaluate(() => {
      const e = document.querySelector("[data-groupe-agent] .section__titre");
      if (!e) return null;
      const c = getComputedStyle(e);
      return {
        balise: e.tagName,
        curseur: c.cursor,
        taille: c.fontSize,
        casse: c.textTransform,
        remplissage: c.paddingTop,
        chevron: e.querySelector(".chevron") !== null,
        cliquable: e.closest("button") !== null,
      };
    });
    // La ligne d'agent REELLE, mesuree dans le meme navigateur.
    await s.page.click("#retour");
    await s.page.waitForFunction(() => document.getElementById("ouvrir-agents") !== null, {
      timeout: 15_000,
    });
    await s.page.click("#ouvrir-agents");
    await s.page.waitForFunction(() => document.querySelector(".ligne-agent") !== null, {
      timeout: 15_000,
    });
    const ligne = await s.page.evaluate(() => {
      const e = document.querySelector(".ligne-agent");
      const nom = e?.querySelector(".ligne-agent__nom");
      if (!e || !nom) return null;
      const c = getComputedStyle(e);
      const n = getComputedStyle(nom);
      return { taille: n.fontSize, casse: n.textTransform, remplissage: c.paddingTop };
    });

    check(
      entete?.balise === "DIV" && !entete?.cliquable && !entete?.chevron,
      `G1: l'en-tete de groupe n'offre aucun geste (balise ${entete?.balise}, chevron ${entete?.chevron}, dans un bouton ${entete?.cliquable})`
    );
    check(entete?.curseur !== "pointer", `G2: et son curseur ne l'annonce pas (${entete?.curseur})`);
    // TEMOIN POSITIF : sans lui, deux mesures ratees rendraient « ils different »
    // aussi bien que deux elements reellement distincts.
    check(
      ligne?.taille === "15px" && ligne?.remplissage === "13px",
      `G3: TEMOIN - la vraie ligne d'agent a bien ete mesuree (${ligne?.taille}, remplissage ${ligne?.remplissage})`
    );
    check(
      entete?.taille !== ligne?.taille && entete?.casse !== ligne?.casse,
      `G4: l'en-tete ne se lit PAS comme une ligne d'agent (titre ${entete?.taille}/${entete?.casse} contre ligne ${ligne?.taille}/${ligne?.casse})`
    );
  } finally {
    await s.close?.();
    await new Promise((r) => srv.close(r));
  }
}

// ================= F - FALSIFICATION ========================================
const sab = lancer("attente-mesure-toujours-vraie");
check(
  JSON.stringify(sab.nonBranchee) !== JSON.stringify(h.nonBranchee),
  "F1: l'observation sabotee DIFFERE de l'honnete - sans quoi la suivante ne mesure rien"
);
check(
  sab.nonBranchee.etatAttente === "mesuree-vide",
  `F2: sous le levier, une source NON BRANCHEE se rend comme une file vide (${sab.nonBranchee.etatAttente}) - c'est l'etat d'avant le 31/07`
);
check(
  sab.vide.texte === sab.nonBranchee.texte,
  "F3: et les deux etats vides redeviennent INDISTINGUABLES - le temoin D4 aurait rougi"
);

fs.rmSync(WS, { recursive: true, force: true });
done();
