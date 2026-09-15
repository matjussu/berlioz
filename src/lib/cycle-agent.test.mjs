// Vecteur des gestes de cycle de vie d'une fiche (lot 2a, puis la pause de l'ordre
// 2026-09-15-2053) : lequel est offert dans chaque etat, qu'aucun geste desactive
// ne reste sans raison, et que l'en-tete n'offre plus aucun geste de reprise.
//
// TEST RETIRE, ET DIT (regle 13). "C3 FALSIFICATION endormi-comme-arrete" prouvait
// que l'en-tete offrait Reveiller a un endormi et Relancer a un arrete. Cette
// distinction de geste est retiree par decision (ordre 2053) : il n'y a plus de
// geste de reprise en en-tete, l'ecran d'etat porte le seul. Le levier a change de
// sens (uiSabotage.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { gestesCycle } from "./cycle-agent.mjs";

const agent = (status, extra = {}) => ({ slug: "vigie", name: "Vigie", status, ...extra });
const ETATS = {
  repos: { a: agent("idle") },
  "en cours": { a: agent("working") },
  demarrage: { a: agent("starting") },
  arrete: { a: agent("stopped") },
  erreur: { a: agent("error") },
  crash: { a: agent("stopped"), sante: "dead" },
  endormi: { a: agent("stopped", { suspendu: { raison: "manuel" } }) },
  "en file": { a: agent("stopped", { enFile: { position: 2 } }) },
  inconnu: { a: null },
};
const gestes = (k) => gestesCycle(ETATS[k].a, { sante: ETATS[k].sante ?? null });

test("C1 chaque etat offre le geste qui a un sens ; l'ecran d'etat n'en offre aucun en en-tete", () => {
  const vu = Object.fromEntries(
    Object.keys(ETATS).map((k) => {
      const g = gestes(k);
      const principal = g.principal ? `${g.principal.action}:${g.principal.actif ? "oui" : "non"}` : "aucun";
      return [k, `${principal} / arreter:${g.arreter.actif ? "oui" : "non"}`];
    }),
  );
  assert.deepEqual(vu, {
    repos: "endormir:oui / arreter:oui",
    "en cours": "endormir:oui / arreter:oui",
    demarrage: "endormir:non / arreter:oui",
    arrete: "aucun / arreter:non",
    erreur: "aucun / arreter:non",
    crash: "aucun / arreter:non",
    endormi: "aucun / arreter:non",
    "en file": "aucun / arreter:non",
    inconnu: "endormir:non / arreter:non",
  });
});

test("C2 un geste desactive dit toujours pourquoi, un geste offert n'a pas de raison", () => {
  let desactives = 0;
  for (const k of Object.keys(ETATS)) {
    const g = gestes(k);
    for (const [nom, geste] of [["principal", g.principal], ["arreter", g.arreter]]) {
      if (!geste) continue;
      if (geste.actif) assert.equal(geste.raison, null, `${k} / ${nom}`);
      else {
        desactives += 1;
        assert.ok(typeof geste.raison === "string" && geste.raison.length > 10, `${k} / ${nom} : raison ecrite`);
      }
    }
  }
  assert.ok(desactives >= 8, `la propriete a porte sur ${desactives} gestes desactives`);
});

test("C3 le geste d'en-tete s'appelle Mettre en pause ; un crash se lit en erreur, pas en pause", () => {
  for (const k of ["repos", "en cours", "demarrage", "inconnu"]) assert.equal(gestes(k).principal.libelle, "Mettre en pause", k);
  assert.match(gestes("crash").arreter.raison, /^En erreur/, "sortie en echec : la raison dit l'erreur");
  assert.match(gestes("arrete").arreter.raison, /^En pause/);
});

test("C4 aucune raison ne promet qu'un agent ne se reveillera pas (faux depuis le 22/08)", () => {
  // maybeDemarrerParPair (supervisor.mjs l.1101-1125) redemarre a froid un agent
  // arrete sur un message d'un pair ou de son canal : une telle promesse serait fausse.
  const raisons = Object.keys(ETATS).flatMap((k) => [gestes(k).principal?.raison, gestes(k).arreter.raison]).filter(Boolean);
  assert.ok(raisons.length >= 8, `la propriete porte sur ${raisons.length} raisons`);
  for (const r of raisons) assert.doesNotMatch(r, /ne se r[eé]veill|pas de r[eé]veil|sans r[eé]veil/i, r);
});
