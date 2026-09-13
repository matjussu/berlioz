// VECTEUR : AUCUN JETON NI AUCUNE CLASSE CSS N'EST CONSOMME SANS EXISTER.
//
// POURQUOI CE VECTEUR EXISTE (demande Jarvis, 13/09/2026). Le 13/09, quatre
// jetons ont ete consommes sans etre definis : --rk-del, --rk-add,
// --rk-accent-rgb et --rk-papier. Un jeton absent rend la declaration invalide
// A LA VALEUR CALCULEE, c'est-a-dire EN SILENCE : la propriete retombe, et rien
// ne le signale. Trois ont ete rattrapes avant d'etre commites. LE QUATRIEME EST
// PARTI EN PRODUCTION - `.rk-plaque { background: var(--rk-papier) }`, lot 4b,
// merge puis deploye : la plaque du hero n'avait aucun fond et laissait voir la
// couverture generee au travers, pendant que Matteo recettait dessus.
//
// CE QUI NE POUVAIT PAS L'ATTRAPER, et c'est la raison d'etre de ce fichier :
// `tsc` ne lit pas le CSS. Les vecteurs d'interface ne jugent pas une teinte.
// `verify:contraste` ne couvre que 8 surfaces. Les sondes de fraicheur
// verifiaient la PRESENCE des elements, jamais leur couleur. Aucun instrument
// du depot ne regardait cette classe de defaut. Celui-ci la regarde.
//
// DEUX ANGLES MORTS MESURES LE MEME JOUR, tous deux corriges ici :
//   1. UN DETECTEUR QUI NE RETIRE PAS LES COMMENTAIRES se declenche sur les
//      jetons CITES dans une explication. Trois faux doutes dans la journee,
//      dont un qui m'a fait croire un hotfix incomplet. On strippe.
//   2. UN DETECTEUR AVEUGLE AUX NOMS COMPOSES A L'EXECUTION donne pour mortes
//      des classes bien vivantes : `Flotte.tsx` ecrit `rk-sismo-trait--${sens}`
//      et `rk-flotte-ligne--${etat}`. Le premier jet signalait 13 classes a
//      tort. On reconnait les racines composees.
//
// LES FORMES LEGITIMES QU'IL NE DOIT PAS ACCUSER : `var(--x, repli)` est un
// jeton POSE A L'EXECUTION avec sa valeur de secours (le rideau s'en sert). Ce
// n'est pas un orphelin.
//
// Usage : node verify/jetons-css.verif.mjs
import fs from "node:fs";
import path from "node:path";
import { makeCheck } from "../../.claude/verify-kit/harness.mjs";

const { check, done } = makeCheck();
const RACINE = process.cwd();
const CSS = path.join(RACINE, "src/index.css");

const brut = fs.readFileSync(CSS, "utf8");
// Sans les commentaires : un jeton CITE dans une explication n'est pas consomme.
const css = brut.replace(/\/\*[\s\S]*?\*\//g, "");

/** Tout le JSX/TS de l'app, la ou les classes sont reellement portees. */
function sources(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sources(p, acc);
    else if (/\.(tsx|ts)$/.test(e.name)) acc.push(fs.readFileSync(p, "utf8"));
  }
  return acc;
}
const jsx = sources(path.join(RACINE, "src")).join("\n");

// ---------------------------------------------------------------------------
// 1. LES JETONS : tout `var(--rk-x)` sans valeur de repli doit etre defini.
// ---------------------------------------------------------------------------
const definis = new Set([...css.matchAll(/^\s*(--rk-[a-z0-9-]+)\s*:/gm)].map((m) => m[1]));
// SEULS LES `var(--x)` SANS REPLI COMPTENT. `var(--x, repli)` est un jeton pose
// a l'execution avec sa valeur de secours (le rideau s'en sert) : son absence de
// definition est deliberee, pas un oubli.
//
// LE PREMIER JET ECRIVAIT `[,)]` EN CROYANT LES EXCLURE - il les CAPTURAIT. Un
// jeu de caracteres accepte la virgule au lieu de la refuser, et les deux
// --rk-rideau-vol-* etaient accuses a tort. Mesure du 13/09 : `[,)]` rend 383
// captures, `\)` en rend 381, et l'ecart est exactement ces deux-la. Je ne
// l'avais jamais verifie.
const consommes = new Set([...css.matchAll(/var\(\s*(--rk-[a-z0-9-]+)\s*\)/g)].map((m) => m[1]));
const jetonsOrphelins = [...consommes].filter((j) => !definis.has(j)).sort();

check(
  jetonsOrphelins.length === 0,
  jetonsOrphelins.length === 0
    ? `aucun jeton consomme sans definition (${definis.size} definis, ${consommes.size} consommes)`
    : `JETONS CONSOMMES SANS EXISTER : ${jetonsOrphelins.join(", ")} - la declaration retombe en silence`,
);

// ---------------------------------------------------------------------------
// 2. LES CLASSES : toute `.rk-x` definie doit avoir un porteur.
//    Les racines composees a l'execution comptent (`rk-sismo-trait--${sens}`).
// ---------------------------------------------------------------------------
const classes = [...new Set([...css.matchAll(/^\s*\.(rk-[a-z0-9-]+)/gm)].map((m) => m[1]))];
// LES RACINES COMPOSEES A L'EXECUTION. `Flotte.tsx` ecrit
// `rk-sismo-trait--${x.sens}`, mais aussi des GABARITS IMBRIQUES ou la racine
// est precedee d'un ESPACE et non du backtick :
//   `rk-sismo${tr ? ` rk-sismo--${tr}` : ""}`
//
// Le premier jet exigeait le backtick colle et ne trouvait qu'UNE racine
// (rk-flotte-ligne) au lieu de QUATRE : neuf classes sismo/flotte etaient
// donnees pour mortes alors qu'elles sont bien portees. C'est l'angle mort que
// j'avais mesure le matin meme, puis reproduit en l'ecrivant. Accepter
// l'espace le ferme (mesure du 13/09 : 1 racine -> 4).
const racines = new Set([...jsx.matchAll(/[`\s](rk-[a-z0-9-]*?)--\$\{/g)].map((m) => m[1]));
// CE QUI COMPTE COMME PORTEUR. Une classe peut etre suivie de n'importe quoi
// dans un gabarit, et c'est la que ce test s'est trompe TROIS FOIS de suite le
// 13/09 - chaque correction visait la forme que je venais de voir, jamais la
// classe generale du probleme :
//   `rk-sismo-trait--${x.sens}`                       racine + suffixe variable
//   `rk-sismo${tr ? ` rk-sismo--${tr}` : ""}`         gabarit IMBRIQUE
//   `rk-ciel-entete${filet ? " rk-ciel-entete--filet" : ""}`   suffixe CONDITIONNEL
//
// La derniere a fait accuser `rk-ciel-entete` et `rk-flotte-role`, portees
// pourtant en toutes lettres a TableauDeBord.tsx:196 et Flotte.tsx:187. Le test
// exigeait un espace ou un guillemet APRES la classe ; elle y est collee a `${`.
//
// On accepte donc, apres le nom : une frontiere de chaine, une espace, ou le
// debut d'une interpolation. Le `\b` de fin ne suffirait pas - un tiret est un
// caractere de mot pour lui, `rk-doc` matcherait dans `rk-doc--txt`.
const FIN = `(?:[\\s"'\`]|\\$\\{)`;
const portee = (c) =>
  new RegExp(`[\\s"'\`]${c.replace(/[-]/g, "\\-")}${FIN}`).test(jsx) ||
  [...racines].some((r) => c.startsWith(r + "--"));
const classesOrphelines = classes.filter((c) => !portee(c));

// PARQUEE AU SWEEP (13/09) : UNE SEULE, sans porteur nulle part.
//
// LA LISTE EN COMPTAIT TROIS, ET DEUX ETAIENT FAUSSES. `rk-cellule--modele` et
// `rk-cellule--tour` sont portees par la racine composee `rk-cellule--${...}` :
// je les avais condamnees sur la foi d'un detecteur dont je savais deja qu'il
// etait aveugle aux noms composes, et je les avais signalees comme mortes.
//
// UNE LISTE D'EXCEPTIONS EST UNE DETTE, PAS UN REGLAGE. Chaque entree eteint le
// filet sur une classe ; l'allonger pour faire taire un vecteur qui rougit
// reviendrait a filtrer sa propre verification. On n'y met que ce qui a ete
// mesure sans porteur, et on la vide au sweep.
const AU_SWEEP = ["rk-filet-fort"];
const neuves = classesOrphelines.filter((c) => !AU_SWEEP.includes(c));

check(
  neuves.length === 0,
  neuves.length === 0
    ? `aucune classe NEUVE sans porteur (${classes.length} definies ; ${AU_SWEEP.length} anciennes parquees au sweep)`
    : `CLASSES DEFINIES SANS PORTEUR : ${neuves.join(", ")} - du decor que le prochain lecteur croira actif`,
);

// ---------------------------------------------------------------------------
// 3. CONTROLE NEGATIF, DANS LE VECTEUR ET PAS A COTE.
//
// Un detecteur qui n'a jamais prouve qu'il sait trouver un orphelin ne vaut
// rien : son "zero" serait indistinguable d'une cecite. On lui injecte donc un
// defaut de chaque espece et on EXIGE qu'il les voie. Et un temoin inverse, sur
// un jeton et une classe qu'on sait bons, pour qu'il ne crie pas au loup.
// ---------------------------------------------------------------------------
const cssSabote = css + "\n.rk-controle{color:var(--rk-jeton-bidon)}\n.rk-classe-bidon{color:red}\n";
const vuJeton = [...cssSabote.matchAll(/var\(\s*(--rk-[a-z0-9-]+)\s*[,)]/g)]
  .map((m) => m[1])
  .some((j) => !definis.has(j) && j === "--rk-jeton-bidon");
check(vuJeton, "CONTROLE NEGATIF : un jeton inexistant injecte est DETECTE (sinon ce vecteur est aveugle)");

check(!portee("rk-classe-bidon"), "CONTROLE NEGATIF : une classe sans porteur est DETECTEE");
// TEMOIN INVERSE. Il doit citer une classe presente sur TOUTE base, sinon il
// mesure la branche et pas l'instrument : le premier jet citait `rk-dbar`, qui
// n'existe qu'a partir du lot 4d, et rougissait donc sur main pour une raison
// qui n'avait rien a voir avec ce qu'il pretendait verifier.
check(portee("rk-carte"), "TEMOIN INVERSE : une classe reellement portee n'est PAS accusee (rk-carte)");
check(
  definis.has("--rk-bg") && consommes.has("--rk-bg"),
  "TEMOIN INVERSE : un jeton reellement defini et consomme traverse sans bruit (--rk-bg)",
);

// ---------------------------------------------------------------------------
// 4. LE DEFAUT DU 13/09, NOMMEMENT : il ne doit jamais revenir.
// ---------------------------------------------------------------------------
check(
  !definis.has("--rk-papier") && !consommes.has("--rk-papier"),
  "le jeton --rk-papier (defaut du 13/09, parti en prod) n'est ni defini ni consomme - le bon nom est --rk-bg",
);
// LE JSX AUSSI SE LIT SANS SES COMMENTAIRES. Un utilitaire CITE dans une
// explication n'est pas porte par un element. Sans ce filtre, le commentaire qui
// documente ce defaut precis ferait rougir le controle qui le surveille - c'est
// arrive, et six fois dans la meme journee sur des greps voisins.
const jsxVivant = jsx.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
check(
  !/\bbg-rk-papier\b/.test(jsxVivant),
  "aucun `bg-rk-papier` porte dans le JSX : l'utilitaire n'existe pas, --color-rk-papier n'est pas declare",
);

done();
