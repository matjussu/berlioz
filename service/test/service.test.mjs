// Le service sans Claude Code : la porte, le programme de signal, le jeton, la vie d'un agent
// tenu par un faux harnais.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { attendre, monter, neuf } from "./faux.mjs";
import { Abimes } from "../src/abimes.mjs";
import { ouvrirFenetres } from "../src/fenetre.mjs";
import { demarrerService } from "../src/service.mjs";
import { ecrireJson, heure, jour, lireJson } from "../src/fichiers.mjs";
import { TEXTE_MAX } from "../src/courrier.mjs";
import { gestesGraphe } from "../src/graphe.mjs";
import { gestesNotes } from "../src/notes.mjs";
import { ouvrirPorte, viderAttente } from "../src/porte.mjs";
import { ClaudeCode, VERSION_MIN, convient, refuser } from "../src/harnais/claude-code.mjs";
import { gestesReglages } from "../src/reglages.mjs";

const SIGNAL = fileURLToPath(new URL("../bin/berlioz-signal.cjs", import.meta.url));

function signaler(l, charge, { args = [], env = {} } = {}) {
  return new Promise((ok) => {
    const debut = Date.now();
    const p = spawn(process.execPath, [SIGNAL, ...args], {
      env: { PATH: process.env.PATH, BERLIOZ_PORTE: l.porte, BERLIOZ_ATTENTE: l.attente, BERLIOZ_AGENT: "a-1", BERLIOZ_LANCEMENT: "L", ...env },
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie, ms: Date.now() - debut }));
    p.stdin.end(JSON.stringify(charge));
  });
}

test("accord de confiance : celui du dossier reel ou l'agent a parle, jamais celui que dit sa fiche", async () => {
  const m = monter();
  const [ici, la, lien] = ["ici", "la", "lien"].map((n) => path.join(m.l.dossier, n));
  for (const d of [ici, la]) fs.mkdirSync(d);
  fs.symlinkSync(ici, lien);
  const { nom } = m.agents.ouvrir({ type: "travail" });
  const accepte = async (dossier) => {
    ecrireJson(m.l.agent(nom).fiche, { ...lireJson(m.l.agent(nom).fiche), dossier, session: "s", etat: "libre" });
    const r = monter(m.l);
    await r.agents.rallumer(nom);
    return { ...r, dit: r.h.lances[0].options.accepte };
  };
  assert.equal((await accepte(ici)).dit, null, "aucun signal encore : pas d'accord, meme avec une session dans la fiche");
  (await accepte(lien)).dire("allume");
  assert.deepEqual([(await accepte(lien)).dit, (await accepte(ici)).dit], [ici, ici], "le dossier reel, par son lien ou non");
  assert.equal((await accepte(la)).dit, null, "fiche changee");
  fs.unlinkSync(lien); // `rmSync` refuse un lien vers un dossier sous Node 24.8 (Mac, 02/01/2027)
  fs.symlinkSync(la, lien);
  assert.equal((await accepte(lien)).dit, null, "lien change");
  (await accepte(la)).dire("allume");
  assert.deepEqual([(await accepte(la)).dit, (await accepte(ici)).dit], [la, null], "l'utilisateur y a repondu lui-meme : l'accord suit");
});

test("berlioz-signal : transmet et rend la reponse du service", async () => {
  const l = neuf();
  const recus = [];
  const porte = await ouvrirPorte(l.porte, (e) => { recus.push(e); return { decision: "block", reason: "é" }; });
  const r = await signaler(l, { hook_event_name: "Stop", gros: "x".repeat(50_000) });
  porte.fermer();
  assert.deepEqual([r.code, JSON.parse(r.sortie)], [0, { decision: "block", reason: "é" }]);
  assert.equal(recus.length, 1);
  assert.deepEqual([recus[0].agent, recus[0].lancement, recus[0].genre, recus[0].charge.gros.length], ["a-1", "L", "signal", 4000]);
  assert.equal(fs.existsSync(l.attente), false);
});

test("berlioz-signal : un message entre agents passe entier, et depasse encore la borne du courrier s'il est trop long", async () => {
  const l = neuf();
  const recus = [];
  const porte = await ouvrirPorte(l.porte, (e) => { recus.push(e.charge); return null; });
  const message = `Un é.\n- ${"x".repeat(TEXTE_MAX - 8)}`;
  const enveloppe = (t) => `<cross-session-message from="uds:/x.sock" from-name="ailleurs">\n${t}\n</cross-session-message>`;
  await signaler(l, { tool_name: "SendMessage", tool_input: { to: "b", message } });
  await signaler(l, { prompt: enveloppe(message) });
  await signaler(l, { tool_name: "SendMessage", tool_input: { to: "b", message: "x".repeat(90_000) } });
  await signaler(l, { prompt: enveloppe("x".repeat(90_000)) });
  await signaler(l, { tool_name: "Write", tool_input: { message }, prompt: message });
  porte.fermer();
  assert.deepEqual([recus[0].tool_input.message, recus[1].prompt], [message, enveloppe(message)]);
  for (const t of [recus[2].tool_input.message, recus[3].prompt]) assert.ok(t.length > TEXTE_MAX + 1000 && t.length <= 20_000, `${t.length}`);
  assert.deepEqual([recus[4].tool_input.message.length, recus[4].prompt.length], [4000, 4000]);
});

test("berlioz-signal : service absent ou muet, l'agent passe et le signal attend", async () => {
  const l = neuf();
  const absent = await signaler(l, { n: 1 });
  const muet = net.createServer(() => {});
  await new Promise((ok) => muet.listen(l.porte, ok));
  const lent = await signaler(l, { n: 2 });
  muet.close();
  assert.deepEqual([absent.code, absent.sortie, lent.code, lent.sortie], [0, "", 0, ""]);
  assert.ok(lent.ms < 3000, `${lent.ms} ms`);
  assert.deepEqual(viderAttente(l.attente).map((e) => e.charge.n), [1, 2]);
  assert.deepEqual(viderAttente(l.attente), []);
});

test("ligne d'etat : celle de l'utilisateur s'affiche, service present ou non", async () => {
  const l = neuf();
  const env = { BERLIOZ_LIGNE_ETAT: "cat | tr a-z A-Z" };
  const r = await signaler(l, { modele: "opus" }, { args: ["ligne-etat"], env });
  assert.equal(r.sortie, '{"MODELE":"OPUS"}');
  assert.equal(fs.existsSync(l.attente), false);
});

test("mort sans signal : interrompu et alerte ; fermeture demandee : eteint sans alerte", async () => {
  const { l, h, agents, evenements, dire } = monter();
  const f = agents.ouvrir({ type: "travail" });
  assert.deepEqual([f.nom, f.etat, f.dossier], ["work-1", "demarre", l.missions]);
  dire("allume", { source: "startup", session: "S1" });
  dire("message");
  assert.deepEqual([lireJson(l.agent("work-1").fiche).etat, agents.fiche("work-1").session], ["travaille", "S1"]);
  h.lances.at(-1).tuer();
  await attendre(() => agents.fiche("work-1").etat === "interrompu");
  assert.equal(evenements.filter(([e]) => e === "alerte").length, 1);
  assert.equal((await agents.rallumer("work-1")).etat, "demarre");
  assert.equal(h.lances.at(-1).mode, "reprendre");
  assert.equal((await agents.eteindre("work-1")).etat, "eteint");
  assert.equal(evenements.filter(([e]) => e === "alerte").length, 1);
});

test("arret puis relance du service : l'agent allume revient, l'eteint reste eteint", async () => {
  const { l, h, agents, dire } = monter();
  agents.ouvrir({ type: "travail" });
  agents.ouvrir({ type: "travail" });
  await agents.eteindre("work-2");
  dire("allume", { source: "startup", session: "S1" }, h.lances[0]);
  const arret = agents.arreter();
  dire("eteint", {}, h.lances[0]); // chacun signale sa fermeture en partant
  await arret;
  const b = monter(l);
  // Le dernier mot du programme precedent, sorti de la file d'attente, ne dit rien du nouveau.
  const reprise = b.agents.reprendreTous();
  await attendre(() => b.h.lances.length === 1);
  b.dire("allume", { source: "resume", session: "S1" });
  await reprise;
  b.dire("eteint", {}, h.lances[0]);
  assert.deepEqual(b.agents.lister().map((a) => [a.nom, a.etat, a.session]), [["work-1", "libre", "S1"], ["work-2", "eteint", null]]);
  assert.deepEqual(b.h.lances.map((t) => [t.mode, t.agent.session]), [["reprendre", "S1"]]);
  b.h.lances[0].tuer();
  await attendre(() => b.agents.fiche("work-1").etat === "interrompu");
});

test("ecrire attend que l'agent soit pret et que sa permission soit repondue", async () => {
  const { h, agents, dire } = monter();
  agents.ouvrir({ type: "travail" });
  const envoi = agents.ecrire("work-1", "salut");
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(h.lances[0].tape, "");
  dire("allume", { source: "startup" });
  dire("demande", { cle: "k", question: "P" });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(h.lances[0].tape, "");
  dire("outil-fini", { cle: "k" });
  await envoi;
  assert.equal(h.lances[0].tape, "salut");
});

test("noms, equipiers et projets", () => {
  const { l, agents } = monter();
  assert.throws(() => agents.ouvrir({ type: "travail", projet: "mon Projet" }), /Choose your projects folder/);
  fs.mkdirSync(path.join(l.dossier, "p", "mon Projet"), { recursive: true });
  ecrireJson(l.reglages, { projects_folder: path.join(l.dossier, "p") });
  assert.equal(agents.ouvrir({ type: "travail", projet: "mon Projet" }).nom, "mon-projet-1");
  const e = agents.ouvrir({ type: "equipier", parent: "mon-projet-1", role: "Vérif" });
  assert.deepEqual([e.nom, e.parent, e.projet], ["mon-projet-1.verif-1", "mon-projet-1", "mon Projet"]);
  for (const projet of ["../x", "/etc", "..", ".git"]) assert.throws(() => agents.ouvrir({ type: "travail", projet }), /without a path/);
  assert.throws(() => agents.ouvrir({ type: "equipier", parent: e.nom, role: "x" }), /can't have teammates/);
  ecrireJson(l.reglages, { main_agent: { name: "essai-principal", folder: path.join(l.dossier, "p") } });
  const p = agents.ouvrir({ type: "principal" });
  assert.deepEqual([p.nom, p.dossier], ["essai-principal", path.join(l.dossier, "p")]);
  assert.throws(() => agents.ouvrir({ type: "principal" }), /already a main agent/);
});

test("fenetres : jeton exige, sorties aux seules fenetres attachees", async () => {
  const { h, agents } = monter();
  const jeton = "j".repeat(48);
  const f = await ouvrirFenetres({ port: 0, jeton, agents, etat: async () => ({ version: "t" }) });
  const brancher = (suffixe) => new Promise((ok) => {
    const ws = new WebSocket(`ws://127.0.0.1:${f.port}/${suffixe}`);
    ws.recus = [];
    ws.on("message", (m) => ws.recus.push(JSON.parse(m)));
    ws.on("open", () => ok(ws)).on("error", (e) => ok(e.message));
  });
  for (const s of ["", "?jeton=", `?jeton=${"k".repeat(48)}`, "?jeton=j"]) assert.match(await brancher(s), /401/, s);
  const [a, b] = [await brancher(`?jeton=${jeton}`), await brancher(`?jeton=${jeton}`)];
  agents.ouvrir({ type: "travail" });
  a.send(JSON.stringify({ id: 1, method: "terminal.attacher", params: { nom: "work-1", colonnes: 80, lignes: 24 } }));
  a.send(JSON.stringify({ id: 2, method: "constructor" }));
  a.send("pas du json");
  await attendre(() => a.recus.length === 3);
  assert.deepEqual(a.recus[0], { id: 1, ok: true, result: { tampon: "TAMPON" } });
  assert.deepEqual([a.recus[1].ok, a.recus[2].ok, a.recus[2].id], [false, false, null]);
  h.lances[0].dire("sortie");
  f.emettre("terminal.sortie", { nom: "work-1", donnees: "x" });
  f.emettre("agent.change", {});
  await attendre(() => a.recus.length === 5 && b.recus.length === 1);
  assert.deepEqual([a.recus[3].params.donnees, b.recus[0].event], ["x", "agent.change"]);
  f.fermer();
});

test("activite : annoncee, rendue sur dix minutes, relue apres un redemarrage", () => {
  const { l, agents, evenements, dire } = monter();
  agents.ouvrir({ type: "travail" });
  const il_y_a = (min) => new Date(Date.now() - min * 60_000);
  fs.appendFileSync(path.join(l.signaux, `${jour()}.jsonl`), JSON.stringify({ heure: heure(il_y_a(11)), agent: "work-1", signal: "outil", sens: "ecriture" }) + "\n");
  dire("outil", { outil: "Read", sens: "lecture" });
  const [, geste] = evenements.find(([e]) => e === "agent.activite");
  assert.deepEqual([geste.nom, geste.sens], ["work-1", "lecture"]);
  const attendu = [{ heure: geste.heure, sens: "lecture" }];
  assert.deepEqual(agents.lister()[0].activite, attendu);
  assert.deepEqual(monter(l).agents.lister()[0].activite, attendu);
});

test("notes : ajoutees, cochees, retirees, gardees sur disque", () => {
  const l = neuf();
  const evenements = [];
  const signales = [];
  const abimes = new Abimes({ emettre: (_, a) => signales.push(a.message), noter: () => {} });
  const g = gestesNotes(l, (e, p) => evenements.push([e, p.notes.length]), abimes);
  assert.deepEqual(g["notes.lister"](), []);
  const [n] = g["notes.ajouter"]({ texte: " Rappeler Alix " });
  assert.deepEqual([n.texte, n.fait], ["Rappeler Alix", false]);
  assert.equal(g["notes.cocher"]({ id: n.id })[0].fait, true);
  assert.equal(gestesNotes(l, () => {}, abimes)["notes.lister"]()[0].fait, true);
  // Abimees : dites une fois, jamais ecrites par-dessus ; reparees, elles reviennent sans redemarrage.
  const bonnes = fs.readFileSync(l.notes, "utf8");
  for (const [n, contenu] of [[1, ""], [2, "{}"]]) {
    fs.writeFileSync(l.notes, contenu);
    for (const geste of [() => g["notes.lister"](), () => g["notes.ajouter"]({ texte: "x" })]) assert.throws(geste, /^Error: Notes aren't available: their file is damaged\.$/);
    assert.equal(fs.readFileSync(l.notes, "utf8"), contenu);
    assert.deepEqual([signales.length, abimes.lister().map((a) => [a.quoi, a.nom, a.fichier])], [n, [["notes", "notes", l.notes]]]);
    fs.writeFileSync(l.notes, bonnes);
    assert.equal(g["notes.lister"]()[0].fait, true);
    assert.deepEqual(abimes.lister(), []);
  }
  assert.throws(() => g["notes.retirer"]({ id: "x" }), /no longer exists/);
  assert.throws(() => g["notes.ajouter"]({ texte: "  " }), /Write something/);
  assert.deepEqual(g["notes.retirer"]({ id: n.id }), []);
  assert.deepEqual(evenements, [["notes.change", 1], ["notes.change", 1], ["notes.change", 0]]);
});

test("reglages : une cle a la fois, valeurs controlees", () => {
  const l = neuf();
  const pousses = [];
  const g = gestesReglages(l, (e, p) => pousses.push([e, p.reglages.liens.length]));
  const { liens: departs, ...reste } = g["reglages.lire"]();
  assert.deepEqual(reste, { dossier_projets: null, principal: null, projets: [], plein_ecran: true, reprise_limite: true, serveurs_refuses: [], greffons_refuses: [] });
  assert.deepEqual(departs.map((x) => x.url), ["https://github.com", "https://vercel.com", "https://claude.ai"]);
  ecrireJson(l.reglages, { a_moi: 1 });
  g["reglages.ecrire"]({ dossier_projets: l.dossier, principal: { nom: "Chef", dossier: null } });
  const liens = [{ nom: "Docs", url: "https://example.org" }];
  assert.deepEqual(g["reglages.ecrire"]({ liens }), { dossier_projets: l.dossier, principal: { nom: "Chef", dossier: null }, liens, projets: [], plein_ecran: true, reprise_limite: true, serveurs_refuses: [], greffons_refuses: [] });
  // Le fichier est en anglais, et ce que l'utilisateur y a mis d'autre y reste.
  assert.deepEqual(JSON.parse(fs.readFileSync(l.reglages, "utf8")), { a_moi: 1, projects_folder: l.dossier, main_agent: { name: "Chef", folder: null }, links: [{ name: "Docs", url: "https://example.org" }] });
  for (const faux of [
    { liens: [{ nom: "x", url: "javascript:alert(1)" }] }, { liens: "x" }, { dossier_projets: "projets" },
    { dossier_projets: "/absent/nulle/part" }, { principal: { nom: "x".repeat(41) } }, { principal: { nom: 3 } }, { plein_ecran: "false" }, { reprise_limite: "non" },
    { serveurs_refuses: "un-serveur" }, { serveurs_refuses: [""] }, { serveurs_refuses: [3] }, { serveurs_refuses: null },
    { greffons_refuses: "un@ici" }, { greffons_refuses: ["sans-place"] }, { greffons_refuses: [3] }, { disabled_plugins: ["un@ici"] },
  ]) assert.throws(() => g["reglages.ecrire"](faux), undefined, JSON.stringify(faux));
  assert.deepEqual(g["reglages.lire"]().liens, liens);
  assert.deepEqual(g["reglages.ecrire"]({ liens: [] }).liens, []);
  assert.ok(pousses.length && pousses.every(([e]) => e === "reglages.change"));
  assert.equal(pousses.at(-1)[1], g["reglages.lire"]().liens.length);
});

test("plein ecran : a l'extinction, les fenetres attachees retrouvent la derniere page", async () => {
  const { agents, h, l, evenements } = monter();
  const { nom } = agents.ouvrir({ type: "travail" });
  h.lances.at(-1).page = () => "SA PAGE";
  evenements.length = 0;
  await agents.eteindre(nom);
  await attendre(() => evenements.some(([e, p]) => e === "terminal.sortie" && p.nom === nom && p.donnees === "\x1bcSA PAGE"));
  assert.equal(fs.readFileSync(l.agent(nom).journalTerminal, "utf8"), "SA PAGE");
});

test("plein ecran : d'office, coupe par berlioz.json, et jamais bloque par un fichier abime", () => {
  const { l, agents, h } = monter();
  const vu = () => { agents.ouvrir({ type: "travail" }); return h.lances.at(-1).options.pleinEcran; };
  assert.equal(vu(), true);
  ecrireJson(l.reglages, { full_screen: false });
  assert.equal(vu(), false);
  const notes = [];
  agents.noter = (m) => notes.push(m);
  fs.writeFileSync(l.reglages, "{");
  assert.equal(vu(), true);
  assert.match(notes.join(), /damaged/);
});

test("reglages : une cle inconnue ne compte pas et se dit, une fois, au demarrage comme au lancement d'un agent", () => {
  const { l, agents, h } = monter();
  const notes = [];
  agents.noter = (m) => notes.push(m);
  const ecrire = (x) => ecrireJson(l.reglages, x);
  ecrire({ disabled_plugin: ["un@ici"], serveurs_refuses: ["un-serveur"], main_agent: { nmae: "x" }, links: [{ name: "a", url: "https://a.fr", icon: 1 }], full_screen: false });
  agents.signalerCles();
  const dites = ["disabled_plugin", "serveurs_refuses", "main_agent.nmae", "links.icon"].map((c) => `Unknown key "${c}" in berlioz.json, ignored`);
  assert.deepEqual(notes, dites);
  agents.ouvrir({ type: "travail" });
  const { refuses, greffonsRefuses, pleinEcran } = h.lances.at(-1).options;
  assert.deepEqual([refuses, greffonsRefuses, pleinEcran, notes.length], [[], [], false, dites.length]);
  // Ajoutee pendant que le service tourne.
  ecrire({ disabled_mcp_server: ["un-serveur"] });
  agents.ouvrir({ type: "travail" });
  assert.deepEqual(notes.slice(dites.length), ['Unknown key "disabled_mcp_server" in berlioz.json, ignored']);
  // Toutes les cles connues : rien a dire.
  notes.length = 0;
  ecrire({ projects_folder: l.dossier, projects: [], full_screen: true, auto_resume: true, disabled_mcp_servers: [], disabled_plugins: [], main_agent: { name: "a", folder: null }, links: [], connections: { calendar: true, emails: false } });
  agents.signalerCles();
  assert.deepEqual(notes, []);
});

test("serveurs refuses : relus a chaque lancement, reprise comprise, et tous refuses si la liste est illisible", async () => {
  const { l, agents, h } = monter();
  const notes = [];
  agents.noter = (m) => notes.push(m);
  const vu = () => h.lances.at(-1).options.refuses;
  const greffons = () => h.lances.at(-1).options.greffonsRefuses;
  const { nom } = agents.ouvrir({ type: "travail" });
  assert.deepEqual([vu(), greffons()], [[], []]);
  const relance = async (ecrit) => {
    fs.writeFileSync(l.reglages, ecrit);
    await agents.eteindre(nom);
    await agents.rallumer(nom);
    assert.equal(h.lances.at(-1).mode, "reprendre");
    return vu();
  };
  assert.deepEqual(await relance('{ "disabled_mcp_servers": ["un-serveur"] }'), ["un-serveur"]);
  // Un autre reglage devenu faux n'annule pas les refus.
  assert.deepEqual(await relance('{ "disabled_mcp_servers": ["un-serveur"], "projects_folder": "/absent" }'), ["un-serveur"]);
  assert.deepEqual(await relance('{ "disabled_mcp_servers": [] }'), []);
  assert.deepEqual(notes, []);
  for (const casse of ["{", "null", '{ "disabled_mcp_servers": "un-serveur" }']) assert.equal(await relance(casse), null, casse);
  assert.match(notes.join(), /damaged.*must be a list of server names/s);
  // Les greffons, de meme ; une liste fausse n'emporte pas l'autre.
  assert.deepEqual([await relance('{ "disabled_plugins": ["un@ici"] }'), greffons()], [[], ["un@ici"]]);
  assert.deepEqual([await relance('{ "disabled_mcp_servers": ["un-serveur"], "disabled_plugins": ["un"] }'), greffons()], [["un-serveur"], null]);
  assert.match(notes.at(-1), /plugin names with their marketplace/);
  assert.deepEqual([await relance("{"), greffons()], [null, null]);
});

test("noms : l'identifiant est fabrique, le nom affiche est celui de l'utilisateur", async () => {
  const { l, agents, evenements } = monter();
  const ouvrir = (nom_affiche, plus = {}) => { const f = agents.ouvrir({ type: "travail", nom_affiche, ...plus }); return [f.nom, f.nom_affiche]; };
  assert.deepEqual(ouvrir(undefined), ["work-1", "work-1"]);
  assert.deepEqual(ouvrir("  Community   Manager é "), ["community-manager-e", "Community Manager é"]);
  assert.deepEqual(ouvrir("../../etc"), ["etc", "../../etc"]);
  assert.deepEqual(ouvrir("日本"), ["work-2", "日本"]);
  assert.deepEqual(ouvrir("a.b"), ["a-b", "a.b"]);
  assert.deepEqual(ouvrir("A b"), ["a-b-2", "A b"]);
  // Ceux de l'agent principal lui restent gardes, et personne ne s'appelle « main » entre agents.
  assert.deepEqual(ouvrir("Main"), ["main-2", "Main"]);
  await agents.eteindre("main-2");
  for (const nom of ["community manager é", "WORK-1", "a.B"]) assert.throws(() => ouvrir(nom), /already called/, nom);
  for (const nom of ["x".repeat(41), 3]) assert.throws(() => ouvrir(nom));
  assert.equal(fs.readdirSync(l.agents).length, 7);

  assert.deepEqual(ouvrir("main agent"), ["main-agent-2", "main agent"]);
  for (const [nom, attendu] of [[null, ["main-agent", "main"]], ["Main", ["main-agent", "Main"]], ["日本", ["main-agent", "日本"]]]) {
    const x = monter();
    ecrireJson(x.l.reglages, { main_agent: { name: nom } });
    const f = x.agents.ouvrir({ type: "principal" });
    assert.deepEqual([f.nom, f.nom_affiche], attendu);
  }
  ecrireJson(l.reglages, { main_agent: { name: "Mon Chef" } });
  const p = agents.ouvrir({ type: "principal" });
  assert.deepEqual([p.nom, p.nom_affiche], ["mon-chef", "Mon Chef"]);

  evenements.length = 0;
  assert.equal(agents.nommer("work-1", "Rapport annuel").nom_affiche, "Rapport annuel");
  assert.deepEqual(evenements.map(([e, x]) => [e, x.agent.nom, x.agent.nom_affiche]), [["agent.change", "work-1", "Rapport annuel"]]);
  assert.equal(lireJson(l.agent("work-1").fiche).nom_affiche, "Rapport annuel");
  // Renomme, il garde son identifiant : un autre ne peut pas s'afficher sous celui-la.
  assert.throws(() => ouvrir("Work-1"), /already called Rapport annuel/);
  assert.throws(() => agents.nommer("work-1", "mon chef"), /already called Mon Chef/);
  assert.equal(agents.nommer("work-1", "rapport ANNUEL").nom_affiche, "rapport ANNUEL");
  agents.nommer("a-b", "Nom\u202e cache\n suite");
  assert.equal(agents.fiche("a-b").nom_affiche, "Nom cache suite");
  await agents.eteindre("work-1");
  assert.throws(() => agents.frapper("work-1", "x"), /^Error: rapport ANNUEL is off/);
  // Eteint, un agent de travail ne garde pas son nom.
  assert.deepEqual(ouvrir("Rapport annuel"), ["rapport-annuel", "Rapport annuel"]);
  assert.equal(agents.nommer("work-1", null).nom_affiche, "work-1");
});

test("noms : un dossier d'avant garde son agent principal « principal », sans nom affiche ni raison", () => {
  const l = neuf();
  const vieille = { nom: "principal", type: "principal", harnais: "claude-code", dossier: l.dossier, projet: null, mission: null, parent: null, session: "S", etat: "eteint", question: null, attend: null, origine: "berlioz" };
  fs.mkdirSync(l.agent("principal").dossier, { recursive: true });
  ecrireJson(l.agent("principal").fiche, vieille);
  const { agents } = monter(l);
  assert.deepEqual(agents.lister().map((a) => [a.nom, a.nom_affiche, a.interruption]), [["principal", "principal", null]]);
  assert.throws(() => agents.ouvrir({ type: "principal" }), /already a main agent/);
  gestesReglages(l, () => {}, () => agents.fiche("principal"))["reglages.ecrire"]({ principal: { nom: null, dossier: null }, liens: [] });
});

test("persistant : un nom et un dossier a lui, ni mission, ni place pour deux", async () => {
  const { l, h, agents } = monter();
  const dossier = (n) => { const d = path.join(l.dossier, n); fs.mkdirSync(d, { recursive: true }); return d; };
  const ouvrir = (nom_affiche, d, plus = {}) => agents.ouvrir({ type: "persistant", nom_affiche, dossier: d, ...plus });
  const veille = dossier("veille");
  fs.writeFileSync(path.join(veille, "CLAUDE.md"), "mes regles");
  const f = ouvrir("Community Manager", veille);
  assert.deepEqual([f.nom, f.type, f.dossier, f.mission, f.avertissement], ["community-manager", "persistant", veille, null, null]);
  assert.deepEqual([h.lances[0].mode, h.lances[0].agent.dossier], ["lancer", veille]);
  assert.throws(() => ouvrir(null, dossier("b")), /Give this agent a name first/);
  for (const d of ["/absent/nulle/part", "relatif", path.join(veille, "CLAUDE.md")]) assert.throws(() => ouvrir("B", d), /can't find this folder/, d);
  // Le meme dossier par un lien, et pour l'agent principal aussi ; eteint, il garde son nom et son dossier.
  const lien = path.join(l.dossier, "lien");
  fs.symlinkSync(veille, lien);
  await agents.eteindre(f.nom);
  for (const d of [veille, lien]) assert.throws(() => ouvrir("B", d), /^Error: Community Manager already works in this folder/);
  assert.throws(() => agents.ouvrir({ type: "principal", dossier: lien }), /already works in this folder/);
  assert.throws(() => ouvrir("community manager", dossier("b")), /already called/);
  assert.equal(agents.ouvrir({ type: "principal", nom_affiche: "Chef", dossier: dossier("chef") }).dossier, path.join(l.dossier, "chef"));
  assert.equal(agents.fiches().length, 2);
  // Un agent de travail peut partager le dossier, dans les deux ordres : l'utilisateur est prevenu.
  dossier("projets/essai");
  ecrireJson(l.reglages, { projects_folder: path.join(l.dossier, "projets") });
  const t = agents.ouvrir({ type: "travail", projet: "essai" });
  assert.equal(t.avertissement, null);
  assert.equal(agents.ouvrir({ type: "travail", projet: "essai" }).avertissement, null);
  assert.match(ouvrir("Site", path.join(l.dossier, "projets", "essai")).avertissement, /^essai-1 works in this folder too/);
  assert.match(agents.ouvrir({ type: "travail", projet: "essai" }).avertissement, /^Site works in this folder too/);
  assert.equal("avertissement" in lireJson(l.agent("site").fiche), false);
});

test("persistant sans dossier : un neuf, chez Berlioz et a son nom ; jamais un dossier qui existe deja", async () => {
  const { l, h, agents } = monter();
  const ouvrir = (nom_affiche) => agents.ouvrir({ type: "persistant", nom_affiche });
  const noms = () => fs.readdirSync(l.persistants).sort();
  const f = ouvrir("Community Manager");
  assert.deepEqual([f.nom, f.dossier, h.lances[0].agent.dossier], ["community-manager", path.join(l.dossier, "permanent", "community-manager"), f.dossier]);
  assert.deepEqual([fs.readdirSync(f.dossier), fs.statSync(f.dossier).mode & 0o777], [[], 0o700]);
  // Un nom ne sort pas du dossier de Berlioz, et un nom sans lettre latine a quand meme le sien.
  assert.deepEqual([ouvrir("../../Ailleurs").dossier, ouvrir("日本").dossier].map((d) => path.relative(l.persistants, d)), ["ailleurs", "agent-1"]);
  // Un nom deja pris ne cree rien.
  assert.throws(() => ouvrir("community manager"), /already called/);
  assert.deepEqual(noms(), ["agent-1", "ailleurs", "community-manager"]);
  // Retire puis refait : son ancien dossier est nomme, pas remplace, et se reprend.
  fs.writeFileSync(path.join(f.dossier, "CLAUDE.md"), "mes regles");
  await agents.retirer(f.nom);
  assert.throws(() => ouvrir("Community Manager"), (e) => e.message.startsWith(`There is already a folder at ${f.dossier}.`));
  assert.deepEqual([noms().length, agents.fiches().length, fs.readFileSync(path.join(f.dossier, "CLAUDE.md"), "utf8")], [3, 2, "mes regles"]);
  assert.equal(agents.ouvrir({ type: "persistant", nom_affiche: "Community Manager", dossier: f.dossier }).dossier, f.dossier);
  // Un lien, meme casse, n'est pas suivi.
  fs.symlinkSync("/absent", path.join(l.persistants, "lien"));
  assert.throws(() => ouvrir("Lien"), /already a folder/);
  // Un lancement rate ne laisse pas de dossier vide.
  h.lancer = () => { throw new Error("rate"); };
  assert.throws(() => ouvrir("Rate"), /rate/);
  assert.ok(!noms().includes("rate"));
});

test("principal : sans dossier choisi, un a lui comme les autres ; celui d'avant et celui des reglages restent", async () => {
  const { l, agents } = monter();
  const f = agents.ouvrir({ type: "principal" });
  assert.deepEqual([f.dossier, fs.existsSync(f.dossier)], [path.join(l.persistants, "main-agent"), true]);
  const { "reglages.ecrire": ecrire } = gestesReglages(l, () => {}, () => agents.fiche(f.nom));
  // Les reglages sans dossier, ou avec le sien, ne demandent rien ; un autre est refuse.
  for (const dossier of [undefined, null, f.dossier]) ecrire({ principal: { nom: "main", dossier } });
  assert.throws(() => ecrire({ principal: { dossier: l.missions } }), /works in/);
  // Un principal d'avant travaille a la racine du dossier de Berlioz : il y revient.
  await agents.eteindre(f.nom);
  const avant = { ...lireJson(l.agent(f.nom).fiche), dossier: l.dossier };
  ecrireJson(l.agent(f.nom).fiche, avant);
  const r = monter(l);
  await r.agents.rallumer(f.nom);
  assert.equal(r.h.lances[0].agent.dossier, l.dossier);
  // Choisi dans les reglages avant sa creation.
  const autre = monter();
  const choisi = path.join(autre.l.dossier, "choisi");
  fs.mkdirSync(choisi);
  ecrireJson(autre.l.reglages, { main_agent: { name: "Chief", folder: choisi } });
  const c = autre.agents.ouvrir({ type: "principal" });
  assert.deepEqual([c.nom, c.dossier, fs.existsSync(autre.l.persistants)], ["chief", choisi, false]);
});

test("examiner un dossier : qui s'en sert, et si un persistant peut s'y ouvrir ; rien n'est lance", () => {
  const { l, h, agents } = monter();
  const veille = path.join(l.dossier, "veille");
  fs.mkdirSync(path.join(veille, "sous"), { recursive: true });
  fs.symlinkSync(veille, path.join(l.dossier, "lien"));
  assert.deepEqual(agents.examiner(path.join(l.dossier, "lien")), { dossier: veille, refus: null, agents: [], sessions: [] });
  assert.equal(h.lances.length, 0);
  agents.ouvrir({ type: "persistant", nom_affiche: "Scout", dossier: veille });
  const r = agents.examiner(veille);
  assert.match(r.refus, /^Scout already works in this folder/);
  assert.deepEqual(r.agents, [{ nom: "scout", nom_affiche: "Scout", type: "persistant", etat: "demarre" }]);
  assert.deepEqual([agents.examiner(path.join(veille, "sous")).refus, agents.examiner(path.join(veille, "sous")).agents], [null, []]);
  for (const c of ["/absent", "veille", path.join(l.dossier, "berlioz.json")]) assert.throws(() => agents.examiner(c), /can't find this folder/, c);
});

test("persistant : allume, il revient au demarrage ; eteint par l'utilisateur, il le reste, le principal aussi", async () => {
  const { l, agents, dire, h } = monter();
  const ouvrir = (p) => { const f = agents.ouvrir(p); dire("allume", { source: "startup", session: `S-${f.nom}` }); return f.nom; };
  for (const n of ["a", "b"]) fs.mkdirSync(path.join(l.dossier, n));
  ouvrir({ type: "principal" });
  ouvrir({ type: "persistant", nom_affiche: "A", dossier: path.join(l.dossier, "a") });
  ouvrir({ type: "persistant", nom_affiche: "B", dossier: path.join(l.dossier, "b") });
  await agents.eteindre("b");
  await agents.eteindre("main-agent");
  await agents.arreter();
  const r = monter(l);
  const reprise = r.agents.reprendreTous();
  await attendre(() => r.h.lances.length === 1);
  r.dire("allume", { source: "resume" });
  await reprise;
  assert.deepEqual(r.h.lances.map((t) => [t.agent.nom, t.mode]), [["a", "reprendre"]]);
  assert.deepEqual(r.agents.lister().map((a) => [a.nom, a.etat]).sort(), [["a", "libre"], ["b", "eteint"], ["main-agent", "eteint"]]);
  await r.agents.rallumer("b");
  assert.equal(r.h.lances.at(-1).agent.nom, "b");
  assert.ok(h.lances.length === 3);
});

test("retirer : l'agent quitte Berlioz, son dossier reste entier, son identifiant ne ressert pas", async () => {
  const { l, h, agents, dire, evenements } = monter();
  const dossier = path.join(l.dossier, "veille");
  fs.mkdirSync(path.join(dossier, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dossier, "CLAUDE.md"), "mes regles");
  fs.writeFileSync(path.join(dossier, ".claude", "settings.json"), "{}");
  const avant = fs.readdirSync(dossier, { recursive: true }).sort();
  const p = { type: "persistant", nom_affiche: "Scout", dossier };
  agents.ouvrir(p);
  dire("allume", { source: "startup" });
  await agents.retirer("scout");
  assert.equal(h.lances[0].vivant, false);
  assert.deepEqual(evenements.at(-1), ["agent.retire", { nom: "scout" }]);
  assert.deepEqual([agents.lister(), monter(l).agents.lister()], [[], []]);
  assert.throws(() => agents.fiche("scout"), /no agent called/);
  assert.equal(dire("fin-de-tour"), null);
  assert.deepEqual(fs.readdirSync(dossier, { recursive: true }).sort(), avant);
  assert.equal(fs.readFileSync(path.join(dossier, "CLAUDE.md"), "utf8"), "mes regles");
  const neuve = agents.ouvrir(p);
  assert.deepEqual([neuve.nom, neuve.nom_affiche, h.lances.at(-1).mode], ["scout-2", "Scout", "lancer"]);
  agents.ouvrir({ type: "principal" });
  agents.ouvrir({ type: "travail" });
  await assert.rejects(agents.retirer("main-agent"), /main is the main agent/);
  await assert.rejects(agents.retirer("work-1"), /works on a mission/);
  assert.equal(agents.fiches().length, 3);
});

test("interruption : la raison que le service connait, et rien quand l'agent va bien", async () => {
  const { l, agents, h, dire, evenements } = monter();
  const { nom } = agents.ouvrir({ type: "travail" });
  const lu = () => agents.fiche(nom).interruption;
  const mourir = async () => { h.lances.at(-1).tuer(); await attendre(() => agents.fiche(nom).etat === "interrompu"); const { quand, ...reste } = lu(); assert.ok(Date.now() - Date.parse(quand) < 5000); return reste; };
  assert.equal(lu(), null);
  assert.deepEqual(await mourir(), { cause: "jamais-pret", en_tour: false, ordinateur_redemarre: false, code: 0, signal: 9, erreur: null, detail: null, retour: null, reprise_prevue: null, essai: null, essais: null, expliquee: true });
  assert.equal(lireJson(l.agent(nom).fiche).interruption.cause, "jamais-pret");
  assert.equal(evenements.findLast(([e]) => e === "alerte")[1].agent.interruption.cause, "jamais-pret");
  await agents.rallumer(nom);
  assert.equal(lu(), null);
  dire("allume", { source: "resume" });
  dire("message", { auteur: "utilisateur" });
  assert.deepEqual(await mourir(), { cause: "programme-arrete", en_tour: true, ordinateur_redemarre: false, code: 0, signal: 9, erreur: null, detail: null, retour: null, reprise_prevue: null, essai: null, essais: null, expliquee: true });
  await agents.rallumer(nom);
  await agents.eteindre(nom);
  assert.deepEqual([agents.fiche(nom).etat, lu()], ["eteint", null]);
});

test("interruption : un agent que le service n'a pas pu rallumer dit depuis quand, s'il le sait", async () => {
  // `naissance` : celle du programme. Avant le demarrage de l'ordinateur, c'est qu'il a redemarre depuis.
  const essai = async (programme) => {
    const l = neuf();
    const dossier = path.join(l.dossier, "parti");
    fs.mkdirSync(l.agent("a").dossier, { recursive: true });
    ecrireJson(l.agent("a").fiche, { nom: "a", type: "travail", harnais: "claude-code", dossier, projet: null, mission: null, parent: null, session: "S", etat: "travaille", question: null, attend: null, origine: "berlioz" });
    if (programme) ecrireJson(l.agent("a").programme, { pid: 999_999_999, ...programme });
    const { agents } = monter(l);
    await agents.reprendreTous();
    assert.equal(agents.fiche("a").etat, "interrompu");
    const { cause, code, signal, erreur, detail, retour, reprise_prevue, essai, essais, expliquee, ...su } = agents.fiche("a").interruption;
    assert.deepEqual([cause, code, signal, erreur], ["pas-repris", null, null, `The folder ${dossier} is gone. Put it back, then try again.`]);
    return su;
  };
  const arret = "2026-12-28T23:10:00+01:00";
  assert.deepEqual(await essai({ debut: "Mon Jan  1 10:00:00 2001", tour: true, arret }), { quand: arret, en_tour: true, ordinateur_redemarre: true });
  assert.deepEqual(await essai({ debut: new Date().toString(), tour: false, arret }), { quand: arret, en_tour: false, ordinateur_redemarre: false });
  // Tue sans avoir pu noter l'heure, puis rien du tout : il ne l'invente pas.
  assert.deepEqual(await essai({ debut: "Mon Jan  1 10:00:00 2001", tour: true }), { quand: null, en_tour: true, ordinateur_redemarre: true });
  assert.deepEqual(await essai(null), { quand: null, en_tour: null, ordinateur_redemarre: null });
});

test("interruption : l'arret du service note l'heure, et la relance l'efface", async () => {
  const { l, agents, dire } = monter();
  const { nom } = agents.ouvrir({ type: "travail" });
  dire("allume", { source: "startup", session: "S" });
  dire("message", { auteur: "utilisateur" });
  await agents.arreter();
  const { arret, tour } = lireJson(l.agent(nom).programme);
  assert.ok(Date.now() - Date.parse(arret) < 5000);
  assert.equal(tour, true);
  ecrireJson(l.agent(nom).fiche, { ...lireJson(l.agent(nom).fiche), dossier: path.join(l.dossier, "parti") });
  const b = monter(l);
  await b.agents.reprendreTous();
  const { cause, quand, en_tour } = b.agents.fiche(nom).interruption;
  assert.deepEqual([cause, quand, en_tour], ["pas-repris", arret, true]);
  // Revenu, puis mort avec le service sans qu'il ait pu rien noter : l'ancienne heure ne doit pas resservir.
  fs.mkdirSync(path.join(l.dossier, "parti"));
  await b.agents.rallumer(nom);
  b.dire("allume", { source: "resume", session: "S" });
  assert.equal(lireJson(l.agent(nom).programme).arret, undefined);
});

test("graphe : une place par agent, gardee sur disque", () => {
  const { l } = monter();
  const pousses = [];
  assert.deepEqual(gestesGraphe(l)["graphe.lire"](), {});
  const placer = gestesGraphe(l, (e, p) => pousses.push([e, Object.keys(p.positions).length]))["graphe.placer"];
  placer({ nom: "essai-1", x: 10, y: -4.5 });
  placer({ nom: "work-1", x: 0, y: 0 });
  placer({ nom: "essai-1", x: 12, y: 3 });
  assert.deepEqual(gestesGraphe(l)["graphe.lire"](), { "essai-1": { x: 12, y: 3 }, "work-1": { x: 0, y: 0 } });
  for (const p of [{ nom: "a", x: "1", y: 2 }, { nom: "a", x: 1 }, { x: 1, y: 2 }]) assert.throws(() => placer(p));
  assert.deepEqual(pousses, [["graphe.change", 1], ["graphe.change", 2], ["graphe.change", 2]]);
});

test("claude-code : version exigee, relue tant qu'elle ne convient pas", async () => {
  for (const [v, ok] of [["2.1.232", true], ["2.1.358", true], ["2.2.0", true], ["3.0.0", true], ["2.1.231", false], ["2.0.999", false], ["1.9.999", false], [null, false], ["dev", false]]) {
    assert.equal(convient(v), ok, String(v));
  }
  const l = neuf();
  const faux = path.join(l.dossier, "claude");
  const poser = (v) => fs.writeFileSync(faux, `#!/bin/sh\necho x >> '${faux}.lus'\necho "${v} (Claude Code)"\n`, { mode: 0o755 });
  const cc = new ClaudeCode({ lieux: l, env: { ...process.env, BERLIOZ_CLAUDE: faux } });
  fs.writeFileSync(faux, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  assert.deepEqual(await cc.exigence(), { version: null, minimum: VERSION_MIN, convient: false });
  poser("2.1.100");
  assert.deepEqual([(await cc.exigence()).version, (await cc.exigence()).convient], ["2.1.100", false]);
  poser("2.1.400");
  assert.deepEqual(await cc.exigence(), { version: "2.1.400", minimum: VERSION_MIN, convient: true });
  const lus = () => fs.readFileSync(`${faux}.lus`, "utf8").length;
  const n = lus();
  await cc.exigence();
  assert.equal(lus(), n);
});

test("claude-code : un refus de fin de tour n'est pas une erreur de hook", () => {
  // `decision: "block"` laisse « stop hook problem » dans le terminal (mesure du 29/12/2026).
  assert.deepEqual(refuser("Stop", "r"), { hookSpecificOutput: { hookEventName: "Stop", additionalContext: "r" } });
});

test("ecriture : sur le disque avant de remplacer l'ancien fichier ; un echec ne laisse ni trou ni brouillon", (t) => {
  const l = neuf();
  const f = path.join(l.dossier, "x.json");
  const suite = [];
  const ouverts = new Map();
  const { openSync, fsyncSync, renameSync } = fs;
  t.mock.method(fs, "openSync", (c, ...r) => { const d = openSync(c, ...r); ouverts.set(d, c); return d; });
  let plein = false;
  t.mock.method(fs, "fsyncSync", (d) => { if (plein) throw new Error("disque plein"); suite.push(`force ${path.basename(ouverts.get(d)).replace(/\d+/, "N")}`); return fsyncSync(d); });
  t.mock.method(fs, "renameSync", (de, vers) => { suite.push(`renomme ${path.basename(vers)}`); return renameSync(de, vers); });
  ecrireJson(f, { a: 1 });
  assert.deepEqual(suite, ["force x.json.N.tmp", "renomme x.json", `force ${path.basename(l.dossier).replace(/\d+/, "N")}`]);
  plein = true;
  assert.throws(() => ecrireJson(f, { a: 2 }), /disque plein/);
  assert.deepEqual(lireJson(f), { a: 1 });
  assert.deepEqual(fs.readdirSync(l.dossier).filter((n) => n.startsWith("x.json")), ["x.json"]);
});

test("fichier abime : le service demarre, chaque fenetre l'apprend avec le fichier et quoi faire, une fois", async () => {
  const { l, agents } = monter();
  const { nom: sain } = agents.ouvrir({ type: "travail" });
  await agents.arreter();
  for (const [nom, contenu] of [["scout", ""], ["designer", "[]"], ["tester", '{"nom":"tes']]) {
    fs.mkdirSync(l.agent(nom).dossier);
    fs.writeFileSync(l.agent(nom).fiche, contenu);
  }
  fs.mkdirSync(l.automatisations);
  fs.writeFileSync(path.join(l.automatisations, "morning.json"), "{");
  fs.writeFileSync(l.notes, "[");
  // Un agent en etat, dont seule la mission est abimee.
  const mission = path.join(l.missions, "abimee");
  fs.mkdirSync(mission);
  fs.writeFileSync(path.join(mission, "facts.json"), "\0\0\0");
  fs.writeFileSync(path.join(mission, "mission.md"), "## Objectif\n");
  ecrireJson(l.agent(sain).fiche, { ...lireJson(l.agent(sain).fiche), mission, etat: "eteint" });
  const notes = [];
  const s = await demarrerService({ dossier: l.dossier, port: 0, noter: (x) => notes.push(x), sabotage: "" });
  try {
    const { jeton } = lireJson(l.service);
    const lire = async () => {
      const ws = new WebSocket(`ws://127.0.0.1:${s.port}/?jeton=${jeton}`);
      const recus = [];
      ws.on("message", (m) => recus.push(JSON.parse(m)));
      await new Promise((ok) => ws.on("open", ok));
      ws.send('{"id":1,"method":"service.etat"}');
      ws.send('{"id":2,"method":"agents.lister"}');
      // « Show the file » : un fichier signale se lit, son voisin non.
      ws.send(JSON.stringify({ id: 4, method: "fichier.lire", params: { chemin: l.agent("tester").fiche } }));
      ws.send(JSON.stringify({ id: 5, method: "fichier.lire", params: { chemin: l.agent(sain).fiche } }));
      ws.send(JSON.stringify({ id: 3, method: "mission.lire", params: { agent: sain } })); // relit le fichier
      await attendre(() => [1, 2, 3, 4, 5].every((id) => recus.some((r) => r.id === id)));
      ws.close();
      return recus;
    };
    for (const recus of [await lire(), await lire()]) {
      const abimes = recus.filter((r) => r.event === "fichier.abime").map((r) => r.params);
      assert.deepEqual(abimes.map((a) => [a.quoi, a.nom]).sort(), [["agent", "designer"], ["agent", "scout"], ["agent", "tester"], ["automatisation", "morning"], ["mission", sain], ["notes", "notes"]]);
      for (const a of abimes) assert.ok(/^[^.]*damaged\.$/.test(a.message) && fs.existsSync(a.fichier), a.message);
      assert.deepEqual(recus.find((r) => r.id === 1).result.abimes, abimes);
      assert.equal(recus.find((r) => r.id === 4).result.texte, '{"nom":"tes');
      assert.match(recus.find((r) => r.id === 5).error, /lists itself/);
      assert.match(recus.find((r) => r.id === 3).error, /^Berlioz can't read this mission: its file is missing or damaged\.$/);
      assert.deepEqual(recus.find((r) => r.id === 2).result.map((a) => a.nom), [sain]);
    }
    assert.equal(notes.filter((n) => n.startsWith("damaged file")).length, 6);
    // Rien n'est ecrit par-dessus : le fichier reste a reparer.
    assert.equal(fs.readFileSync(path.join(mission, "facts.json"), "utf8"), "\0\0\0");
  } finally {
    await s.arreter();
  }
});

test("purge : jouee au demarrage, et ce qui la bloque n'arrete pas le service", async () => {
  const l = neuf();
  fs.writeFileSync(path.join(l.signaux, "2020-01-01.jsonl"), '{"agent":"x"}\n');
  fs.mkdirSync(path.join(l.signaux, "2020-01-02.jsonl")); // illisible comme un fichier
  const notes = [];
  const s = await demarrerService({ dossier: l.dossier, port: 0, noter: (x) => notes.push(x), sabotage: "" });
  try {
    assert.deepEqual(fs.readdirSync(l.signaux), ["2020-01-02.jsonl"]);
    assert.match(notes.join("\n"), /cleanup skipped 2020-01-02\.jsonl/);
  } finally {
    await s.arreter();
  }
});
