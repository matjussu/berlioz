// LE GARDE-FOU DU DECOR DOIT SAVOIR ROUGIR.
//
// Origine (22/07, soir) : un run de falsification a rendu 52 "casse a vide"
// et 13 falsifiables. Lu vite, c'etait un rouge de code apres merge. C'etait
// en realite un DECOR casse - le depot a deux arbres de dependances (racine
// et sidecar) et un seul avait ete lie, donc tout test qui bootait un
// superviseur mourait au chargement du SDK.
//
// La suite avait bien refuse de conclure (elle a marque ces cas CASSE au lieu
// de les compter falsifiables), mais elle n'avait pas su EMPECHER la mesure.
// Savoir ne pas conclure et savoir empecher ne sont pas la meme maturite :
// entre les deux il y a 30 minutes de run inutile et un rapport alarmant a
// tort. Ce fichier verifie le mecanisme qui comble cet ecart.
//
// Ce qui est teste ici n'est PAS "le SDK est installe". C'est la classe :
// un decor casse empeche la mesure, il ne la teinte pas.
//
// Usage : node test-decor.mjs

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { releverDecor, RACINE_SIDECAR } from "./src/decor.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let echecs = 0;
function cas(nom, fn) {
  return Promise.resolve()
    .then(fn)
    .then(
      () => console.log(`OK   ${nom}`),
      (e) => {
        echecs++;
        console.log(`FAIL ${nom}`);
        console.log(`       ${e.message.split("\n")[0]}`);
      }
    );
}

/** Cree un faux depot : un manifeste qui declare des deps, et RIEN pour les servir. */
function racineCassee(deps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-decor-"));
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "faux-sidecar", type: "module", dependencies: deps }, null, 2)
  );
  return dir;
}

function lancerSuite(env) {
  return new Promise((resolve) => {
    execFile(
      "node",
      [path.join(__dirname, "test-falsification.mjs")],
      { env: { ...process.env, ...env }, timeout: 60_000 },
      (err, stdout, stderr) => {
        resolve({ code: err?.code ?? 0, sortie: `${stdout}${stderr}` });
      }
    );
  });
}

// ---------------------------------------------------------------- D1
// Le decor REEL est intact, et le releve dit ce qu'il a VU.
//
// Exiger "ok" ne suffirait pas : un booleen relu dans trois semaines ne dit
// pas sur quel decor le vert a ete obtenu. On exige donc le chemin
// effectivement resolu et la version effectivement lue, pour chaque element.
await cas("D1: decor reel intact, avec chemin et version releves", () => {
  const r = releverDecor();
  assert.equal(r.intact, true, `decor reel casse : ${JSON.stringify(r.manques)}`);

  const constats = r.controles.flatMap((c) => c.constats);
  assert.ok(constats.length > 0, "releve VIDE : un decor qui ne constate rien ne prouve rien");

  for (const c of constats) {
    assert.ok(c.resolu && c.resolu.startsWith("/"), `${c.quoi} : chemin resolu absent`);
    assert.ok(fs.existsSync(c.resolu), `${c.quoi} : chemin resolu inexistant (${c.resolu})`);
    assert.match(c.version, /^\d+\./, `${c.quoi} : version non lue (${c.version})`);
  }
});

// ---------------------------------------------------------------- D2
// LE VECTEUR REEL de l'incident du 22/07 : le manifeste declare le SDK, rien
// ne le sert. Le releve doit le NOMMER, pas seulement dire "pas ok".
await cas("D2: dependance declaree mais absente -> decor casse et dep nommee", () => {
  const dir = racineCassee({ "@anthropic-ai/claude-agent-sdk": "^1.0.0", ws: "^8.0.0" });
  const r = releverDecor({ racine: dir });

  assert.equal(r.intact, false, "decor sans node_modules declare intact");
  const nommees = JSON.stringify(r.manques);
  assert.match(nommees, /@anthropic-ai\/claude-agent-sdk/, "le SDK manquant n'est pas nomme");
  assert.match(nommees, /\bws\b/, "ws manquant n'est pas nomme");
});

// ---------------------------------------------------------------- D3
// FORME DEGENERE : un controle qui ne verifie RIEN doit ECHOUER, pas passer.
//
// Sans ce cas, il suffirait qu'un manifeste perde ses dependances pour que le
// decor soit declare intact en n'ayant rien constate. Une preuve portant sur
// zero element est une preuve vide.
await cas("D3: manifeste sans dependance -> refus, pas un OK a vide", () => {
  const dir = racineCassee({});
  const r = releverDecor({ racine: dir });

  assert.equal(r.intact, false, "un releve portant sur ZERO element s'est declare intact");
  assert.match(JSON.stringify(r.manques), /aucune dependance/i, "le motif du refus n'est pas dit");
});

// ---------------------------------------------------------------- D4
// LE CAS QUI COMPTE, bout en bout : decor casse pour de vrai (injection de
// racine), la SUITE ELLE-MEME doit REFUSER DE DEMARRER.
//
// Deux exigences distinctes, et la seconde est la vraie :
//   - code 2 (ABANDON), jamais 1 (verdict rouge). Un decor casse qui sort en
//     rouge se lit comme une regression de code : c'est l'erreur exacte que
//     j'ai faite ce soir.
//   - AUCUNE garantie exercee. Refuser, ce n'est pas mesurer puis se plaindre.
await cas("D4: decor casse -> la suite ABANDONNE (code 2) sans exercer un seul cas", async () => {
  const dir = racineCassee({ "@anthropic-ai/claude-agent-sdk": "^1.0.0" });
  const { code, sortie } = await lancerSuite({ ROSTER_DECOR_RACINE: dir });

  assert.equal(code, 2, `attendu ABANDON (2), obtenu ${code} - un decor casse n'est pas un rouge`);
  assert.match(sortie, /DECOR/i, "l'abandon ne dit pas que le decor est en cause");
  assert.match(sortie, /@anthropic-ai\/claude-agent-sdk/, "l'abandon ne nomme pas ce qui manque");
  assert.doesNotMatch(
    sortie,
    /normal=PASS|-> FALSIFIABLE|RAPPORT DE FALSIFICATION/,
    "la suite a MESURE malgre un decor casse : elle teinte au lieu d'empecher"
  );
});

// ---------------------------------------------------------------- D5
// CONTROLE DE LA MESURE : sur le decor reel, la suite ne doit PAS abandonner.
//
// Sans ce cas, un preflight qui refuserait TOUT passerait D4 brillamment. Un
// garde-fou qui bloque toujours n'est pas un garde-fou, c'est une panne.
//
// PORTEE EXACTE, a ne pas survendre : ce cas prouve que le garde-fou LAISSE
// PASSER un decor sain et consigne son releve. Il ne prouve pas que les 40
// garanties s'executent - il sort au preflight. Cette moitie-la est prouvee
// par le run complet, pas ici.
await cas("D5: decor intact -> pas d'abandon, releve consigne", async () => {
  const { sortie } = await lancerSuite({ ROSTER_FALSIFY_PREFLIGHT_SEUL: "1" });

  assert.match(sortie, /DECOR : intact/i, "le releve de decor n'est pas consigne");
  assert.doesNotMatch(sortie, /ABANDON/, "la suite abandonne sur un decor pourtant intact");
});

console.log("");
console.log(echecs === 0 ? "DECOR : D1-D5 = PASS" : `DECOR : ${echecs} ECHEC(S)`);
process.exit(echecs === 0 ? 0 : 1);
