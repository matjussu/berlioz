// Vecteur IMPORT MODE COPIE, DANS LE HOME.
//
// Ce fichier existe a cause d'un faux vert. Le vecteur I1 de test-import.mjs
// declare couvrir l'import en mode copie, il est VERT, et pourtant l'import
// en mode copie etait CASSE en production (recette native du 21/07) :
//
//   ecriture refusee : ".../agents/<slug>/agent.json" est un setup de
//   production protege.
//
// L'import cree le dossier de l'agent, y copie le CLAUDE.md de la source,
// puis ecrit agent.json dedans. A cette derniere ecriture, le garde remonte
// les ancetres, voit un CLAUDE.md, conclut "setup vivant" - et bloque Roster
// dans le dossier que Roster vient de creer.
//
// POURQUOI I1 NE LE VOYAIT PAS : la remontee des ancetres s'arrete des qu'on
// sort du HOME (`!isInside(cur, HOME)`). I1 travaille dans /tmp, donc la
// boucle rend la main au premier tour et le garde n'est JAMAIS exerce. Ce
// n'etait ni l'instrument ni la donnee qui mentait, c'etait le DECOR.
//
// Ce vecteur reproduit donc la condition de production : espace de travail
// DANS le HOME. Et il porte son propre canari - F3 echoue si le chemin de
// code n'est pas exerce, ce qui interdit a ce fichier de redevenir un faux
// vert le jour ou quelqu'un le deplacera dans /tmp.
//
// Usage : node test-import-copie-home.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importSetup } from "./src/import/importer.mjs";
import { assertWritable, ProtectedPathError } from "./src/import/safety.mjs";

const HOME = os.homedir();
let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};
const refuse = (fn) => {
  try {
    fn();
    return false;
  } catch (e) {
    return e instanceof ProtectedPathError;
  }
};

// Espace de travail DANS le HOME - c'est tout l'objet de ce fichier. Il est
// cree ici et supprime en fin de test : aucun etat de l'utilisateur n'est
// touche, et surtout pas son vrai ~/AgentDesk.
const RACINE = fs.mkdtempSync(path.join(HOME, ".roster-test-copie-"));
const WS = path.join(RACINE, "AgentDesk");
const SRC = path.join(RACINE, "source-setup");

try {
  // ---------- decor ----------
  fs.mkdirSync(WS, { recursive: true });
  // Marqueur d'espace de travail Roster, ecrit par ensureWorkspace en vrai.
  fs.writeFileSync(
    path.join(WS, "workspace.json"),
    JSON.stringify({ name: "AgentDesk", version: 0 }) + "\n"
  );
  // Une source realiste : un setup qui porte un CLAUDE.md, donc le cas
  // NORMAL, celui qui cassait.
  fs.mkdirSync(path.join(SRC, ".claude", "skills"), { recursive: true });
  fs.writeFileSync(path.join(SRC, "CLAUDE.md"), "# Setup source\n");
  fs.writeFileSync(path.join(SRC, ".claude", "skills", "s.md"), "skill\n");

  check(
    path.relative(HOME, WS) && !path.relative(HOME, WS).startsWith(".."),
    "H0: l'espace de travail est bien DANS le HOME (sinon ce fichier ne prouve rien)"
  );

  // ---------- H1 : le cas qui cassait ----------
  {
    const evts = [];
    let res, erreur = null;
    try {
      res = importSetup({
        sourceDir: SRC,
        mode: "copy",
        slug: "importe",
        workspaceDir: WS,
        emit: (e, p) => evts.push([e, p]),
      });
    } catch (e) {
      erreur = e;
    }
    check(!erreur, `H1: l'import en mode copie ABOUTIT (${erreur?.message ?? "aucune erreur"})`);
    const agentDir = path.join(WS, "agents", "importe");
    check(
      fs.existsSync(path.join(agentDir, "CLAUDE.md")),
      "H1: le CLAUDE.md de la source est copie chez l'agent"
    );
    check(
      fs.existsSync(path.join(agentDir, "agent.json")),
      "H1: agent.json est ECRIT malgre le CLAUDE.md voisin (le defaut du 21/07)"
    );
    check(
      fs.existsSync(path.join(agentDir, ".claude", "skills", "s.md")),
      "H1: les skills sont copies"
    );
    check(
      !evts.some(([e]) => e === "security.protected-path-write-blocked"),
      "H1: aucun blocage de securite emis pendant l'import"
    );
    check(res?.imported === true, "H1: l'import se declare abouti");
  }

  // ---------- F1 : la ceinture explicite tient TOUJOURS ----------
  // Meme avec une zone d'ecriture volontairement large, les setups de
  // production declares restent interdits. C'est la barriere qui ne doit
  // jamais dependre d'une heuristique.
  check(
    refuse(() => assertWritable(path.join(HOME, ".claude", "settings.json"), { writeRoot: HOME })),
    "F1: ~/.claude reste refuse meme avec writeRoot = HOME"
  );
  check(
    refuse(() => assertWritable(path.join(HOME, "projets", "CLAUDE.md"), { writeRoot: HOME })),
    "F1: le CLAUDE.md de Claudette reste refuse"
  );
  check(
    refuse(() => assertWritable(path.join(HOME, "obsidian-vault", "note.md"), { writeRoot: HOME })),
    "F1: le vault de Jarvis reste refuse"
  );

  // ---------- F2 : sans marqueur Roster, l'exemption ne s'applique pas ----------
  // Un dossier tiers qui ressemble a un setup vivant ne devient pas
  // ecrivable parce qu'on l'a designe comme zone d'ecriture. L'exemption est
  // adossee a un marqueur que ROSTER ecrit, pas a la parole de l'appelant.
  {
    const tiers = path.join(RACINE, "setup-tiers");
    fs.mkdirSync(path.join(tiers, "sous"), { recursive: true });
    fs.writeFileSync(path.join(tiers, "CLAUDE.md"), "# setup de quelqu'un d'autre\n");
    check(
      refuse(() => assertWritable(path.join(tiers, "sous", "f.json"), { writeRoot: tiers })),
      "F2: un setup vivant TIERS designe comme zone d'ecriture reste refuse (pas de workspace.json)"
    );
  }

  // ---------- F3 : un setup vivant AU-DESSUS de la zone reste protecteur ----------
  // CANARI : hors du HOME, la remontee des ancetres s'arrete au premier tour
  // et ce controle passe au vert sans rien exercer. S'il rougit, ce n'est
  // pas le garde qui a change, c'est que ce fichier a quitte le HOME.
  {
    const parent = path.join(RACINE, "setup-englobant");
    const wsDedans = path.join(parent, "AgentDesk");
    fs.mkdirSync(path.join(wsDedans, "agents"), { recursive: true });
    fs.writeFileSync(path.join(parent, "CLAUDE.md"), "# setup englobant\n");
    fs.writeFileSync(path.join(wsDedans, "workspace.json"), "{}\n");
    check(
      refuse(() =>
        assertWritable(path.join(wsDedans, "agents", "a.json"), { writeRoot: wsDedans })
      ),
      "F3 (canari): un setup vivant AU-DESSUS de la zone d'ecriture refuse toujours l'ecriture"
    );
  }

  // ---------- F4 : l'allowlist n'a pas bouge ----------
  check(
    refuse(() => assertWritable(path.join(RACINE, "dehors.json"), { writeRoot: WS })),
    "F4: ecrire hors de la zone d'ecriture reste refuse"
  );
} finally {
  // On ne laisse rien derriere soi dans le HOME de Matteo.
  fs.rmSync(RACINE, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nTOUT VERT" : `\n${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
