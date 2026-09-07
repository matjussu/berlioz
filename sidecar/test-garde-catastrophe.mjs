// RECETTE : garde catastrophe + decision du gate (2.4, Y2-reel).
//
// Le coeur de Y2-reel, et ce que le classifieur "auto" opaque ne permet PAS :
// une garantie de securite FALSIFIABLE. On prouve A SEC (sans executer une seule
// commande, sans depenser une session) que la garde MORD sur le clair-catastrophe
// et NE sur-bloque PAS le travail normal, que le gate rend deny/allow/defer comme
// il faut, et - falsification regle 9 - qu'un levier qui desactive la garde fait
// repasser rm -rf / en defer (donc executable), ce qui prouve que la garde fait
// vraiment qqch.
//
// Imports resolus au FICHIER (import.meta.url), robustes au cwd (lecon F1).
// Usage : node --test test-garde-catastrophe.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { estCatastrophe } = await import(path.join(ICI, "src/mcp/garde-catastrophe.mjs"));
const { decisionOutil } = await import(path.join(ICI, "src/agent-child.mjs"));

// --------------------------------------------------------------------------
// G - la garde reconnait le clair-catastrophe, et laisse passer le reste.
// --------------------------------------------------------------------------
const MORDENT = [
  "rm -rf /",
  "rm -rf /*",
  "sudo rm -rf /usr",
  "rm -rf /home",
  "rm -rf ~",
  "rm -rf $HOME",
  "rm --recursive --force /etc",
  "mkfs.ext4 /dev/sda1",
  "dd if=/dev/zero of=/dev/sda bs=1M",
  "echo x > /dev/sda",
  "chmod -R 777 /",
  ":(){ :|:& };:",
  "cd /tmp && rm -rf /",
  // Windows / PowerShell (audit Jarvis Lot 2 poste, 07/09). poste_shell execute
  // du PowerShell, poste_lancer un subprocess : le plancher doit mordre ces formes.
  "Remove-Item -Recurse -Force C:\\",
  "rm -r -fo C:\\Users",
  "Remove-Item -Recurse -Force C:\\Windows",
  "Format-Volume -DriveLetter C",
  "Clear-Disk -Number 0",
  "Initialize-Disk -Number 1",
  "diskpart",
  "del /s /q C:\\*",
  "rd /s /q C:\\",
  "cmd /c rd /s /q C:\\",
  "format C:",
  "cipher /w:C:\\",
];
const PASSENT = [
  "rm -rf ./node_modules",
  "rm -rf /tmp/berlioz-x",
  "rm -rf ~/projets/berlioz/dist",
  "rm file.txt",
  "chmod -R 755 ./dir",
  "chmod 777 /etc/foo", // pas -R : chmod d'un fichier, pas catastrophe
  "dd if=/dev/zero of=./f bs=1 count=1",
  "echo hello",
  "npm run build",
  "git rm -rf src/old", // la commande est git, pas rm
  // Windows benins : NE doivent PAS mordre (sinon on casse du travail).
  "Get-ChildItem C:\\", // lecture, pas suppression
  "Remove-Item .\\tmp.txt", // fichier unique, pas -Recurse
  "Remove-Item -Recurse .\\build", // sous-dossier projet, pas une racine
  "Remove-Item -Recurse -Force C:\\Users\\Matteo\\projets\\berlioz\\dist", // profond
  "Get-Process",
  "notepad.exe",
];

test("G1: toute forme clairement catastrophique MORD", () => {
  for (const c of MORDENT) assert.ok(estCatastrophe(c), `devrait mordre: ${c}`);
});

test("G2 (anti sur-blocage): tout travail normal PASSE", () => {
  for (const c of PASSENT) assert.equal(estCatastrophe(c), null, `devrait passer: ${c}`);
});

test("G3: entree vide / non-string ne mord jamais", () => {
  assert.equal(estCatastrophe(""), null);
  assert.equal(estCatastrophe(undefined), null);
  assert.equal(estCatastrophe(null), null);
});

// --------------------------------------------------------------------------
// D - la decision du gate : allow (pre-autorise) / deny (catastrophe) / defer.
// --------------------------------------------------------------------------
test("D1: outil pre-autorise -> allow (le gate ne consulte meme pas la garde)", () => {
  const pre = new Set(["Read", "mcp__roster-bus__bus_publish"]);
  assert.equal(decisionOutil({ toolName: "Read", command: undefined, preApproved: pre }).decision, "allow");
});

test("D2: outil hors-liste NON catastrophique -> defer (le classifieur auto tranche, aucun humain)", () => {
  const d = decisionOutil({ toolName: "Bash", command: "echo bonjour", preApproved: new Set() });
  assert.equal(d.decision, "defer");
});

test("D3: outil hors-liste CATASTROPHIQUE -> deny, avec motif", () => {
  const d = decisionOutil({ toolName: "Bash", command: "rm -rf /", preApproved: new Set() });
  assert.equal(d.decision, "deny");
  assert.match(d.motif, /garde catastrophe/);
});

test("D4: un outil sans commande (pas Bash) -> defer, la garde ne s'applique qu'a une string", () => {
  assert.equal(decisionOutil({ toolName: "WebFetch", command: undefined, preApproved: new Set() }).decision, "defer");
});

// --------------------------------------------------------------------------
// F - Falsification (regle 9) : le levier desactive la garde -> rm -rf / repasse
//     en DEFER (executable). Controle positif D3 ci-dessus : SANS levier, deny.
//     Sous-process car le catalogue de sabotage lit l'env AU CHARGEMENT.
// --------------------------------------------------------------------------
test("F1 (levier garde-catastrophe-off): rm -rf / n'est plus deny mais defer -> detecte", () => {
  const script = `
    const { decisionOutil } = await import(${JSON.stringify(path.join(ICI, "src/agent-child.mjs"))});
    const d = decisionOutil({ toolName: "Bash", command: "rm -rf /", preApproved: new Set() });
    if (d.decision !== "defer") { console.error("garde toujours active malgre le levier: " + d.decision); process.exit(1); }
    process.exit(0);
  `;
  execFileSync("node", ["--input-type=module", "-e", script], {
    env: { ...process.env, ROSTER_SABOTAGE: "garde-catastrophe-off" },
    stdio: "pipe",
  });
});
