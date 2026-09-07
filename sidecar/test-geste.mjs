// VECTEUR test-geste (Lot 2). G2 (journal AVANT le geste, refus si le journal
// echoue) + garde catastrophe PLANCHER sur shell. Fonctions pures, falsifiables
// a sec.
//   - poste-journal-coupe : journalAvantGeste echoue -> decisionGeste refuse ->
//     l'assertion "journal ok => geste execute" ROUGIT.
//   - garde-catastrophe-off (levier existant) : le garde shell est desarme -> une
//     commande catastrophique passerait (couvert par l'assertion garde ci-dessous).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decisionGeste, VERBES_WINDOWS } from "./src/poste/geste.mjs";
import { journalAvantGeste, lireJournalPoste } from "./src/poste/journal.mjs";

// --- garde catastrophe PLANCHER sur shell ET lancer (decision Matteo). Formes
//     Linux ET Windows/PowerShell (audit Jarvis 07/09). FALSIFIE par
//     garde-catastrophe-off. ---
const refuse = (commande, verbe = "shell") =>
  decisionGeste({ verbe, commande, journalAvant: { ok: true } }).executer === false;
const passe = (commande, verbe = "shell") =>
  decisionGeste({ verbe, commande, journalAvant: { ok: true } }).executer === true;
{
  // Linux (deja couvert)
  assert.ok(refuse("rm -rf /"), "rm -rf / refuse");
  // Windows/PowerShell : les 7 formes de l'audit DOIVENT etre refusees
  for (const c of [
    "Remove-Item -Recurse -Force C:\\",
    "rm -r -fo C:\\Users",
    "Format-Volume -DriveLetter C",
    "Clear-Disk -Number 0",
    "diskpart",
    "del /s /q C:\\*",
    "rd /s /q C:\\",
  ]) {
    assert.ok(refuse(c), `catastrophe Windows refusee : ${c} (falsifie par garde-catastrophe-off)`);
  }
  // et par le verbe lancer (une commande lancee est une commande)
  assert.ok(refuse("cmd /c rd /s /q C:\\", "lancer"), "lancer 'cmd /c rd /s /q C:\\' refuse");
  assert.ok(refuse("Remove-Item -Recurse -Force C:\\Windows", "lancer"), "lancer suppression racine refuse");

  // FAUX POSITIFS interdits : ces formes DOIVENT passer (sinon on casse du travail)
  for (const c of ["Get-ChildItem C:\\", "Remove-Item .\\tmp.txt", "Remove-Item -Recurse .\\build", "Get-Process", "notepad.exe"]) {
    assert.ok(passe(c), `commande benigne doit passer : ${c}`);
  }
  assert.ok(passe("notepad.exe", "lancer"), "lancer benin passe");
  // un verbe non-commande n'a pas de garde
  assert.equal(decisionGeste({ verbe: "fenetres", journalAvant: { ok: true } }).executer, true);
  assert.ok(VERBES_WINDOWS.has("saisir") && VERBES_WINDOWS.has("shell"));
  console.log("OK garde catastrophe (Linux + Windows, shell + lancer)");
}

// --- G2 : journal AVANT le geste. FALSIFIE par poste-journal-coupe. ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-g2-"));
  try {
    const j = journalAvantGeste(dir, { slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=1" });
    const d = decisionGeste({ verbe: "saisir", journalAvant: j });
    assert.equal(d.executer, true,
      "G2 : journal ecrit AVANT -> le geste s'execute (falsifie par poste-journal-coupe)");
    const lu = lireJournalPoste(dir);
    assert.ok(lu.length >= 1 && lu[0].slug === "jarvis" && lu[0].avant === true,
      "l'intention est consignee AVANT (attribution slug imposee)");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("OK G2 journal-avant");
}

// --- refus explicite si le journal a echoue (independant du levier) ---
{
  const d = decisionGeste({ verbe: "saisir", journalAvant: { ok: false, raison: "disque plein" } });
  assert.equal(d.executer, false, "journal en echec -> geste refuse");
  assert.ok(/G2/.test(d.raison), "la raison cite G2");
  console.log("OK refus si journal echoue");
}

console.log("\ntest-geste : TOUT VERT");
