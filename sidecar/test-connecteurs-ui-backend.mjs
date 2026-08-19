// RECETTE BACKEND de l'UI connecteurs par agent (2.12 UI, ordre 1110).
//
// Prouve la donnee editable (attributions JSON), la jointure par agent, et
// SURTOUT que le statut affiche vient de la MESURE, pas d'une constante. La
// plupart est A SEC ; un seul cas draine une vraie sonde (cold-start).
//
// Usage : node --test test-connecteurs-ui-backend.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Workspace JETABLE pour toute la donnee : on ne touche JAMAIS ~/AgentDesk.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "conn-ui-be-"));
process.env.ROSTER_WORKSPACE = WS;

const {
  connecteursDe,
  lireAttributions,
  ecrireAttribution,
  cheminAttributions,
  CATALOGUE,
} = await import("./src/mcp/connecteurs-par-agent.mjs");
const { mapperStatuts, statutConnecteurs, _viderCache } = await import("./src/mcp/statut-connecteurs.mjs");

test.after(() => fs.rmSync(WS, { recursive: true, force: true }));

// --------------------------------------------------------------------------
// D - la donnee editable (attributions).
// --------------------------------------------------------------------------
test("D1: sans JSON, les defauts code s'appliquent (claudette=vercel)", () => {
  fs.rmSync(cheminAttributions(), { force: true });
  assert.deepEqual(connecteursDe("claudette"), ["vercel"]);
});

test("D2: ecrireAttribution ajoute/retire et PERSISTE dans le JSON", () => {
  fs.rmSync(cheminAttributions(), { force: true });
  assert.deepEqual(ecrireAttribution("claudette", "gmail", true), ["vercel", "gmail"]);
  // relu depuis le disque
  assert.deepEqual(lireAttributions().claudette, ["vercel", "gmail"]);
  assert.deepEqual(connecteursDe("claudette"), ["vercel", "gmail"]);
  assert.deepEqual(ecrireAttribution("claudette", "gmail", false), ["vercel"]);
  assert.deepEqual(connecteursDe("claudette"), ["vercel"]);
});

test("D3 (JSON illisible ne fait pas tout OUVRIR): retombe sur les defauts, n'invente rien", () => {
  fs.writeFileSync(cheminAttributions(), "{ ceci n'est pas du json");
  // ne leve pas, ne rend pas une allowlist geante : les defauts.
  assert.deepEqual(lireAttributions().claudette, ["vercel"]);
  fs.rmSync(cheminAttributions(), { force: true });
});

test("D4 (anti-typo): ecrireAttribution d'un connecteur hors catalogue leve", () => {
  assert.throws(() => ecrireAttribution("claudette", "connecteur-fantome", true), /inconnu/);
});

// --------------------------------------------------------------------------
// F - Falsification (regle 9) : le statut vient de la MESURE, l'off-list est
// vraiment absent.
// --------------------------------------------------------------------------
test("F1 (hors-liste absent): un connecteur non attribue n'apparait PAS dans la liste de l'agent", () => {
  fs.rmSync(cheminAttributions(), { force: true });
  // claudette par defaut = [vercel] : gmail n'y est pas.
  assert.ok(!connecteursDe("claudette").includes("gmail"), "gmail ne doit pas etre attribue a claudette");
  // apres retrait de vercel, elle n'a PLUS aucun connecteur (pas de fuite).
  ecrireAttribution("claudette", "vercel", false);
  assert.deepEqual(connecteursDe("claudette"), []);
  ecrireAttribution("claudette", "vercel", true); // remise en etat
});

test("F2 (statut = mesure, pas constante): needs-auth est reflete, un absent n'est PAS 'connected'", () => {
  // Si le statut etait fige a "connected", ces assertions rougiraient.
  const m1 = mapperStatuts([
    { config: { type: "claudeai-proxy", url: CATALOGUE.vercel.url }, status: "needs-auth" },
  ]);
  assert.equal(m1.vercel, "needs-auth", "le statut needs-auth mesure n'est pas reflete");
  assert.equal(m1.gmail, "absent", "un connecteur absent de la session est rendu 'connected' a tort");
  // session vide -> TOUT absent, jamais 'connected'.
  const m0 = mapperStatuts([]);
  assert.ok(Object.values(m0).every((s) => s === "absent"), "un statut est fabrique alors que la session est vide");
  // un serveur qui n'est PAS un claudeai-proxy n'est pas pris pour un connecteur.
  const m2 = mapperStatuts([{ config: { type: "stdio", url: CATALOGUE.vercel.url }, status: "connected" }]);
  assert.equal(m2.vercel, "absent", "un serveur non-claudeai-proxy a ete pris pour un connecteur");
});

test("F3 (chargement != absence): sans cache, statutConnecteurs rend chargement:true, pas des statuts fabriques", async () => {
  _viderCache();
  const immediat = await statutConnecteurs({ attendre: false });
  assert.equal(immediat.chargement, true, "cold-start doit rendre chargement:true");
  assert.deepEqual(immediat.statuts, {}, "aucun statut fabrique pendant la chauffe (surtout pas 'deconnecte')");
  // on draine la sonde en vol pour ne pas laisser de session orpheline.
  await statutConnecteurs({ attendre: true, hardMs: 90_000 }).catch(() => {});
});
