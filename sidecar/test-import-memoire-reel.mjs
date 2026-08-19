// RECETTE E2E : un import REEL de MON setup demarre un agent avec sa memoire
// ACTIVE (phase 1 de la migration, ordre 2026-08-19-0805).
//
// Ce que test-memoire-injection prouve DEJA (a sec, sur un decor synthetique) :
// que l'index atteint buildSessionOptions. Ce que test-memoire-e2e prouve (SDK
// reel, decor synthetique a jeton) : que l'agent s'en SERT. Ce fichier ajoute
// le maillon manquant nomme par l'ordre : le meme, mais sur MON setup COMPLET
// et REEL, importe de bout en bout, pas un decor fabrique.
//
// GARANTIE DE CONDUITE : mon setup vivant n'est JAMAIS mute. L'import est en
// mode COPY (source lue en lecture seule), la cible est un workspace JETABLE,
// et R1 prouve par empreinte que mon magasin harnais source est identique
// avant/apres. Aucune session SDK, aucun pont, aucun port : fs + construction
// d'objet, donc lancable pendant que 8790 sert la prod.
//
// SUR LA FALSIFICATION PAR LEVIER (regle 9). `sabotage.mjs:14` lit
// ROSTER_SABOTAGE UNE FOIS au chargement du module (const active = new Set...),
// pas a chaque appel. Un sous-test qui poserait process.env APRES l'import ne
// declencherait donc RIEN : le levier doit etre pose au LANCEMENT du process.
// F3 le fait donc dans un sous-process. Les falsifications physiques que
// l'ordre nomme (MEMORY.md vide, lien casse) relisent le disque a chaque appel
// de blocMemoire : elles, marchent en direct (F1, F2).
//
// Usage : node --test test-import-memoire-reel.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { importSetup } from "./src/import/importer.mjs";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { blocMemoire } from "./src/memory/injection.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
// Mon setup vivant. Lu en COPY, jamais ecrit.
const SOURCE = "/home/matteo_linux/projets";
// Mon magasin harnais hors-source (celui que Claude Code injecte a chaque
// session), pour prouver qu'il est intact apres l'import.
const HARNAIS = "/home/matteo_linux/.claude/projects/-home-matteo-linux-projets/memory";

/** Empreinte d'un arbre : chemins tries + contenu. Detecte toute mutation. */
function empreinte(dir) {
  const h = crypto.createHash("sha256");
  const walk = (d) => {
    for (const nom of fs.readdirSync(d).sort()) {
      const p = path.join(d, nom);
      const st = fs.lstatSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) {
        h.update(p);
        h.update(fs.readFileSync(p));
      }
    }
  };
  walk(dir);
  return h.digest("hex");
}

/** buildSessionOptions avec des bouchons legers pour tout ce qui n'est PAS la
 *  memoire : on mesure l'append reellement remis a la session. */
function appendDeSession(agentDir) {
  const opts = buildSessionOptions({
    agentDir,
    mySlug: "cobaye-import",
    peerLine: "(recette : pas de pair)",
    tools: [],
    busServer: {},
    preToolUseGate: () => {},
    rappelHook: null,
    buildEnv: () => ({}),
    onStderr: () => {},
    resumeSessionId: null,
    model: null,
    effort: null,
    serveursMcp: {},
    strictMcp: false,
    outilsProjet: false,
  });
  return opts.systemPrompt.append;
}

// Etat partage entre sous-tests (import fait une fois).
const empreinteHarnaisAvant = empreinte(HARNAIS);
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "import-memoire-reel-"));
const res = importSetup({
  sourceDir: SOURCE,
  slug: "cobaye-import",
  mode: "copy",
  workspaceDir: WS,
});
const agentDir = res.agent_dir;

test.after(() => fs.rmSync(WS, { recursive: true, force: true }));

// --------------------------------------------------------------------------
// R - L'import reel, et la memoire qui atteint les options.
// --------------------------------------------------------------------------
test("R0: import COPY de mon setup reel vers un workspace JETABLE", () => {
  assert.ok(res.imported, "l'import a echoue");
  assert.ok(agentDir && fs.existsSync(agentDir), "agent_dir absent");
  // Mes DEUX magasins sont vus a l'inventaire, avec leurs notes reelles.
  const mem = res.inventory?.memory ?? [];
  const harnais = mem.find((m) => m.origine === "harnais");
  const projet = mem.find((m) => m.origine === "projet");
  assert.ok(harnais && harnais.notes > 0 && harnais.index, `magasin harnais absent/vide (${JSON.stringify(harnais)})`);
  assert.ok(projet && projet.notes > 0 && projet.index, `magasin projet absent/vide (${JSON.stringify(projet)})`);
  // Et il est REELLEMENT sur le disque de l'agent, non vide.
  const idx = path.join(agentDir, "memory", "MEMORY.md");
  assert.ok(fs.existsSync(idx) && fs.readFileSync(idx, "utf8").trim().length > 0, "MEMORY.md importe vide");
});

test("R1 (ZERO mutation): mon magasin harnais source est INCHANGE apres l'import", () => {
  // Deux preuves independantes de l'immuabilite de la source.
  // (a) l'empreinte que JE calcule, avant/apres :
  assert.equal(
    empreinte(HARNAIS),
    empreinteHarnaisAvant,
    "l'import a MODIFIE ma memoire source - interdit (mode copy = source read-only)"
  );
  // (b) la preuve que l'import produit lui-meme (I3) : empreinte figee
  //     avant/apres l'operation, source_untouched.
  assert.equal(res.source_untouched, true, "l'import ne declare pas la source intacte");
  assert.equal(res.fingerprint_before, res.fingerprint_after, "l'empreinte source de l'import a bouge");
});

test("R2 (activation, temoin): l'index de MA memoire atteint les options de session", () => {
  const append = appendDeSession(agentDir);
  // Temoin anti-degenere : il y a bien un append, et il porte le bloc memoire.
  assert.ok(append && append.length > 200, "append vide ou trop court");
  assert.match(append, /MEMOIRE PROCEDURALE/, "le bloc memoire n'est pas dans l'append");
  // Contenu REEL de mon MEMORY.md harnais (pas un decor) : la premiere entree
  // de mon index et la presence de notes feedback_.
  assert.match(
    append,
    /user_matteo_profile|Matteo - Profil/,
    "l'index harnais REEL n'a pas atteint l'append"
  );
  assert.match(append, /feedback_/, "aucune note feedback_ de mon index dans l'append");
});

test("R3: le sous-magasin (memoire projet) est injecte et NOMME, pas fondu", () => {
  // L'import depose le second magasin sous memory/projet/ (cf import/memoire.mjs).
  const sousDir = path.join(agentDir, "memory", "projet");
  assert.ok(fs.existsSync(sousDir), `sous-magasin projet non depose (${sousDir})`);
  const append = appendDeSession(agentDir);
  assert.match(append, /sous-magasin/, "le bloc n'annonce aucun sous-magasin");
  assert.match(append, /magasins DISTINCTS/, "le bloc ne dit pas que les magasins sont distincts");
});

test("R4: mon CLAUDE.md est copie dans l'agent (charge par settingSources project)", () => {
  const claude = path.join(agentDir, "CLAUDE.md");
  assert.ok(fs.existsSync(claude), "CLAUDE.md pas copie dans l'agent");
  assert.match(fs.readFileSync(claude, "utf8"), /Claudette/, "le CLAUDE.md copie n'est pas le mien");
});

test("R5: agent_journal et les notes feedback_ sont importes comme fichiers OUVRABLES", () => {
  // L'index injecte NOMME les notes ; leur CONTENU est ouvert a la demande.
  // La preuve que la memoire est complete est donc que ces fichiers sont bien
  // sur le disque de l'agent, pas seulement cites. Bord 3 : agent_journal.md
  // (journal narratif) EST importe - a ne pas confondre avec le journal du
  // vault (05-Journal), qui vient par le connecteur obsidian-vault (phase 2),
  // PAS par l'import.
  const feedbackHarnais = fs
    .readdirSync(path.join(agentDir, "memory"))
    .filter((n) => n.startsWith("feedback_")).length;
  assert.ok(feedbackHarnais > 10, `trop peu de notes feedback_ importees (${feedbackHarnais})`);
  assert.ok(
    fs.existsSync(path.join(agentDir, "memory", "projet", "agent_journal.md")),
    "agent_journal.md (journal narratif) n'a pas ete importe"
  );
});

// --------------------------------------------------------------------------
// F - Falsification (regle 9). On casse la reprise et on EXIGE le rouge.
// --------------------------------------------------------------------------
test("F1 (MEMORY.md VIDE): l'index disparait de l'append - amnesie detectee", () => {
  const idx = path.join(agentDir, "memory", "MEMORY.md");
  const sauve = fs.readFileSync(idx, "utf8");
  // temoin : avant sabotage, l'index EST la (sinon F1 serait vrai a vide).
  assert.match(appendDeSession(agentDir), /user_matteo_profile|Matteo - Profil/);
  fs.writeFileSync(idx, "");
  try {
    assert.doesNotMatch(
      appendDeSession(agentDir),
      /user_matteo_profile|Matteo - Profil/,
      "MEMORY.md vide mais l'index apparait encore : la recette ne mesure pas l'injection"
    );
  } finally {
    fs.writeFileSync(idx, sauve);
  }
  // et il REVIENT une fois restaure (temoin inverse).
  assert.match(appendDeSession(agentDir), /user_matteo_profile|Matteo - Profil/);
});

test("F2 (dossier memoire ABSENT = lien casse): aucun bloc memoire", () => {
  const memDir = path.join(agentDir, "memory");
  const off = memDir + ".off";
  fs.renameSync(memDir, off);
  try {
    assert.equal(
      blocMemoire(agentDir),
      null,
      "dossier memoire absent mais un bloc est quand meme injecte"
    );
    const append = appendDeSession(agentDir);
    assert.doesNotMatch(append, /MEMOIRE PROCEDURALE/, "bloc memoire present sans dossier memoire");
  } finally {
    fs.renameSync(off, memDir);
  }
});

test("F3 (levier ROSTER_SABOTAGE=memoire-non-injectee, en sous-process): bloc null", () => {
  // Le levier se pose au LANCEMENT (sabotage.mjs lit l'env au chargement).
  const script = `
    import { blocMemoire } from ${JSON.stringify(path.join(ICI, "src/memory/injection.mjs"))};
    const bloc = blocMemoire(${JSON.stringify(agentDir)});
    if (bloc !== null) { console.error("bloc NON nul sous sabotage"); process.exit(1); }
    process.exit(0);
  `;
  // sous levier : doit rendre null (exit 0).
  execFileSync("node", ["--input-type=module", "-e", script], {
    env: { ...process.env, ROSTER_SABOTAGE: "memoire-non-injectee" },
    stdio: "pipe",
  });
  // temoin inverse : SANS levier, le meme sous-process rend un bloc non nul.
  const scriptTemoin = `
    import { blocMemoire } from ${JSON.stringify(path.join(ICI, "src/memory/injection.mjs"))};
    const bloc = blocMemoire(${JSON.stringify(agentDir)});
    if (bloc === null) { console.error("bloc nul SANS sabotage"); process.exit(1); }
    process.exit(0);
  `;
  execFileSync("node", ["--input-type=module", "-e", scriptTemoin], {
    env: { ...process.env, ROSTER_SABOTAGE: "" },
    stdio: "pipe",
  });
});
