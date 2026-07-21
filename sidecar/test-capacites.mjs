// Vecteur CAPACITES : le rapprochement entre les identifiants que Roster
// persiste et les lignes mesurees par `supportedModels()` du SDK.
//
// La charge ci-dessous n'est PAS inventee : c'est la sortie REELLE de la sonde
// du 2026-07-21 (5 lignes, alias + resolvedModel + drapeaux), recopiee telle
// quelle. Un vecteur qui fabrique son entree ne teste que la coherence de son
// auteur avec lui-meme.
//
// Usage : node test-capacites.mjs
import { capaciteEffort, normaliserId } from "./src/capabilities.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// ---- charge REELLE mesuree le 2026-07-21 (sortie brute de supportedModels)
const MESURE = [
  { value: "default", resolvedModel: "claude-opus-4-8[1m]", displayName: "Default (recommended)", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "opus[1m]", resolvedModel: "claude-opus-4-8[1m]", displayName: "Opus", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "claude-fable-5[1m]", resolvedModel: "claude-fable-5", displayName: "Fable", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "sonnet", resolvedModel: "claude-sonnet-5", displayName: "Sonnet", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  // Haiku : ni supportsEffort, ni supportedEffortLevels. L'absence est la
  // mesure - c'est ainsi que le SDK dit "ce modele ne gere pas l'effort".
  { value: "haiku", resolvedModel: "claude-haiku-4-5-20251001", displayName: "Haiku" },
];

// Les 3 identifiants REELS proposes par l'ecran de configuration (AgentSettings).
const OPUS = "claude-opus-4-8";
const SONNET = "claude-sonnet-5";
const HAIKU = "claude-haiku-4-5-20251001";

// C1 : Opus - le cas du suffixe de fenetre de contexte. C'est LE piege :
// `claude-opus-4-8[1m]` cote mesure, `claude-opus-4-8` cote persiste.
{
  const c = capaciteEffort(MESURE, OPUS);
  check(c.connu, "C1: Opus est reconnu malgre le suffixe [1m] du resolvedModel");
  check(c.supporte, "C1: Opus supporte l'effort");
  check(c.niveaux.length === 5 && c.niveaux.includes("xhigh"), "C1: Opus expose les 5 niveaux mesures");
}

// C2 : Sonnet - correspondance exacte, aucun suffixe.
{
  const c = capaciteEffort(MESURE, SONNET);
  check(c.connu && c.supporte && c.niveaux.length === 5, "C2: Sonnet reconnu, effort supporte, 5 niveaux");
}

// C3 : Haiku - le modele SANS effort. C'est le cas honnete de l'ecran : pas de
// curseur, une mention. On exige connu=true (il EST dans la mesure) et
// supporte=false : "mesure et negatif" n'est pas "inconnu".
{
  const c = capaciteEffort(MESURE, HAIKU);
  check(c.connu, "C3: Haiku est bien present dans la mesure (donc pas 'inconnu')");
  check(!c.supporte, "C3: Haiku ne supporte PAS l'effort (mesure, pas suppose)");
  check(c.niveaux.length === 0, "C3: aucun niveau propose pour un modele sans effort");
}

// C4 : un modele absent de la mesure se declare INCONNU. On ne remplit pas par
// defaut : une capacite non mesuree ne doit jamais passer pour mesuree.
{
  const c = capaciteEffort(MESURE, "claude-inexistant-9");
  check(!c.connu && !c.supporte && c.niveaux.length === 0, "C4: un modele hors mesure est declare inconnu, sans capacite inventee");
}

// C5 : FALSIFICATION. La parade doit prouver qu'elle sert a quelque chose : on
// rejoue C1-C3 avec un rapprochement par EGALITE STRICTE (le bug qu'on evite)
// et on exige la signature vicieuse annoncee - casse sur Opus, vert sur les
// deux autres. Si ce sabotage passait, c'est que C1 ne prouvait rien.
{
  const strict = (lignes, id) => {
    const l = lignes.find((m) => m.resolvedModel === id || m.value === id);
    return l ? { connu: true, supporte: l.supportsEffort === true } : { connu: false, supporte: false };
  };
  check(!strict(MESURE, OPUS).connu, "C5: l'egalite stricte ECHOUE bien sur Opus (le piege est reel)");
  check(strict(MESURE, SONNET).connu, "C5: ...alors qu'elle passe sur Sonnet");
  check(strict(MESURE, HAIKU).connu, "C5: ...et sur Haiku - 2 verts sur 3, la signature qui trompe");
}

// C6 : la normalisation ne mange que le suffixe entre crochets en fin de
// chaine, pas autre chose (un identifiant nu doit rester intact).
{
  check(normaliserId("claude-opus-4-8[1m]") === "claude-opus-4-8", "C6: le suffixe [1m] est retire");
  check(normaliserId("claude-sonnet-5") === "claude-sonnet-5", "C6: un identifiant nu reste intact");
  check(normaliserId("claude-haiku-4-5-20251001") === "claude-haiku-4-5-20251001", "C6: un identifiant date reste intact");
}

console.log(
  echecs === 0 ? "\nCAPACITES : C1-C6 = PASS (a sec, charge reelle)" : `\nCAPACITES : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
