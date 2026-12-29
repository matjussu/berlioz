// Ce que Claude Code chargerait dans un dossier, et s'il y est deja ouvert.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ecrireJson } from "../src/fichiers.mjs";
import { contenuDe, sessionsDans } from "../src/harnais/dossier.mjs";
import { neuf } from "./faux.mjs";

function monter() {
  const base = neuf().dossier;
  const [config, general] = [path.join(base, "config"), path.join(base, "config", ".claude.json")];
  const poser = (f, contenu) => { const c = path.join(base, f); fs.mkdirSync(path.dirname(c), { recursive: true }); if (typeof contenu === "string") fs.writeFileSync(c, contenu); else ecrireJson(c, contenu); return c; };
  const dossier = (d) => { const c = path.join(base, d); fs.mkdirSync(c, { recursive: true }); return c; };
  dossier("config");
  return { base, config, poser, dossier, contenu: (d) => contenuDe(d, { config, general }) };
}

test("contenu : regles, reglages, serveurs et greffons, des noms et jamais une valeur", () => {
  const m = monter();
  const d = m.dossier("haut/agent");
  m.poser("config/CLAUDE.md", "SECRET"); m.poser("haut/CLAUDE.md", "SECRET"); m.poser("haut/agent/CLAUDE.local.md", "SECRET");
  const serveur = { command: "x", env: { CLE: "SECRET" } };
  m.poser("config/.claude.json", { mcpServers: { partout: serveur }, projects: { [d]: { mcpServers: { "a-moi": serveur } }, "/ailleurs": { mcpServers: { autre: serveur } } } });
  m.poser("haut/.mcp.json", { mcpServers: { "plus-haut": serveur } });
  m.poser("haut/agent/.mcp.json", { mcpServers: { ici: serveur, partout: serveur } });
  m.poser("config/settings.json", { env: { CLE: "SECRET" }, enabledPlugins: { "canal@x": true, "coupe@x": true } });
  m.poser("haut/agent/.claude/settings.local.json", { enabledPlugins: { "coupe@x": false } });
  const c = m.contenu(d);
  assert.deepEqual(c.regles.map((r) => [path.relative(m.base, r.chemin), r.type]), [["config/CLAUDE.md", "User"], ["haut/CLAUDE.md", "Project"], ["haut/agent/CLAUDE.local.md", "Local"]]);
  assert.deepEqual(c.reglages.map((f) => path.relative(m.base, f)), ["config/settings.json", "haut/agent/.claude/settings.local.json"]);
  assert.deepEqual(c.mcp.map((s) => `${s.nom} ${s.origine}`), ["partout utilisateur", "a-moi utilisateur", "ici dossier", "plus-haut dossier"]);
  assert.deepEqual(c.greffons, ["canal@x"]);
  assert.ok(!JSON.stringify(c).includes("SECRET"));
  // Des reglages casses n'empechent pas de regarder : Claude Code le dira lui-meme.
  m.poser("config/.claude.json", "{"); m.poser("haut/agent/.mcp.json", "null");
  assert.deepEqual(m.contenu(d).mcp.map((s) => s.nom), ["plus-haut"]);
});

test("confiance : heritee d'un dossier plus haut, sauf au-dessus d'un depot ; demandee pour le depot entier", () => {
  const m = monter();
  const [sous, depot, copie, simple] = [m.dossier("w/depot/sous"), m.dossier("w/depot"), path.join(m.base, "w", "copie"), m.dossier("w/simple/bas")];
  const git = (...a) => execFileSync("git", ["-C", depot, "-c", "user.name=x", "-c", "user.email=x@x", ...a], { stdio: "ignore" });
  git("init"); git("commit", "--allow-empty", "-m", "x"); git("worktree", "add", copie);
  const demande = (d, ...acceptes) => {
    m.poser("config/.claude.json", { projects: Object.fromEntries(acceptes.map((a) => [a, { hasTrustDialogAccepted: true }])) });
    return m.contenu(d).confiance;
  };
  const haut = path.join(m.base, "w");
  assert.deepEqual([demande(simple), demande(simple, simple), demande(simple, haut)], [simple, null, null]);
  assert.deepEqual([demande(depot), demande(sous), demande(copie)], [depot, depot, depot]);
  assert.deepEqual([demande(depot, haut), demande(sous, haut), demande(copie, haut)], [depot, depot, depot]);
  assert.deepEqual([demande(depot, depot), demande(sous, depot), demande(copie, depot), demande(sous, sous)], [null, null, null, null]);
  // Les serveurs ajoutes pour soi dans un worktree sont ranges avec le depot.
  m.poser("config/.claude.json", { projects: { [depot]: { mcpServers: { perso: {} } } } });
  assert.deepEqual([copie, sous].map((d) => m.contenu(d).mcp.map((s) => s.nom)), [["perso"], ["perso"]]);
});

test("sessions : ouverte dans ce dossier, au registre ou non ; ni les notres, ni les mortes, ni les voisines", async (t) => {
  const m = monter();
  const [d, voisin] = [m.dossier("agent"), m.dossier("agent/sous")];
  const programmes = [];
  t.after(() => { for (const p of programmes) p.kill("SIGKILL"); });
  const lancer = async (cwd, nom = "claude", args = []) => {
    const p = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)", ...(args.length ? ["--", ...args] : [])], { cwd, argv0: nom, stdio: "ignore" });
    programmes.push(p);
    await new Promise((ok) => p.once("spawn", ok));
    return p;
  };
  const inscrire = (pid, cwd, name) => m.poser(`config/sessions/${pid}.json`, { pid, cwd, name, startedAt: 1.7e12 });
  const vues = (o = {}) => sessionsDans(d, { config: m.config, ...o }).map((s) => s.nom);
  assert.deepEqual(vues(), []);
  const [a, b, c] = [await lancer(d), await lancer(voisin), await lancer(d)];
  inscrire(a.pid, d, "veille"); inscrire(b.pid, voisin, "voisine"); inscrire(c.pid, d, "la notre");
  assert.deepEqual(vues({ siens: [c.pid] }), ["veille"]);
  assert.match(sessionsDans(d, { config: m.config, siens: [c.pid] })[0].depuis, /^20\d\d-/);
  // Un numero repris par un autre programme, et une fiche restee apres la mort du sien.
  const autre = await lancer(d, "editeur");
  inscrire(autre.pid, d, "fausse"); inscrire(999_999_999, d, "morte"); m.poser("config/sessions/12.json", "{");
  assert.deepEqual(vues({ siens: [c.pid] }), ["veille"]);
  if (process.platform !== "linux") return;
  // Hors du registre : un autre dossier de configuration, ou une version qui n'en tient pas.
  const e = await lancer(d);
  assert.deepEqual(vues({ siens: [c.pid] }), ["veille", null]);
  assert.deepEqual(vues({ siens: [c.pid, e.pid], proc: null }), ["veille"]);
});
