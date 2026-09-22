// UN BOT PAR AGENT, sous node - menage Reglages (22/09, ordre 2026-09-22-0945).
//
// La garantie : agentsSansCanal masque tout agent deja lie a un canal, vivant ou
// sur le disque (echec de demarrage compris), et LAISSE les agents encore libres.
// Le test est discriminant des deux cotes - un selecteur qui rendrait toujours
// tout, ou toujours rien, echouerait ici.

import test from "node:test";
import assert from "node:assert/strict";
import { agentsSansCanal } from "./canaux-agents.mjs";

const A = { slug: "alice", name: "Alice" };
const B = { slug: "bob", name: "Bob" };
const C = { slug: "carol", name: "Carol" };
const slugs = (agents) => agents.map((a) => a.slug);

test("un agent avec un canal VIVANT est masque, les autres restent", () => {
  const libres = agentsSansCanal([A, B, C], [{ agent: "alice" }], []);
  assert.deepEqual(slugs(libres), ["bob", "carol"]);
});

test("un agent avec un canal SUR LE DISQUE est masque (source duDisque)", () => {
  const libres = agentsSansCanal([A, B, C], [], [{ agent: "bob", started: true }]);
  assert.deepEqual(slugs(libres), ["alice", "carol"]);
});

test("un canal dont le demarrage a ECHOUE masque quand meme son agent (a deja un jeton)", () => {
  const libres = agentsSansCanal([A, B], [], [{ agent: "alice", started: false }]);
  assert.deepEqual(slugs(libres), ["bob"]);
});

test("un canal illisible SANS agent lisible ne masque personne", () => {
  const libres = agentsSansCanal([A, B], [], [{ agent: null, unreadable: true }]);
  assert.deepEqual(slugs(libres), ["alice", "bob"]);
});

test("l'union des deux sources : vivant OU disque suffit a masquer", () => {
  const libres = agentsSansCanal(
    [A, B, C],
    [{ agent: "alice" }],
    [{ agent: "bob", started: false }],
  );
  assert.deepEqual(slugs(libres), ["carol"]);
});

test("POSITIF : sans aucun canal, tous les agents restent offerts", () => {
  const libres = agentsSansCanal([A, B, C], [], []);
  assert.deepEqual(slugs(libres), ["alice", "bob", "carol"]);
});

test("tous les agents pris : menu vide (le composant montre alors son message)", () => {
  const libres = agentsSansCanal([A, B], [{ agent: "alice" }], [{ agent: "bob" }]);
  assert.deepEqual(libres, []);
});

test("entrees vides / nulles ne cassent pas et ne masquent rien", () => {
  assert.deepEqual(slugs(agentsSansCanal([A, B], undefined, undefined)), ["alice", "bob"]);
  assert.deepEqual(slugs(agentsSansCanal([A, B], [{}], [{ agent: "" }])), ["alice", "bob"]);
});
