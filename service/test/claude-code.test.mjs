import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { lireJson } from "../src/fichiers.mjs";
import { jetable, neuf } from "./faux.mjs";
import { lireCharge } from "../src/harnais/conversation.mjs";
import { sensOutil } from "../src/harnais/sens-outil.mjs";
import { lireLimite, ClaudeCode, adresseDe, estInterruption, estSousAgent, lignesNeuves, lireJauge, programmeDe, questionConfiance, reglagesAgent, saisieFinitPar, saisieLibre, texteTapable, traduire } from "../src/harnais/claude-code.mjs";

test("reglages generes : tous les signaux du contrat, ligne d'etat devant celle de l'utilisateur", () => {
  const r = reglagesAgent({ node: "/n/node", signal: "/un dossier/l'app/s.cjs", ligneEtat: { type: "command", command: "bash a.sh", padding: 2 } });
  for (const nom of ["SessionStart", "UserPromptSubmit", "PreToolUse", "Stop", "Notification", "PermissionRequest", "SessionEnd"]) {
    const [h] = r.hooks[nom][0].hooks;
    assert.deepEqual([h.command, h.args, h.async], ["/n/node", ["/un dossier/l'app/s.cjs"], undefined], nom);
  }
  assert.equal(r.hooks.Notification[0].matcher, "idle_prompt");
  assert.equal(r.hooks.PostToolUse[0].hooks[0].async, true);
  assert.equal(r.statusLine.padding, 2);
  assert.equal(r.autoContinueAtUsageLimit, false);
  assert.equal(r.statusLine.command, `'/n/node' '/un dossier/l'\\''app/s.cjs' ligne-etat`);
});

test("message d'un autre agent : auteur et debut sans l'enveloppe", () => {
  const s = traduire({ hook_event_name: "UserPromptSubmit", prompt: '<cross-session-message from="uds:/x.sock" from-name="essai-d" from-mode="prompting">\nAjoute aussi abricots\n</cross-session-message>' });
  assert.deepEqual(s, { signal: "message", auteur: "essai-d", adresse: "uds:/x.sock", debut: "Ajoute aussi abricots", texte: "Ajoute aussi abricots" });
  assert.equal(traduire({ hook_event_name: "UserPromptSubmit", prompt: "[Berlioz] Bonjour" }).auteur, "berlioz");
  assert.equal(traduire({ hook_event_name: "UserPromptSubmit", prompt: '<agent-message from="a170a39312687bd6e">\n[Subagent hand-back]' }).auteur, "harnais");
  assert.equal(traduire({ hook_event_name: "UserPromptSubmit", prompt: "Bonjour" }).auteur, "utilisateur");
});

test("SendMessage porte son destinataire ; signal inconnu ignore", () => {
  const s = traduire({ hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_use_id: "t1", tool_input: { to: "essai-b", message: "Salut" } });
  assert.deepEqual(s, { signal: "outil", outil: "SendMessage", sens: "ecriture", vers: "essai-b", debut: "Salut", texte: "Salut", appel: "t1" });
  assert.equal(traduire({ hook_event_name: "PreCompact" }), null);
});

test("jauge lue sur la vraie ligne d'etat", () => {
  const lignes = fs.readFileSync(new URL("./donnees/permission-2.1.358.jsonl", import.meta.url), "utf8").trim().split("\n")
    .map((l) => JSON.parse(l)).filter((l) => l.genre === "ligne-etat").map((l) => lireJauge(l.charge));
  assert.deepEqual(lignes[0], { contexte_pct: null, modele: "Haiku 5.5", effort: "medium", quota: null });
  const d = lignes.at(-1);
  assert.equal(d.contexte_pct, 8);
  assert.equal(typeof d.quota.cinq_heures_pct, "number");
  assert.equal(typeof d.quota.semaine_pct, "number");
});

test("un texte ecrit a l'agent ne porte aucune touche de commande", () => {
  assert.equal(texteTapable("a\r\nb\x1b[A\x03c\td\x7f"), "a\nb[Ac    d");
});

test("interruption : le message de l'utilisateur, pas le meme texte cite", () => {
  const bloc = { type: "text", text: "[Request interrupted by user for tool use]" };
  assert.equal(estInterruption(JSON.stringify({ type: "user", message: { content: [bloc] } })), true);
  assert.equal(estInterruption(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: bloc.text }] } })), false);
  assert.equal(estInterruption(JSON.stringify({ type: "assistant", message: { content: [bloc] } })), false);
});

test("lignes neuves : une ligne en cours d'ecriture attend sa fin", () => {
  const f = path.join(jetable(), "c.jsonl");
  assert.deepEqual(lignesNeuves(f, 0), [[], 0]);
  fs.writeFileSync(f, "un\ndé");
  assert.deepEqual(lignesNeuves(f, 0), [["un"], 3]);
  fs.appendFileSync(f, "ux\n");
  assert.deepEqual(lignesNeuves(f, 3), [["déux"], 9]);
});

test("sens d'un geste : lecture, ecriture dans le doute, delegation, commit", () => {
  const bash = (command) => sensOutil("Bash", { command });
  assert.deepEqual(["Read", "Edit", "Task", "mcp__x__y"].map((o) => sensOutil(o)), ["lecture", "ecriture", "delegation", "ecriture"]);
  assert.equal(sensOutil("Read", {}, { sousAgent: true }), "delegation");
  for (const c of ["ls -la", "cd /x && git -C /y status", "FOO=1 /usr/bin/cat a"]) assert.equal(bash(c), "lecture", c);
  for (const c of ["ls > a", "git push", "npm test", "", "ls\nrm a"]) assert.equal(bash(c), "ecriture", c);
  for (const c of ["git add a\ngit commit -m 'x > y'", "git -C /x commit", "gh pr merge 3"]) assert.equal(bash(c), "commit", c);
  assert.equal(bash('echo "git commit"'), "lecture");
});

test("adresse d'une session locale, fichiers tenus", () => {
  assert.equal(programmeDe("uds:/run/user/1000/cc-socks/320361.sock"), 320361);
  for (const a of ["essai", "", undefined, "bridge:session_1"]) assert.equal(programmeDe(a), null);
  // Le registre des sessions dit ou est la porte : /run/user/<n>/cc-socks sous Linux, /tmp/cc-socks sur un Mac.
  const config = jetable("berlioz-registre-");
  const porte = path.join(config, "42.sock");
  fs.mkdirSync(path.join(config, "sessions"));
  fs.writeFileSync(path.join(config, "sessions", "42.json"), JSON.stringify({ pid: 42, messagingSocketPath: porte }));
  assert.equal(adresseDe(42, config), null);
  fs.writeFileSync(porte, "");
  assert.equal(adresseDe(42, config), `uds:${porte}`);
  assert.equal(adresseDe(1, config), null);
  assert.deepEqual(reglagesAgent({ tenus: ["/a/mission.md"] }).permissions.allow, ["Read(//a/mission.md)", "Edit(//a/mission.md)"]);
});

// Ecrans releves le 29/12/2026 sur Claude Code 2.1.358. `~` marque un texte estompe.
function ecran(lignes, x, y) {
  return { curseur: { x, y }, lignes: lignes.map((l) => {
    const [vif, gris = ""] = l.split("~");
    return { texte: vif + gris, vif };
  }) };
}
const F = "─".repeat(60);

test("saisie : libre, suggestion grisee, message en file ; prise par un brouillon ou une question", () => {
  const boite = (l, x = 2) => ecran(["● OK", `${F} sonde ─`, l, F, "  ⏸ manual mode on"], x, 2);
  assert.ok(saisieLibre(boite("❯ ")));
  assert.ok(saisieLibre(boite('❯ ~Try "fix typecheck errors"')));
  assert.ok(saisieLibre(boite("❯ ~Press up to edit queued messages")));
  // Apres une panne, le curseur est dessine sur la premiere lettre de la suggestion : elle seule n'est pas grisee.
  assert.ok(saisieLibre(boite("❯ S~end a message to try again")));
  assert.equal(saisieLibre(boite("❯ S", 2)), false);
  assert.equal(saisieLibre(boite("❯ S~end", 3)), false);
  assert.equal(saisieLibre(boite("❯ brouillon", 11)), false);
  assert.equal(saisieLibre(boite("❯ brouillon", 2)), false);
  assert.equal(saisieLibre(boite("! ls", 2)), false);
  const permission = ecran([F, " Bash command", " touch z.txt", " Do you want to proceed?", " ❯ 1. Yes", "   4. No", `${F} sonde ─`], 1, 4);
  const confiance = ecran([F, " Trust this folder?", " ❯ No, exit", "   Yes, I trust this folder"], 1, 2);
  for (const e of [permission, confiance, ecran([""], 0, 0)]) {
    assert.equal(saisieLibre(e), false);
    assert.equal(saisieFinitPar(e, "Yes"), false);
  }
  const long = ecran([`${F} sonde ─`, "❯ [Berlioz] Mission ouverte : essai-1 sur", "  essai.", F], 8, 2);
  assert.ok(saisieFinitPar(long, "[Berlioz] Mission ouverte : essai-1 sur essai."));
  assert.equal(saisieFinitPar(long, "[Berlioz] Mission ouverte : essai-1 sur essai. Suite"), false);
});

// Ecrans releves le 29/12/2026 sur 2.1.358, dans les deux affichages ; ce qui entoure la saisie est retire.
test("saisie : les memes ecrans en plein ecran et en classique", () => {
  const ecrans = lireJson(new URL("donnees/saisie.json", import.meta.url));
  const lu = (affichage, cas) => {
    const e = ecrans.find((x) => x.affichage === affichage && x.cas === cas);
    return { curseur: e.curseur, lignes: e.lignes.map((l) => (typeof l === "string" ? { texte: l, vif: l } : { texte: l[0], vif: l[1] })) };
  };
  const plat = (affichage, cas) => lu(affichage, cas).lignes.map((l) => l.texte).join("\n");
  // Les deux ecrans qui trompaient Berlioz sont bien ceux-la : la mascotte, et le filet d'une saisie qui defile.
  assert.match(plat("plein", "vide"), /^❯.*\S/m);
  assert.match(plat("plein", "defile"), /^─── ↑ \d+ more ─/m);
  for (const affichage of ["plein", "classique"]) {
    for (const cas of ["vide", "apres-tour"]) assert.ok(saisieLibre(lu(affichage, cas)), `${affichage} ${cas}`);
    for (const cas of ["brouillon", "long", "defile", "remonte", "permission"]) assert.equal(saisieLibre(lu(affichage, cas)), false, `${affichage} ${cas}`);
    assert.ok(saisieFinitPar(lu(affichage, "brouillon"), "bonjour le monde"), affichage);
    for (const cas of ["long", "defile"]) assert.ok(saisieFinitPar(lu(affichage, cas), "mot58 mot59 fin du texte".slice(-13)), `${affichage} ${cas}`);
    assert.equal(saisieFinitPar(lu(affichage, "permission"), "No"), false);
  }
});

test("plein ecran : pose pour l'agent seul, sauf si l'utilisateur a deja choisi", () => {
  const lance = ({ env = {}, utilisateur = null, projet = null, options = {} } = {}) => {
    const l = neuf();
    const config = path.join(l.dossier, "config");
    const dossier = path.join(l.dossier, "projet");
    for (const [ou, r] of [[config, utilisateur], [path.join(dossier, ".claude"), projet]]) {
      fs.mkdirSync(ou, { recursive: true });
      if (r) fs.writeFileSync(path.join(ou, "settings.json"), JSON.stringify(r));
    }
    fs.mkdirSync(l.agent("a").dossier, { recursive: true });
    let recu;
    const cc = new ClaudeCode({ lieux: l, env: { BERLIOZ_CLAUDE: process.execPath, CLAUDE_CONFIG_DIR: config, ...env }, ouvrirTerminal: (o) => { recu = o; return { fin: new Promise(() => {}) }; } });
    const avant = fs.readdirSync(config);
    cc.lancer({ nom: "a", dossier, session: "s", lancement: "x" }, null, options);
    assert.deepEqual(fs.readdirSync(config), avant);
    assert.doesNotMatch(fs.readFileSync(l.agent("a").reglages, "utf8"), /tui|FLICKER/);
    return recu.env.CLAUDE_CODE_NO_FLICKER;
  };
  assert.equal(lance(), "1");
  assert.equal(lance({ options: { pleinEcran: false } }), "0");
  assert.equal(lance({ utilisateur: { model: "haiku" } }), "1");
  for (const pleinEcran of [true, false]) {
    const options = { pleinEcran };
    assert.equal(lance({ options, env: { CLAUDE_CODE_NO_FLICKER: "0" } }), "0");
    assert.equal(lance({ options, env: { CLAUDE_CODE_NO_FLICKER: "1" } }), "1");
    assert.equal(lance({ options, env: { CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN: "1" } }), undefined);
    for (const r of [{ tui: "default" }, { tui: "fullscreen" }, { env: { CLAUDE_CODE_NO_FLICKER: "0" } }]) {
      assert.equal(lance({ options, utilisateur: r }), undefined, JSON.stringify(r));
      assert.equal(lance({ options, projet: r }), undefined, JSON.stringify(r));
    }
  }
});

// Ecrans releves le 29/12/2026 dans un faux dossier personnel : deux versions, trois dossiers, trois largeurs.
test("question de confiance : reconnue seulement seche, et pour ce dossier-la", () => {
  const ecrans = lireJson(new URL("donnees/confiance.json", import.meta.url));
  const lue = (e, dossier = e.dossier, lignes = e.lignes) => questionConfiance({ lignes: lignes.map((t) => ({ texte: t, vif: t })), curseur: e.curseur }, dossier);
  assert.equal(ecrans.filter((e) => e.simple).length, 7);
  for (const e of ecrans) {
    const quoi = `${e.version} ${e.dossier} ${e.colonnes}`;
    // Le « oui » est deja choisi dans l'ancienne version, pas dans la neuve.
    assert.deepEqual(lue(e), e.simple ? { exacte: true, oui: e.version === "2.1.232", touche: e.version === "2.1.232" ? "\x1b[A" : "\x1b[B" } : { exacte: false }, quoi);
    if (!e.simple) continue;
    assert.deepEqual(lue(e, `${e.dossier}-bis`), { exacte: false }, "un autre dossier");
    assert.deepEqual(lue(e, path.dirname(e.dossier)), { exacte: false }, "son parent");
    const i = e.lignes.findIndex((l) => /❯/.test(l));
    assert.deepEqual(lue(e, e.dossier, [...e.lignes.slice(0, i), " This folder pre-approves 1 tool permission", ...e.lignes.slice(i)]), { exacte: false }, "un avertissement de plus");
    assert.deepEqual(lue(e, e.dossier, [...e.lignes.slice(0, i), "   Always trust", ...e.lignes.slice(i)]), { exacte: false }, "un choix de plus");
  }
  assert.equal(lue({ lignes: ["● Yes, I trust this folder", F, "❯ ", F], curseur: { x: 2, y: 2 }, dossier: "/a" }), null);
});

test("question de confiance pour un depot entier : vue, jamais tenue pour l'accord du dossier", () => {
  // Ecran releve le 29/12/2026 sur 2.1.358, dans un sous-dossier d'un depot.
  const lignes = ["─".repeat(80), " Trust this repository?", " /tmp/depot", " Files here can run code without asking. Learn more: https://code.claude.com/docs/en/permissions",
    " ❯ No, exit", "   Yes, I trust this repository", " enter to confirm · esc to cancel"].map((t) => ({ texte: t, vif: t }));
  for (const d of ["/tmp/depot", "/tmp/depot/sous"]) assert.deepEqual(questionConfiance({ lignes }, d), { exacte: false });
});

// Un faux Claude Code : il pose la question, rend compte de la touche recue, puis se tait.
async function devantLaQuestion({ session = "s", dossier, accepte = dossier, ecran }) {
  const l = neuf();
  const tape = [];
  const e = { ...ecran, lignes: ecran.lignes.map((t) => ({ texte: t, vif: t })) };
  const cc = new ClaudeCode({ lieux: l, env: { BERLIOZ_CLAUDE: process.execPath }, ouvrirTerminal: () => ({
    pid: 1, vivant: true, fin: new Promise(() => {}), ecran: () => e,
    frapper: (d) => {
      tape.push(d);
      const de = d === "\x1b[B" ? "No, exit" : "Yes, I trust this folder";
      if (d !== "\r") e.lignes = e.lignes.map(({ texte: t }) => { const x = /No, exit|Yes, I trust/.test(t) ? t.replace("❯", " ").replace(/^ {3}/, t.includes(de) ? "   " : " ❯ ") : t; return { texte: x, vif: x }; });
      else e.lignes = [];
    },
  }) });
  const signaux = [];
  const agent = { nom: "essai-1", dossier, session, lancement: "x" };
  fs.mkdirSync(l.agent(agent.nom).dossier, { recursive: true });
  cc.signaux(agent, (s) => { signaux.push(s.signal); });
  cc.reprendre(agent, null, { accepte });
  await new Promise((r) => setTimeout(r, 900));
  return { tape, signaux, question: cc.questionOuverte(agent) };
}

test("confiance redemandee a la reprise : rendue pour un dossier deja accepte, jamais autrement", async () => {
  const [neuve, ancienne, chargee] = ["2.1.358", "2.1.232", null].map((v) => lireJson(new URL("donnees/confiance.json", import.meta.url)).find((e) => (v ? e.version === v && e.simple && e.colonnes === 100 : !e.simple)));
  const rendue = (e, plus = {}) => devantLaQuestion({ dossier: e.dossier, ecran: e, ...plus });
  assert.deepEqual(await rendue(neuve), { tape: ["\x1b[B", "\r"], signaux: ["confiance-rendue"], question: null });
  assert.deepEqual(await rendue(ancienne), { tape: ["\r"], signaux: ["confiance-rendue"], question: null });
  // Aucun accord note (une session dans la fiche n'en est pas un), accord pour un autre dossier que celui de l'ecran,
  // avertissements en plus : rien n'est tape, et la question se voit.
  for (const r of [await rendue(neuve, { accepte: null }), await rendue(neuve, { accepte: "/autre" }), await rendue(chargee)]) {
    assert.deepEqual([r.tape, r.signaux], [[], []]);
    assert.match(r.question, /trust this folder/);
  }
});

test("confiance : jamais rendue quand le projet approuve des serveurs d'avance", async () => {
  const e = lireJson(new URL("donnees/confiance.json", import.meta.url)).find((x) => x.version === "2.1.358" && x.simple && x.colonnes === 100);
  // Le chemin est celui de l'ecran releve : il est remplace par un vrai dossier, sur la ligne qui le montre.
  const rendue = async (reglages, fichier = "settings.json") => {
    const dossier = jetable("b-");
    fs.mkdirSync(path.join(dossier, ".claude"));
    fs.writeFileSync(path.join(dossier, ".claude", fichier), JSON.stringify(reglages));
    return devantLaQuestion({ dossier, ecran: { ...e, lignes: e.lignes.map((t) => t.replace(e.dossier, dossier)) } });
  };
  for (const r of [{ enabledMcpjsonServers: ["un-serveur"] }, { enableAllProjectMcpServers: true }]) {
    const { tape, signaux, question } = await rendue(r);
    assert.deepEqual([tape, signaux], [[], []], JSON.stringify(r));
    assert.match(question, /trust this folder/);
  }
  // Rien d'approuve, ou la reponse que l'utilisateur a donnee lui-meme : rendue comme avant.
  for (const r of [await rendue({ enabledMcpjsonServers: [], enableAllProjectMcpServers: false }), await rendue({ enabledMcpjsonServers: ["un-serveur"] }, "settings.local.json")]) {
    assert.deepEqual(r.signaux, ["confiance-rendue"]);
  }
});

test("serveurs refuses : dans les reglages de l'agent ; illisibles, tous ceux que le dossier et ses parents declarent", () => {
  const l = neuf();
  const haut = jetable();
  const dossier = path.join(haut, "projet");
  fs.mkdirSync(dossier);
  fs.writeFileSync(path.join(haut, ".mcp.json"), JSON.stringify({ mcpServers: { "plus-haut": {} } }));
  fs.writeFileSync(path.join(dossier, ".mcp.json"), JSON.stringify({ mcpServers: { ici: {} } }));
  const cc = new ClaudeCode({ lieux: l, env: { BERLIOZ_CLAUDE: process.execPath }, ouvrirTerminal: () => ({ pid: 1, vivant: true, fin: new Promise(() => {}) }) });
  const ecrits = (options) => { fs.mkdirSync(l.agent("essai-1").dossier, { recursive: true }); cc.lancer({ nom: "essai-1", dossier, lancement: "x" }, null, options); return lireJson(l.agent("essai-1").reglages).disabledMcpjsonServers; };
  assert.equal(ecrits({}), undefined);
  assert.equal(ecrits({ refuses: [] }), undefined);
  assert.deepEqual(ecrits({ refuses: ["un-serveur"] }), ["un-serveur"]);
  assert.deepEqual(ecrits({ refuses: null }), ["ici", "plus-haut"]);
});

test("greffons refuses : eteints par leur nom ; illisibles, tous ceux que les reglages de l'utilisateur nomment", () => {
  const l = neuf();
  const [config, dossier] = [jetable(), jetable()];
  fs.mkdirSync(path.join(dossier, ".claude"));
  fs.writeFileSync(path.join(config, "settings.json"), JSON.stringify({ enabledPlugins: { "general@ici": true } }));
  fs.writeFileSync(path.join(dossier, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "projet@ici": true } }));
  const cc = new ClaudeCode({ lieux: l, env: { BERLIOZ_CLAUDE: process.execPath, CLAUDE_CONFIG_DIR: config }, ouvrirTerminal: () => ({ pid: 1, vivant: true, fin: new Promise(() => {}) }) });
  const ecrits = (options) => { fs.mkdirSync(l.agent("essai-1").dossier, { recursive: true }); cc.lancer({ nom: "essai-1", dossier, lancement: "x" }, null, options); return lireJson(l.agent("essai-1").reglages).enabledPlugins; };
  assert.equal(ecrits({}), undefined);
  assert.equal(ecrits({ greffonsRefuses: [] }), undefined);
  assert.deepEqual(ecrits({ greffonsRefuses: ["un@ici"] }), { "un@ici": false });
  assert.deepEqual(ecrits({ greffonsRefuses: null }), { "projet@ici": false, "general@ici": false });
});

test("envoi : le nom, et la reference qui choisit entre deux homonymes", () => {
  const vers = (to) => { const { vers: v, reference } = traduire({ hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_input: { to } }); return [v, reference]; };
  assert.deepEqual(vers("essai-1"), ["essai-1", undefined]);
  assert.deepEqual(vers("essai-1 [39d208]"), ["essai-1", true]);
});

test("envoi : parti ou non, et sous-agent reconnu a sa trace dans la session", () => {
  const fini = (evenement, tool_response) => traduire({ hook_event_name: evenement, tool_name: "SendMessage", tool_use_id: "t1", tool_input: { to: "x" }, tool_response });
  assert.deepEqual([fini("PostToolUse", { success: true }), fini("PostToolUse", { success: false }), fini("PostToolUse", undefined), fini("PostToolUseFailure", { success: true })]
    .map((s) => [s.appel, s.remis]), [["t1", true], ["t1", false], ["t1", false], ["t1", false]]);
  const d = jetable("berlioz-test-");
  fs.mkdirSync(path.join(d, "s1", "subagents"), { recursive: true });
  fs.writeFileSync(path.join(d, "s1", "subagents", "agent-a170a39312687bd6e.jsonl"), "");
  assert.equal(estSousAgent(path.join(d, "s1.jsonl"), "a170a39312687bd6e"), true);
  assert.equal(estSousAgent(path.join(d, "s2.jsonl"), "a170a39312687bd6e"), false);
  for (const id of ["a170a39312687bd6f", "Autre session", "../subagents/agent-a170a39312687bd6e", ""]) assert.equal(estSousAgent(path.join(d, "s1.jsonl"), id), false, id);
  assert.equal(estSousAgent(undefined, "a170a39312687bd6e"), false);
});

test("sous le capot : constate dit que la session a charge, avec ou sans CLAUDE.md", async () => {
  const l = neuf();
  const config = path.join(l.dossier, "config");
  const conversation = path.join(config, "projects", "p", "s.jsonl");
  fs.mkdirSync(path.dirname(conversation), { recursive: true });
  const cc = new ClaudeCode({ lieux: l, ouvrirTerminal: () => {}, env: { CLAUDE_CONFIG_DIR: config } });
  cc.version = async () => "essai";
  fs.mkdirSync(l.agent("a").dossier);
  const agent = { nom: "a", dossier: l.dossier, session: "s" };
  fs.writeFileSync(path.join(l.dossier, "CLAUDE.md"), "x");
  fs.writeFileSync(conversation, "{}\n");
  const avant = await cc.decrire(agent);
  assert.deepEqual([avant.constate, avant.fichiers.map((f) => f.chemin).includes(path.join(l.dossier, "CLAUDE.md"))], [false, true]);
  fs.writeFileSync(conversation, `${JSON.stringify({ type: "attachment", attachment: { type: "skill_listing", isInitial: true, names: ["x"] } })}\n`);
  const apres = await cc.decrire(agent);
  assert.deepEqual([apres.constate, apres.fichiers, apres.skills], [true, [], ["x"]]);
});

test("sous le capot : ce que la conversation dit avoir charge", () => {
  const vide = lireCharge([]);
  assert.deepEqual(vide, { fichiers: null, skills: null, mcp: null });
  const c = lireCharge([
    { type: "instructions", files: [{ path: "/p/CLAUDE.md", type: "Project", content: "SECRET" }] },
    { type: "deferred_tools_delta", addedNames: ["WebSearch", "mcp__claude_ai_Notion__a", "mcp__claude_ai_Notion__b", "mcp__vieux__x"], pendingMcpServers: ["claude.ai Notion"], failedMcpServers: ["greptile"] },
    { type: "deferred_tools_delta", addedNames: [], removedNames: ["mcp__vieux__x"], failedMcpServers: ["greptile"] },
    { type: "prompt_snapshot", tools: [{ name: "Bash" }, { name: "mcp__claude-artifacts__guide" }] },
    { type: "skill_listing", isInitial: true, names: ["loop"] }, { type: "skill_listing", isInitial: false, names: ["dataviz"] },
  ]);
  assert.deepEqual(c.mcp, [
    { nom: "claude-artifacts", etat: "branche", outils: 1 }, { nom: "claude.ai Notion", etat: "branche", outils: 2 }, { nom: "greptile", etat: "en-echec", outils: 0 },
  ]);
  assert.deepEqual([c.skills, c.fichiers], [["dataviz", "loop"], [{ chemin: "/p/CLAUDE.md", type: "Project" }]]);
  assert.ok(!JSON.stringify(c).includes("SECRET"));
});

test("tour coupe par Claude : la raison du signal, l'heure de retour de la conversation, jamais devinee", () => {
  const coupe = (error, message = "x") => traduire({ hook_event_name: "StopFailure", error, last_assistant_message: message });
  assert.deepEqual([coupe("rate_limit").signal, coupe("rate_limit").cause, coupe("server_error").cause, coupe("tout_neuf").cause], ["tour-coupe", "limite-usage", "fournisseur", "fournisseur"]);
  assert.match(coupe("authentication_failed").raison, /sign in/);
  assert.ok(coupe("tout_neuf").raison);
  // Revenir plus tard ne repare ni un compte, ni une facture, ni un modele, ni une reponse trop longue.
  const types = ["server_error", "rate_limit", "authentication_failed", "oauth_org_not_allowed", "account_on_hold", "billing_error", "invalid_request", "model_not_found", "max_output_tokens", "cloud_credential_error", "unknown", "tout_neuf"];
  assert.deepEqual(types.filter((e) => coupe(e).passagere), ["server_error"]);
  assert.equal(traduire({ hook_event_name: "UserPromptSubmit", prompt: "Your claude.ai usage limit has reset. Continue the task" }).auteur, "harnais");

  // Forme relevee le 29/12/2026 sur la 2.1.358, vraies limites comprises.
  const t = Date.now();
  const dans = Math.floor(t / 1000) + 3600;
  const ligne = (plus) => JSON.stringify({ type: "assistant", timestamp: new Date(t).toISOString(), isApiErrorMessage: true, error: "rate_limit", ...plus });
  const limite = (resetsAt) => ligne({ apiError: "usage_limit_reached", quotaLimits: { status: "rejected", resetsAt, rateLimitType: "five_hour" } });
  assert.deepEqual(lireLimite([limite(dans), '{"type":"system"}'], t - 5000), { usage: true, retour: dans * 1000 });
  for (const faux of [undefined, null, "10:46pm", dans - 7200, dans + 30 * 86_400, dans * 1000]) assert.deepEqual(lireLimite([limite(faux)], t - 5000), { usage: true, retour: null }, String(faux));
  assert.deepEqual(lireLimite([ligne({ apiErrorStatus: 429 })], t - 5000), { usage: false, retour: null });
  // Celle d'hier ne dit rien d'aujourd'hui ; un agent qui cite la forme non plus.
  assert.equal(lireLimite([limite(dans)], t + 1000), null);
  assert.equal(lireLimite([JSON.stringify({ type: "user", texte: limite(dans) }), "{coupee"], 0), null);
});
