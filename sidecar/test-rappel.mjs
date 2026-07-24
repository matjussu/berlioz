// VECTEUR RAPPEL CONTEXTUEL - A SEC (aucune session SDK).
//
// Ce que ce vecteur prouve : le moteur RAPPELLE, SAIT SE TAIRE, et REVIENT.
// Ce qu'il NE prouve PAS : qu'un agent obeit a la regle rappelee. C'est le
// role de test-rappel-e2e.mjs, qui coute de vraies sessions. Le decoupage
// existe pour que toute la mise au point soit gratuite.
//
// SIX LEVIERS, chacun casse UNE propriete. Un cas vert sous son propre levier
// ne mesurait pas ce qu'il pretendait mesurer.
//
// GARDES ANTI-FORMES-DEGENEREES. Une preuve portant sur zero element doit
// ECHOUER, pas passer. Le vecteur refuse de compter vert si la fixture n'a pas
// de quoi porter la preuve - notamment le RAPPORT DE TAILLE, sans lequel le
// defaut de longueur mesure par Jarvis reviendrait en silence derriere un
// vecteur toujours vert.
//
// Usage :
//   node test-rappel.mjs
//   ROSTER_SABOTAGE=rappel-note-entiere node test-rappel.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  construireIndex,
  construireRequete,
  selectionner,
  blocRappel,
  segmenter,
  creerMoteur,
  SEGMENT_MAX,
  ANTI_REPET_TOURS,
  SEUIL,
  PLANCHER,
} from "./src/memory/rappel.mjs";
import { activeSabotages } from "./src/sabotage.mjs";

let pass = 0,
  fail = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  ok ? pass++ : fail++;
  return ok;
};
const sab = new Set(activeSabotages());

// CONVENTION DU DEPOT (test-falsification.mjs) : un vecteur est VERT en
// fonctionnement normal et ROUGE sous son levier. On n'inverse donc JAMAIS une
// attente en fonction du sabotage actif - une suite verte sous levier serait
// lue "NON FALSIFIABLE", c'est-a-dire l'alerte meme qu'on cherche a eviter.
// Chaque check ci-dessous asserte le comportement SAIN, sans condition.

// ---------------------------------------------------------------------------
// FIXTURE
// ---------------------------------------------------------------------------

/**
 * Corpus realiste, avec UNE note geante.
 *
 * Le rapport de taille est la piece essentielle : sans lui, le vecteur du
 * defaut de longueur ne reproduirait pas le defaut. Cible >= 100x la mediane
 * (mesure Jarvis : 161x sur corpus reel).
 */
function fixture(racine) {
  const dir = path.join(racine, "memory");
  fs.mkdirSync(dir, { recursive: true });

  const ecrire = (nom, fm, corps) =>
    fs.writeFileSync(
      path.join(dir, `${nom}.md`),
      `---\nname: ${nom}\ndescription: ${fm}\n---\n\n${corps}\n`
    );

  // Index : EXCLU du corpus de rappel par construction. Present pour prouver
  // qu'il l'est bien.
  fs.writeFileSync(
    path.join(dir, "MEMORY.md"),
    "- [poller](poller-silencieux.md)\n- [migrations](migration-schema.md)\n"
  );

  ecrire(
    "poller-silencieux",
    "quand un canal ne repond plus et qu'aucune erreur n'apparait",
    [
      "## Le symptome",
      "",
      "Le canal parait vivant mais aucun message n'arrive. Aucune erreur nulle part.",
      "",
      "## La cause",
      "",
      "Un second poller fantome a capte le jeton. Le verrou APOPHENIE-7 tranche :",
      "un seul poller par jeton, le dernier demarre perd.",
    ].join("\n")
  );

  ecrire(
    "migration-schema",
    "avant de toucher au schema de la base en production",
    [
      "## Regle",
      "",
      "Aucune migration destructive sans dump prealable verifie.",
      "Le dump doit etre RESTAURE sur une base jetable avant que la migration parte.",
    ].join("\n")
  );

  ecrire(
    "revue-visuelle",
    "quand on juge l'apparence d'une interface avant livraison",
    [
      "## Regle de design",
      "",
      "Aucune capture retouchee dans une revue. On montre l'ecran reel, defauts compris.",
    ].join("\n")
  );

  // LA NOTE GEANTE : un journal, comme agent_journal.md chez Jarvis. Elle
  // contient a peu pres TOUT le vocabulaire du corpus, ce qui est exactement
  // la condition du defaut : elle couvre n'importe quelle question par
  // accident et non par pertinence.
  //
  // Le vocabulaire inclut DELIBEREMENT les mots des formulations vagues
  // ("repond", "bizarre", "marche"). Ce n'est pas un arrangement : dans un
  // corpus reel de 103 notes, ces mots-la sont COMMUNS, donc peu
  // discriminants. Sur une fixture de 4 notes ou "repond" n'apparaitrait
  // qu'une fois, il serait au contraire un signal tres fort, et le mode
  // d'echec mesure par Jarvis (les formulations vagues n'accrochent rien)
  // n'existerait tout simplement pas. Une fixture qui ne peut pas porter le
  // defaut ne peut pas prouver sa correction.
  const vocabulaire = [
    "canal", "poller", "jeton", "verrou", "migration", "schema", "dump",
    "restaure", "capture", "interface", "design", "revue", "livraison",
    "symptome", "erreur", "message", "fantome", "base", "production",
    "destructive", "apparence", "ecran", "defaut", "regle", "prealable",
    "repond", "bizarre", "marche", "arrive", "visible",
  ];
  const entrees = [];
  for (let j = 0; j < 420; j++) {
    entrees.push(
      `### Journee ${j}\n\n` +
        `Travail sur ${vocabulaire[j % vocabulaire.length]} et ` +
        `${vocabulaire[(j * 7) % vocabulaire.length]}. Rien de notable. ` +
        `Note de suivi ordinaire, sans decision, sur ${vocabulaire[(j * 3) % vocabulaire.length]}. ` +
        // Formule de cloture presente dans CHAQUE entree : c'est elle qui rend
        // "repond" et "bizarre" reellement communs, donc non discriminants.
        // Les semer au hasard ne suffisait pas - ils restaient rares et donc
        // tres discriminants, et la formulation vague accrochait quand meme.
        `Tout repond normalement, rien de bizarre, rien qui marche mal.`
    );
  }
  ecrire("agent-journal", "journal de bord quotidien, sans regle", entrees.join("\n\n"));

  return dir;
}

const racine = fs.mkdtempSync(path.join(os.tmpdir(), "test-rappel-"));
const memDir = fixture(racine);

// ---------------------------------------------------------------------------
// GARDES DE FIXTURE - avant toute mesure
// ---------------------------------------------------------------------------
console.log("--- GARDES DE FIXTURE (une preuve sur zero element doit ECHOUER)");

const tailles = fs
  .readdirSync(memDir)
  .filter((f) => f.endsWith(".md") && f !== "MEMORY.md")
  .map((f) => fs.statSync(path.join(memDir, f)).size)
  .sort((a, b) => a - b);
const mediane = tailles[Math.floor(tailles.length / 2)];
const rapport = Math.max(...tailles) / mediane;

check(tailles.length >= 3, `la fixture porte au moins 3 notes (${tailles.length})`);
check(
  rapport >= 100,
  `RAPPORT DE TAILLE max/mediane = ${Math.round(rapport)}x (plancher 100x). ` +
    `Sans lui, le defaut de longueur ne serait PAS reproduit et le vecteur ` +
    `resterait vert en ne prouvant rien.`
);

// L'index est construit SANS levier pour les gardes : sous rappel-note-entiere
// la segmentation est justement desactivee, et la garde doit rester lisible.
const idx = construireIndex(memDir);
check(idx.segments.length > 0, `corpus non vide : ${idx.segments.length} segments`);
check(
  idx.notes.every((n) => path.basename(n.fichier) !== "MEMORY.md"),
  "MEMORY.md est EXCLU du corpus de rappel (deja injecte au demarrage)"
);
check(
  idx.notes.some((n) => n.nbSegments > 1),
  "au moins une note est segmentee en plusieurs passages"
);
let masseIdf = 0;
for (const v of idx.idf.values()) masseIdf += v;
check(masseIdf > 0, `masse IDF du corpus non nulle (${Math.round(masseIdf)})`);

// ---------------------------------------------------------------------------
// SEGMENTATION
// ---------------------------------------------------------------------------
console.log("\n--- SEGMENTATION (la correction du defaut de longueur)");

const geante = idx.notes.find((n) => n.nom === "agent-journal");
check(
  !!geante && geante.nbSegments > 20,
  `la note geante est decoupee : ${geante?.nbSegments} segment(s)`
);
const octetsMax = Math.max(...idx.segments.map((s) => s.octets));
check(
  octetsMax <= SEGMENT_MAX * 1.2,
  `le plus gros segment fait ${octetsMax} octets (plafond ${SEGMENT_MAX})`
);

// Recouvrement : une regle a cheval sur une frontiere ne doit pas etre coupee
// en deux moities faibles dont aucune ne franchirait le seuil.
const longBloc = Array.from({ length: 30 }, (_, i) => `Paragraphe numero ${i} du bloc.`).join(
  "\n\n"
);
const morceaux = segmenter(longBloc, { max: 200 });
check(
  morceaux.some((m, i) => i > 0 && morceaux[i - 1].endsWith(m.split("\n\n")[0])),
  "les segments consecutifs se recouvrent d'un paragraphe"
);

// ---------------------------------------------------------------------------
// RAPPEL POSITIF
// ---------------------------------------------------------------------------
console.log("\n--- RAPPEL POSITIF (la note pertinente remonte)");

function tirer(question, opts = {}) {
  const req = construireRequete([question], idx.idf, opts);
  return selectionner(idx, req, { ...opts, tour: 1, servis: new Map() });
}

const q1 = tirer("le canal telegram ne repond plus, aucun message n'arrive et je ne vois aucune erreur");
check(
  q1.retenus.some((r) => r.note.nom === "poller-silencieux"),
  `question sur un canal muet -> la note poller-silencieux remonte (${q1.retenus.map((r) => r.note.nom).join(", ") || "rien"})`
);
// UN SEUL PASSAGE PAR NOTE. Sans cette regle, la note geante contribuerait
// vingt passages et remplirait le plafond a elle seule : le defaut de longueur
// reviendrait par l'injection apres avoir ete chasse du score.
const parNote = new Map();
for (const r of q1.retenus) parNote.set(r.note.nom, (parNote.get(r.note.nom) ?? 0) + 1);
check(
  [...parNote.values()].every((n) => n === 1),
  `un seul passage par note (${[...parNote.entries()].map(([n, c]) => `${n}:${c}`).join(", ")})`
);
const bloc1 = blocRappel(q1.retenus, q1.trace, { rel: "memory" });
check(
  !!bloc1 && bloc1.includes("APOPHENIE-7"),
  "le bloc porte le CORPS de la note (la regle elle-meme), pas un resume"
);

// ---------------------------------------------------------------------------
// NEGATIF OBLIGATOIRE - la garantie anti-surcharge
// ---------------------------------------------------------------------------
console.log("\n--- NEGATIF OBLIGATOIRE (savoir se taire)");

const q2 = tirer(
  "peux-tu me donner la recette des crepes bretonnes avec du sarrasin et du cidre"
);
check(
  q2.retenus.length === 0,
  `question sans rapport avec le corpus -> ${q2.retenus.length} rappel(s) (attendu 0)`
);
check(
  !!q2.trace.raison,
  `la trace DIT pourquoi rien n'est parti : "${q2.trace.raison ?? "(aucune raison)"}"`
);

// LES BARRIERES SONT-ELLES REELLEMENT CONSULTEES ?
//
// Le cas precedent sort par la porte des formes degenerees (masse nulle, aucun
// jeton connu du corpus) AVANT que les barrieres soient evaluees : il ne peut
// donc pas, a lui seul, falsifier le seuil.
//
// CE QUE J'AI ESSAYE ET QUI NE MARCHE PAS, dit plutot que masque : construire
// une question dont les jetons existent tous dans le corpus mais dont AUCUNE
// note ne couvrirait assez. Sur une fixture de 4 notes c'est impossible sans
// tricher - avec si peu de notes, tout jeton du corpus designe fortement UNE
// note, donc la question devient pertinente pour de bon. Pecher une chaine qui
// rend zero serait ajuster le test jusqu'a ce qu'il passe, pas le mesurer.
//
// Ce qui est mesurable ici, et qui est la vraie propriete : rien n'entre sans
// avoir franchi LES DEUX barrieres, et rien n'est ecarte au-dessus du seuil.
// C'est exactement ce que `rappel-seuil-toujours-vrai` casse.
const q2bis = tirer("schema interface verrou message");
check(
  q2bis.trace.masse_requete > 0,
  `ce cas porte une masse NON NULLE (${q2bis.trace.masse_requete}) : les barrieres sont bien atteintes`
);
check(
  q2bis.trace.retenus.every((r) => r.score >= SEUIL && r.masse >= PLANCHER),
  `tout ce qui est retenu a franchi LES DEUX barrieres (${q2bis.trace.retenus.map((r) => r.score).join(", ") || "aucun retenu"})`
);
check(
  !q2bis.trace.meilleur_rejete || q2bis.trace.meilleur_rejete.score < SEUIL,
  `ce qui est ecarte est bien SOUS le seuil (meilleur rejete : ${q2bis.trace.meilleur_rejete?.score ?? "aucun"} < ${SEUIL})`
);

// ---------------------------------------------------------------------------
// LE DEFAUT DE LONGUEUR - vecteur exige par Jarvis
// ---------------------------------------------------------------------------
console.log("\n--- DEFAUT DE LONGUEUR (la note geante ne gagne pas par sa taille)");

const q3 = tirer("je vais toucher au schema de la base en production ce soir");
const noms3 = q3.retenus.map((r) => r.note.nom);
check(
  !noms3.includes("agent-journal"),
  `question ciblee -> la note geante ${noms3.includes("agent-journal") ? "REMONTE" : "ne remonte pas"} (retenus : ${noms3.join(", ") || "rien"})`
);
check(
  noms3.includes("migration-schema"),
  "c'est la note pertinente qui remonte, pas la plus longue"
);

// Le cas le plus net : une question sans rapport NE DOIT PAS reveiller le
// journal, alors qu'il contient tout le vocabulaire du corpus.
const q4 = tirer("le verrou du jeton et la capture de l'ecran pendant la revue de production");
const noms4 = q4.retenus.map((r) => r.note.nom);
check(
  !noms4.includes("agent-journal"),
  `question a vocabulaire disperse -> la note geante ${noms4.includes("agent-journal") ? "REMONTE" : "ne remonte pas"}`
);

// ---------------------------------------------------------------------------
// FENETRE DE REQUETE - les formulations vagues
// ---------------------------------------------------------------------------
console.log("\n--- FENETRE DE REQUETE (formulation vague et courte)");

// "repond" et "bizarre" sont COMMUNS dans ce corpus (ils sont partout dans le
// journal), donc peu discriminants : la formulation vague ne porte pas assez
// de masse pour franchir les barrieres. C'est le mecanisme exact de
// l'observation de Jarvis. Ce que ce cas prouve est le MECANISME, jamais un
// taux : un taux demanderait un corpus et un jeu de situations reels.
const vague = "il ne repond plus, bizarre";
const seul = selectionner(idx, construireRequete([vague], idx.idf), {
  tour: 1,
  servis: new Map(),
});
const avecContexte = selectionner(
  idx,
  construireRequete(
    ["j'ai relance le canal telegram et le jeton du poller", vague],
    idx.idf
  ),
  { tour: 1, servis: new Map() }
);
check(
  seul.retenus.length === 0,
  `la formulation vague SEULE ne ramene rien (${seul.retenus.length} rappel)`
);
check(
  avecContexte.retenus.some((r) => r.note.nom === "poller-silencieux"),
  `la meme formulation AVEC contexte recent ramene la bonne note (${avecContexte.retenus.map((r) => r.note.nom).join(", ") || "rien"})`
);

// ---------------------------------------------------------------------------
// ANTI-REPETITION A EXPIRATION
// ---------------------------------------------------------------------------
console.log("\n--- ANTI-REPETITION (elle EXPIRE, ce n'est pas un marqueur)");

const moteur = creerMoteur(racine);
const t0 = 1_000_000;
const question = "le canal ne repond plus, aucun message et aucune erreur visible";

const r1 = moteur.pourTour(question, { maintenant: t0 });
check(!!r1.bloc, "tour 1 : la note est rappelee");
const servieAuTour1 = r1.trace.retenus?.[0]?.note ?? null;
const r2 = moteur.pourTour(question, { maintenant: t0 + 1000 });
check(
  r2.trace.supprimes_anti_repetition.some((s) => s.note === servieAuTour1),
  `tour 2 immediat : "${servieAuTour1}" est retenue par l'anti-repetition`
);
check(
  !r2.trace.retenus.some((r) => r.note === servieAuTour1),
  "tour 2 : la note deja servie n'est pas re-injectee"
);
// La distinction des CAUSES est la propriete, pas le fait que rien ne sorte :
// une note retenue par l'anti-repetition peut liberer la place a la suivante.
// "Rien n'a ete injecte" doit rester separable en trois causes.
check(
  r2.trace.supprimes_anti_repetition.length > 0 &&
    JSON.stringify(r2.trace.supprimes_anti_repetition) !==
      JSON.stringify(r2.trace.meilleur_rejete ?? null),
  "la trace separe 'deja servi' de 'rejete par le seuil' (deux champs distincts)"
);

// Au-dela des DEUX bornes, la note doit REVENIR. C'est la propriete que le
// levier casse, et c'est le motif de bug qui nous poursuit.
let dernier = null;
for (let i = 0; i < ANTI_REPET_TOURS + 2; i++) {
  dernier = moteur.pourTour(question, { maintenant: t0 + 60 * 60 * 1000 * (i + 1) });
}
check(!!dernier.bloc, "au-dela des deux bornes, la note REVIENT");

// ---------------------------------------------------------------------------
// PLAFOND ET COUPE ANNONCEE
// ---------------------------------------------------------------------------
console.log("\n--- PLAFOND D'OCTETS (la coupe est DITE)");

const large = construireRequete(
  ["canal poller jeton verrou migration schema dump capture interface revue"],
  idx.idf
);
const coupe = selectionner(idx, large, {
  tour: 1,
  servis: new Map(),
  seuil: 0.05,
  plancher: 0.1,
  plafond: 120,
});
if (coupe.trace.coupe) {
  const blocCoupe = blocRappel(coupe.retenus, coupe.trace, { rel: "memory", plafond: 120 });
  check(
    !!blocCoupe && blocCoupe.includes("ATTENTION"),
    "la coupe est ANNONCEE dans le bloc"
  );
} else {
  check(false, "la fixture n'a pas produit de coupe : le cas n'est pas mesure");
}

// ---------------------------------------------------------------------------
// FORMES DEGENEREES - doivent ECHOUER, pas passer
// ---------------------------------------------------------------------------
console.log("\n--- FORMES DEGENEREES (une preuve sur zero doit ECHOUER)");

const vide = fs.mkdtempSync(path.join(os.tmpdir(), "test-rappel-vide-"));
fs.mkdirSync(path.join(vide, "memory"), { recursive: true });
const idxVide = construireIndex(path.join(vide, "memory"));
const selVide = selectionner(idxVide, construireRequete(["canal poller"], idxVide.idf), {
  tour: 1,
  servis: new Map(),
});
check(
  selVide.retenus.length === 0 && selVide.trace.raison?.includes("corpus vide"),
  `corpus VIDE : aucun rappel, et la raison est dite ("${selVide.trace.raison}")`
);
check(
  blocRappel(selVide.retenus, selVide.trace, {}) === null,
  "corpus vide : aucun bloc fabrique (on n'invente pas une memoire)"
);

const reqVide = construireRequete([""], idx.idf);
const selReqVide = selectionner(idx, reqVide, { tour: 1, servis: new Map() });
check(
  selReqVide.retenus.length === 0 && !!selReqVide.trace.raison,
  `requete VIDE : aucun rappel, division par zero evitee ("${selReqVide.trace.raison}")`
);

const reqNonDiscriminante = construireRequete(["le la les des et ou donc"], idx.idf);
check(
  reqNonDiscriminante.masse === 0,
  "requete faite de mots vides : masse nulle, rien ne peut etre etabli"
);

fs.rmSync(racine, { recursive: true, force: true });
fs.rmSync(vide, { recursive: true, force: true });

// ---------------------------------------------------------------------------
console.log(`\n${pass} OK, ${fail} FAIL`);
if (sab.size) {
  console.log(`(leviers actifs : ${[...sab].join(", ")})`);
  console.log(
    fail === 0
      ? "ALERTE : la serie reste VERTE sous levier. La propriete visee n'etait pas mesuree."
      : "Attendu : sous levier, la serie ROUGIT. La garantie sait echouer."
  );
}
process.exit(fail ? 1 : 0);
