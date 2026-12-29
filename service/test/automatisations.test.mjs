import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Automatisations } from "../src/automatisations.mjs";
import { heure, lireJson } from "../src/fichiers.mjs";
import { controlerHoraire, echeancePassee, horaireEnClair, prochaineEcheance } from "../src/horaires.mjs";
import { ErreurRequete } from "../src/protocole.mjs";
import { attendre, monter } from "./faux.mjs";

const le = (j, h, m = 0) => new Date(2026, 11, j, h, m).getTime(); // le 29 est un mardi
const QUOTIDIEN = { type: "daily", heure: "08:30" };

test("horaires : trois formes, refus sous 15 minutes", () => {
  assert.deepEqual(controlerHoraire({ type: "weekly", jours: ["dim", "ven", "lun", "lun"], heure: "08:30", minutes: 3 }), { type: "weekly", jours: ["lun", "ven", "dim"], heure: "08:30" });
  for (const h of [null, {}, { type: "interval", minutes: 14 }, { type: "interval", minutes: 20.5 }, { type: "daily", heure: "8:30" }, { type: "daily", heure: "24:00" }, { type: "weekly", heure: "08:30", jours: [] }, { type: "weekly", heure: "08:30", jours: ["lundi"] }]) {
    assert.throws(() => controlerHoraire(h), ErreurRequete, JSON.stringify(h));
  }
  assert.equal(horaireEnClair(QUOTIDIEN), "Every day at 08:30");
  assert.equal(horaireEnClair({ type: "weekly", jours: ["lun", "mar", "ven"], heure: "18:00" }), "Every Monday, Tuesday and Friday at 18:00");
  assert.equal(horaireEnClair({ type: "weekly", jours: ["lun", "mar", "mer", "jeu", "ven"], heure: "08:30" }), "Monday to Friday at 08:30");
  assert.deepEqual([15, 60, 120].map((minutes) => horaireEnClair({ type: "interval", minutes })), ["Every 15 minutes", "Every hour", "Every 2 hours"]);
});

test("echeances : la derniere manquee, une seule ; la prochaine", () => {
  assert.equal(echeancePassee(QUOTIDIEN, le(29, 8), le(29, 8, 29)), null);
  assert.equal(echeancePassee(QUOTIDIEN, le(29, 8), le(29, 8, 30)), le(29, 8, 30));
  assert.equal(echeancePassee(QUOTIDIEN, le(29, 8, 30), le(29, 23)), null);
  assert.equal(echeancePassee(QUOTIDIEN, le(1, 9), le(29, 7)), le(28, 8, 30));
  const lundi = { type: "weekly", jours: ["lun"], heure: "08:30" };
  assert.equal(echeancePassee(lundi, le(1, 9), le(29, 7)), le(28, 8, 30));
  assert.equal(echeancePassee(lundi, le(28, 9), le(31, 7)), null);
  assert.equal(prochaineEcheance(lundi, le(28, 9), le(28, 8, 30)), new Date(2027, 0, 4, 8, 30).getTime());
  const quart = { type: "interval", minutes: 15 };
  assert.equal(echeancePassee(quart, le(29, 8), le(29, 9, 50)), le(29, 9, 45));
  assert.equal(prochaineEcheance(quart, le(29, 8), le(29, 9, 50)), le(29, 10));
});

function monterAutos(options = {}, m = monter()) {
  const autos = new Automatisations({ lieux: m.l, agents: m.agents, emettre: (e, p) => m.evenements.push([e, p]), patience: 150, ...options });
  const g = autos.gestes();
  const ouvrir = () => { const f = m.agents.ouvrir({ type: "travail" }); m.dire("allume", { source: "startup" }); return f.nom; };
  const lire = (slug) => g["automatisations.lister"]().find((a) => a.slug === slug);
  const tape = (nom) => m.h.lances.filter((t) => t.agent.nom === nom).map((t) => t.tape).join("|");
  const DEMAIN = Date.now() + 86_400_000;
  const repos = (slug) => attendre(() => !lire(slug).en_cours);
  return { ...m, m, autos, g, ouvrir, lire, tape, DEMAIN, repos, creer: (p) => g["automatisations.creer"]({ phrase: "Tous les matins", horaire: QUOTIDIEN, texte: "Bonjour.", ...p }) };
}

test("creer, modifier, supprimer : gardes sur disque, controles, annonces", () => {
  const x = monterAutos();
  const nom = x.ouvrir();
  const a = x.creer({ cible: { agent: nom } });
  assert.deepEqual([a.slug, a.active, a.dernier_succes, a.passages, a.en_cours], ["tous-les-matins", true, null, [], false]);
  assert.equal(a.en_clair, `Every day at 08:30, write to ${nom}: “Bonjour.”`);
  assert.ok(Date.parse(a.prochain) > Date.now());
  assert.equal(x.creer({ cible: { nouvel_agent: {} } }).slug, "tous-les-matins-2");
  for (const p of [{ cible: { agent: "inconnu" } }, { cible: { nouvel_agent: { projet: "inconnu" } } }, { cible: null }, { cible: { agent: nom }, horaire: { type: "interval", minutes: 1 } }, { cible: { agent: nom }, texte: " " }]) {
    assert.throws(() => x.creer(p), undefined, JSON.stringify(p));
  }
  assert.equal(x.g["automatisations.modifier"]({ slug: a.slug, active: false }).prochain, null);
  assert.equal(lireJson(path.join(x.l.automatisations, `${a.slug}.json`)).active, false);
  assert.equal(monterAutos({}, x.m).lire(a.slug).active, false);
  x.g["automatisations.supprimer"]({ slug: a.slug });
  assert.deepEqual(fs.readdirSync(x.l.automatisations), ["tous-les-matins-2.json"]);
  assert.equal(x.evenements.filter(([e]) => e === "automatisations.change").length, 4);
});

test("un passage : agent allume, eteint, neuf ; une seule fois apres une longue absence", async () => {
  const x = monterAutos();
  const [allume, eteint] = [x.ouvrir(), x.ouvrir()];
  await x.agents.eteindre(eteint);
  const s = [{ agent: allume }, { agent: eteint }, { nouvel_agent: { projet: null } }].map((cible) => x.creer({ cible }).slug);
  x.autos.verifier();
  assert.equal(x.evenements.at(-1)[1].automatisations.some((a) => a.passages.length), false);
  const dansDixJours = Date.now() + 10 * 86_400_000;
  x.autos.verifier(dansDixJours);
  x.autos.verifier(dansDixJours);
  await attendre(() => x.h.lances.length === 4);
  for (const t of x.h.lances.slice(2)) x.dire("allume", { source: "startup" }, t);
  for (const slug of s) await x.repos(slug);
  assert.deepEqual(s.map((slug) => x.lire(slug).passages.map((p) => p.reussi)), [[true], [true], [true]]);
  const neuf = x.lire(s[2]).passages[0].agent;
  assert.deepEqual([x.tape(allume), x.tape(eteint), x.tape(neuf)], ["Bonjour.", "|Bonjour.", "Bonjour."]);
  assert.ok(![allume, eteint].includes(neuf));
  assert.ok(x.lire(s[0]).dernier_succes);
});

// Le levier garde l'echeance : la garantie « jamais deux fois » doit alors tomber.
for (const [sabotage, attendu] of [["", 1], ["echeance-gardee", 2]]) {
  test(`une echeance partie ne repart pas${sabotage ? ` (levier ${sabotage} : elle repart)` : ""}`, async () => {
    const x = monterAutos({ sabotage });
    const { slug } = x.creer({ cible: { agent: x.ouvrir() } });
    // Trois jours d'absence, puis trois regards.
    const f = path.join(x.l.automatisations, `${slug}.json`);
    fs.writeFileSync(f, JSON.stringify({ ...lireJson(f), depuis: heure(new Date(Date.now() - 3 * 86_400_000)) }));
    const y = monterAutos({ sabotage }, x.m);
    for (let i = 0; i < 2; i++) { y.autos.verifier(); await y.repos(slug); }
    assert.equal(y.lire(slug).passages.length, attendu);
  });
}

test("garde-fous : desactivee, chevauchement, question a l'utilisateur, agent interrompu", async () => {
  const x = monterAutos();
  const nom = x.ouvrir();
  const { slug } = x.creer({ cible: { agent: nom } });
  x.g["automatisations.modifier"]({ slug, active: false });
  x.autos.verifier(x.DEMAIN);
  assert.equal(x.lire(slug).passages.length, 0);
  // Ce qui a ete manque pendant la pause n'est pas rattrape.
  x.g["automatisations.modifier"]({ slug, active: true });
  x.autos.verifier();
  assert.equal(x.lire(slug).passages.length, 0);

  x.agents.regles = { juger: () => null, suite: () => {}, repos: () => ({ question: "On garde ?" }) };
  x.dire("message", { auteur: "utilisateur", debut: "x" }, x.h.lances[0]);
  x.dire("fin-de-tour", { reponse: "On garde ?" }, x.h.lances[0]);
  x.agents.regles = null;
  assert.equal(x.agents.fiche(nom).etat, "t-attend");
  x.g["automatisations.lancer"]({ slug });
  assert.throws(() => x.g["automatisations.lancer"]({ slug }), /already running/);
  x.autos.verifier(x.DEMAIN);
  assert.equal(x.lire(slug).passages.length, 1);
  await x.repos(slug);
  const [p] = x.lire(slug).passages;
  assert.deepEqual([p.reussi, p.prevu, x.tape(nom)], [false, null, ""]);
  assert.match(p.pourquoi, /On garde \?/);
  // La question repondue pendant l'attente : le texte part.
  x.g["automatisations.lancer"]({ slug });
  x.dire("message", { auteur: "utilisateur", debut: "oui" }, x.h.lances[0]);
  await x.repos(slug);
  assert.deepEqual([x.lire(slug).passages[1].reussi, x.tape(nom)], [true, "Bonjour."]);

  x.h.lances[0].tuer();
  await attendre(() => x.agents.fiche(nom).etat === "interrompu");
  x.g["automatisations.lancer"]({ slug });
  await x.repos(slug);
  assert.match(x.lire(slug).passages[2].pourquoi, /interrupted\. Turn it on again/);
  assert.equal(x.h.lances.length, 1);
});

test("service arrete pendant un passage : trace, et le texte ne repart pas", () => {
  const x = monterAutos({ patience: 60_000 });
  const nom = x.ouvrir();
  const { slug } = x.creer({ cible: { agent: nom } });
  x.h.libre = false;
  x.autos.verifier(x.DEMAIN);
  assert.equal(x.lire(slug).passages[0].reussi, null);
  const y = monterAutos({}, x.m);
  assert.match(y.lire(slug).passages[0].pourquoi, /stopped during this run/);
  y.autos.verifier();
  assert.equal(y.lire(slug).passages.length, 1);
  x.h.libre = true;
});

test("interpreter : rend ce qui est compris, dit ce qui manque, ne cree rien", async () => {
  let recu;
  let rendre;
  const x = monterAutos({ demander: async (c, schema) => { recu = c; assert.ok(schema.required); return rendre; } });
  const nom = x.ouvrir();
  const base = { nom: "Veille du matin", horaire: { type: "weekly", heure: "08:30", jours: ["lun"] }, cible: { type: "agent", agent: nom }, texte: "Fais la veille du jour.", doute: null };
  rendre = base;
  const r = await x.g["automatisations.interpreter"]({ phrase: `chaque lundi à 8h30, demande à ${nom} la veille du jour` });
  assert.ok(recu.includes(nom));
  assert.deepEqual([r.horaire, r.cible, r.problemes], [base.horaire, { agent: nom }, []]);
  assert.equal(r.en_clair, `Every Monday at 08:30, write to ${nom}: “Fais la veille du jour.”`);
  assert.deepEqual(x.g["automatisations.lister"](), []);
  assert.equal(x.creer(r).slug, "veille-du-matin");
  rendre = { ...base, horaire: { type: "interval", minutes: 5 }, cible: { type: "agent", agent: "absent" }, doute: "Quelle heure ?" };
  const flou = await x.g["automatisations.interpreter"]({ phrase: "souvent" });
  assert.deepEqual([flou.horaire, flou.cible, flou.en_clair], [null, null, null]);
  assert.deepEqual(flou.problemes, ["Quelle heure ?", "Every 5 minutes is too often. Choose at least 15 minutes.", "Berlioz doesn't know “absent”. Choose the agent or the project."]);
  // Ce qui manque n'est pas redit quand le doute le dit deja ; il l'est sinon. Jamais un nom de champ.
  const vide = { ...base, horaire: { type: "interval", minutes: null }, cible: { type: "agent", agent: null } };
  rendre = { ...vide, doute: "À quel moment, et à qui ?" };
  assert.deepEqual((await x.g["automatisations.interpreter"]({ phrase: "la veille" })).problemes, ["À quel moment, et à qui ?"]);
  rendre = vide;
  const sans = (await x.g["automatisations.interpreter"]({ phrase: "la veille" })).problemes;
  assert.deepEqual([sans.length, sans.some((p) => /interval|daily|agent:|horaire|cible/.test(p))], [2, false]);
});
