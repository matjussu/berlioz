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

  // -- quota RETIRE de cet observateur le 06/09. Le magasin rate_limit_event +
  // amorce (observability/quota.mjs) et la selection plusContraignantes ont ete
  // supprimes ; le quota se mesure desormais sur l'endpoint usage OAuth. Sa
  // couverture (parseur pur + falsification quota-liste-blanche-off) vit dans
  // sidecar/test-quota-usage.mjs, hors de cet observateur d'etat.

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
  // Un commit tel qu'un agent l'ecrit : precede d'un `git add`, et avec dans
  // son message un `->` et un `rm` qui rendraient ECRIVANTE toute autre commande.
  const sensCommit = sensCommande('cd /depot && git add src && git commit -m "fix: rm du cache -> plus de fuite"');

  // -- journal : ecrit puis relu
  journaliser(tmp, entreesDepuis(OUTIL("Write", { file_path: "/x" }), "2026-07-26T10:00:00.000Z"));
  journaliser(tmp, entreesDepuis(OUTIL("Read", { file_path: "/x" }), "2026-07-26T10:00:01.000Z"));
  const relu = lireActivite(tmp);

  fs.rmSync(tmp, { recursive: true, force: true });
  return {
    planAbsent,
    totalAvant,
    totalApres,
    sensInconnu,
    sensTache,
    sensSousAgent,
    sensBashAmbigu,
    sensCommit,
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

// A1/A2 (quota) RETIRES le 06/09 : le magasin rate_limit_event + amorce
// (observability/quota.mjs) et la selection plusContraignantes n'existent plus.
// Le quota se mesure sur l'endpoint usage OAuth ; sa couverture (parseur pur +
// falsification quota-liste-blanche-off) vit dans sidecar/test-quota-usage.mjs.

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
// Le COMMIT (refonte V7, lot 1d) : ce qui est un jalon a ete tranche par la
// mesure citee en tete de sens-outil.mjs (scripts/mesure-sens-commit.mjs).
check(honnete.sensCommit === SENS.COMMIT, "A8: `git add && git commit` est un JALON, meme avec `->` et `rm` dans son message");
check(sensCommande("git -C /depot commit -m x") === SENS.COMMIT, "A8: `git -C <chemin> commit` est un jalon (6 des 181 commits mesures)");
check(sensCommande("gh pr merge 184 --merge") === SENS.COMMIT, "A8: `gh pr merge` est un jalon, le commit que voit l'utilisateur");
check(sensCommande("git push -u origin feature/x") === SENS.ECRITURE, "A8: `git push` reste une ecriture (138 fois sur 156, il suit un commit deja marque)");
check(sensCommande('echo "git commit" && ls') === SENS.LECTURE, "A8: le TEXTE `git commit` ne commite rien, seul le verbe compte");
check(sensCommande("git -C /depot status") === SENS.LECTURE, "A8: `git -C <chemin> status` lit, le chemin n'est pas la sous-commande");
// La forme REELLE la plus courante : une commande par ligne. Mesure du 11/09
// (scripts/mesure-sens-commit.mjs) : 131 des 275 commits et fusions reels
// echappaient au jalon quand seule la premiere ligne etait jugee.
check(sensCommande("cd /depot\ngit add src\ngit commit -m x") === SENS.COMMIT, "A8: une commande PAR LIGNE : le commit de la troisieme ligne est vu");
check(sensCommande(`git commit -m "$(cat <<'EOF'\nfix: x\n\nCo-Authored-By: y\nEOF\n)"`) === SENS.COMMIT, "A8: un message en heredoc reste un jalon");
check(sensCommande("cd /depot\nnpm run build") === SENS.ECRITURE, "A8: une commande multi-ligne ne se juge pas sur sa premiere ligne (`cd` puis `npm run build` ecrit)");
check(sensCommande("git status \\\n  --short") === SENS.LECTURE, "A8: une ligne continuee par `\\` reste une seule commande");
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
  // PERIMETRE ETENDU A `src/lib`, et voici pourquoi.
  //
  // Ce balayage ne regardait que `sidecar/src`. Le lot quota du 31/07 avait
  // deplace une comparaison d'utilisation dans un module PARTAGE avec l'interface
  // (`src/lib/fenetres-quota.mjs`), hors de portee du balayage. Ce module a depuis
  // ete supprime (chemin quota retire le 06/09), mais le perimetre etendu RESTE :
  // toute logique partagee de `src/lib` peut brider, la garantie doit la couvrir.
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

  // EXEMPTIONS NOMMEES : AUCUNE depuis le 06/09. `fenetres-quota.mjs` etait le
  // seul fichier exempte (il comparait des utilisations pour trier) et il a ete
  // supprime avec le chemin quota. `usage-oauth.mjs`, qui le remplace, ne compare
  // que `percent` (jamais `utilisation`) dans sa seule branche de tri : il tombe
  // donc sous la garantie SANS exemption. Le jour ou un fichier partage doit
  // comparer une utilisation pour trier, on le NOMME ici - il se verra et se discutera.
  const EXEMPTES = [];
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

// A12b RETIRE le 06/09 : il testait `plusContraignantes` (supprime avec le
// chemin quota). Sa propriete - aucun horizon ne disparait quand ca sature, la
// selection n'expose aucun champ de decision - est desormais STRUCTURELLE :
// usage-oauth.mjs rend TOUJOURS exactement deux retenues a libelles fixes, dont
// les champs sont {utilisation, reinitialise_a, mesure_a, severite, scoped}, sans
// aucun champ de bridage. A12 ci-dessus continue de balayer usage-oauth.mjs.

// ---------------------------------------------------------------------------
// PARTIE B - falsification differentielle
// ---------------------------------------------------------------------------

console.log("\n--- B. Chaque garantie prouve qu'elle sait echouer ---");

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
  "activite-commit-comme-ecriture",
  "sensCommit",
  "ecriture",
  "un commit garde son motif propre, sinon le sismographe perd l'instant ou le travail devient une trace",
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
