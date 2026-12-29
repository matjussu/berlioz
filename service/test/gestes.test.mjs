import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PROGRAMME } from "../src/gestes.mjs";
import { agentLaunchd, gestesSession, uniteSystemd } from "../src/session.mjs";

const neuf = () => fs.mkdtempSync(path.join(os.tmpdir(), "bz-g-"));
const portLibre = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// Un faux `claude`, pour ne lancer aucun agent : les gestes n'en lisent que la version.
async function monter({ claude = true } = {}) {
  const racine = neuf();
  const bin = path.join(racine, "bin");
  fs.mkdirSync(bin);
  // Le harnais le cherche aussi a cote de Node : absent du PATH ne suffit pas, celui-ci ne repond pas.
  fs.writeFileSync(path.join(bin, "claude"), claude ? "#!/bin/sh\necho 9.9.9\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: racine, BERLIOZ_DOSSIER: path.join(racine, "berlioz"), BERLIOZ_PORT: String(await portLibre()) };
  const geste = (...a) => { const r = spawnSync(process.execPath, [PROGRAMME, ...a], { env, encoding: "utf8", timeout: 40_000 }); return { code: r.status, dit: r.stdout + r.stderr }; };
  return { racine, env, geste, service: () => JSON.parse(fs.readFileSync(path.join(env.BERLIOZ_DOSSIER, "service.json"), "utf8")) };
}

test("demarrer, etat, arreter : un seul service par dossier", async () => {
  const m = await monter();
  try {
    assert.deepEqual([m.geste("etat").code, m.geste("arreter").code], [3, 0]);
    const un = m.geste("demarrer");
    assert.match(un.dit, /est démarré/, un.dit);
    const { pid, jeton } = m.service();
    const deux = m.geste("demarrer");
    assert.deepEqual([deux.code, /tourne déjà/.test(deux.dit), m.service().pid], [0, true, pid]);
    // Meme sur un autre port, et meme au premier plan.
    const force = spawnSync(process.execPath, [PROGRAMME], { env: { ...m.env, BERLIOZ_PORT: String(await portLibre()) }, encoding: "utf8", timeout: 20_000 });
    assert.deepEqual([force.status, /tourne déjà/.test(force.stderr)], [2, true]);
    const etat = JSON.parse(m.geste("etat", "--json").dit);
    assert.deepEqual([etat.marche, etat.pid, etat.agents, etat.harnais[0].version], [true, pid, [], "9.9.9"]);
    assert.ok(!(un.dit + deux.dit + m.geste("etat").dit + fs.readFileSync(path.join(m.env.BERLIOZ_DOSSIER, "service.log"), "utf8")).includes(jeton), "jeton jamais dit");
    assert.match(m.geste("arreter").dit, /est arrêté/);
    assert.throws(() => process.kill(pid, 0));
    // service.json reste, avec un numero de programme mort ou repris : il ne trompe pas.
    fs.writeFileSync(path.join(m.env.BERLIOZ_DOSSIER, "service.json"), JSON.stringify({ ...m.service?.(), pid: process.pid }));
    assert.equal(m.geste("etat").code, 3);
    assert.match(m.geste("arreter").dit, /ne tourne pas/);
  } finally {
    m.geste("arreter");
  }
});

test("demarrer : ce qui manque est dit en une phrase", async () => {
  const sans = await monter({ claude: false });
  const refus = sans.geste("demarrer");
  sans.geste("arreter");
  assert.deepEqual([refus.code, /Claude Code est introuvable/.test(refus.dit)], [1, true]);
  const m = await monter();
  const intrus = net.createServer().listen(Number(m.env.BERLIOZ_PORT), "127.0.0.1");
  await new Promise((ok) => intrus.once("listening", ok));
  // `spawnSync` bloque ce programme, mais le port reste tenu par le systeme.
  const r = m.geste("demarrer");
  intrus.close();
  assert.deepEqual([r.code, new RegExp(`le port ${m.env.BERLIOZ_PORT} est déjà pris`).test(r.dit)], [1, true], r.dit);
});

const PIEGE = { dossier: "/tmp/a b/100%/$HOME \"x\"&<y>", port: 8791, env: { PATH: "/opt/n o/bin:/usr/bin", HOME: "/home/a b" } };

test("session : l'unite systemd est acceptee, chemins difficiles compris", (t) => {
  const f = path.join(neuf(), "berlioz.service");
  fs.writeFileSync(f, uniteSystemd(PIEGE));
  if (spawnSync("systemd-analyze", ["--version"]).error) return t.skip("systemd absent");
  const verifier = (x) => spawnSync("systemd-analyze", ["--user", "verify", x], { encoding: "utf8" });
  const r = verifier(f);
  // Seules les lignes sur ce fichier comptent : les unites de la machine ont leurs propres defauts.
  assert.deepEqual([r.status, r.stderr.split("\n").filter((x) => x.includes("berlioz"))], [0, []]);
  // Le controle sait refuser.
  const faux = path.join(neuf(), "berlioz.service");
  fs.writeFileSync(faux, uniteSystemd(PIEGE).replace(/^ExecStart=.*$/m, "ExecStart=/absent/node x"));
  assert.notEqual(verifier(faux).status, 0);
  assert.ok(uniteSystemd(PIEGE).includes('Environment="HOME=/home/a b"'));
  assert.ok(uniteSystemd(PIEGE).includes('Environment="BERLIOZ_DOSSIER=/tmp/a b/100%%/$HOME \\"x\\"&<y>"'));
});

test("session : l'agent launchd se relit tel quel", () => {
  const lu = JSON.parse(execFileSync("python3", ["-I", "-c", "import plistlib,sys,json; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))"], { input: agentLaunchd(PIEGE), encoding: "utf8" }));
  assert.deepEqual(lu.ProgramArguments, [process.execPath, PROGRAMME]);
  assert.deepEqual(lu.EnvironmentVariables, { HOME: PIEGE.env.HOME, PATH: PIEGE.env.PATH, BERLIOZ_DOSSIER: PIEGE.dossier, BERLIOZ_PORT: "8791" });
  assert.deepEqual([lu.RunAtLoad, lu.KeepAlive], [true, { SuccessfulExit: false }]);
});

test("session : poser puis retirer ne laisse rien", () => {
  for (const systeme of ["linux", "darwin"]) {
    const personnel = neuf();
    const lances = [];
    const g = gestesSession({ dossier: "/tmp/b", port: 8791, env: { PATH: "/usr/bin" }, systeme, personnel, lancer: (c, a) => lances.push([c, ...a].join(" ")) });
    assert.ok(g.fichier.startsWith(personnel));
    assert.equal(g.posee(), false);
    g.poser();
    assert.deepEqual([g.posee(), fs.readFileSync(g.fichier, "utf8")], [true, g.contenu]);
    g.retirer();
    g.retirer();
    assert.equal(g.posee(), false);
    assert.deepEqual(lances, systeme === "darwin" ? [] : ["systemctl --user daemon-reload", "systemctl --user enable berlioz.service", "systemctl --user disable berlioz.service", "systemctl --user daemon-reload"]);
  }
  assert.throws(() => gestesSession({ dossier: "/tmp/b", port: 1, systeme: "win32" }), /Linux et sur Mac/);
});
