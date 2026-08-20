// Falsif des corrections POST-transcription (Plan B). Text-level : on applique
// le VRAI dico (stt-corrections.json) sur de VRAIS transcripts captures le
// 20/08 (dumps reels de distil/small sur les vocaux de Matteo), et on exige :
//   (a) les mappings CORRIGENT bien les noms propres mal entendus ;
//   (b) SEULS les mappings changent (aucun mot legitime touche) ;
//   (c) un transcript SANS ces noms est identique avant/apres ;
//   (d) pas de sur-remplacement : un mot legitime hors dico ne bouge pas, et
//       un pattern present en SOUS-CHAINE d'un mot plus large n'est pas touche.

import assert from "node:assert";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorrections, applyCorrections } from "./src/telegram/stt-corrections.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dico = loadCorrections(path.join(HERE, "src/telegram/stt-corrections.json"));
assert(dico.length > 0, "dico charge non vide");

// --- Fixtures : VRAIS transcripts (dumps du 20/08). ---
// s05 (notre binaire, distil) : "Jarvis" -> "l'agent d'oeuvre", "Claudette" -> "l'audette".
const S05 =
  "Excellent, je viens de faire le test du coup sur l'application, j'ai pu lancer le canal, j'ai essayé via télégramme, l'agent d'oeuvre reçoit bien mes messages par rapport au fait qu'on l'avait configuré en amont, donc c'est excellent. Le problème de fermer au bout de tout, c'est que ça va aussi de fermer tout avec l'audette, et pendant, vu qu'on est en train de travailler, on ne va pas le faire tout de suite.";
// s09 (small-q5_1) : "Jarvis" CORRECT, "Roster" -> "Rooster" (x4+).
const S09 =
  "Salut Jarvis, on va reprendre le projet Rooster. Je veux que tu lances deux sous-agents pour analyser Rooster. Est-ce que c'est bien une interface faite pour utiliser notre platform Rooster ? On va pouvoir transporter toute notre setup actuellement dans Rooster.";
// s02 (aucun nom cible) : controle.
const S02 =
  "Je ne peux pas scroller, scroller sur la nouvelle version. Le titre apparaît très bien, je suis bloqué dessus, donc voilà, réglez ça vite.";
// Mot legitime hors dico + sous-chaine piege.
const CTRL_MOTS = "Merci Charlie pour le service. Le roo'ster n'existe pas, ni roosterisation.";

let fails = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " -> " + extra : ""}`);
  if (!cond) fails++;
};

// (a) CORRECTION effective sur s05.
{
  const { text, applied } = applyCorrections(S05, dico);
  ok("a1. s05 : 'l'agent d'oeuvre' -> Jarvis present", /\bJarvis\b/.test(text) && !/l'agent d'oeuvre/i.test(text));
  ok("a2. s05 : 'l'audette' -> Claudette present", /\bClaudette\b/.test(text) && !/l'audette/i.test(text));
  ok("a3. s05 : applied trace les 2 mappings",
     applied.some((x) => x.to === "Jarvis") && applied.some((x) => x.to === "Claudette"),
     JSON.stringify(applied));
}

// (b) SEULS les mappings changent (diff par reconstruction manuelle).
{
  const { text } = applyCorrections(S05, dico);
  const attendu = S05.replace(/l'agent d'oeuvre/gi, "Jarvis").replace(/l'audette/gi, "Claudette");
  ok("b1. s05 : diff = exactement les mappings (rien d'autre ne bouge)", text === attendu);
}

// (a bis) s09 : tous les Rooster -> Roster, Jarvis intact.
{
  const nRooster = (S09.match(/rooster/gi) || []).length;
  const { text, applied } = applyCorrections(S09, dico);
  ok("a4. s09 : plus aucun 'Rooster'", !/rooster/i.test(text));
  ok("a5. s09 : autant de 'Roster' que d'occurrences corrigees", (text.match(/\bRoster\b/g) || []).length === nRooster, `n=${nRooster}`);
  ok("a6. s09 : 'Jarvis' deja correct reste intact", /\bSalut Jarvis\b/.test(text));
  ok("a7. s09 : applied compte les Roster", applied.some((x) => x.to === "Roster" && x.count === nRooster));
}

// (c) CONTROLE : transcript sans noms cibles = identique.
{
  const { text, applied } = applyCorrections(S02, dico);
  ok("c1. s02 : identique avant/apres", text === S02);
  ok("c2. s02 : aucun mapping applique", applied.length === 0);
}

// (d) ANTI SUR-REMPLACEMENT : mots legitimes + sous-chaines.
{
  const { text } = applyCorrections(CTRL_MOTS, dico);
  ok("d1. 'Charlie' (mot legitime hors dico) intact", /\bCharlie\b/.test(text));
  ok("d2. 'service' (mot legitime hors dico) intact", /\bservice\b/.test(text));
  ok("d3. 'roosterisation' (sous-chaine) NON touche", /roosterisation/.test(text), text);
}

// (e) ReadKode (4e entree, ajoutee 20/08) : forme doublee + bare corrigees,
//     et le garde-fou du bare "read code" (RETIRE du dico) -> une phrase
//     legitime avec "read code source" NE doit PAS devenir "ReadKode source".
{
  const doublee = applyCorrections("Regarde Readcode. Code pour le module.", dico).text;
  ok("e1. ReadKode : forme doublee 'Readcode. Code' -> ReadKode", /\bReadKode\b/.test(doublee) && !/Readcode\. Code/i.test(doublee), doublee);
  const bare = applyCorrections("On deploie Readcode ce soir.", dico).text;
  ok("e2. ReadKode : 'Readcode' simple -> ReadKode", /\bReadKode ce soir\b/.test(bare), bare);
  const piege = applyCorrections("Lis le read code source de la lib.", dico);
  ok("e3. ReadKode : 'read code source' (bare retire) NON touche", piege.text === "Lis le read code source de la lib." && piege.applied.length === 0, piege.text);
}

console.log(`\n${fails === 0 ? "TOUS VERTS" : fails + " ECHEC(S)"}`);
process.exit(fails === 0 ? 0 : 1);
