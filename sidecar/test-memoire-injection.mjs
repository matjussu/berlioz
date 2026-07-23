// Vecteur MEMOIRE ACTIVE (a sec) : l'index MEMORY.md d'un agent arrive-t-il
// REELLEMENT dans les options de session du SDK ?
//
// Le defaut du 23/07 : l'import ne copiait aucune memoire, et la session n'en
// lisait aucune. Corriger la copie seule aurait produit le pire des deux -
// des fichiers de memoire bien presents sur le disque, un agent toujours
// amnesique, et un rapport d'import qui annonce "memoire reprise". On teste
// donc l'ACTIVATION, pas la presence.
//
// A SEC grace a buildSessionOptions, fonction pure : prouver que l'index
// atteint query() ne coute pas une session. Le vecteur e2e
// (test-memoire-e2e.mjs) prouve la suite - que l'agent s'en SERT.
//
// GARDE ANTI-PREUVE-DEGENEREE : chaque controle verifie d'abord que son
// decor porte quelque chose. Un jeton vide serait cherche dans un texte
// quelconque et trouve partout ; le vecteur passerait au vert en ne prouvant
// rien - exactement le digest de la chaine vide du 20/07.
//
// Usage : node test-memoire-injection.mjs
//   ROSTER_SABOTAGE=memoire-non-injectee node test-memoire-injection.mjs -> ROUGE

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { PLAFOND_INDEX } from "./src/memory/injection.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const base = {
  mySlug: "nora",
  peerLine: "aucun autre agent sur le bus pour l'instant.",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: () => {},
  buildEnv: () => ({}),
  onStderr: () => {},
};

const RACINE = fs.mkdtempSync(path.join(os.tmpdir(), "memoire-inject-"));
const append = (agentDir) =>
  buildSessionOptions({ ...base, agentDir }).systemPrompt.append;

/** Un agent avec une memoire a l'emplacement demande. Rend le jeton pose. */
function agentAvecMemoire(nom, rel, { contenu } = {}) {
  const dir = path.join(RACINE, nom);
  const memDir = path.join(dir, rel);
  fs.mkdirSync(memDir, { recursive: true });
  const jeton = `JETON-${crypto.randomUUID()}`;
  const texte =
    contenu ?? `# Index\n\n- [Regle](regle.md) - le jeton de recette est ${jeton}.\n`;
  fs.writeFileSync(path.join(memDir, "MEMORY.md"), texte);
  return { dir, jeton, texte, memDir };
}

try {
  // ---------- M1 : l'index d'un agent natif ou importe en copie ----------
  {
    const { dir, jeton, texte } = agentAvecMemoire("natif", "memory");
    // decor : sans ces deux controles, M1 chercherait une chaine vide.
    check(texte.includes(jeton) && jeton.length > 10, "M1 (decor): le fixture porte un jeton non vide");
    check(
      fs.statSync(path.join(dir, "memory", "MEMORY.md")).size > 0,
      "M1 (decor): l'index existe et n'est pas vide"
    );
    const a = append(dir);
    check(a.includes(jeton), "M1: le jeton de l'index MEMORY.md arrive dans le prompt systeme");
    check(a.includes("memory/"), "M1: le bloc dit ou sont les notes completes");
  }

  // ---------- M2 : mode reference (le dossier de travail EST le setup) ----------
  {
    const { dir, jeton } = agentAvecMemoire("reference", path.join(".claude", "memory"));
    const a = append(dir);
    check(a.includes(jeton), "M2: la memoire en .claude/memory est injectee (mode reference)");
  }

  // ---------- M3 : la racine memory/ prime sur .claude/memory ----------
  // Un agent importe en mode copie a les deux : sa memoire Roster, et celle
  // du setup d'origine s'il en portait une. C'est la sienne qui compte.
  {
    const { dir, jeton } = agentAvecMemoire("les-deux", "memory");
    fs.mkdirSync(path.join(dir, ".claude", "memory"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".claude", "memory", "MEMORY.md"),
      "# Index de l'ancien setup\n- JETON-AUTRE-SETUP\n"
    );
    const a = append(dir);
    check(a.includes(jeton), "M3: memory/ est l'index retenu quand les deux existent");
    check(!a.includes("JETON-AUTRE-SETUP"), "M3: le second index n'est PAS injecte en plus");
  }

  // ---------- M4 : rien a injecter => aucun bloc fabrique ----------
  {
    const vide = path.join(RACINE, "sans-memoire");
    fs.mkdirSync(vide, { recursive: true });
    const a = append(vide);
    check(!a.includes("MEMOIRE PROCEDURALE"), "M4: sans memoire, aucun bloc memoire n'est fabrique");
    check(a.includes('Tu es l\'agent "nora"'), "M4: l'append d'origine (identite) est intact");
    check(a.includes("bus_publish"), "M4: l'append d'origine (bus) est intact");
  }
  {
    const { dir } = agentAvecMemoire("index-vide", "memory", { contenu: "   \n\n" });
    const a = append(dir);
    check(
      !a.includes("MEMOIRE PROCEDURALE"),
      "M4: un index VIDE ne produit pas une section qui aurait l'air d'une memoire"
    );
  }

  // ---------- M5 : la coupe est ANNONCEE, jamais muette ----------
  {
    const gros = "# Index\n" + "- note de remplissage\n".repeat(4000);
    const { dir } = agentAvecMemoire("gros-index", "memory", { contenu: gros });
    check(
      Buffer.byteLength(gros) > PLAFOND_INDEX,
      "M5 (decor): le fixture depasse reellement le plafond"
    );
    const a = append(dir);
    check(a.includes("COUPE"), "M5: la troncature de l'index est annoncee dans le bloc");
    check(
      a.includes(String(Buffer.byteLength(gros))),
      "M5: la taille reelle de l'index est dite (on sait ce qui manque)"
    );
  }

  // ---------- M6 : le contrat de session n'a pas bouge ----------
  // La memoire s'AJOUTE. Si elle deplacait quoi que ce soit d'autre, on aurait
  // paye la memoire avec une regression silencieuse ailleurs.
  {
    const { dir } = agentAvecMemoire("contrat", "memory");
    const o = buildSessionOptions({
      ...base,
      agentDir: dir,
      model: "claude-opus-4-8",
      effort: "high",
      resumeSessionId: "s-42",
    });
    check(o.settingSources?.includes("project"), "M6: settingSources project (CLAUDE.md projet) preserve");
    check(o.permissionMode === "default", "M6: permissionMode 'default' preserve (gate systematique)");
    check(Boolean(o.mcpServers?.["roster-bus"]), "M6: roster-bus toujours monte");
    check(Boolean(o.hooks?.PreToolUse), "M6: le hook PreToolUse est toujours arme");
    check(o.model === "claude-opus-4-8", "M6: le modele n'a pas bouge");
    check(o.effort === "high", "M6: l'effort n'a pas bouge");
    check(o.resume === "s-42", "M6: la reprise de session est preservee");
    check(o.cwd === dir, "M6: le dossier de travail n'a pas bouge");
  }
} finally {
  fs.rmSync(RACINE, { recursive: true, force: true });
}

console.log(
  echecs === 0 ? "\nMEMOIRE ACTIVE : M1-M6 = PASS (a sec)" : `\nMEMOIRE ACTIVE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
