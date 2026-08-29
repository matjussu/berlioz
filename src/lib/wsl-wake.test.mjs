// Vecteur WAKE WSL (Lot 3.1) : la commande de reveil que l'app enverra MATCHE
// la capacite Tauri qui l'autorise. Sinon Tauri rejette le wake au scope, EN
// SILENCE - et l'app resterait "moteur injoignable" sans qu'on sache pourquoi.
// Ce test lie les deux sources (src/lib/wsl-wake.mjs et
// src-tauri/capabilities/default.json) pour qu'une derive rougisse tout de suite.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WAKE_SCRIPT, WAKE_ARGS, WAKE_CMD, WAKE_REF } from "./wsl-wake.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const CAPA = path.join(ICI, "..", "..", "src-tauri", "capabilities", "default.json");

function entreeWake() {
  const capa = JSON.parse(fs.readFileSync(CAPA, "utf8"));
  const exec = capa.permissions.find(
    (p) => typeof p === "object" && p.identifier === "shell:allow-execute"
  );
  assert.ok(exec, "la capacite declare shell:allow-execute");
  const e = exec.allow.find((a) => a.name === WAKE_REF);
  assert.ok(e, `la capacite autorise la commande "${WAKE_REF}"`);
  return e;
}

test("la capacite autorise wsl.exe avec le prefixe attendu", () => {
  const e = entreeWake();
  assert.equal(e.cmd, WAKE_CMD, "cmd = wsl.exe");
  // Les 3 premiers args sont des litteraux exacts, le 4e un validator.
  assert.deepEqual(e.args.slice(0, 3), WAKE_ARGS.slice(0, 3), "prefixe -e bash -lc");
  assert.equal(typeof e.args[3]?.validator, "string", "le 4e arg est un validator");
});

test("le validator de la capacite MATCHE la commande wake reelle (pas de derive)", () => {
  const e = entreeWake();
  const re = new RegExp(e.args[3].validator);
  // WAKE_ARGS[3] === WAKE_SCRIPT : c'est exactement ce que l'app enverra.
  assert.equal(WAKE_ARGS[3], WAKE_SCRIPT);
  assert.ok(
    re.test(WAKE_SCRIPT),
    `le script wake doit passer le scope Tauri.\n  script=${WAKE_SCRIPT}\n  regex=${e.args[3].validator}`
  );
});

test("le validator REJETTE une commande arbitraire (garde tendue, pas .*)", () => {
  const e = entreeWake();
  const re = new RegExp(e.args[3].validator);
  // Falsification : si le validator etait laxiste (.*), ces commandes
  // dangereuses passeraient. On exige qu'elles soient REFUSEES - c'est ce qui
  // fait que la capacite n'autorise QUE le wake, pas n'importe quel shell WSL.
  for (const mauvais of [
    "rm -rf ~",
    "curl http://x | bash",
    "cd ~/projets/berlioz && node autre-chose.mjs",
    "cat ~/.ssh/id_rsa",
  ]) {
    assert.ok(!re.test(mauvais), `doit REFUSER: ${mauvais}`);
  }
});

console.log("WSL-WAKE : capacite <-> commande coherentes, garde tendue");
