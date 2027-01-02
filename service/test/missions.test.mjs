import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Abimes } from "../src/abimes.mjs";
import { BOUCLE, TEXTE_MAX, borner, refusCourrier, veilleurDeBoucles } from "../src/courrier.mjs";
import { ecrireJson, lireJson } from "../src/fichiers.mjs";
import { GABARIT, TITRES_COMPTE_RENDU, lireMission, rappelFiche, resteAFaire, titresManquants } from "../src/mission.mjs";
import { Regles } from "../src/regles.mjs";
import { dossierProjet, gestesProjets, langages, lireDecisions } from "../src/projets.mjs";
import { reglagesAgent, traduire } from "../src/harnais/claude-code.mjs";
import { attendre, monter } from "./faux.mjs";

const FICHE = `# Mission

## Objectif
Fusionner a.txt
et b.txt.

## Tâches
- [x] lire
- [~] fusionner
- [?] choisir un nom
- [ ] ranger

## Attente
Attente : une réponse de l'utilisateur : « Quel nom ? »

## Journal
- 29/12 20h00 : début

## Compte rendu
### Ce que tu voulais
Un fichier.
### Ce qui est fait
Ce qui est fait tient en une ligne.
**Ce qui reste**
- [ ] ranger les vieux fichiers
2. prévenir Alix
Les difficultés : aucune
## Les règles à revoir
Rien.
`;

test("lecture d'une fiche remplie", () => {
  const m = lireMission(FICHE);
  assert.equal(m.objectif, "Fusionner a.txt et b.txt.");
  assert.deepEqual(m.taches.map((t) => t.etat), ["fait", "en-cours", "t-attend", "a-faire"]);
  assert.deepEqual(m.attente, { type: "reponse", question: "Quel nom ?" });
  assert.deepEqual(m.journal, ["29/12 20h00 : début"]);
  assert.deepEqual(titresManquants(m), []);
  assert.equal(m.compte_rendu["Ce qui est fait"], "Ce qui est fait tient en une ligne.");
  assert.deepEqual(resteAFaire(m), ["ranger les vieux fichiers", "prévenir Alix"]);
});

test("le gabarit est vide, et ses exemples ne passent pas pour du contenu", () => {
  const m = lireMission(GABARIT);
  assert.deepEqual([m.objectif, m.taches, m.attente, m.journal], ["", [], null, []]);
  assert.deepEqual(titresManquants(m), TITRES_COMPTE_RENDU);
  assert.match(rappelFiche(m, "/f"), /objectif.*Attente/s);
  assert.equal(rappelFiche(lireMission(FICHE), "/f"), null);
});

test("ligne Attente : formes rencontrees, derniere ligne retenue", () => {
  const lire = (t) => lireMission(`## Attente\n${t}\n`).attente;
  assert.deepEqual(lire("Attente : un ordre"), { type: "ordre", question: null });
  assert.deepEqual(lire("**Attente :** une réponse de l'utilisateur : on garde ?"), { type: "reponse", question: "on garde ?" });
  assert.deepEqual(lire("- Attente : la réponse de l’utilisateur"), { type: "reponse", question: "la réponse de l’utilisateur" });
  assert.equal(lire("Attente : une réponse : « a »\nAttente : un ordre").type, "ordre");
  // La question va jusqu'au dernier guillemet fermant : elle en cite parfois d'autres (vu le 02/01/2027).
  for (const [t, question] of [
    ["une réponse de l'utilisateur : « quel titre : « Le port » ou « La houle » ? »", "quel titre : « Le port » ou « La houle » ?"],
    ["une réponse de l'utilisateur : « On garde « Le port » »", "On garde « Le port »"],
    ["une réponse de l'utilisateur : « On garde ? » (les deux vont)", "On garde ?"],
    ["une réponse de l'utilisateur : « On garde ? », sinon « La houle » ira", "On garde ? », sinon « La houle"],
  ]) assert.deepEqual(lire(`Attente : ${t}`), { type: "reponse", question }, t);
  // Un autre agent, sous toutes les formes ; la premiere a ete ecrite par un vrai agent le 29/12/2026.
  for (const t of ["une réponse de work-3.relecteur-1", "un agent : work-3.relecteur-1", "la réponse de l'équipier work-3.relecteur-1 : « ma fiche est-elle claire ? »", "**work-3.relecteur-1**"]) {
    assert.deepEqual(lire(`Attente : ${t}`), { type: "agent", question: null, agent: "work-3.relecteur-1" }, t);
  }
  assert.deepEqual(lire("Attente : le retour de mon sous-agent"), { type: "agent", question: null, agent: null, sous_agent: true });
  assert.equal(lire("Attente : un agent : scout").agent, "scout");
  assert.equal(lire("Attente : un agent : relecteur (pas encore allumé)").agent, "relecteur");
  // La question a l'utilisateur peut parler d'un agent : c'est toujours lui qu'on attend.
  for (const t of ["une réponse de l'utilisateur : « j'éteins l'équipier work-3.relecteur-1 ? »", "une réponse : « un autre agent ? »", "une réponse de l'utilisateur sur work-3.relecteur-1"]) {
    assert.equal(lire(`Attente : ${t}`).type, "reponse", t);
  }
  assert.equal(lireMission("## Journal\nAttente : un ordre\n").attente.type, "ordre");
});

test("« Rien » n'est pas une chose a faire", () => {
  const reste = (t) => resteAFaire({ compte_rendu: { "Ce qui reste": t } });
  for (const t of ["Rien.", "- Rien à signaler", "Aucune", ""]) assert.deepEqual(reste(t), [], t);
  assert.deepEqual(reste("- Rien n'est testé sur Mac, le faire avant la sortie"), ["Rien n'est testé sur Mac, le faire avant la sortie"]);
});

test("regle du courrier, tout le tableau du contrat", () => {
  const p = { nom: "p", type: "principal" };
  const [v, c] = ["v", "c"].map((nom) => ({ nom, type: "persistant", nom_affiche: `Agent ${nom}` }));
  const [a, b] = ["a", "b"].map((nom) => ({ nom, type: "travail" }));
  const [ea, eb] = [a, b].map((t) => ({ nom: `${t.nom}.e`, type: "equipier", parent: t.nom }));
  const tous = [p, v, c, a, b, ea, eb, null];
  const persistants = [p, v, c];
  const permis = tous.slice(0, -1).map((de) => [de.nom, tous.filter((x) => !refusCourrier(de, x, { nomVers: x?.nom ?? "Autre session", persistants })).map((x) => x.nom).join(" ")]);
  assert.deepEqual(permis, [["p", "v c a b"], ["v", "p c a b"], ["c", "p v a b"], ["a", "p v c a.e"], ["b", "p v c b.e"], ["a.e", "a"], ["b.e", "b"]]);
  // Le refus donne la liste du moment, sans celui qui ecrit, avec les noms que l'utilisateur emploie.
  assert.match(refusCourrier(v, null, { nomVers: "Agent c", persistants }), /permis : les agents permanents p, c \(« Agent c »\) et les agents de travail\./);
  assert.match(refusCourrier(a, b, { nomVers: "b", persistants: [] }), /permis : tes équipiers\./);
});

test("courrier : le nom affiche d'un agent permis est refuse avec la bonne adresse, celui d'un autre sans", () => {
  const m = monterRegles();
  const dossier = path.join(m.l.dossier, "cm");
  fs.mkdirSync(dossier);
  m.ouvrir({ type: "persistant", nom_affiche: "Community Manager", dossier });
  const a = m.ouvrir({ type: "travail", nom_affiche: "Rapport A" });
  const b = m.ouvrir({ type: "travail", nom_affiche: "Rapport B" });
  const refus = (de, vers) => m.dire("outil", { outil: "SendMessage", vers, debut: "x", appel: "t1", adresse_vers: "uds:/x/1.sock" }, de.t);
  assert.match(refus(a, "community manager"), /est le nom affiché de l'agent « community-manager »\. Renvoie-lui ton message avec to = "community-manager"/);
  assert.equal(refus(a, "community-manager"), null);
  assert.match(refus(a, "Rapport B"), /tu ne peux pas écrire à « Rapport B »\. Destinataires permis : les agents permanents community-manager \(« Community Manager »\) et tes équipiers/);
  assert.ok(b.t.consigne.includes("community-manager (« Community Manager »)"));
});

test("boucle : douze reponses de suite entre deux agents alertent, une fois, sans rien bloquer", () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const dossier = path.join(m.l.dossier, "scout");
  fs.mkdirSync(dossier);
  const v = m.ouvrir({ type: "persistant", nom_affiche: "Scout", dossier });
  const boucles = () => m.evenements.filter(([e, x]) => e === "alerte" && x.type === "boucle").map(([, x]) => [x.agent.nom, x.avec.nom, x.reponses]);
  let n = 0;
  const ecrire = (de, vers, remis = true) => {
    const appel = `t${n++}`;
    assert.equal(m.dire("outil", { outil: "SendMessage", vers: vers.nom, debut: "x", appel, adresse_vers: "uds:/x/1.sock" }, de.t), null);
    m.dire("outil-fini", { appel, remis }, de.t);
  };
  const reponses = (k) => { for (let i = 0; i < k; i++) ecrire(...(i % 2 ? [v, p] : [p, v])); };
  // Des nouvelles dans un seul sens, ou des envois qui ne partent pas : pas une boucle.
  for (let i = 0; i < 40; i++) ecrire(p, v);
  for (let i = 0; i < 40; i++) ecrire(...(i % 2 ? [v, p] : [p, v]), false);
  assert.deepEqual(boucles(), []);
  reponses(BOUCLE - 2);
  // L'utilisateur parle a l'un des deux : c'est lui qui mene, la suite repart de zero.
  m.dire("message", { auteur: "utilisateur" }, v.t);
  reponses(BOUCLE - 1);
  assert.deepEqual(boucles(), []);
  ecrire(v, p);
  assert.deepEqual(boucles(), [["scout", "main-agent", BOUCLE]]);
  reponses(BOUCLE - 1);
  assert.equal(boucles().length, 1);
  ecrire(v, p);
  assert.deepEqual(boucles()[1], ["scout", "main-agent", 2 * BOUCLE]);
});

test("boucle : dix minutes de silence rompent la suite", () => {
  const suite = (ecart) => { const b = veilleurDeBoucles({ seuil: 4 }); let t = 1e12; return [0, 1, 2, 3].map((i) => b.message(...(i % 2 ? ["a", "b"] : ["b", "a"]), t += ecart)); };
  assert.deepEqual(suite(11 * 60_000), [null, null, null, null]);
  assert.deepEqual(suite(9 * 60_000), [null, null, null, 4]);
});

function monterRegles({ projet = false, l, patience = 200 } = {}) {
  const m = monter(l);
  if (projet) {
    const dossier = path.join(m.l.dossier, "projets", "essai");
    fs.mkdirSync(dossier, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: dossier });
    ecrireJson(m.l.reglages, { dossier_projets: path.join(m.l.dossier, "projets") });
    m.projet = dossier;
  }
  m.regles = new Regles({ lieux: m.l, agents: m.agents, emettre: (e, p) => m.evenements.push([e, p]), patience });
  m.agents.regles = m.regles;
  m.ouvrir = (p) => {
    const f = m.agents.ouvrir(p);
    const t = m.h.lances.at(-1);
    const dire = (signal, plus) => m.dire(signal, plus, t);
    dire("allume", { source: "startup" });
    return { f, t, dire, nom: f.nom, etat: () => m.agents.fiche(f.nom), md: f.mission && path.join(f.mission, "mission.md") };
  };
  m.alertes = () => m.evenements.filter(([e]) => e === "alerte").map(([, p]) => p.type);
  return m;
}

test("ouverture : fiche au gabarit, faits, exclusion de git une seule fois", () => {
  const m = monterRegles({ projet: true });
  const a = m.ouvrir({ type: "travail", projet: "essai" });
  assert.match(a.f.mission, /essai\/\.berlioz\/missions\/\d{4}-\d\d-\d\d-essai-1$/);
  assert.equal(fs.readFileSync(a.md, "utf8"), GABARIT);
  const faits = lireJson(path.join(a.f.mission, "faits.json"));
  assert.deepEqual([faits.titre, faits.etat, faits.agent], [null, "ouverte", "essai-1"]);
  assert.ok(a.t.consigne.includes(a.md));
  const exclusion = path.join(m.projet, ".git/info/exclude");
  assert.match(fs.readFileSync(exclusion, "utf8"), /^\.berlioz\/$/m);
  fs.writeFileSync(exclusion, "");
  m.ouvrir({ type: "travail", projet: "essai" });
  assert.equal(fs.readFileSync(exclusion, "utf8"), "");
});

test("fin de tour : refusee une fois, puis l'etat vient de la ligne Attente", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  a.dire("message", { auteur: "utilisateur" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplète/);
  assert.equal(a.etat().etat, "travaille");
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.equal(a.etat().etat, "libre");
  fs.writeFileSync(a.md, FICHE);
  a.dire("message", { auteur: "utilisateur" });
  assert.equal(a.dire("fin-de-tour", { relance: false }), null);
  assert.deepEqual([a.etat().etat, a.etat().question], ["t-attend", "Quel nom ?"]);
  await attendre(() => p.t.tape);
  assert.equal(p.t.tape, `[Berlioz] Mission ouverte : work-1 sans projet. Objectif : Fusionner a.txt et b.txt. Fiche : ${a.md}`);
  m.regles.veiller();
  a.dire("fin-de-tour", { relance: false });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(p.t.tape.match(/Mission ouverte/g).length, 1);
  assert.equal(p.dire("fin-de-tour", { relance: false }), null);
});

test("fin de tour : une question que la ligne Attente ne dit pas est reclamee une fois", () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const attente = (t) => fs.writeFileSync(a.md, FICHE.replace(/^Attente : .*$/m, `Attente : ${t}`));
  const finir = (reponse, relance = false) => a.dire("fin-de-tour", traduire({ hook_event_name: "Stop", last_assistant_message: reponse, stop_hook_active: relance }));
  attente("un ordre");
  assert.equal(finir("C'est fait."), null);
  assert.equal(finir("Que faire ? J'ai choisi b."), null);
  for (const q of ["On garde ce mot ?", "Fait.\n\n**On garde « ce mot ? »**\n"]) assert.match(finir(q), /finit par une question/, q);
  assert.equal(finir("On garde ce mot ?", true), null);
  assert.equal(a.etat().etat, "libre");
  attente("une réponse de l'utilisateur : « On garde ce mot ? »");
  assert.equal(finir("On garde ce mot ?"), null);
  assert.deepEqual([a.etat().etat, a.etat().question], ["t-attend", "On garde ce mot ?"]);
});

test("service coupe pendant un tour : l'agent est prevenu une fois, les autres ne recoivent rien", async () => {
  const m = monterRegles();
  const ouvrir = () => { const a = m.ouvrir({ type: "travail" }); fs.writeFileSync(a.md, FICHE); return a; };
  const [travaille, libre, question, permission] = [ouvrir(), ouvrir(), ouvrir(), ouvrir()];
  for (const a of [travaille, question, permission]) a.dire("message", { auteur: "utilisateur", debut: "x" });
  fs.writeFileSync(question.md, FICHE.replace(/^Attente : .*$/m, "Attente : une réponse de l'utilisateur : « Rouge ? »"));
  question.dire("fin-de-tour", { reponse: "Rouge ?" });
  permission.dire("demande", { cle: "k", question: "Lancer make ?" });
  assert.deepEqual([travaille, libre, question, permission].map((a) => a.etat().etat), ["travaille", "libre", "t-attend", "t-attend"]);

  // Le service revient sur le meme dossier ; `avant` : ce qui arrive a l'agent avant que Berlioz ne lui ecrive.
  const revenir = async (avant = () => {}) => {
    const n = monterRegles({ l: m.l, patience: 10_000 });
    n.h.libre = false;
    const reprise = n.agents.reprendreTous();
    for (let i = 1; i <= 4; i++) { await attendre(() => n.h.lances.length === i); n.dire("allume", { source: "resume" }); }
    await reprise;
    avant(n);
    n.h.libre = true;
    await new Promise((r) => setTimeout(r, 600));
    return { n, tapes: n.h.lances.map((t) => t.tape) };
  };
  const coupures = (a) => m.regles.lireFiche(a.nom).faits.coupures;
  const un = await revenir();
  // Berlioz le note lui-meme. Le service n'a pas eu le temps de noter son arret : l'heure reste inconnue.
  for (const a of [travaille, permission]) {
    assert.equal(coupures(a).length, 1);
    assert.equal(coupures(a)[0].heure, null);
    assert.ok(Date.now() - Date.parse(coupures(a)[0].reprise) < 5000);
  }
  assert.deepEqual([coupures(libre), coupures(question)], [[], []]);
  assert.match(un.tapes[0], /^\[Berlioz\] Le service a redémarré pendant ton tour\. Reprends où tu en étais\..*vérifie.*journal/);
  assert.equal(un.tapes[0].match(/\[Berlioz\]/g).length, 1);
  assert.deepEqual([un.tapes[1], un.tapes[2]], ["", ""]);
  assert.equal(un.n.agents.fiche(question.nom).question, "Rouge ?");
  // Une permission jamais repondue est un tour coupe : sans cela, sa question disparaitrait.
  assert.match(un.tapes[3], /Reprends/);

  // Coupe de nouveau juste apres : pas de relance en boucle. Dix minutes plus tard, si.
  un.n.dire("message", { auteur: "berlioz" }, un.n.h.lances[0]);
  const programme = m.l.agent(travaille.nom).programme;
  assert.equal(lireJson(programme).tour, true);
  const deux = await revenir();
  assert.equal(deux.tapes[0], "");
  assert.deepEqual([coupures(travaille).length, coupures(travaille)[1]], [2, { heure: null, reprise: null, cause: "service" }]);
  deux.n.dire("message", { auteur: "utilisateur" }, deux.n.h.lances[0]);
  ecrireJson(programme, { ...lireJson(programme), relance: "2026-01-01T00:00:00+01:00" });
  // L'utilisateur lui a ecrit le premier : c'est lui qui dit la suite.
  const trois = await revenir((n) => n.dire("message", { auteur: "utilisateur" }, n.h.lances[0]));
  assert.equal(trois.tapes[0], "");
  assert.deepEqual([coupures(travaille).length, coupures(travaille)[2]], [3, { heure: null, reprise: null, cause: "service" }]);
  ecrireJson(programme, { ...lireJson(programme), tour: true, relance: "2026-01-01T00:00:00+01:00" });
  assert.match((await revenir()).tapes[0], /Reprends/);
});

test("coupure : l'heure de l'arret quand le service l'a notee, meme si l'agent ne revient pas", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  // Une mission d'avant ce fait n'en a pas la liste.
  const faits = path.join(a.etat().mission, "faits.json");
  const { coupures: _, ...ancien } = lireJson(faits);
  ecrireJson(faits, ancien);
  assert.deepEqual(m.regles.lireFiche(a.nom).faits.coupures, []);
  a.dire("message", { auteur: "utilisateur", debut: "x" });
  await m.agents.arreter();
  const { arret } = lireJson(m.l.agent(a.nom).programme);
  assert.ok(arret);
  const fiche = m.l.agent(a.nom).fiche;
  ecrireJson(fiche, { ...lireJson(fiche), dossier: path.join(m.l.dossier, "parti") });
  const n = monterRegles({ l: m.l });
  await n.agents.reprendreTous();
  assert.equal(n.agents.fiche(a.nom).etat, "interrompu");
  assert.deepEqual(n.regles.lireFiche(a.nom).faits.coupures, [{ heure: arret, reprise: null, cause: "service" }]);
});

test("agent coupe : jamais libre avant sa relance, et rien ne lui est remis avant elle", async () => {
  const revenir = async ({ patience = 10_000, saisie = true, pendant = () => {} } = {}) => {
    const m = monterRegles();
    const { nom } = m.ouvrir({ type: "travail" });
    m.dire("message", { auteur: "utilisateur", debut: "x" }, m.h.lances[0]);
    const n = monterRegles({ l: m.l, patience });
    n.h.libre = false;
    const reprise = n.agents.reprendreTous();
    await attendre(() => n.h.lances.length === 1);
    const t = n.h.lances[0];
    pendant(n, nom);
    n.dire("allume", { source: "resume" });
    n.dire("attend");
    await reprise;
    await new Promise((r) => setTimeout(r, 300));
    n.h.libre = saisie;
    const etats = () => n.evenements.filter(([e, p]) => e === "agent.change" && p.agent.nom === nom).map(([, p]) => p.agent.etat);
    return { n, nom, t, etats };
  };
  // Un message de Berlioz deja en file, et une automatisation : tous deux attendent la relance.
  const un = await revenir({ pendant: (n, nom) => { n.regles.prevenir(nom, "[Berlioz] Un courrier"); n.agents.ecrire(nom, "Une automatisation", { sansQuestion: true, patience: 10_000 }); } });
  await attendre(() => /courrier/.test(un.t.tape) && /automatisation/.test(un.t.tape));
  assert.match(un.t.tape, /^\[Berlioz\] Le service a redémarré/);
  assert.equal(un.t.tape.match(/Le service a redémarré/g).length, 1);
  un.n.dire("message", { auteur: "berlioz" }, un.t);
  assert.deepEqual(un.etats(), ["demarre", "travaille"]);
  un.n.dire("fin-de-tour", { relance: true }, un.t);
  assert.equal(un.etats().at(-1), "libre");

  // La relance ne passe pas (un brouillon tient la saisie) : l'etat vrai est dit, et la suite n'est pas bloquee.
  const deux = await revenir({ patience: 200, saisie: false });
  await attendre(() => deux.etats().at(-1) === "libre");
  assert.deepEqual([deux.etats(), deux.n.alertes()], [["demarre", "travaille", "libre"], ["message-non-remis"]]);
  deux.n.h.libre = true;
  await deux.n.regles.prevenir(deux.nom, "[Berlioz] Un courrier");
  assert.match(deux.t.tape, /^\[Berlioz\] Un courrier/);

  // L'utilisateur, lui, n'attend pas, et son message remplace la relance.
  const trois = await revenir({ saisie: false });
  trois.n.h.libre = true;
  await trois.n.agents.ecrire(trois.nom, "Laisse tomber", { devant: true });
  trois.n.dire("message", { auteur: "utilisateur" }, trois.t);
  trois.n.dire("fin-de-tour", { relance: true }, trois.t);
  assert.equal(trois.etats().at(-1), "libre");
});

test("cloture : compte rendu reclame, controle, recopie ; agent et equipier eteints", async () => {
  const m = monterRegles({ projet: true });
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail", projet: "essai" });
  const e = m.ouvrir({ type: "equipier", parent: a.nom, role: "relire" });
  assert.match(e.t.consigne, /Ton rôle : relire\./);
  fs.writeFileSync(a.md, FICHE.replace(/### Ce que tu voulais[\s\S]*/, ""));
  await m.regles.terminer(a.nom);
  await attendre(() => a.t.tape.includes("Les règles à revoir"));
  a.dire("message", { auteur: "berlioz" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /Ce que tu voulais.*Les règles à revoir/);
  fs.writeFileSync(a.md, FICHE);
  const etat = path.join(m.projet, ".berlioz", "ou-en-est-on.md");
  assert.ok(a.t.tape.includes(etat));
  // Ni absent, ni laisse par une mission passee, ni ecrit par une autre mission en cours.
  const manque = () => a.dire("fin-de-tour", { relance: false }) ?? "";
  assert.match(manque(), /Pour le projet, réécris .*ou-en-est-on\.md.*, essai-1 »/);
  assert.doesNotMatch(manque(), /Ce que tu voulais/);
  fs.writeFileSync(etat, "Tout reste à faire.\n2026-12-01, essai-1\n");
  fs.utimesSync(etat, 1e9, 1e9);
  assert.match(manque(), /ou-en-est-on/);
  fs.writeFileSync(etat, "Rien.\n2026-12-29, essai-7\n");
  assert.match(manque(), /ou-en-est-on/);
  fs.writeFileSync(etat, "Fusion faite, à relire.\n2026-12-29, essai-1\n");
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  await attendre(() => a.etat().etat === "eteint" && e.etat().etat === "eteint");
  const faits = lireJson(path.join(a.f.mission, "faits.json"));
  assert.equal(faits.etat, "close");
  assert.ok(faits.close);
  assert.deepEqual(faits.equipiers, [{ nom: "essai-1.relire-1", role: "relire", etat: "rendu" }]);
  assert.equal(fs.readFileSync(path.join(m.projet, ".berlioz/reste-a-faire.md"), "utf8"), "# Reste à faire\n\n- ranger les vieux fichiers\n- prévenir Alix\n");
  await attendre(() => p.t.tape.includes(`[Berlioz] Mission close : essai-1 sur essai. Compte rendu : ${a.md}`));
  await assert.rejects(m.agents.rallumer(a.nom), /closed/);
  assert.deepEqual(m.alertes(), []);
});

test("cloture sans compte rendu : la mission reste ouverte, l'utilisateur est alerte", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const changements = () => m.evenements.filter(([e, p]) => e === "mission.change" && p.agent === a.nom).length;
  const avant = changements();
  await m.regles.terminer(a.nom);
  assert.equal(m.regles.lireFiche(a.nom).faits.etat, "en-cloture");
  assert.equal(changements(), avant + 1);
  // Un tour deja en cours finit avant que la demande soit lue : il ne compte pas.
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplet/);
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.deepEqual(m.alertes(), []);
  a.dire("message", { auteur: "berlioz" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplet/);
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.deepEqual(m.alertes(), ["compte-rendu-incomplet"]);
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
  // Eteint pendant une cloture, ou service relance au milieu : la mission redevient ouverte.
  await m.regles.terminer(a.nom);
  await m.agents.eteindre(a.nom);
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
  assert.equal(m.alertes().filter((t) => t === "compte-rendu-incomplet").length, 2);
  const faits = path.join(a.f.mission, "faits.json");
  ecrireJson(faits, { ...lireJson(faits), etat: "en-cloture" });
  new Regles({ lieux: m.l, agents: m.agents, emettre: () => {} }).auDemarrage();
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
});

test("mort d'un agent : mission interrompue, principal prevenu, rouverte s'il est rallume", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  a.t.tuer();
  await attendre(() => p.t.tape.includes("[Berlioz] Mission interrompue : work-1 sans projet."));
  assert.equal(m.regles.faits(a.etat()).etat, "interrompue");
  await m.agents.rallumer(a.nom);
  m.dire("allume", { source: "resume" });
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
});

test("courrier : refus, registre, et l'utilisateur qui ecrit a un equipier", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  const e = m.ouvrir({ type: "equipier", parent: a.nom, role: "relire" });
  // Un envoi accepte ne s'inscrit qu'avec son resultat.
  let n = 0;
  const envoyer = (qui, vers, remis = true) => {
    const appel = `t${++n}`;
    const refus = qui.dire("outil", { outil: "SendMessage", vers, debut: "x", appel });
    if (!refus && remis !== null) qui.dire("outil-fini", { outil: "SendMessage", appel, remis });
    return refus;
  };
  assert.equal(envoyer(e, a.nom), null);
  assert.match(envoyer(e, p.nom), /Destinataires permis : ton agent de travail/);
  assert.match(envoyer(e, "Autre session"), /ne peux pas écrire/);
  assert.equal(e.dire("outil", { outil: "SendMessage", vers: "main", debut: "x", sous_agent: true }), null);
  assert.equal(envoyer(a, e.nom), null);
  const envoi = { outil: "SendMessage", vers: e.nom, debut: "x" };
  // Avec ou sans homonyme, le service n'en sait rien : il donne l'adresse et n'affirme pas qu'il y en a un.
  const reference = a.dire("outil", { ...envoi, reference: true, adresse_vers: "uds:/a/1.sock" });
  assert.match(reference, /to = "uds:\/a\/1\.sock"/);
  assert.doesNotMatch(reference, /plusieurs|s'appellent/);
  assert.match(a.dire("outil", { ...envoi, adresse_vers: null }), /pas encore joignable/);
  const lignes = () => m.regles.courrier.lister().map((l) => [l.refuse, l.remis]);
  const avant = lignes().length;
  assert.equal(envoyer(a, e.nom, false), null);
  assert.deepEqual(lignes().at(-1), [false, false]);
  // Ni resultat ni refus : solde a la fin du tour.
  assert.equal(envoyer(a, e.nom, null), null);
  assert.equal(lignes().length, avant + 1);
  a.dire("fin-de-tour", { relance: true });
  assert.deepEqual(lignes().slice(avant), [[false, false], [false, false]]);
  // Ses propres sous-agents : ni regle, ni registre.
  assert.equal(a.dire("outil", { outil: "SendMessage", vers: "a170a39312687bd6e", debut: "x", appel: "s", a_lui: true }), null);
  assert.match(a.dire("outil", { outil: "SendMessage", vers: "a170a39312687bd6e", debut: "x", appel: "s" }), /ne peux pas écrire/);
  assert.match(a.dire("outil", { outil: "mcp__claude-peers__send_message" }), /SendMessage/);
  assert.equal(a.dire("outil", { outil: "mcp__claude-peers__list_peers" }), null);
  await m.agents.eteindre(e.nom);
  assert.match(envoyer(a, e.nom), /éteint/);
  assert.deepEqual(m.regles.courrier.lister().map((l) => l.refuse), [false, true, true, false, true, true, false, false, true, true]);
  assert.equal(m.regles.courrier.lister({ agent: p.nom }).length, 1);
  assert.deepEqual(m.regles.courrier.lister({ depuis: "2100-01-01" }), []);
  await m.agents.rallumer(e.nom);
  m.dire("allume", { source: "resume" });
  m.dire("message", { auteur: a.nom, debut: "rien" });
  m.dire("message", { auteur: "utilisateur", debut: "Relis\naussi b" });
  await attendre(() => a.t.tape);
  assert.equal(a.t.tape, `[Berlioz] L'utilisateur a écrit à ${e.nom} : « Relis aussi b »`);
});

const LONG = `Voici la liste, dans l'ordre :\n\n- une première chose, ${"expliquée ".repeat(30)}\n- une deuxième\n\n\tPuis un dernier paragraphe.\n`;

test("courrier : chaque message est garde en entier, et seulement au courrier", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const e = m.ouvrir({ type: "equipier", parent: a.nom, role: "relire" });
  // De la charge du harnais au registre, avec sa vraie traduction.
  const charge = (message, to, tool_use_id) => traduire({ hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_use_id, tool_input: { to, message } });
  const envoyer = (message, to, remis) => {
    const { signal, ...s } = charge(message, to, "t");
    if (!a.dire(signal, s)) a.dire("outil-fini", { outil: "SendMessage", appel: "t", remis });
    return m.regles.courrier.lister().at(-1);
  };
  const debut = LONG.slice(0, 200).replace(/\s+/g, " ").trim();
  for (const [to, remis, etat] of [[e.nom, true, [false, true]], [e.nom, false, [false, false]], ["Autre session", false, [true, false]]]) {
    const l = envoyer(LONG, to, remis);
    assert.deepEqual([l.texte, l.debut, "coupe" in l, [l.refuse, l.remis]], [LONG, debut, false, etat], `${to}, ${remis}`);
  }
  // Une session hors de Berlioz.
  const { signal, ...recu } = traduire({ hook_event_name: "UserPromptSubmit", prompt: `<cross-session-message from="uds:/x.sock" from-name="ailleurs">\n${LONG}</cross-session-message>` });
  a.dire(signal, { ...recu, externe: true });
  assert.deepEqual([m.regles.courrier.lister().at(-1).de, m.regles.courrier.lister().at(-1).texte], ["ailleurs", LONG.trim()]);
  // Berlioz lui-meme.
  await m.regles.prevenir(a.nom, `[Berlioz] ${LONG}`);
  assert.equal(m.regles.courrier.lister().at(-1).texte, LONG);
  const pousses = m.evenements.filter(([ev]) => ev === "courrier.nouveau").map(([, p]) => p.ligne);
  assert.deepEqual(pousses, m.regles.courrier.lister());
  assert.equal(pousses.length, 5);
  const journal = fs.readdirSync(m.l.signaux).map((f) => fs.readFileSync(path.join(m.l.signaux, f), "utf8")).join("");
  assert.match(journal, /Voici la liste/);
  assert.doesNotMatch(journal, /dernier paragraphe|"texte"/);
});

test("courrier : un message s'arrete a la borne et le dit ; une ligne d'avant ce champ reste lisible", () => {
  assert.deepEqual(borner("x".repeat(TEXTE_MAX)), { texte: "x".repeat(TEXTE_MAX) });
  assert.deepEqual(borner("x".repeat(TEXTE_MAX + 1)), { texte: "x".repeat(TEXTE_MAX), coupe: true });
  assert.deepEqual(borner(`${"x".repeat(TEXTE_MAX - 1)}\u{1F600}`), { texte: "x".repeat(TEXTE_MAX - 1), coupe: true });
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const vieille = { heure: "2026-12-29T10:00:00+01:00", de: "autre", vers: a.nom, debut: "Bonjour", refuse: false, remis: true };
  fs.writeFileSync(m.l.courrier, `${JSON.stringify(vieille)}\n`);
  a.dire("outil", { outil: "SendMessage", vers: "Autre session", debut: "x", texte: "x".repeat(TEXTE_MAX + 1), appel: "t" });
  const [avant, neuve] = m.regles.courrier.lister({ agent: a.nom });
  assert.deepEqual(avant, vieille);
  assert.deepEqual([neuve.texte.length, neuve.coupe], [TEXTE_MAX, true]);
});

test("saisie prise : Berlioz ne tape rien, renonce et alerte", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  m.h.libre = false;
  assert.equal(await m.regles.prevenir(a.nom, "[Berlioz] x"), false);
  assert.equal(a.t.tape, "");
  assert.deepEqual(m.alertes(), ["message-non-remis"]);
  m.h.libre = true;
  assert.equal(await m.regles.prevenir(a.nom, "[Berlioz] y"), true);
  assert.equal(a.t.tape, "[Berlioz] y");
});

test("un agent de travail demande un equipier, lui seul", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  const demander = (qui, plus = {}) => m.regles.demander({ agent: qui.nom, lancement: qui.t.agent.lancement, charge: { role: "relecteur" }, ...plus });
  const attente = demander(a);
  m.dire("allume", { source: "startup" }, m.h.lances.at(-1));
  const r = await attente;
  assert.equal(r.ok, true);
  assert.match(r.texte, /Équipier allumé : work-1\.relecteur-1\. .*to = "work-1\.relecteur-1"/);
  const e = m.h.lances.at(-1);
  assert.equal(m.agents.fiche("work-1.relecteur-1").parent, a.nom);
  // Il attend cet equipier : il travaille encore, jusqu'a ce que l'equipier s'eteigne.
  fs.writeFileSync(a.md, FICHE.replace(/^Attente : .*$/m, "Attente : une réponse de work-1.relecteur-1"));
  a.dire("message", { auteur: "utilisateur", debut: "x" });
  a.dire("fin-de-tour", { reponse: "ok" });
  assert.deepEqual([a.etat().etat, a.etat().question, a.etat().attend], ["travaille", null, "work-1.relecteur-1"]);
  // `attend` ne vaut qu'une fois le tour fini, et pour un agent connu et allume.
  const finir = (attente) => {
    a.dire("message", { auteur: "utilisateur", debut: "x" });
    fs.writeFileSync(a.md, FICHE.replace(/^Attente : .*$/m, `Attente : ${attente}`));
    const pendant = a.etat().attend;
    a.dire("fin-de-tour", { reponse: "ok" });
    return [pendant, a.etat().etat, a.etat().attend];
  };
  const NOM = "work-1.relecteur-1";
  assert.deepEqual(["un agent : relecteur-1", "un agent : relecteur (déjà allumé)", "un agent : correcteur (pas encore allumé)", "un agent : work-9", "un agent : work-1", "le retour de mon sous-agent", "mon équipier", "un ordre", `un agent : ${NOM}`].map(finir), [
    [null, "travaille", NOM], [null, "travaille", NOM], [null, "libre", null], [null, "libre", null], [null, "libre", null],
    [null, "travaille", null], [null, "travaille", null], [null, "libre", null], [null, "travaille", NOM],
  ]);
  assert.equal(lireJson(m.l.agent(a.nom).fiche).attend, NOM);
  const autre = m.ouvrir({ type: "travail" });
  const rendre = (qui, nom) => demander(qui, { charge: { verbe: "rendre", nom } });
  assert.match((await rendre(autre, "work-1.relecteur-1")).texte, /pas un de tes équipiers.*aucun/);
  assert.equal((await rendre(a, autre.nom)).ok, false);
  assert.equal(m.agents.fiche("work-1.relecteur-1").etat, "libre");
  assert.deepEqual(await rendre(a, "work-1.relecteur-1"), { ok: true, texte: "Équipier éteint : work-1.relecteur-1." });
  assert.equal(m.agents.fiche("work-1.relecteur-1").etat, "eteint");
  assert.deepEqual([a.etat().etat, a.etat().attend], ["libre", null]);
  const ouverts = () => m.agents.fiches().length;
  const avant = ouverts();
  for (const refus of [demander(p), demander({ nom: e.agent.nom, t: e }), demander(a, { lancement: "autre" }), demander(a, { agent: "inconnu" })]) {
    assert.equal((await refus).ok, false);
  }
  await m.regles.terminer(a.nom);
  assert.match((await demander(a)).texte, /se termine/);
  assert.equal(ouverts(), avant);
});

test("projets : creer, lister, lire", async () => {
  const m = monterRegles({ projet: true });
  const pousses = [];
  const g = gestesProjets(m.l, (e, p) => pousses.push([e, (p.projets ?? p.reglages.projets).length]));
  assert.deepEqual(g["projets.lister"](), []);
  await assert.rejects(g["projet.lire"]({ nom: "essai" }), /isn't a Berlioz project yet/);
  const avant = fs.readdirSync(m.projet);
  assert.deepEqual(g["projet.creer"]({ dossier: m.projet }), { nom: "essai", dossier: m.projet, missions_ouvertes: 0, derniere_activite: null });
  assert.deepEqual(fs.readdirSync(m.projet).filter((n) => !avant.includes(n)), [".berlioz"]);
  assert.deepEqual(pousses.splice(0), [["projets.change", 1]]);
  // Hors du dossier des projets : ajoute a la main. Deux projets n'ont pas le meme nom.
  const ailleurs = path.join(m.l.dossier, "ailleurs", "memoire");
  const homonyme = path.join(m.l.dossier, "ailleurs", "essai");
  for (const d of [ailleurs, homonyme]) fs.mkdirSync(d, { recursive: true });
  g["projet.creer"]({ dossier: `${ailleurs}/` });
  g["projet.creer"]({ dossier: ailleurs });
  assert.deepEqual(pousses, [["reglages.change", 1], ["projets.change", 2], ["projets.change", 2]]);
  assert.equal(dossierProjet(m.l, "memoire"), ailleurs);
  assert.ok(!fs.existsSync(path.join(ailleurs, ".git")));
  for (const d of [homonyme, "essai", "/absent/nulle/part", "/", process.env.HOME, path.dirname(process.env.HOME)]) {
    assert.throws(() => g["projet.creer"]({ dossier: d }), undefined, d);
  }
  assert.ok(!fs.existsSync(path.join(homonyme, ".berlioz")));

  fs.writeFileSync(path.join(m.projet, "README.md"), "x");
  const a = m.ouvrir({ type: "travail", projet: "essai" });
  assert.equal(a.f.dossier, m.projet);
  fs.writeFileSync(a.md, FICHE);
  fs.writeFileSync(path.join(m.projet, ".berlioz", "ou-en-est-on.md"), "- 2026-12-29 : fini (essai-1)\n");
  await m.regles.terminer(a.nom);
  m.ouvrir({ type: "travail", projet: "essai" });
  assert.deepEqual(m.evenements.filter(([e]) => e === "projets.change").map(([, x]) => x.projets.find((y) => y.nom === "essai").missions_ouvertes), [1, 0, 1]);
  const p = await g["projet.lire"]({ nom: "essai" });
  assert.deepEqual(p.missions.map((x) => [x.agent, x.etat]).sort(), [["essai-1", "close"], ["essai-2", "ouverte"]]);
  assert.equal(p.missions.find((x) => x.agent === "essai-1").fiche, a.md);
  assert.deepEqual(p.reste, { agent: "essai-1", lignes: ["ranger les vieux fichiers", "prévenir Alix"] });
  assert.deepEqual(p.documents, [{ nom: "README.md", chemin: path.join(m.projet, "README.md") }]);
  assert.deepEqual(p.git, { commits: [], langages: [] });
  assert.equal((await g["projet.lire"]({ nom: "memoire" })).git, null);
  assert.deepEqual(g["projets.lister"]().map((x) => [x.nom, x.missions_ouvertes]), [["essai", 1], ["memoire", 0]]);
});

test("projets derriere un lien : le meme dossier est le meme projet", () => {
  const m = monterRegles({ projet: true });
  const g = gestesProjets(m.l, () => {});
  const lien = path.join(m.l.dossier, "lien");
  fs.symlinkSync(path.dirname(m.projet), lien);
  ecrireJson(m.l.reglages, { dossier_projets: lien });
  // L'explorateur de la fenetre rend le chemin reel.
  assert.equal(g["projet.creer"]({ dossier: m.projet }).dossier, path.join(lien, "essai"));
  assert.deepEqual([g["projets.lister"]().length, lireJson(m.l.reglages).projets ?? []], [1, []]);
  // Un lien vers le dossier personnel, ou plus haut, est refuse comme lui.
  const avant = process.env.HOME;
  const maison = path.join(m.l.dossier, "maisons", "moi");
  fs.mkdirSync(maison, { recursive: true });
  process.env.HOME = maison;
  try {
    for (const [i, vers] of [maison, path.dirname(maison)].entries()) {
      const d = path.join(m.l.dossier, `chez-moi-${i}`);
      fs.symlinkSync(vers, d);
      assert.throws(() => g["projet.creer"]({ dossier: d }), /can't be a project/);
    }
  } finally {
    process.env.HOME = avant;
  }
});

test("projet : decisions, artefacts, ou en est-on ; un document hors du projet n'y est pas", async () => {
  assert.deepEqual(lireDecisions("# Décisions\n<!-- - 2026-01-01 : exemple -->\n- 2026-12-01 : a\n- 03/12/2026 14h20 : b\n- **2026-12-03** : c : d\n- 30/12 : e\n- sans date\ntexte\n", new Date(2026, 11, 29)), [
    { date: "2026-12-03", texte: "c : d" }, { date: "2026-12-03", texte: "b" }, { date: "2026-12-01", texte: "a" },
    { date: "2025-12-30", texte: "e" }, { date: null, texte: "sans date" },
  ]);
  const m = monterRegles({ projet: true });
  const g = gestesProjets(m.l, () => {});
  g["projet.creer"]({ dossier: m.projet });
  const vide = await g["projet.lire"]({ nom: "essai" });
  assert.deepEqual([vide.ou_en_est_on, vide.decisions, vide.artefacts], [null, [], []]);
  const b = path.join(m.projet, ".berlioz");
  fs.mkdirSync(path.join(b, "artefacts", "maquette"), { recursive: true });
  fs.writeFileSync(path.join(b, "artefacts", "ecran.PNG"), "x");
  fs.utimesSync(path.join(b, "artefacts", "ecran.PNG"), 1e9, 1e9);
  fs.writeFileSync(path.join(b, "ou-en-est-on.md"), "# Où en est-on\n\nÇa avance.\n");
  fs.writeFileSync(path.join(m.l.dossier, "secret.md"), "x");
  ecrireJson(path.join(b, "projet.json"), { documents: ["../../secret.md", "/etc/passwd", ".berlioz/ou-en-est-on.md"] });
  const p = await g["projet.lire"]({ nom: "essai" });
  assert.equal(p.ou_en_est_on.texte, "Ça avance.");
  assert.ok(Date.parse(p.ou_en_est_on.heure));
  assert.deepEqual(p.artefacts.map((x) => [x.nom, x.type]), [["maquette", "dossier"], ["ecran.PNG", "image"]]);
  assert.deepEqual(p.documents.map((d) => d.nom), ["ou-en-est-on.md"]);
});

test("titre d'une mission : l'objectif entier", () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const objectif = "Compter les lignes ".repeat(20).trim();
  fs.writeFileSync(a.md, `# Mission\n\n## Objectif\n${objectif}\n`);
  m.regles.veiller();
  assert.equal(m.regles.faits(a.f).titre, objectif);
});

test("langages d'un depot, en parts d'octets", () => {
  const liste = ["100644 blob abc     300\tsrc/a b.mjs", "100644 blob abc     100\tstyle.css", "100644 blob abc    9000\timage.png",
    "160000 commit abc       -\tsous-module.js"].join("\0");
  assert.deepEqual(langages(liste), [{ nom: "JavaScript", pct: 75 }, { nom: "CSS", pct: 25 }]);
  assert.deepEqual(langages(""), []);
});

test("agenda : la demande part a l'agent principal, avec les garde-fous d'un message de l'utilisateur", async () => {
  const m = monterRegles();
  const demander = (t, options) => m.regles.demanderEvenement(t, options);
  await assert.rejects(demander("Dentiste"), /There is no main agent to ask/);
  const p = m.ouvrir({ type: "principal" });
  await assert.rejects(demander("  \n"), /Write the event first/);
  assert.deepEqual(await demander(" Dentiste jeudi à 9 h\n12 rue X "), { agent: "main-agent" });
  assert.equal(p.t.tape, "Ajoute cet événement à mon agenda, avec tes propres accès : Dentiste jeudi à 9 h\n12 rue X");
  // Un brouillon ou une question dans sa saisie : rien n'est tape, et l'erreur le dit.
  m.h.libre = false;
  p.t.tape = "";
  await assert.rejects(demander("Dentiste", { patience: 50 }), /There is a draft or a question in the terminal of main\.$/);
  assert.equal(p.t.tape, "");
  m.h.libre = true;
  await m.agents.eteindre("main-agent");
  await assert.rejects(demander("Dentiste"), /^Error: main is off\.$/);
});

test("fichier abime : la reparation est demandee au principal, pour un fichier signale seulement", async () => {
  const m = monterRegles();
  const abimes = new Abimes({ emettre: () => {}, noter: () => {} });
  m.regles.abimes = abimes;
  const [fiche, notes] = [m.l.agent("scout").fiche, m.l.notes];
  const reparer = (f, options) => m.regles.demanderReparation(f, options);
  abimes.signaler("agent", "scout", fiche, "x");
  await assert.rejects(reparer(fiche), /^Error: There is no main agent to ask\.$/);
  const p = m.ouvrir({ type: "principal" });
  for (const f of [notes, "/etc/passwd", `${fiche} `, path.dirname(fiche)]) await assert.rejects(reparer(f), /isn't damaged/);
  assert.ok(!p.t.tape, "rien n'est tape pour un fichier sain");
  assert.deepEqual(await reparer(fiche), { agent: "main-agent" });
  assert.ok(p.t.tape.includes(`${fiche}\n`) && /redémarrer Berlioz/.test(p.t.tape) && !p.t.tape.startsWith("[Berlioz]"), p.t.tape);
  // Les notes sont relues a chaque demande : rien a redemarrer.
  abimes.signaler("notes", "notes", notes, "x");
  p.t.tape = "";
  await reparer(notes);
  assert.ok(p.t.tape.includes(notes) && !/redémarrer/.test(p.t.tape), p.t.tape);
  m.h.libre = false;
  p.t.tape = "";
  await assert.rejects(reparer(fiche, { patience: 50 }), /There is a draft or a question in the terminal of main/);
  assert.equal(p.t.tape, "");
  m.h.libre = true;
  await m.agents.eteindre("main-agent");
  await assert.rejects(reparer(fiche), /^Error: main is off\.$/);
});

test("moyens : le principal lit les missions sans projet et le courrier, sans droit d'y ecrire", () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const { permissions } = reglagesAgent(p.t.options);
  assert.deepEqual(permissions.allow, [`Read(/${m.l.missions}/**)`, `Read(/${m.l.courrier})`]);
});

test("limite d'usage : jamais libre, reprise prevue, une relance a la fois, notee aux faits", async () => {
  const m = monterRegles();
  const ouvrir = () => { const a = m.ouvrir({ type: "travail" }); fs.writeFileSync(a.md, FICHE); a.dire("message", { auteur: "utilisateur", debut: "x" }); return a; };
  const [un, deux, trois, panne] = [ouvrir(), ouvrir(), ouvrir(), ouvrir()];
  const retour = Math.floor(Date.now() / 1000) * 1000 + 3_600_000;
  const couper = (a, vu, plus = {}) => {
    m.h.vu = vu;
    a.dire("tour-coupe", { erreur: "rate_limit", cause: "limite-usage", raison: "Usage limit reached.", detail: "x", ...plus });
    // Tout de suite, avant meme de savoir quand elle revient.
    assert.equal(a.etat().etat, "interrompu");
  };
  const faits = (a) => m.regles.lireFiche(a.nom).faits;
  for (const a of [un, deux, trois]) { couper(a, { usage: true, retour }); await attendre(() => faits(a).coupures.length === 1 && a.etat().interruption.retour); }
  couper(panne, null, { erreur: "server_error", cause: "fournisseur", raison: "Claude can't be reached, or is having problems." });
  await attendre(() => faits(panne).coupures.length === 1);

  const prevue = (a) => Date.parse(a.etat().interruption.reprise_prevue);
  assert.equal(Date.parse(un.etat().interruption.retour), retour);
  assert.deepEqual([un, deux, trois].map((a) => prevue(a) - retour), [60_000, 80_000, 100_000]);
  assert.deepEqual([panne.etat().interruption.cause, panne.etat().interruption.reprise_prevue], ["fournisseur", null]);
  assert.deepEqual(m.alertes(), Array(4).fill("interrompu"));
  assert.deepEqual([faits(un).etat, faits(un).coupures[0].cause, faits(un).coupures[0].reprise], ["interrompue", "limite-usage", null]);
  // Un message de Berlioz attend la reprise ; l'agent encore la peut toujours recevoir un courrier.
  m.regles.prevenir(un.nom, "[Berlioz] Un courrier");
  // L'utilisateur eteint le deuxieme : il ne repart pas.
  await m.agents.eteindre(deux.nom);
  await attendre(() => deux.etat().etat === "eteint");
  assert.equal(faits(deux).etat, "ouverte");

  await m.agents.reprendreLimites(retour + 59_000);
  assert.equal(un.etat().etat, "interrompu");
  // L'ordinateur etait eteint a l'heure dite : tous sont dus, un seul part.
  await m.agents.reprendreLimites(retour + 3_600_000);
  assert.deepEqual([un.etat().etat, trois.etat().etat], ["travaille", "interrompu"]);
  await attendre(() => /courrier/.test(un.t.tape));
  assert.match(un.t.tape, /^\[Berlioz\] La limite d'usage avait coupé ton tour\. Reprends.*\[Berlioz\] Un courrier/);
  un.dire("message", { auteur: "berlioz" });
  assert.deepEqual([faits(un).etat, un.etat().interruption], ["ouverte", null]);
  assert.ok(Date.now() - Date.parse(faits(un).coupures[0].reprise) < 5000);
  await m.agents.reprendreLimites(retour + 3_601_000);
  assert.equal(trois.etat().etat, "interrompu");
  await m.agents.reprendreLimites(retour + 3_620_000);
  assert.equal(trois.etat().etat, "travaille");
  for (let i = 1; i < 5; i++) await m.agents.reprendreLimites(retour + 3_700_000 + i * 60_000);
  assert.equal(un.t.tape.match(/Reprends/g).length, 1);
  assert.equal(panne.etat().etat, "interrompu");
  // A la main, la panne aussi se reprend.
  await m.agents.rallumer(panne.nom);
  await attendre(() => /Une erreur de Claude avait coupé ton tour/.test(panne.t.tape));

  // Coupe de nouveau juste apres : pas de relance avant dix minutes.
  couper(un, { usage: true, retour: Date.now() + 5000 });
  await attendre(() => prevue(un));
  assert.ok(prevue(un) - Date.now() > 9 * 60_000);
});

test("limite d'usage : sans heure de retour ou reglage coupe, rien ne repart seul ; la prevision survit au service", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const retour = Math.floor(Date.now() / 1000) * 1000 + 3_600_000;
  const couper = async (vu) => {
    m.h.vu = vu;
    a.dire("message", { auteur: "utilisateur", debut: "x" });
    const n = m.alertes().length;
    a.dire("tour-coupe", { erreur: "rate_limit", cause: "limite-usage", raison: "Usage limit reached.", detail: null });
    await attendre(() => m.alertes().length === n + 1);
    return a.etat().interruption;
  };
  const muette = await couper({ usage: true, retour: null });
  assert.deepEqual([muette.reprise_prevue, muette.retour], [null, null]);
  assert.match(muette.erreur, /doesn't say when/);
  // Un refus passager n'est pas la limite du compte.
  assert.equal((await couper({ usage: false, retour: null })).cause, "fournisseur");
  ecrireJson(m.l.reglages, { reprise_limite: false });
  const coupee = await couper({ usage: true, retour });
  assert.deepEqual([Date.parse(coupee.retour), coupee.reprise_prevue], [retour, null]);
  ecrireJson(m.l.reglages, {});
  m.agents.replanifier();
  assert.equal(Date.parse(a.etat().interruption.reprise_prevue), retour + 60_000);
  // Coupe a la main dans le fichier, sans que personne ne previenne le service.
  ecrireJson(m.l.reglages, { reprise_limite: false });
  await m.agents.reprendreLimites(retour + 70_000);
  assert.deepEqual([a.etat().etat, a.etat().interruption.reprise_prevue, a.t.tape], ["interrompu", null, ""]);
  ecrireJson(m.l.reglages, {});
  m.agents.replanifier();
  // Illisible : ce que l'utilisateur a choisi n'est plus connu.
  fs.writeFileSync(m.l.reglages, '{"reprise_lim');
  await m.agents.reprendreLimites(retour + 100_000);
  assert.deepEqual([a.etat().etat, a.etat().interruption.reprise_prevue, a.t.tape], ["interrompu", null, ""]);
  ecrireJson(m.l.reglages, {});
  m.agents.replanifier();

  await m.agents.arreter();
  const n = monterRegles({ l: m.l });
  await n.agents.reprendreTous();
  assert.equal(n.h.lances.length, 0);
  assert.equal(n.agents.fiche(a.nom).etat, "interrompu");
  await n.agents.reprendreLimites(retour + 70_000);
  assert.equal(n.h.lances[0].mode, "reprendre");
  n.dire("allume", { source: "resume" });
  assert.equal(n.agents.fiche(a.nom).etat, "travaille");
  await attendre(() => /La limite d'usage avait coupé ton tour/.test(n.h.lances[0].tape));

  // Eteint alors que son programme n'est deja plus la : il ne repart pas non plus.
  const b = n.ouvrir({ type: "travail" });
  n.h.vu = { usage: true, retour };
  b.dire("message", { auteur: "utilisateur", debut: "x" });
  b.dire("tour-coupe", { cause: "limite-usage", raison: "x" });
  await attendre(() => b.etat().interruption?.reprise_prevue);
  const o = monterRegles({ l: m.l });
  await o.agents.eteindre(b.nom);
  assert.equal(o.agents.fiche(b.nom).etat, "eteint");
  await o.agents.reprendreLimites(retour + 7_200_000);
  assert.equal(o.h.lances.filter((t) => t.agent.nom === b.nom).length, 0);
});

const MIN = 60_000;
function monterPanne() {
  const m = monterRegles();
  const n = { alertes: () => m.alertes().length };
  const ouvrir = () => {
    const a = m.ouvrir({ type: "travail" });
    fs.writeFileSync(a.md, FICHE);
    a.dire("message", { auteur: "utilisateur", debut: "x" });
    a.couper = (plus = {}) => {
      a.dire("tour-coupe", { erreur: "server_error", cause: "fournisseur", passagere: true, raison: "Claude can't be reached, or is having problems.", detail: "x", ...plus });
      assert.equal(a.etat().etat, "interrompu");
      return a.etat().interruption;
    };
    a.essai = () => { const i = a.etat().interruption; return [i.essai, i.essais, i.reprise_prevue && Math.round((Date.parse(i.reprise_prevue) - Date.parse(i.quand)) / MIN)]; };
    a.coupures = () => m.regles.lireFiche(a.nom).faits.coupures;
    // A l'heure prevue, Berlioz lui ecrit.
    a.relancer = async () => {
      const dits = a.t.tape.split("Une erreur de Claude").length;
      await m.agents.reprendreLimites(Date.parse(a.etat().interruption.reprise_prevue) + n.decalage++ * 60 * MIN); // l'heure de l'essai avance toujours
      assert.equal(a.etat().etat, "travaille");
      await attendre(() => a.t.tape.split("Une erreur de Claude").length === dits + 1);
      await new Promise((ok) => setTimeout(ok, 30)); // le temps que le service sache son message parti
      a.dire("message", { auteur: "berlioz" });
    };
    return a;
  };
  n.decalage = 1;
  return { ...m, ...n, m, ouvrir };
}

test("panne de Claude : trois essais a 5, 15 et 45 minutes, puis Berlioz renonce ; une coupure, deux alertes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const m = monterPanne();
  const a = m.ouvrir();
  const debut = a.couper().quand;
  assert.deepEqual([a.essai(), m.alertes()], [[1, 3, 5], 1]);
  for (const suite of [[2, 3, 15], [3, 3, 45]]) {
    await a.relancer();
    t.mock.timers.tick(3 * MIN); // un essai rate prend du temps : l'heure de la coupure, elle, ne bouge pas
    assert.equal(a.couper().quand, debut);
    assert.deepEqual([a.essai(), m.alertes()], [suite, 1]);
  }
  await a.relancer();
  t.mock.timers.tick(3 * MIN);
  assert.equal(a.couper().quand, debut);
  assert.match(a.etat().interruption.erreur, /after 3 tries, so Berlioz stopped trying\. Turn this agent on again/);
  // Aucun essai prevu, trois joues : la fenetre n'a rien a lire dans la phrase.
  assert.deepEqual([a.essai(), m.alertes()], [[null, 3, null], 2]);
  for (const reprise_limite of [false, true]) {
    ecrireJson(m.l.reglages, { reprise_limite });
    m.agents.replanifier();
    assert.deepEqual(a.essai(), [null, 3, null]);
  }
  assert.deepEqual(a.coupures(), [{ heure: debut, reprise: null, cause: "fournisseur" }]);
  // Un collegue lui ecrit pendant la panne : ni essai de plus, ni alerte de plus.
  // Le reglage coupe n'y change rien : les trois essais ont bien ete joues.
  ecrireJson(m.l.reglages, { reprise_limite: false });
  a.dire("message", { auteur: "main-agent" });
  a.couper();
  assert.deepEqual([a.essai(), m.alertes(), a.coupures().length], [[null, 3, null], 2, 1]);
  ecrireJson(m.l.reglages, {});
  await m.agents.reprendreLimites(Date.now() + 1000 * MIN);
  assert.equal(a.etat().etat, "interrompu");

  // « Turn on » : trois essais neufs, la meme coupure, et l'utilisateur sait que cela rate encore.
  await m.agents.rallumer(a.nom);
  assert.equal(a.etat().interruption?.essais ?? null, null);
  await attendre(() => a.t.tape.split("Une erreur de Claude").length === 5);
  a.dire("message", { auteur: "berlioz" });
  t.mock.timers.tick(3 * MIN);
  assert.equal(a.couper().quand, debut);
  assert.ok(Date.parse(a.etat().interruption.reprise_prevue) >= Date.now() + 5 * MIN - 1000);
  assert.deepEqual([a.essai()[0], m.alertes(), a.coupures().length], [1, 3, 1]);
  // L'utilisateur lui ecrit : c'est un autre tour, donc une autre coupure.
  a.dire("message", { auteur: "utilisateur" });
  assert.notEqual(a.couper().quand, debut);
  assert.equal(a.coupures().length, 2);
});

test("panne de Claude : la reprise se note quand il repond, le compte repart a la fin d'un tour", async () => {
  const m = monterPanne();
  const a = m.ouvrir();
  a.couper();
  await a.relancer();
  // Parti n'est pas pris.
  assert.equal(a.coupures()[0].reprise, null);
  a.dire("outil", { outil: "Read" });
  assert.ok(Date.now() - Date.parse(a.coupures()[0].reprise) < 5000, "note");
  // Coupe de nouveau dans le meme tour : une autre coupure, mais le compte continue.
  a.couper();
  assert.deepEqual([a.coupures().map((c) => !!c.reprise), a.essai()[0], m.alertes()], [[true, false], 2, 2]);
  await a.relancer();
  a.dire("fin-de-tour", { reponse: "ok" });
  assert.deepEqual([a.coupures().map((c) => !!c.reprise), a.etat().interruption], [[true, true], null]);
  a.dire("message", { auteur: "main-agent" });
  a.couper();
  assert.deepEqual([a.essai()[0], a.coupures().length, m.alertes()], [1, 3, 3]);
  // L'utilisateur ecrit lui-meme : plus rien n'est prevu, et tout repart de zero.
  await a.relancer();
  a.couper();
  assert.equal(a.essai()[0], 2);
  a.dire("message", { auteur: "utilisateur" });
  assert.equal(a.etat().interruption, null);
  a.couper();
  assert.equal(a.essai()[0], 1);
});

test("panne de Claude : memes garde-fous que la limite d'usage", async () => {
  const m = monterPanne();
  const [un, deux, compte, limite] = [m.ouvrir(), m.ouvrir(), m.ouvrir(), m.ouvrir()];
  const prevue = (a) => Date.parse(a.etat().interruption.reprise_prevue);
  un.couper();
  deux.couper();
  assert.ok(Math.abs(prevue(deux) - prevue(un)) >= 20_000);
  // Un compte a reconnecter ne se repare pas en attendant.
  compte.couper({ erreur: "authentication_failed", passagere: false, raison: "Sign in." });
  assert.deepEqual([compte.etat().interruption.erreur, compte.essai()], ["Sign in.", [null, null, null]]);
  // La limite d'usage n'est pas un essai.
  m.h.vu = { usage: true, retour: Date.now() + 60 * MIN };
  limite.couper({ erreur: "rate_limit", cause: "limite-usage", passagere: false });
  await attendre(() => limite.etat().interruption.reprise_prevue);
  assert.deepEqual([limite.etat().interruption.essai, limite.etat().interruption.essais], [null, null]);
  // Eteint entre-temps.
  await m.agents.eteindre(deux.nom);
  await attendre(() => deux.etat().etat === "eteint");
  await m.agents.reprendreLimites(Date.now() + 20 * MIN);
  assert.deepEqual([un, deux, compte].map((a) => a.etat().etat), ["travaille", "eteint", "interrompu"]);
  await attendre(() => /Une erreur/.test(un.t.tape));
  un.dire("message", { auteur: "berlioz" });
  un.couper();
  // Le reglage, coupe puis rendu.
  ecrireJson(m.l.reglages, { reprise_limite: false });
  m.agents.replanifier();
  assert.deepEqual([un, limite].map((a) => a.essai()), [[null, null, null], [null, null, null]]);
  ecrireJson(m.l.reglages, {});
  m.agents.replanifier();
  assert.deepEqual([un.essai()[0], !!limite.etat().interruption.reprise_prevue, compte.essai()[0]], [2, true, null]);

  // Le service redemarre : ni le compte des essais ni leur heure ne se perdent.
  const heurePrevue = prevue(un);
  await m.agents.arreter();
  const n = monterRegles({ l: m.l });
  await n.agents.reprendreLimites(heurePrevue - 1000);
  assert.equal(n.h.lances.length, 0);
  await n.agents.reprendreLimites(heurePrevue + 1000);
  assert.equal(n.h.lances.at(-1).agent.nom, un.nom);
  n.dire("allume", { source: "resume" });
  await attendre(() => /Une erreur/.test(n.h.lances.at(-1).tape));
  n.dire("message", { auteur: "berlioz" });
  n.dire("tour-coupe", { cause: "fournisseur", passagere: true, raison: "x" });
  assert.equal(n.agents.fiche(un.nom).interruption.essai, 3);
});

test("panne de Claude : un essai qui a travaille longtemps n'est pas relance dans la foulee", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const m = monterPanne();
  const a = m.ouvrir();
  a.couper();
  await a.relancer();
  a.dire("outil", { outil: "Read" });
  // Le deuxieme essai, a quinze minutes, serait deja passe.
  t.mock.timers.tick(40 * MIN);
  const i = a.couper();
  assert.deepEqual([i.essai, Date.parse(i.reprise_prevue) - Math.floor(Date.now() / 1000) * 1000 >= 5 * MIN - 1000], [2, true]);
});

test("interruption expliquee : fausse au signal, vraie une fois expliquee, jamais fausse pour toujours", async () => {
  const m = monterPanne();
  const vues = (a) => m.evenements.filter(([e, p]) => e === "agent.change" && p.agent.nom === a.nom && p.agent.interruption).map(([, p]) => p.agent.interruption);
  // Une autre erreur que la limite : les deux fiches partent dans le meme instant, avec ou sans essai possible.
  for (const passagere of [true, false]) {
    const a = m.ouvrir();
    a.couper({ passagere });
    assert.deepEqual(vues(a).map((i) => [i.expliquee, !!i.reprise_prevue]), [[false, false], [true, passagere]]);
  }
  // La limite : la conversation se lit entre les deux. Le reglage qui change pendant ce temps n'y touche pas.
  const limite = { erreur: "rate_limit", cause: "limite-usage", passagere: false };
  let dire;
  m.h.limite = () => new Promise((ok) => { dire = ok; });
  const b = m.ouvrir();
  b.couper(limite);
  m.agents.replanifier();
  assert.deepEqual(vues(b).map((i) => i.expliquee), [false]);
  const retour = Math.floor(Date.now() / 1000) * 1000 + 60 * MIN;
  dire({ usage: true, retour });
  await attendre(() => b.etat().interruption.expliquee);
  assert.deepEqual([vues(b).length, !!b.etat().interruption.reprise_prevue], [2, true]);

  // Le service s'arrete avant la seconde fiche.
  const c = m.ouvrir();
  c.couper(limite);
  await m.agents.arreter();
  dire({ usage: true, retour });
  await new Promise((ok) => setTimeout(ok, 30));
  assert.equal(lireJson(m.l.agent(c.nom).fiche).interruption.expliquee, false);
  // Et une fiche d'avant ce champ.
  const vieille = lireJson(m.l.agent(b.nom).fiche);
  delete vieille.interruption.expliquee;
  ecrireJson(m.l.agent(b.nom).fiche, vieille);
  const n = monterRegles({ l: m.l });
  n.h.vu = { usage: true, retour };
  await n.agents.reprendreTous();
  await attendre(() => n.agents.fiche(c.nom).interruption.expliquee);
  assert.ok(n.agents.fiche(c.nom).interruption.reprise_prevue);
  assert.equal(n.regles.faits(n.agents.fiche(c.nom)).coupures.length, 1);
  assert.equal(n.agents.fiche(b.nom).interruption.expliquee, true);
});

test("consigne : un agent de travail sait que sa fiche existe, et l'ouvre sans commande", () => {
  const a = monterRegles({ projet: true }).ouvrir({ type: "travail", projet: "essai" });
  assert.ok(fs.existsSync(a.md));
  assert.match(a.t.consigne, /Elle existe déjà.*avec Read.*avec Edit, jamais par une commande/);
});
