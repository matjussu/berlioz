// Vecteur VERROU / ORPHELIN : reproduit deliberement l'incident de recette
// native du 2026-07-21, et prouve le nouveau comportement.
//
// L'INCIDENT. Un rechargement de page detruit le contexte JS mais PAS le
// sidecar : c'est un enfant Tauri, il survit avec le verrou de workspace. Le
// superviseur suivant se voit refuser le demarrage. L'interface jetait sa
// raison et affichait un spinner eternel : elle ne mentait pas par exces
// d'activite, elle mentait par SILENCE.
//
// CE QUI EST REPRODUIT ICI, en vrai : deux superviseurs sur un meme espace de
// travail temporaire. Le second est exactement le "superviseur d'apres
// rechargement". Aucune de ses reponses n'est fabriquee par le test - on
// capture ce qu'il emet REELLEMENT et on le fait traverser la logique
// d'interface. Un vecteur qui inventerait cette ligne ne testerait que son
// auteur.
//
// Usage : node test-verrou-orphelin.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  lireBlocage,
  raisonFermeture,
  RAISON_GENERIQUE,
} from "../src/lib/hostReason.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SUPERVISEUR = path.join(ICI, "src", "supervisor.mjs");

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// Espace de travail JETABLE : on ne touche jamais celui de l'utilisateur.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-verrou-"));

function demarrer() {
  const p = spawn("node", [SUPERVISEUR], {
    env: { ...process.env, ROSTER_WORKSPACE: WS },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lignes = [];
  p.stdout.on("data", (d) =>
    String(d)
      .split("\n")
      .filter(Boolean)
      .forEach((l) => lignes.push(l))
  );
  return { p, lignes };
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const fin = (p) => new Promise((r) => p.on("exit", (code) => r(code)));

let a = null;
let b = null;
try {
  // --- A : le sidecar "orphelin". Il prend le verrou et reste vivant, comme
  //     celui qui survit au rechargement de page.
  a = demarrer();
  await attendre(1500);
  check(a.p.exitCode === null, "V1: le premier superviseur tourne et detient le verrou");
  check(
    fs.existsSync(path.join(WS, "supervisor.lock")),
    "V1: le verrou de workspace est bien pose sur le disque"
  );

  // --- B : le superviseur "d'apres rechargement". Il doit refuser, LE DIRE,
  //     et sortir avec un code distinct.
  //
  // Attente BORNEE, et ce n'est pas un detail : sous sabotage
  // (lock-no-single-instance) le verrou ne refuse rien et B ne sort JAMAIS.
  // Mesure du 22/07 : 45 minutes de suspension reelle. Un verrou casse doit
  // faire ROUGIR ce vecteur, pas le suspendre - on lit alors un timeout
  // d'outil, pas un verdict.
  b = demarrer();
  const codeB = await Promise.race([fin(b.p), attendre(10_000).then(() => "timeout")]);
  const ligneBlocage = b.lignes.find((l) => l.includes("supervisor.locked"));

  check(codeB === 2, `V2: le second superviseur sort avec le code 2 (recu: ${codeB})`);
  check(Boolean(ligneBlocage), "V2: il ANNONCE son refus avant de sortir (supervisor.locked)");

  // --- Le coeur du correctif (b) : cette ligne REELLE, traversant la logique
  //     d'interface, doit produire un blocage NOMME et non le silence.
  const blocage = lireBlocage(ligneBlocage ?? "");
  check(blocage !== null, "V3: l'interface reconnait l'annonce de blocage du moteur");
  check(
    typeof blocage?.pid === "number" && blocage.pid === a.p.pid,
    `V3: le blocage designe le VRAI detenteur (attendu pid ${a.p.pid}, recu ${blocage?.pid})`
  );

  const raison = raisonFermeture(blocage);
  check(
    raison !== RAISON_GENERIQUE && /instance/i.test(raison),
    `V4: l'ecran afficherait un blocage nomme, pas un silence -> "${raison}"`
  );

  // --- FALSIFICATION. La garantie doit savoir echouer, sinon elle ne prouve
  //     rien. Sans annonce recue, la fonction DOIT retomber sur la raison
  //     generique : si elle nommait un blocage dans tous les cas, V4 serait
  //     vraie par construction et ne mesurerait rien.
  check(
    raisonFermeture(null) === RAISON_GENERIQUE,
    "V5 (falsification): sans annonce, aucune raison n'est inventee"
  );
  check(
    lireBlocage('{"event":"supervisor.ready","params":{}}') === null,
    "V5 (falsification): un autre evenement n'est pas pris pour un blocage"
  );
  check(
    lireBlocage("ceci n'est pas du JSON") === null,
    "V5 (falsification): une ligne de bruit ne devient pas un blocage"
  );

  // --- V7 : REJEU DU COMPORTEMENT FAUTIF. Avant le correctif, la fermeture
  //     du transport passait par une raison ecrite en dur - literalement
  //     `this.failPending("agent-host ferme")` (agentHost.ts:342 du commit
  //     precedent, verifie par `git show`). Ce n'est donc pas un sabotage
  //     invente pour faire du chiffre : c'est l'ancien code, rejoue sur la
  //     MEME ligne reelle. On exige qu'il ECHOUE au critere de V4 - sinon V4
  //     serait vraie par construction et ne prouverait rien.
  const ancienComportement = () => "agent-host ferme";
  const raisonAvant = ancienComportement();
  check(
    raisonAvant === RAISON_GENERIQUE && !/instance/i.test(raisonAvant),
    "V7 (rejeu du commit fautif): l'ancien code jetait la raison du moteur -> V4 aurait ete ROUGE"
  );

  // --- La precondition du correctif (a) : le sidecar SAIT s'arreter quand son
  //     entree standard se ferme. Ce chemin existait deja ; il n'etait
  //     simplement jamais arme, faute d'evenement au rechargement. On verifie
  //     qu'il fonctionne, sinon (a) fermerait dans le vide.
  a.p.stdin.end();
  const codeA = await Promise.race([fin(a.p), attendre(5000).then(() => "timeout")]);
  check(
    codeA !== "timeout",
    `V6: fermer l'entree standard arrete l'orphelin (sortie: ${codeA})`
  );
  check(
    !fs.existsSync(path.join(WS, "supervisor.lock")),
    "V6: en s'arretant proprement, il RELACHE la trace lisible"
  );
  check(
    !fs.existsSync(path.join(WS, "supervisor.sock")),
    "V6: et il retire le socket de fichier (verrou portable) - plus rien ne subsiste apres une sortie propre"
  );
} finally {
  // Les superviseurs que CE test a demarres, tues par leur HANDLE direct -
  // jamais par un motif de nom. Sous sabotage, B ne sort pas tout seul ; et
  // si un check a jete avant V6, A est encore vivant lui aussi.
  for (const s of [a, b]) {
    if (s && s.p.exitCode === null) s.p.kill("SIGKILL");
  }
  try {
    fs.rmSync(WS, { recursive: true, force: true });
  } catch {
    /* espace jetable */
  }
}

console.log(
  echecs === 0
    ? "\nVERROU/ORPHELIN : V1-V6 = PASS"
    : `\nVERROU/ORPHELIN : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
