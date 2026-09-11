// Vecteur des gestes de cycle de vie d'une fiche (lot 2a) : lequel est offert
// dans chaque etat, et qu'aucun geste desactive ne reste sans raison.

import { test } from "node:test";
import assert from "node:assert/strict";
import { gestesCycle } from "./cycle-agent.mjs";

const agent = (status, extra = {}) => ({ slug: "vigie", name: "Vigie", status, ...extra });
const ETATS = {
  repos: agent("idle"),
  "en cours": agent("working"),
  demarrage: agent("starting"),
  arrete: agent("stopped"),
  erreur: agent("error"),
  endormi: agent("stopped", { suspendu: { raison: "manuel" } }),
  "en file": agent("stopped", { enFile: { position: 2 } }),
  inconnu: null,
};

test("C1 chaque etat offre le verbe qui a un sens, et Endormi ne se confond pas avec Arrete", () => {
  const vu = Object.fromEntries(
    Object.entries(ETATS).map(([k, a]) => {
      const g = gestesCycle(a);
      return [k, `${g.principal.action}:${g.principal.actif ? "oui" : "non"} / arreter:${g.arreter.actif ? "oui" : "non"}`];
    }),
  );
  assert.deepEqual(vu, {
    repos: "endormir:oui / arreter:oui",
    "en cours": "endormir:oui / arreter:oui",
    demarrage: "endormir:non / arreter:oui",
    arrete: "relancer:oui / arreter:non",
    erreur: "relancer:oui / arreter:non",
    endormi: "reveiller:oui / arreter:non",
    "en file": "reveiller:non / arreter:non",
    inconnu: "endormir:non / arreter:non",
  });
});

test("C2 un geste desactive dit toujours pourquoi, un geste offert n'a pas de raison", () => {
  let desactives = 0;
  for (const [k, a] of Object.entries(ETATS)) {
    const g = gestesCycle(a);
    for (const [nom, geste] of [["principal", g.principal], ["arreter", g.arreter]]) {
      if (geste.actif) assert.equal(geste.raison, null, `${k} / ${nom}`);
      else {
        desactives += 1;
        assert.ok(typeof geste.raison === "string" && geste.raison.length > 10, `${k} / ${nom} : raison ecrite`);
      }
    }
  }
  assert.ok(desactives >= 7, `la propriete a porte sur ${desactives} gestes desactives`);
});

test("C3 FALSIFICATION endormi-comme-arrete : sous levier, un endormi se voit offrir Relancer", () => {
  const propre = gestesCycle(ETATS.endormi);
  assert.equal(propre.principal.action, "reveiller");
  const sabote = gestesCycle(ETATS.endormi, { sabote: true });
  assert.equal(sabote.principal.action, "relancer", "le levier remet le defaut : l'endormi est traite en arrete");
  // Le levier ne touche qu'a l'endormi : un arrete reste un arrete, un vivant un vivant.
  assert.deepEqual(gestesCycle(ETATS.arrete, { sabote: true }), gestesCycle(ETATS.arrete));
  assert.deepEqual(gestesCycle(ETATS.repos, { sabote: true }), gestesCycle(ETATS.repos));
});
