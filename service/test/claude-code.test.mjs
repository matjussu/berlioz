import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sensOutil } from "../src/harnais/sens-outil.mjs";
import { estInterruption, lignesNeuves, lireJauge, reglagesAgent, texteTapable, traduire } from "../src/harnais/claude-code.mjs";

test("reglages generes : tous les signaux du contrat, ligne d'etat devant celle de l'utilisateur", () => {
  const r = reglagesAgent({ node: "/n/node", signal: "/un dossier/l'app/s.cjs", ligneEtat: { type: "command", command: "bash a.sh", padding: 2 } });
  for (const nom of ["SessionStart", "UserPromptSubmit", "PreToolUse", "Stop", "Notification", "PermissionRequest", "SessionEnd"]) {
    const [h] = r.hooks[nom][0].hooks;
    assert.deepEqual([h.command, h.args, h.async], ["/n/node", ["/un dossier/l'app/s.cjs"], undefined], nom);
  }
  assert.equal(r.hooks.Notification[0].matcher, "idle_prompt");
  assert.equal(r.hooks.PostToolUse[0].hooks[0].async, true);
  assert.equal(r.statusLine.padding, 2);
  assert.equal(r.statusLine.command, `'/n/node' '/un dossier/l'\\''app/s.cjs' ligne-etat`);
});

test("message d'un autre agent : auteur et debut sans l'enveloppe", () => {
  const s = traduire({ hook_event_name: "UserPromptSubmit", prompt: '<cross-session-message from="uds:/x.sock" from-name="essai-d" from-mode="prompting">\nAjoute aussi abricots' });
  assert.deepEqual(s, { signal: "message", auteur: "essai-d", debut: "Ajoute aussi abricots" });
  assert.equal(traduire({ hook_event_name: "UserPromptSubmit", prompt: "Bonjour" }).auteur, "utilisateur");
});

test("SendMessage porte son destinataire ; signal inconnu ignore", () => {
  const s = traduire({ hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_input: { to: "essai-b", message: "Salut" } });
  assert.deepEqual(s, { signal: "outil", outil: "SendMessage", sens: "ecriture", vers: "essai-b", debut: "Salut" });
  assert.equal(traduire({ hook_event_name: "PreCompact" }), null);
});

test("jauge lue sur la vraie ligne d'etat", () => {
  const lignes = fs.readFileSync(new URL("./donnees/permission-2.1.358.jsonl", import.meta.url), "utf8").trim().split("\n")
    .map((l) => JSON.parse(l)).filter((l) => l.genre === "ligne-etat").map((l) => lireJauge(l.charge));
  assert.deepEqual(lignes[0], { contexte_pct: null, modele: "Haiku 5.5", effort: "medium", quota: null });
  const d = lignes.at(-1);
  assert.equal(d.contexte_pct, 8);
  assert.equal(typeof d.quota.cinq_heures_pct, "number");
  assert.equal(typeof d.quota.semaine_pct, "number");
});

test("un texte ecrit a l'agent ne porte aucune touche de commande", () => {
  assert.equal(texteTapable("a\r\nb\x1b[A\x03c\td\x7f"), "a\nb[Ac    d");
});

test("interruption : le message de l'utilisateur, pas le meme texte cite", () => {
  const bloc = { type: "text", text: "[Request interrupted by user for tool use]" };
  assert.equal(estInterruption(JSON.stringify({ type: "user", message: { content: [bloc] } })), true);
  assert.equal(estInterruption(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: bloc.text }] } })), false);
  assert.equal(estInterruption(JSON.stringify({ type: "assistant", message: { content: [bloc] } })), false);
});

test("lignes neuves : une ligne en cours d'ecriture attend sa fin", () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-")), "c.jsonl");
  assert.deepEqual(lignesNeuves(f, 0), [[], 0]);
  fs.writeFileSync(f, "un\ndé");
  assert.deepEqual(lignesNeuves(f, 0), [["un"], 3]);
  fs.appendFileSync(f, "ux\n");
  assert.deepEqual(lignesNeuves(f, 3), [["déux"], 9]);
});

test("sens d'un geste : lecture, ecriture dans le doute, delegation, commit", () => {
  const bash = (command) => sensOutil("Bash", { command });
  assert.deepEqual(["Read", "Edit", "Task", "mcp__x__y"].map((o) => sensOutil(o)), ["lecture", "ecriture", "delegation", "ecriture"]);
  assert.equal(sensOutil("Read", {}, { sousAgent: true }), "delegation");
  for (const c of ["ls -la", "cd /x && git -C /y status", "FOO=1 /usr/bin/cat a"]) assert.equal(bash(c), "lecture", c);
  for (const c of ["ls > a", "git push", "npm test", "", "ls\nrm a"]) assert.equal(bash(c), "ecriture", c);
  for (const c of ["git add a\ngit commit -m 'x > y'", "git -C /x commit", "gh pr merge 3"]) assert.equal(bash(c), "commit", c);
  assert.equal(bash('echo "git commit"'), "lecture");
});
