import test from "node:test";
import assert from "node:assert/strict";
import { attendReprise, conclure, coupeParClaude, libelleEtat, dernierGeste, equipiersDe, libelleModele, lignesAccueil, nomCourt, nomDe, nomParmi, phraseAgent, phraseInterruption, poserFiche, poserGeste, poserJauge, tenirOrdre } from "./agents.ts";

const fiche = (nom, etat, plus = {}) => ({
  nom, etat, type: "travail", dossier: "/x", projet: null, mission: null, parent: null,
  depuis: "2026-12-29T10:00:00+01:00", ...plus,
});
const noms = (l) => l.map((a) => a.nom);
const tetes = (l) => lignesAccueil(l).map((x) => x.agent.nom);
const equipier = (nom, parent, etat) => fiche(nom, etat, { type: "equipier", parent });

test("trois groupes : ce qui attend un geste, ce qui travaille, ce qui est prêt", () => {
  const l = [fiche("e", "libre"), fiche("d", "travaille"), fiche("c", "demarre"), fiche("b", "t-attend"), fiche("a", "interrompu")];
  assert.deepEqual(lignesAccueil(l).map((x) => [x.agent.nom, x.groupe]), [["a", 0], ["b", 0], ["d", 1], ["c", 2], ["e", 2]]);
});

test("le principal garde sa place, éteint, pendant qu'il s'allume, et prêt", () => {
  for (const etat of ["eteint", "demarre", "libre"]) {
    const l = [fiche("b", "libre"), fiche("a", "travaille"), fiche("principal", etat, { type: "principal", depuis: "2026-12-29T11:00:00+01:00" })];
    assert.deepEqual(tetes(l), ["a", "principal", "b"], etat);
  }
});

test("le principal passe devant dans son groupe, pas devant celui qui attend", () => {
  for (const etat of ["libre", "eteint"]) {
    const l = [fiche("b", "libre"), fiche("a", "t-attend"), fiche("principal", etat, { type: "principal", depuis: "2026-12-29T11:00:00+01:00" })];
    assert.deepEqual(tetes(l), ["a", "principal", "b"]);
  }
});

test("un persistant éteint reste, au bout de ceux qui sont prêts ; un agent de travail éteint s'en va", () => {
  const garde = (nom, etat, plus) => fiche(nom, etat, { type: "persistant", ...plus });
  const l = [garde("vieux", "eteint", { depuis: "2026-12-01T10:00:00+01:00" }), fiche("pret", "libre"), fiche("fini", "eteint"), garde("la", "travaille")];
  assert.deepEqual(lignesAccueil(l).map((x) => [x.agent.nom, x.groupe]), [["la", 1], ["pret", 2], ["vieux", 2]]);
});

test("un nouveau venu se pose à la fin de son groupe : personne d'autre ne bouge", () => {
  const l = [fiche("b", "travaille"), fiche("c", "travaille", { depuis: "2026-12-29T10:05:00+01:00" })];
  assert.deepEqual(tetes([fiche("a", "travaille", { depuis: "2026-12-29T10:30:00+01:00" }), ...l]), ["b", "c", "a"]);
});

test("l'ordre tenu garde places et groupes, donne les fiches du moment, et met un neuf à la fin", () => {
  const avant = lignesAccueil([fiche("a", "t-attend"), fiche("b", "travaille"), fiche("c", "libre")]);
  const tenues = tenirOrdre(avant, lignesAccueil([fiche("a", "travaille"), fiche("c", "t-attend"), fiche("neuf", "demarre")]));
  assert.deepEqual(tenues.map((l) => [l.agent.nom, l.agent.etat, l.groupe]), [["a", "travaille", 0], ["c", "t-attend", 2], ["neuf", "demarre", 2]]);
});

test("sous le nom : la mission, le dernier travail une fois close, ou rien", () => {
  const m = (titre, etat = "ouverte") => ({ faits: { titre, etat } });
  assert.equal(phraseAgent(fiche("a", "travaille"), m("Fix the cart")), "Fix the cart");
  assert.equal(phraseAgent(fiche("a", "libre"), m("Fix the cart", "close")), "Last job: Fix the cart");
  for (const rien of [m(null), null, undefined, { faits: null }]) assert.equal(phraseAgent(fiche("a", "libre"), rien), null);
});

test("un agent éteint quitte l'accueil, une mission interrompue y reste en alerte", () => {
  const l = [fiche("a", "eteint"), fiche("b", "t-attend"), fiche("c", "interrompu")];
  assert.deepEqual(tetes(l), ["b", "c"]);
});

test("à état égal, le plus ancien passe devant, quel que soit le fuseau écrit", () => {
  const l = [
    fiche("recent", "t-attend", { depuis: "2026-12-29T09:30:00Z" }),
    fiche("ancien", "t-attend", { depuis: "2026-12-29T10:00:00+01:00" }),
  ];
  assert.deepEqual(tetes(l), ["ancien", "recent"]);
});

test("le tri ne touche pas la liste reçue", () => {
  const l = [fiche("b", "travaille"), fiche("a", "t-attend")];
  lignesAccueil(l);
  assert.deepEqual(noms(l), ["b", "a"]);
});

test("une fiche sans jauge garde la dernière jauge connue, une fiche neuve s'ajoute", () => {
  const jauge = { contexte_pct: 38, modele: "Opus 5.6", effort: "high" };
  let l = poserJauge([fiche("a", "libre")], "a", jauge);
  l = poserFiche(l, fiche("a", "travaille"));
  assert.equal(l[0].etat, "travaille");
  assert.deepEqual(l[0].jauge, jauge);
  assert.deepEqual(noms(poserFiche(l, fiche("b", "libre"))), ["a", "b"]);
});

test("les équipiers d'un agent, sans les éteints ni ceux d'un autre", () => {
  const l = [
    fiche("a.r-1", "libre", { parent: "a" }),
    fiche("a.r-2", "eteint", { parent: "a" }),
    fiche("b.r-1", "libre", { parent: "b" }),
  ];
  assert.deepEqual(noms(equipiersDe(l, "a")), ["a.r-1"]);
});

test("le modèle et son effort se lisent, rien quand il n'est pas mesuré", () => {
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Opus 5.6", effort: "high" }), "Opus 5.6 · high");
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Haiku 5.5", effort: null }), "Haiku 5.5");
  assert.equal(libelleModele(null), null);
});

test("un équipier se range sous son agent et ne le fait pas monter quand il attend un ordre", () => {
  const l = [equipier("b.r-1", "b", "libre"), fiche("b", "travaille"), fiche("a", "libre")];
  const lignes = lignesAccueil(l);
  assert.deepEqual(lignes.map((x) => [x.agent.nom, noms(x.equipiers)]), [["b", ["b.r-1"]], ["a", []]]);
});

test("un équipier qui attend l'utilisateur fait monter la ligne de son agent", () => {
  assert.deepEqual(tetes([equipier("b.r-1", "b", "t-attend"), fiche("b", "travaille"), fiche("a", "libre")]), ["b", "a"]);
});

test("un équipier dont l'agent n'est plus à l'écran garde sa ligne", () => {
  assert.deepEqual(tetes([equipier("b.r-1", "b", "libre"), fiche("b", "eteint")]), ["b.r-1"]);
});

test("un équipier se nomme sans répéter son agent", () => {
  assert.equal(nomCourt(equipier("boutique-5.maquettiste-1", "boutique-5", "libre")), "maquettiste-1");
  assert.equal(nomCourt(fiche("boutique-5", "libre")), "boutique-5");
});

test("un geste s'ajoute au bon agent, ceux de plus de dix minutes sortent", () => {
  const g = (heure, sens) => ({ heure, sens });
  const vieux = g("2026-12-29T10:00:00+01:00", "lecture");
  const garde = g("2026-12-29T10:05:00+01:00", "ecriture");
  const neuf = g("2026-12-29T09:11:00Z", "commit");
  const l = poserGeste([fiche("a", "travaille", { activite: [vieux, garde] }), fiche("b", "libre")], "a", neuf);
  assert.deepEqual(l[0].activite, [garde, neuf]);
  assert.equal(l[1].activite, undefined);
  assert.equal(dernierGeste(l), Date.parse(neuf.heure));
  assert.deepEqual(poserFiche(l, fiche("a", "libre"))[0].activite, [garde, neuf]);
});

test("le nom affiché se montre, l'identifiant reste ; un équipier nommé garde son nom entier", () => {
  const cm = fiche("community-manager", "libre", { nom_affiche: "Community Manager" });
  assert.equal(nomDe(cm), "Community Manager");
  assert.equal(nomParmi([cm], "community-manager"), "Community Manager");
  assert.equal(nomParmi([cm], "parti-1"), "parti-1");
  assert.equal(nomCourt({ nom: "shop-5.designer-1", nom_affiche: "shop-5.designer-1", parent: "shop-5" }), "designer-1");
  assert.equal(nomCourt({ nom: "shop-5.designer-1", nom_affiche: "Lea", parent: "shop-5" }), "Lea");
});

test("la raison d'un arrêt ne dit que ce que le service sait", () => {
  const t = new Date(2026, 11, 29, 14, 50).getTime();
  const rien = { cause: null, quand: null, en_tour: null, ordinateur_redemarre: null, code: null, signal: null, erreur: null };
  const hier = new Date(2026, 11, 28, 23, 10).toISOString();
  const dit = (plus) => phraseInterruption({ ...rien, ...plus }, t);
  assert.equal(phraseInterruption(null, t), null);
  assert.equal(dit({ cause: "pas-repris" }), null);
  assert.equal(dit({ cause: "programme-arrete", quand: hier, en_tour: true, ordinateur_redemarre: true }), "Stopped yesterday at 23:10, halfway through; the computer has restarted since.");
  assert.equal(dit({ cause: "programme-arrete", quand: hier, en_tour: false, ordinateur_redemarre: false }), "Stopped yesterday at 23:10.");
  assert.equal(dit({ cause: "jamais-pret" }), "Stopped before it was ready.");
  assert.equal(dit({ cause: "pas-repris", ordinateur_redemarre: true, erreur: "The folder is gone." }), "The folder is gone.");
});

const LIMITE = { cause: "limite-usage", quand: "2026-12-29T13:00:00.000Z", erreur: "Usage limit reached.", detail: "You've hit your session limit", retour: null, reprise_prevue: null };
const coupe = (plus) => ({ nom: "x", type: "travail", etat: "interrompu", depuis: LIMITE.quand, activite: [], interruption: { ...LIMITE, ...plus } });

test("un agent coupé par Claude dit sa raison et l'heure de reprise donnée par le service", () => {
  const t = new Date(2026, 11, 29, 14, 50).getTime();
  const dit = (plus) => phraseInterruption({ ...LIMITE, en_tour: true, ...plus }, t);
  assert.equal(dit({ reprise_prevue: new Date(2026, 11, 29, 21, 42).toISOString() }), "Resumes at 21:42.");
  assert.equal(dit({ reprise_prevue: new Date(2026, 11, 30, 9, 0).toISOString() }), "Resumes tomorrow at 09:00.");
  assert.equal(dit({ retour: new Date(2026, 11, 29, 21, 41).toISOString() }), "The limit resets at 21:41.", "le retour de la limite n'est pas une reprise");
  assert.equal(dit({}), "No restart time known.");
  assert.equal(dit({ expliquee: false }), null, "l'heure vient avec la seconde fiche");
  assert.equal(dit({ cause: "memoire", erreur: "The computer ran out of memory." }), "The computer ran out of memory.");
  assert.deepEqual([libelleEtat(coupe({})), libelleEtat(coupe({ cause: "fournisseur" })), libelleEtat(coupe({ cause: "memoire" })), libelleEtat({ etat: "libre", interruption: null })], ["Usage limit", "Claude error", "Interrupted", "Ready"]);
});

test("un agent que Berlioz relancera reste avec ceux qui travaillent ; les autres montent", () => {
  const groupe = (a) => lignesAccueil([a])[0].groupe;
  assert.equal(groupe(coupe({ reprise_prevue: "2026-12-29T20:42:00.000Z" })), 1);
  assert.equal(groupe(coupe({ retour: "2026-12-29T20:41:00.000Z" })), 0);
  assert.equal(groupe(coupe({ cause: "fournisseur" })), 0);
  assert.equal(groupe(coupe({ cause: "memoire" })), 0);
});

test("seul un agent coupé par Claude s'éteint encore : les autres n'ont plus de programme", () => {
  assert.deepEqual(["limite-usage", "fournisseur", "memoire", "programme-arrete"].map((cause) => coupeParClaude(coupe({ cause }))), [true, true, false, false]);
  assert.equal(coupeParClaude({ etat: "eteint", interruption: null }), false);
});

test("tant que le service n'a pas tout dit, la ligne ne monte pas pour redescendre", () => {
  const premiere = { ...coupe({ expliquee: false }), nom: "x" };
  const un = poserFiche([{ ...premiere, etat: "travaille", interruption: null }], premiere);
  assert.equal(lignesAccueil(un)[0].groupe, 1);
  const sans = poserFiche(un, coupe({ expliquee: true, erreur: "Usage limit reached. It won't start again by itself." }));
  assert.equal(lignesAccueil(sans)[0].groupe, 0);
  // La seconde ne vient pas : la première vaut pour complète. Venue entre-temps, elle n'est pas touchée.
  assert.equal(attendReprise(conclure(un, "x", premiere.interruption)[0]), false);
  assert.deepEqual(conclure(sans, "x", premiere.interruption), sans);
  // Un service qui ne connaît pas le champ : la fiche est complète.
  assert.equal(attendReprise(coupe({})), false);
});

test("une panne dit son prochain essai, puis le renoncement", () => {
  const t = new Date(2026, 11, 29, 14, 32).getTime();
  const panne = { cause: "fournisseur", erreur: "Claude can't be reached, or is having problems.", reprise_prevue: new Date(2026, 11, 29, 14, 35).toISOString(), essai: 2, essais: 3, expliquee: true };
  assert.equal(phraseInterruption({ ...LIMITE, ...panne }, t), "Claude unreachable. Try 2 of 3 at 14:35.");
  assert.equal(lignesAccueil([coupe(panne)])[0].groupe, 1);
  const fini = { cause: "fournisseur", erreur: "Claude still can't be reached after 3 tries, so Berlioz stopped trying.", essai: null, essais: 3, expliquee: true };
  assert.equal(phraseInterruption({ ...LIMITE, ...fini }, t), "Claude unreachable after 3 tries.");
  assert.equal(phraseInterruption({ ...LIMITE, ...fini, essais: null }, t), fini.erreur, "sans le nombre, la phrase du service");
  assert.equal(lignesAccueil([coupe(fini)])[0].groupe, 0);
});

test("une mission en clôture le dit, sauf si l'agent attend un geste ou s'est arrêté", () => {
  const dit = (etat) => libelleEtat({ etat, interruption: null }, true);
  assert.deepEqual(["travaille", "libre", "demarre", "t-attend", "interrompu", "eteint"].map(dit), ["Finishing", "Finishing", "Finishing", "Waiting for you", "Interrupted", "Off"]);
  assert.equal(libelleEtat({ etat: "travaille", interruption: null }), "Working");
});
