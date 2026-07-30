// DONNEES OBSERVABLES : quota, bande d'activite, progression d'ordre.
//
// SUITE A SEC : aucune session SDK n'est lancee. Les messages sont rejoues aux
// formes REELLES du SDK 0.3.215, relevees le 2026-07-26 dans
// sidecar/node_modules/@anthropic-ai/claude-agent-sdk :
//   sdk.d.ts:4182       SDKRateLimitEvent { type, rate_limit_info }
//   sdk.d.ts:4195       SDKRateLimitInfo { status, resetsAt?, rateLimitType?, utilization? }
//   sdk-tools.d.ts:813  TodoWriteInput { todos: [{content, status, activeForm}] }
//
// ------------------------------------------------------------------------
// LA GARANTIE QUE CETTE SUITE PROTEGE
//
// Elle n'est PAS "la valeur affichee est juste". Elle est : UNE VALEUR NON
// MESUREE NE PEUT PAS S'AFFICHER COMME MESUREE. C'est la propriete qui vaut
// quelque chose, parce que c'est celle dont la violation ne se voit pas.
//
// ------------------------------------------------------------------------
// FALSIFICATION DIFFERENTIELLE, et pourquoi c'est ecrit comme ca
//
// Lecon du lot precedent (26/07). `pont-visibilite-ui` verifiait son etat
// SABOTE dans l'absolu : "sous le levier, la divergence est peinte en vert".
// Le jour ou l'etat HONNETE est devenu vert lui aussi - pour une raison sans
// rapport - l'assertion a continue de passer. Le levier ne changeait plus
// rien, et la preuve etait verte et VIDE. Elle presupposait en silence que
// l'honnete valait autre chose, et cette premisse n'etait ni verifiee ni
// surveillee.
//
// Ici, chaque falsification capture les DEUX observations dans le meme run -
// l'honnete dans un sous-process sans levier, la sabotee dans un sous-process
// avec levier - et exige :
//   1. qu'elles DIFFERENT (sinon : "le levier n'a rien change, la preuve est
//      vide"), et
//   2. que la sabotee porte le mensonge attendu.
// La condition 1 est la protection contre la preuve vide. Elle rougit meme si
// la condition 2 se trouve satisfaite par hasard.
//
// Usage : node test-donnees-observables.mjs
//         node test-donnees-observables.mjs --observer   (interne)

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { emptyState, applyMessage, publicView } from "./src/observability/state.mjs";
import { sensOutil, sensCommande, SENS } from "./src/observability/sens-outil.mjs";
import { entreesDepuis, journaliser, lireActivite } from "./src/observability/activite.mjs";
import * as quota from "./src/observability/quota.mjs";
import { plusContraignantes } from "../src/lib/fenetres-quota.mjs";

const __filename = fileURLToPath(import.meta.url);

// ---------------------------------------------------------------------------
// Formes REELLES du SDK
// ---------------------------------------------------------------------------

const todo = (content, status, activeForm) => ({ content, status, activeForm });

const TODOWRITE = (todos, caller) => ({
  type: "assistant",
  message: {
    content: [
      {
        type: "tool_use",
        id: "tu_todo",
        name: "TodoWrite",
        input: { todos },
        ...(caller ? { caller } : {}),
      },
    ],
  },
});

const OUTIL = (name, input = {}, caller = null) => ({
  type: "assistant",
  message: {
    content: [{ type: "tool_use", id: `tu_${name}`, name, input, ...(caller ? { caller } : {}) }],
  },
});

const PLAN_7 = [
  todo("Lire le contrat", "completed", "Lecture du contrat"),
  todo("Sonder le SDK", "completed", "Sondage du SDK"),
  todo("Ecrire le magasin", "completed", "Ecriture du magasin"),
  todo("Cabler le superviseur", "completed", "Cablage du superviseur"),
  todo("Cabler le connecteur", "completed", "Cablage du connecteur"),
  todo("Rendre a l'ecran", "in_progress", "Rendu a l'ecran"),
  todo("Verifier", "pending", "Verification"),
];
const PLAN_9 = [
  ...PLAN_7,
  todo("Ecrire la falsification", "pending", "Ecriture de la falsification"),
  todo("Relire", "pending", "Relecture"),
];

// ---------------------------------------------------------------------------
// OBSERVATEUR : rend, en JSON, ce que le moteur EXPOSE. C'est ce meme
// programme, relance avec ou sans levier. Il ne contient aucune assertion :
// il observe, et c'est le parent qui compare.
// ---------------------------------------------------------------------------

function observer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "obs-donnees-"));

  // -- quota, sans aucun evenement
  quota.reinitialiser();
  const quotaVide = quota.vuePublique().etat;

  // -- quota, apres un evenement REEL puis un amorcage qui le contredit
  quota.reinitialiser();
  quota.appliquerEvenement(
    { status: "allowed", rateLimitType: "five_hour", utilization: 68, resetsAt: 1800000000 },
    { agent: "a", session_id: "s" },
  );
  quota.appliquerAmorce({ rate_limits_available: false, rate_limits: null }, { agent: "a" });
  const quotaApresContradiction = quota.vuePublique().etat;

  // -- quota, LES QUATRE FENETRES DU SDK
  //
  // Le cas ou ca compte, et il est construit pour que les mauvaises reponses
  // soient discernables de la bonne. La fenetre contraignante arrive EN
  // DERNIER, elle n'est donc pas celle qu'un code qui prend "la premiere"
  // sortirait ; et la generique `seven_day`, qui etait l'une des deux
  // retenues d'avance jusqu'ici, est a 1 % - c'est le chiffre exact qui
  // s'affichait le 26/07 pendant que le compte etait a 98 %.
  const ev = (rateLimitType, utilization) =>
    quota.appliquerEvenement(
      { status: "allowed", rateLimitType, utilization, resetsAt: 1800000000 },
      { agent: "a", session_id: "s" },
    );
  quota.reinitialiser();
  ev("five_hour", 43);
  ev("seven_day", 1);
  ev("seven_day_sonnet", 12);
  ev("seven_day_opus", 98);
  const vue4 = quota.vuePublique();
  const quatreFenetres = vue4.fenetres.length;
  const retenue7j = vue4.retenues.find((r) => r.horizon === "sept-jours")?.type ?? null;
  const retenue5h = vue4.retenues.find((r) => r.horizon === "cinq-heures")?.type ?? null;
  const utilisation7j = vue4.retenues.find((r) => r.horizon === "sept-jours")?.utilisation ?? null;

  // -- et le meme jeu avec un AUTRE gagnant.
  //
  // Sans ce second cas, "retenue = seven_day_opus" serait aussi la reponse
  // d'un code qui prendrait simplement le premier type de la liste declaree.
  // Ici Sonnet est le plus contraignant alors qu'Opus le precede dans cette
  // liste : seul un calcul sur l'utilisation peut sortir Sonnet.
  quota.reinitialiser();
  ev("five_hour", 43);
  ev("seven_day", 1);
  ev("seven_day_opus", 40);
  ev("seven_day_sonnet", 99);
  const retenue7jAutre =
    quota.vuePublique().retenues.find((r) => r.horizon === "sept-jours")?.type ?? null;

  // -- plan absent : l'agent travaille sans jamais appeler TodoWrite
  const stSansPlan = emptyState("a");
  applyMessage(stSansPlan, OUTIL("Read", { file_path: "/x" }));
  const planAbsent = publicView(stSansPlan).plan;

  // -- plan qui S'ALLONGE : 7 etapes puis 9. La progression RECULE.
  const stPlan = emptyState("a");
  applyMessage(stPlan, TODOWRITE(PLAN_7));
  const totalAvant = publicView(stPlan).plan?.total ?? null;
  applyMessage(stPlan, TODOWRITE(PLAN_9));
  const totalApres = publicView(stPlan).plan?.total ?? null;

  // -- sens des outils
  const sensInconnu = sensOutil("mcp__serveur__machin", {});
  const sensTache = sensOutil("Task", { subagent_type: "x" });
  const sensSousAgent = sensOutil("Read", {}, { type: "subagent" });
  const sensBashAmbigu = sensCommande("node scripts/truc.mjs");

  // -- journal : ecrit puis relu
  journaliser(tmp, entreesDepuis(OUTIL("Write", { file_path: "/x" }), "2026-07-26T10:00:00.000Z"));
  journaliser(tmp, entreesDepuis(OUTIL("Read", { file_path: "/x" }), "2026-07-26T10:00:01.000Z"));
  const relu = lireActivite(tmp);

  fs.rmSync(tmp, { recursive: true, force: true });
  return {
    quotaVide,
    quotaApresContradiction,
    quatreFenetres,
    retenue7j,
    retenue5h,
    utilisation7j,
    retenue7jAutre,
    planAbsent,
    totalAvant,
    totalApres,
    sensInconnu,
    sensTache,
    sensSousAgent,
    sensBashAmbigu,
    journalMesure: relu.mesure,
    journalEntrees: relu.entrees.length,
  };
}

if (process.argv.includes("--observer")) {
  process.stdout.write(JSON.stringify(observer()));
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Harnais
// ---------------------------------------------------------------------------

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

/** Lance l'observateur dans un process neuf, avec ou sans levier. Le levier
 *  est lu AU CHARGEMENT du module de sabotage : il faut donc un process par
 *  condition, pas un simple reglage de variable. */
function observerAvec(levier) {
  const r = spawnSync("node", [__filename, "--observer"], {
    encoding: "utf8",
    // ROSTER_SABOTAGE est pose EXPLICITEMENT dans les deux cas, vide compris.
    // Sans ce vidage, un levier deja present dans l'environnement (la suite de
    // falsification en pose un) saboterait AUSSI l'observation dite honnete :
    // les deux cotes deviendraient identiques et la comparaison ne mesurerait
    // plus rien. C'est le meme piege que celui du lot precedent, une couche
    // plus bas.
    env: { ...process.env, ROSTER_SABOTAGE: levier ?? "" },
  });
  if (r.status !== 0) throw new Error(`observateur (${levier ?? "honnete"}) : ${r.stderr}`);
  return JSON.parse(r.stdout);
}

/**
 * FALSIFICATION DIFFERENTIELLE.
 *
 * @param levier       le sabotage a activer
 * @param champ        la cle de l'observation qui doit changer
 * @param attenduSabote ce que la sabotee doit valoir (le mensonge attendu)
 * @param propos       la garantie protegee, en une phrase
 */
function falsifier(honnete, levier, champ, attenduSabote, propos) {
  const sabote = observerAvec(levier);
  const a = JSON.stringify(honnete[champ]);
  const b = JSON.stringify(sabote[champ]);

  // CONDITION 1, celle qui protege de la preuve vide. Sans elle, l'assertion
  // suivante peut passer parce que l'honnete valait deja le mensonge.
  if (!check(a !== b, `[${levier}] le levier CHANGE l'observation (${champ} : ${a} -> ${b})`)) {
    console.log(
      `     ATTENTION : le levier n'a rien change, la preuve est VIDE. ` +
        `Tant que cette ligne est rouge, l'assertion suivante ne prouve rien.`,
    );
  }
  // CONDITION 2 : la sabotee porte bien le mensonge annonce.
  check(
    b === JSON.stringify(attenduSabote),
    `[${levier}] sous levier, ${champ} vaut le mensonge attendu (${b}) - garantie : ${propos}`,
  );
}

// ---------------------------------------------------------------------------
// PARTIE A - le comportement honnete
// ---------------------------------------------------------------------------

console.log("\n--- A. Ce que le moteur expose, sans levier ---");
const honnete = observerAvec(null);

check(honnete.quotaVide === "non-mesure", "A1: sans aucun evenement, le quota est NON MESURE (pas 0 %)");
// Cette assertion verifiait auparavant que le moteur n'exposait QUE deux
// fenetres, `five_hour` et `seven_day`, au nom d'un arbitrage du 25/07 : deux
// jauges a l'ecran plutot que quatre. L'arbitrage sur l'affichage tient
// toujours ; le filtrage a la SOURCE qu'il justifiait est retire, et cette
// assertion garde desormais la propriete inverse. Motif du renversement :
// filtrer a la source ne reduisait pas l'ecran a deux jauges, il jetait deux
// mesures. Le 26/07, l'ecran affichait 1 % de consommation hebdomadaire
// pendant que le compte etait a 98 %, parce que `seven_day_opus` n'arrivait
// jamais jusqu'a lui. Le choix de ce qu'on montre se calcule maintenant en
// aval (src/lib/fenetres-quota.mjs).
check(
  honnete.quatreFenetres === 4,
  `A1: les QUATRE fenetres du SDK sont conservees (${honnete.quatreFenetres}), le choix d'affichage se fait en aval`,
);
check(
  honnete.retenue7j === "seven_day_opus" && honnete.utilisation7j === 98,
  `A1b: parmi quatre fenetres, l'horizon semaine retient LA PLUS CONTRAIGNANTE (${honnete.retenue7j} a ${honnete.utilisation7j} %), et non la generique a 1 % qui s'affichait le 26/07`,
);
check(
  honnete.retenue7jAutre === "seven_day_sonnet",
  `A1c: le gagnant CHANGE avec les chiffres (${honnete.retenue7jAutre} l'emporte quand il est le plus contraignant, alors que seven_day_opus le precede dans l'ordre declare) - la selection est calculee, pas listee`,
);
check(
  honnete.retenue5h === "five_hour",
  "A1d: les deux horizons restent distincts - une semaine a 98 % ne fait pas disparaitre le rythme a 5 h",
);

// Un amorcage ne peut pas contredire une mesure d'evenement : le contrat
// stable prime sur l'API declaree instable.
check(
  honnete.quotaApresContradiction === "mesure",
  "A2: un amorcage negatif NE PEUT PAS effacer une mesure d'evenement (le contrat stable prime)",
);

check(honnete.planAbsent === null, "A3: un agent sans TodoWrite n'a AUCUN plan (null, jamais 0 sur 0)");
check(
  honnete.totalAvant === 7 && honnete.totalApres === 9,
  `A4: un plan qui s'allonge fait RECULER la progression (${honnete.totalAvant} puis ${honnete.totalApres} etapes) - c'est du travail reel, rien ne le borne`,
);

check(honnete.sensInconnu === SENS.ECRITURE, "A5: un outil INCONNU est classe ECRITURE (regle du doute)");
check(honnete.sensBashAmbigu === SENS.ECRITURE, "A5: une commande ambigue est classee ECRITURE");
check(honnete.sensTache === SENS.DELEGATION, "A6: Task porte le motif DELEGATION, distinct de lire et d'ecrire");
check(
  honnete.sensSousAgent === SENS.DELEGATION,
  "A6: un outil appele par un SOUS-AGENT est une delegation vue du parent",
);

check(
  honnete.journalMesure === true && honnete.journalEntrees === 2,
  "A7: le journal est ECRIT sur disque et relu (2 entrees)",
);

// Le classement, cas par cas. C'est la table que l'ordre designe nommement.
check(sensCommande("ls -la") === SENS.LECTURE, "A8: `ls` lit");
check(sensCommande("rm -rf /tmp/x") === SENS.ECRITURE, "A8: `rm -rf` ecrit - meme outil, sens oppose");
check(sensCommande("ls > liste.txt") === SENS.ECRITURE, "A8: une REDIRECTION ecrit, malgre un verbe de lecture");
check(sensCommande("git status") === SENS.LECTURE, "A8: `git status` lit");
check(sensCommande("git commit -m x") === SENS.ECRITURE, "A8: `git commit` ecrit");
check(sensCommande("cd /tmp && cat f") === SENS.LECTURE, "A8: un `cd` enchaine ne change pas le sens");
check(sensCommande("") === SENS.ECRITURE, "A8: une commande VIDE tombe du cote prudent");

// Un journal ABSENT n'est pas un journal VIDE.
{
  const vide = fs.mkdtempSync(path.join(os.tmpdir(), "obs-vide-"));
  const lu = lireActivite(vide);
  check(
    lu.mesure === false && lu.entrees.length === 0,
    "A9: un agent SANS journal rend mesure:false - il ne se confond pas avec un agent au repos",
  );
  fs.rmSync(vide, { recursive: true, force: true });
}

// Le contenu de l'evenement de quota ne descend PAS dans l'etat d'un agent.
{
  const st = emptyState("a");
  applyMessage(st, {
    type: "rate_limit_event",
    rate_limit_info: { status: "allowed", rateLimitType: "five_hour", utilization: 68 },
  });
  const vue = publicView(st);
  check(
    !JSON.stringify(vue).includes("68"),
    "A10: le CONTENU du quota n'entre pas dans l'etat d'un agent - il est global, pas par agent",
  );
  check(
    vue.health.issues.includes("rate-limit"),
    "A10: mais CET agent porte bien le drapeau 'rate-limit' - ce n'est pas la meme information",
  );
}

// `utilization` est optionnel au contrat : absent, il ne devient pas 0.
{
  quota.reinitialiser();
  quota.appliquerEvenement({ status: "allowed", rateLimitType: "five_hour" });
  const f = quota.vuePublique().fenetres[0];
  check(
    f.utilisation === null,
    "A11: `utilization` absent reste NULL - 'je ne sais pas' n'est pas 'rien n'est consomme'",
  );
}

// REGLE PRODUIT : AFFICHER, NE PAS DECIDER. Aucun code du moteur ne doit lire
// le quota pour brider, ralentir ou arreter un agent de lui-meme. Origine : le
// 20/07, un agent a lu "77 %" sans base de comparaison et en a tire une
// consigne de bridage ; 70 % le matin et 77 % apres une matinee dense, la
// marge etait normale.
//
// CE QUE CETTE VERIFICATION MESURE, ET CE QU'ELLE NE MESURE PAS. Elle est
// TEXTUELLE : elle cherche, dans TOUT le moteur, une COMPARAISON DE GRANDEUR
// sur l'utilisation - le seul motif par lequel un bridage peut s'ecrire. Elle
// ne prouve pas qu'aucun code de l'univers ne le fera jamais ; elle prouve
// qu'il n'existe aujourd'hui aucun endroit ou ce chiffre pese sur une
// decision. C'est une garantie STRUCTURELLE, pas falsifiable par levier : la
// casser demanderait d'ecrire le bridage, ce qu'aucun reglage ne fait.
//
// Un garde de FORME (`typeof x !== "number"`) n'est pas une decision de
// gestion : il valide la forme du message, pas la grandeur de la valeur. Une
// premiere version de cette assertion les confondait et rougissait dessus -
// elle mesurait a cote. Celle-ci est plus etroite sur le motif ET plus large
// sur le perimetre : elle balaye tout sidecar/src, pas le seul magasin.
{
  // PERIMETRE ETENDU A `src/lib`, et voici pourquoi il ne l'etait pas.
  //
  // Ce balayage ne regardait que `sidecar/src`. Le lot quota du 31/07 a
  // deplace la seule comparaison d'utilisation du depot dans
  // `src/lib/fenetres-quota.mjs`, parce qu'elle est partagee avec
  // l'interface : la garantie s'arretait donc juste avant le code nouveau.
  //
  // MESURE, pas supposition (sonde de Jarvis, 31/07 00h20) : un fichier
  // `src/lib/bridage-audit.mjs` contenant
  // `if (fenetre.utilisation > 90) return false;` - un bridage caracterise -
  // laissait cette suite ENTIEREMENT VERTE. Le trou etait reel, pas theorique.
  //
  // `src/lib` seulement, et pas tout `src` : les composants d'ecran RENDENT
  // des pourcentages et compareraient legitimement pour choisir une couleur.
  // La garantie porte sur le MOTEUR et la logique partagee - ce qui decide -
  // pas sur ce qui peint.
  const racines = [
    path.join(path.dirname(__filename), "src"),
    path.resolve(path.dirname(__filename), "..", "src", "lib"),
  ];
  const fichiers = [];
  const balayer = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) balayer(f);
      else if (e.name.endsWith(".mjs")) fichiers.push(f);
    }
  };
  racines.forEach(balayer);

  // EXEMPTION NOMMEE, et une seule. Un motif textuel ne sait pas distinguer un
  // comparateur de tri d'un bridage ; ce fichier est donc exempte du MOTIF
  // mais pas de la garantie - A12b le juge sur son COMPORTEMENT. Une exemption
  // NOMMEE vaut mieux qu'une absence de couverture : elle se voit, elle se
  // discute, et le jour ou un second fichier veut y entrer, quelqu'un doit
  // l'ecrire ici.
  const EXEMPTES = ["fenetres-quota.mjs"];
  const bridages = [];
  for (const f of fichiers) {
    if (EXEMPTES.includes(path.basename(f))) continue;
    fs.readFileSync(f, "utf8")
      .split("\n")
      .forEach((ligne, i) => {
        // Les COMMENTAIRES sont retires avant l'examen. Un commentaire ne
        // bride aucun agent, et les fleches `->` qu'on y ecrit ressemblent a
        // des comparaisons - une premiere version de ce balayage rougissait
        // sur deux lignes de documentation.
        const l = ligne.replace(/\/\/.*$/, "");
        if (!/utilisation|utilization/.test(l)) return;
        // Une comparaison de GRANDEUR : c'est par la qu'un bridage s'ecrit.
        if (/(utilisation|utilization)[^\n]*[<>]=?|[<>]=?[^\n]*(utilisation|utilization)/.test(l)) {
          bridages.push(`${path.relative(process.cwd(), f)}:${i + 1}`);
        }
      });
  }
  check(
    bridages.length === 0,
    `A12: AUCUNE comparaison de grandeur sur le quota dans tout le moteur (afficher, ne pas decider)${bridages.length ? " - " + bridages.join(", ") : ""}`,
  );
}

// A12b - LE TROU QUE LE LOT QUOTA DU 31/07 AURAIT OUVERT.
//
// Le balayage ci-dessus ne regarde que `sidecar/src`. La selection de la
// fenetre la plus contraignante vit dans `src/lib/fenetres-quota.mjs`, parce
// qu'elle est partagee avec l'interface - elle serait donc passee A COTE du
// garde-fou, et c'est precisement le seul fichier du depot qui compare des
// utilisations. Une garantie dont le perimetre s'arrete juste avant le code
// nouveau ne garantit plus rien.
//
// Ce fichier est donc EXEMPTE DU MOTIF mais pas de la garantie. Le motif
// textuel ne sait pas distinguer un comparateur de tri d'un bridage ; on
// remplace donc l'examen du texte par un examen du COMPORTEMENT, qui est ce
// qu'on voulait garantir depuis le debut : la valeur informe, elle ne decide
// pas. On lui donne des quotas satures et on exige que rien ne disparaisse et
// que rien ne se ferme.
{
  const extreme = plusContraignantes([
    { type: "five_hour", utilisation: 100 },
    { type: "seven_day", utilisation: 100 },
    { type: "seven_day_opus", utilisation: 100 },
  ]);
  const vide = plusContraignantes([
    { type: "five_hour", utilisation: 0 },
    { type: "seven_day", utilisation: 0 },
    { type: "seven_day_opus", utilisation: 0 },
  ]);
  check(
    extreme.length === 2 && vide.length === 2,
    `A12b: a 100 % comme a 0 %, la selection rend les MEMES deux horizons (${extreme.length} et ${vide.length}) - aucun horizon ne disparait quand ca sature`,
  );
  const champs = new Set(extreme.flatMap((r) => Object.keys(r)));
  const gates = [...champs].filter((c) => /bloqu|brid|interdit|autoris|refus|permis/i.test(c));
  check(
    gates.length === 0,
    `A12b: la selection n'expose AUCUN champ de decision (${gates.join(", ") || "aucun"}) - elle nomme une fenetre, elle n'autorise rien`,
  );
}

// ---------------------------------------------------------------------------
// PARTIE B - falsification differentielle
// ---------------------------------------------------------------------------

console.log("\n--- B. Chaque garantie prouve qu'elle sait echouer ---");

falsifier(
  honnete,
  "quota-invente",
  "quotaVide",
  "mesure",
  "un quota jamais mesure ne peut pas s'afficher comme mesure",
);

falsifier(
  honnete,
  "quota-amorce-prime",
  "quotaApresContradiction",
  "sans-objet",
  "une API declaree instable ne peut pas ecraser une mesure du contrat stable",
);

falsifier(
  honnete,
  "obs-plan-invente",
  "planAbsent",
  { total: 9, faits: 9, en_cours: "Finalisation", etape: 9, mesure_a: null, sous_agent_masque: false },
  "l'absence de plan ne peut pas s'afficher comme un travail acheve",
);

falsifier(
  honnete,
  "obs-plan-borne",
  "totalApres",
  7,
  "une progression qui recule est du travail reel, elle ne peut pas etre lissee",
);

falsifier(
  honnete,
  "activite-doute-vers-lecture",
  "sensInconnu",
  "lecture",
  "dans le doute on classe ECRITURE - se tromper vers 'il ecrit' est le sens prudent",
);

falsifier(
  honnete,
  "activite-delegation-plate",
  "sensTache",
  "lecture",
  "la delegation garde un motif propre, sinon la bande est plate pendant qu'un sous-agent travaille",
);

falsifier(
  honnete,
  "activite-non-persistee",
  "journalMesure",
  false,
  "le journal survit au rechargement de la fenetre",
);

console.log(
  failures ? `\nVERIF : ${failures} echec(s)` : "\nVERIF COMPLETE : tout est vert",
);
process.exit(failures ? 1 : 0);
