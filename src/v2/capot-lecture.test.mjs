import assert from "node:assert/strict";
import test from "node:test";
import { motsDeCommande, nomFichier, taille } from "./capot-lecture.ts";

test("la commande se lit une option par ligne, sans recopier la consigne", () => {
  assert.deepEqual(motsDeCommande(["/bin/claude", "--name", "a", "--append-system-prompt", "Tu es a.", "--strict-mcp-config", "--model", "haiku"], "Tu es a."), [
    "/bin/claude",
    "--name a",
    "--append-system-prompt (the instructions, above)",
    "--strict-mcp-config",
    "--model haiku",
  ]);
});

test("un fichier de type inconnu garde son nom", () => {
  assert.equal(nomFichier({ chemin: "/a/CLAUDE.md", type: "Project", taille: 1 }), "Rules of the folder");
  assert.equal(nomFichier({ chemin: "/a/regle.md", type: "Neuf", taille: 1 }), "regle.md");
  assert.equal(nomFichier({ chemin: "/a/regle.md", type: null, taille: 1 }), "regle.md");
});

test("tailles", () => {
  assert.deepEqual([812, 4300, 31000].map(taille), ["812 bytes", "4.2 KB", "30 KB"]);
});
