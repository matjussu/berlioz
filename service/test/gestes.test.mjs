import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { PROGRAMME } from "../src/gestes.mjs";
import { agentLaunchd, gestesSession, uniteSystemd } from "../src/session.mjs";
import { jetable } from "./faux.mjs";

const neuf = () => jetable("bz-g-");
const portLibre = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// Un faux `claude`, pour ne lancer aucun agent : les gestes n'en lisent que la version.
async function monter({ claude = true } = {}) {
  const racine = neuf();
  const bin = path.join(racine, "bin");
  fs.mkdirSync(bin);
  // Le harnais le cherche aussi a cote de Node : absent du PATH ne suffit pas, celui-ci ne repond pas.
  fs.writeFileSync(path.join(bin, "claude"), claude ? "#!/bin/sh\necho 9.9.9\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: racine, BERLIOZ_HOME: path.join(racine, "berlioz"), BERLIOZ_PORT: String(await portLibre()) };
  const geste = (...a) => { const r = spawnSync(process.execPath, [PROGRAMME, ...a], { env, encoding: "utf8", timeout: 40_000 }); return { code: r.status, dit: r.stdout + r.stderr }; };
  return { racine, env, geste, service: () => JSON.parse(fs.readFileSync(path.join(env.BERLIOZ_HOME, "service.json"), "utf8")) };
}

test("demarrer, etat, arreter : un seul service par dossier", async () => {
  const m = await monter();
  try {
    assert.deepEqual([m.geste("status").code, m.geste("stop").code], [3, 0]);
    const un = m.geste("start");
    assert.match(un.dit, /has started/, un.dit);
    const { pid, jeton } = m.service();
    const deux = m.geste("start");
    assert.deepEqual([deux.code, /already running/.test(deux.dit), m.service().pid], [0, true, pid]);
    // Meme sur un autre port, et meme au premier plan.
    const force = spawnSync(process.execPath, [PROGRAMME], { env: { ...m.env, BERLIOZ_PORT: String(await portLibre()) }, encoding: "utf8", timeout: 20_000 });
    assert.deepEqual([force.status, /already running/.test(force.stderr)], [2, true]);
    const etat = JSON.parse(m.geste("status", "--json").dit);
    assert.deepEqual(etat, { running: true, folder: m.env.BERLIOZ_HOME, pid, port: Number(m.env.BERLIOZ_PORT), version: etat.version, harness: [{ name: "claude-code", version: "9.9.9", minimum: etat.harness[0].minimum, supported: true }], agents: [] });
    assert.ok(!(un.dit + deux.dit + m.geste("status").dit + fs.readFileSync(path.join(m.env.BERLIOZ_HOME, "service.log"), "utf8")).includes(jeton), "jeton jamais dit");
    assert.match(m.geste("stop").dit, /has stopped/);
    assert.throws(() => process.kill(pid, 0));
    // service.json reste, avec un numero de programme mort ou repris : il ne trompe pas.
    fs.writeFileSync(path.join(m.env.BERLIOZ_HOME, "service.json"), JSON.stringify({ ...m.service?.(), pid: process.pid }));
    assert.equal(m.geste("status").code, 3);
    assert.match(m.geste("stop").dit, /isn't running/);
  } finally {
    m.geste("stop");
  }
});

test("les gestes n'ont qu'un nom, en anglais", async () => {
  const m = await monter();
  for (const ancien of ["demarrer", "arreter", "etat", "retirer"]) assert.match(m.geste(ancien).dit, /Unknown command: \w+\. Use start, stop, status, session/, ancien);
});

test("berlioz teammate, dans un agent : en demander un, le rendre", async () => {
  const porte = path.join(neuf(), "s.sock");
  const recues = [];
  const service = net.createServer((p) => p.once("data", (d) => { recues.push(JSON.parse(d).charge); p.end(JSON.stringify({ sortie: { ok: true, texte: "fait" } }) + "\n"); })).listen(porte);
  await new Promise((ok) => service.once("listening", ok));
  const lancer = (...mots) => new Promise((ok) => {
    execFile(path.join(path.dirname(PROGRAMME), "agent/berlioz"), mots, { env: { PATH: "/usr/bin:/bin", BERLIOZ_NODE: process.execPath, BERLIOZ_PORTE: porte, BERLIOZ_AGENT: "a", BERLIOZ_LANCEMENT: "l" } }, (e, dit) => ok([e?.code ?? 0, dit.trim()]));
  });
  assert.deepEqual(await lancer("teammate", "relire les tests"), [0, "fait"]);
  assert.deepEqual(await lancer("teammate", "dismiss", "a.relire-1"), [0, "fait"]);
  for (const mots of [["equipier", "relire"], ["teammate"], ["teammate", "dismiss"]]) assert.equal((await lancer(...mots))[0], 2, mots.join(" "));
  assert.deepEqual(recues, [{ verbe: "allumer", role: "relire les tests" }, { verbe: "rendre", nom: "a.relire-1" }]);
  service.close();
});

test("demarrer : ce qui manque est dit en une phrase", async () => {
  const sans = await monter({ claude: false });
  const refus = sans.geste("start");
  sans.geste("stop");
  assert.deepEqual([refus.code, /Claude Code is missing/.test(refus.dit)], [1, true]);
  const m = await monter();
  const intrus = net.createServer().listen(Number(m.env.BERLIOZ_PORT), "127.0.0.1");
  await new Promise((ok) => intrus.once("listening", ok));
  // `spawnSync` bloque ce programme, mais le port reste tenu par le systeme.
  const r = m.geste("start");
  intrus.close();
  assert.deepEqual([r.code, new RegExp(`Port ${m.env.BERLIOZ_PORT} is already used`).test(r.dit)], [1, true], r.dit);
});

// La commande posee par l'installation, avec un faux service qui dit ce qu'il recoit.
function installer(valeurs) {
  const base = path.join(neuf(), "a b $HOME \"x\"");
  const app = path.join(base, "app");
  fs.mkdirSync(app, { recursive: true });
  fs.copyFileSync(new URL("../../packaging/berlioz", import.meta.url), path.join(app, "berlioz"));
  fs.writeFileSync(path.join(app, "service.mjs"), "console.log(JSON.stringify({ args: process.argv.slice(2), env: process.env }))");
  fs.writeFileSync(path.join(app, "berlioz-window"), "#!/bin/sh\nprintf '%s|' \"$HOME\" \"$BERLIOZ_HOME\" \"$BERLIOZ_COMMANDE\" \"${BERLIOZ_NODE-absent}\"\n", { mode: 0o755 });
  const v = { HOME: "/tmp/ma maison", PATH: "/opt/n o/bin:/usr/bin:/bin", BERLIOZ_HOME: "/tmp/$(id) `id` \\ \"é\"  ", BERLIOZ_NODE: process.execPath, BERLIOZ_SERVICE: path.join(app, "service.mjs"), ...valeurs };
  fs.writeFileSync(path.join(base, "launcher.conf"), `# commentaire\n\n${Object.entries(v).map(([n, x]) => `${n}=${x}`).join("\n")}`);
  const lien = path.join(neuf(), "berlioz");
  fs.symlinkSync(path.join(app, "berlioz"), lien);
  const env = { HOME: "/tmp/bureau", PATH: "/usr/bin:/bin", CLAUDE_CONFIG_DIR: "/tmp/autre", BERLIOZ_HOME: "/tmp/autre", LANG: "C.UTF-8" };
  return { v, base, app, lancer: (...a) => spawnSync(lien, a, { env, encoding: "utf8" }) };
}

test("commande berlioz : les valeurs figees l'emportent, prises a la lettre", () => {
  const { v, app, lancer } = installer();
  const r = JSON.parse(lancer("status", "--json").stdout);
  assert.deepEqual(r.args, ["status", "--json"]);
  for (const [n, x] of Object.entries(v)) assert.equal(r.env[n], x, n);
  // Celle du bureau, que le fichier ne donne pas, ne passe pas.
  assert.equal(r.env.CLAUDE_CONFIG_DIR, undefined);
  assert.deepEqual(JSON.parse(lancer("service").stdout).args, []);
  // La fenetre garde l'environnement du bureau ; elle ne recoit que de quoi joindre et lancer le service.
  assert.equal(lancer().stdout, `/tmp/bureau|${v.BERLIOZ_HOME}|${app}/berlioz|absent|`);
});

test("commande berlioz : ce qui a bouge est dit, avec quoi faire", () => {
  const sansNode = installer({ BERLIOZ_NODE: "/absent/node" });
  const r = sansNode.lancer("start");
  assert.deepEqual([r.status, r.stderr.includes("/absent/node") && r.stderr.includes("Run the Berlioz installer again")], [1, true], r.stderr);
  assert.match(sansNode.lancer("diagnostic").stdout, /HOME=\/tmp\/ma maison/);
  assert.match(installer({ BERLIOZ_SERVICE: "/absent/x.mjs" }).lancer("status").stderr, /service is missing \(\/absent\/x\.mjs\)/);
  const { base, lancer } = installer();
  fs.rmSync(path.join(base, "launcher.conf"));
  assert.match(lancer("status").stderr, /launcher\.conf is missing/);
  assert.equal(lancer().stdout.split("|")[1], "");
});

test("diagnostic : dit ce qui ne va pas, sans secret ni valeur ajoutee", async () => {
  const m = await monter();
  const conf = path.join(m.racine, "launcher.conf");
  fs.writeFileSync(conf, "HOME=x\nBERLIOZ_CLAUDE_ARGS=valeur-cachee\nCLE_API=valeur-cachee\n");
  // `claude auth status` repond avec l'adresse du compte.
  const claude = (dit) => fs.writeFileSync(path.join(m.racine, "bin", "claude"), `#!/bin/sh\n[ "$1" = --version ] && echo ${dit} || echo '{"loggedIn":false,"email":"a@b.test"}'\n`);
  claude("2.1.100");
  Object.assign(m.env, { BERLIOZ_LANCEUR: conf, DBUS_SESSION_BUS_ADDRESS: "unix:path=/absent", BERLIOZ_WINDOW: "/absent" });
  const r = m.geste("diagnostic");
  assert.equal(r.code, 1);
  for (const x of [/Claude Code: +TO FIX, 2\.1\.100/, /its account: +TO FIX, not logged in/, /window page: +TO FIX/, /added by hand: +BERLIOZ_CLAUDE_ARGS, CLE_API/, /system keychain: .*doesn't answer/, /Things to fix: 3/]) assert.match(r.dit, x);
  assert.doesNotMatch(r.dit, /valeur-cachee|a@b\.test/);
});

const PIEGE = { dossier: "/tmp/a b/100%/$HOME \"x\"&<y>", commande: "/tmp/a b/100%/$HOME \"x\"&<y>/app/berlioz" };

test("session : l'unite systemd est acceptee, chemins difficiles compris", (t) => {
  if (spawnSync("systemd-analyze", ["--version"]).error) return t.skip("systemd absent");
  // systemd verifie que le programme existe : on le pose sous un nom aussi difficile.
  const commande = path.join(neuf(), "a b 100% $HOME \"x\"&", "berlioz");
  fs.mkdirSync(path.dirname(commande));
  fs.writeFileSync(commande, "#!/bin/sh\n", { mode: 0o755 });
  const verifier = (texte) => {
    const f = path.join(neuf(), "berlioz.service");
    fs.writeFileSync(f, texte);
    return spawnSync("systemd-analyze", ["--user", "verify", f], { encoding: "utf8" });
  };
  const r = verifier(uniteSystemd({ commande }));
  // Seules les lignes sur ce fichier comptent : les unites de la machine ont leurs propres defauts.
  assert.deepEqual([r.status, r.stderr.split("\n").filter((x) => x.includes("berlioz"))], [0, []]);
  // Le controle sait refuser.
  assert.notEqual(verifier(uniteSystemd({ commande }).replace("/bin/sh", "/absent/sh")).status, 0);
});

test("session : l'agent launchd se relit tel quel", () => {
  const lu = JSON.parse(execFileSync("python3", ["-I", "-c", "import plistlib,sys,json; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))"], { input: agentLaunchd(PIEGE), encoding: "utf8" }));
  assert.deepEqual(lu.ProgramArguments, [PIEGE.commande, "service"]);
  assert.deepEqual([lu.RunAtLoad, lu.KeepAlive], [true, { SuccessfulExit: false }]);
});

test("session : poser puis retirer ne laisse rien", () => {
  for (const systeme of ["linux", "darwin"]) {
    const personnel = neuf();
    const commande = path.join(personnel, "berlioz", "app", "berlioz");
    const lances = [];
    const g = gestesSession({ dossier: "/tmp/b", commande, systeme, personnel, lancer: (c, a) => lances.push([c, ...a].join(" ")) });
    assert.ok(g.fichier.startsWith(personnel));
    assert.equal(g.posee(), false);
    g.poser();
    assert.deepEqual([g.posee(), fs.readFileSync(g.fichier, "utf8")], [true, g.contenu]);
    g.retirer();
    g.retirer();
    assert.equal(g.posee(), false);
    assert.deepEqual(lances, systeme === "darwin" ? [] : [`systemctl --user enable ${personnel}/berlioz/berlioz.service`, "systemctl --user disable berlioz.service"]);
  }
  // systemd refuse : rien ne fait croire que c'est pose.
  const g = gestesSession({ dossier: "/tmp/b", commande: path.join(neuf(), "app", "berlioz"), systeme: "linux", lancer: () => { throw new Error("non"); } });
  assert.throws(() => g.poser(), /refused/);
  assert.equal(g.posee(), false);
  assert.throws(() => gestesSession({ dossier: "/tmp/b", commande: "/x", systeme: "win32" }), /Linux and on a Mac/);
  assert.throws(() => gestesSession({ dossier: "/tmp/b", commande: "", systeme: "linux" }), /Install Berlioz first/);
});
