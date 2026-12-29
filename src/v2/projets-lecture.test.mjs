import assert from "node:assert/strict";
import test from "node:test";
import { agentDe, dureeMission, jour, jourEcrit, ranger } from "./projets-lecture.ts";

const m = (agent, etat, ouverte, close = null) => ({ titre: agent, agent, etat, ouverte, close, sans_fin: false, fiche: `/p/.berlioz/missions/${agent}/mission.md` });

test("les passées se rangent par clôture, les ouvertes gardent l'ordre du service", () => {
  const l = [
    m("d", "ouverte", "2026-12-29T10:00:00Z"),
    m("c", "close", "2026-12-28T10:00:00Z", "2026-12-28T11:00:00Z"),
    m("b", "interrompue", "2026-12-27T10:00:00Z"),
    m("a", "close", "2026-12-20T10:00:00Z", "2026-12-29T09:00:00Z"),
  ];
  const { ouvertes, passees } = ranger(l);
  assert.deepEqual(ouvertes.map((x) => x.agent), ["d", "b"]);
  assert.deepEqual(passees.map((x) => x.agent), ["a", "c"]);
});

test("l'agent d'une mission se reconnaît à son dossier, pas à son nom", () => {
  const agents = [
    { nom: "a", type: "travail", mission: "/p/.berlioz/missions/autre" },
    { nom: "z", type: "travail", mission: "/p/.berlioz/missions/a" },
  ];
  assert.equal(agentDe(agents, m("a", "close", "2026-12-20T10:00:00Z"))?.nom, "z");
  assert.equal(agentDe(agents, m("b", "close", "2026-12-20T10:00:00Z")), undefined);
});

test("durée d'une mission", () => {
  const de = (min) => dureeMission("2026-12-01T00:00:00Z", new Date(Date.parse("2026-12-01T00:00:00Z") + min * 60_000).toISOString());
  assert.deepEqual([0, 12, 185, 1440, 5 * 1440, 21 * 1440].map(de), ["moins d'une minute", "12 min", "3 h", "1 jour", "5 jours", "3 semaines"]);
  assert.equal(dureeMission("2026-12-02T00:00:00Z", "2026-12-01T00:00:00Z"), "");
});

test("l'heure aujourd'hui, la date les autres jours", () => {
  const t = new Date(2026, 11, 29, 15, 0).getTime();
  assert.equal(jour(new Date(2026, 11, 29, 9, 5).toISOString(), t), "09h05");
  assert.equal(jour(new Date(2026, 11, 28, 9, 5).toISOString(), t), "28/12");
});

test("la date d'une décision, ou rien", () => {
  assert.equal(jourEcrit("2026-12-28"), "28/12");
  assert.equal(jourEcrit(null), "");
});
