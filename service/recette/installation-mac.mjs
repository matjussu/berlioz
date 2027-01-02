// La recette du Mac : installer, demarrer avec la session, mettre a jour, ouvrir l'application, retirer. Tout
// se pose dans un dossier personnel d'essai ; rien ne va dans ~/Library ni dans les Applications du compte.
// La fenetre s'ouvre pour de vrai a l'ecran, quelques secondes.
//
//   sh service/recette/mac.sh node packaging/build.mjs       puis avec --with-node, par un Node de nodejs.org
//   sh service/recette/mac.sh node service/recette/installation-mac.mjs
//
// Aucune capture ni clic : macOS les soumet a une autorisation. La page est la vraie, plus un script qui agit et
// rapporte par les notes du service (RECETTE_SABOTAGE=meme-jeton : le service revient avec l'ancien) ; la fenetre elle-meme se constate par le systeme (fenetres.swift).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PORT, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-installation-mac");
const DOSSIER = path.join(RACINE, "berlioz");
const ESSAI = path.join(os.homedir(), "berlioz-essai", "installe");
const MAISON = path.join(ESSAI, "ma maison");
const BASE = path.join(MAISON, ".local", "share", "berlioz");
const CONF = path.join(BASE, "launcher.conf");
const COMMANDE = path.join(MAISON, ".local", "bin", "berlioz");
const APPLICATION = path.join(MAISON, "Applications", "Berlioz.app");
const PLIST = path.join(MAISON, "Library", "LaunchAgents", "eu.berlioz.service.plist");
const TACHE = "eu.berlioz.essai.installe";
const PAQUETS = fileURLToPath(new URL("../../packaging/out", import.meta.url));
const archive = (suite = "") => path.join(PAQUETS, `berlioz-darwin-${process.arch}${suite}.tar.xz`);
const OUTIL = path.join(RACINE, "fenetres");
const domaine = `gui/${process.getuid()}`;

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const lire = (f) => fs.readFileSync(f, "utf8");
const service = () => { try { return JSON.parse(lire(path.join(DOSSIER, "service.json"))); } catch { return null; } };
const programme = (nom) => JSON.parse(lire(path.join(DOSSIER, "agents", nom, "process.json"))).pid;
const lancer = (c, a, env) => { const r = spawnSync(c, a, { env, encoding: "utf8", timeout: 120_000 }); return { code: r.status, dit: ((r.stdout ?? "") + (r.stderr ?? "")).trim() }; };
const indenter = (t) => console.log(t.split("\n").map((l) => `     | ${l}`).join("\n"));
const attendre = async (f, ms = 15_000) => { for (const t = Date.now(); Date.now() - t < ms; await dors(200)) { const v = f(); if (v) return v; } return null; };

const contenu = (racine) => (fs.existsSync(racine) ? fs.readdirSync(racine, { recursive: true }).sort() : []);
// L'interieur de l'application et d'`app` compte pour un.
const poses = () => contenu(MAISON).filter((f) => !/(share\/berlioz\/app|Berlioz\.app)\//.test(f));
// Ce que Berlioz laisserait dans le vrai dossier Library : rien ne doit y paraitre.
const vraieLibrary = () => ["LaunchAgents", "WebKit", "Caches", "HTTPStorages", "Preferences", "Application Support", "Saved Application State", "Logs"]
  .flatMap((d) => { try { return fs.readdirSync(path.join(os.homedir(), "Library", d)).filter((f) => /berlioz/i.test(f)).map((f) => `${d}/${f}`); } catch { return []; } });

const fenetres = (pid) => execFileSync(OUTIL, ["liste"], { encoding: "utf8" }).split("\n").filter((l) => l.startsWith(`${pid} `));
const coques = () => execFileSync("ps", ["-Axo", "pid=,comm="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(ESSAI) && l.endsWith("/berlioz-window")).map((l) => Number(l.trim().split(" ")[0]));
const branchees = () => (spawnSync("lsof", ["+c", "0", "-nP", `-iTCP:${PORT}`, "-sTCP:ESTABLISHED"], { encoding: "utf8" }).stdout ?? "").split("\n").filter((l) => /WebKit/.test(l)).length;
const etatTache = () => /^\tstate = (.*)$/m.exec(spawnSync("launchctl", ["print", `${domaine}/${TACHE}`], { encoding: "utf8" }).stdout ?? "")?.[1] ?? "absente";

// USER : Claude Code cherche son compte au trousseau sous ce nom, et launchd le donne a tout programme.
const USER = os.userInfo().username;
const envInstall = { HOME: MAISON, USER, PATH: process.env.PATH, BERLIOZ_PORT: String(PORT), BERLIOZ_HOME: DOSSIER, LANG: "fr_FR.UTF-8", TMPDIR: process.env.TMPDIR ?? "/tmp" };
const installer = (a) => lancer("sh", [path.join(PAQUETS, "install.sh"), a], envInstall);
const berlioz = (...a) => lancer(COMMANDE, a, { HOME: MAISON, USER, PATH: "/usr/bin:/bin" });
const conf = (nom) => new RegExp(`^${nom}=(.*)$`, "m").exec(lire(CONF))?.[1];

// Ce que le Finder donne a une application, plus deux detours : un faux `open`, et la bibliotheque de la
// fenetre dans le dossier d'essai.
const FAUX = path.join(RACINE, "faux");
const DEHORS = path.join(RACINE, "dehors.txt");
const envFinder = { HOME: os.homedir(), USER, PATH: `${FAUX}:/usr/bin:/bin:/usr/sbin:/sbin`, CFFIXED_USER_HOME: MAISON };
const ouvrir = () => { const p = spawn(path.join(APPLICATION, "Contents", "MacOS", "berlioz-window"), [], { env: envFinder, stdio: "ignore" }); p.on("exit", (c, s) => { p.fin = c ?? s; }); return p; };
const quitter = async (pid) => { execFileSync(OUTIL, ["quitter", String(pid)]); return attendre(() => !vit(pid), 8000); };

const PILOTE = `
const q = new URLSearchParams(location.search);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const trouver = async (f) => { for (let i = 0; i < 60; i++) { const v = f(); if (v) return v; await dors(250); } return null; };
const noter = (o) => new Promise((ok) => {
  const ws = new WebSocket("ws://127.0.0.1:" + q.get("port") + "/?jeton=" + q.get("jeton"));
  ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: "notes.ajouter", params: { texte: "pilote " + JSON.stringify(o) } })); };
  ws.onmessage = () => { ws.close(); ok(); };
});
(async () => {
  const carte = await trouver(() => document.querySelector("button.rk-flotte-ouvrir"));
  const accueil = document.body.innerText.length;
  carte?.click();
  const lignes = await trouver(() => { const t = document.querySelector(".xterm-rows")?.textContent ?? ""; return /figue-/.test(t) && t; });
  const borne = (p) => Promise.race([p, dors(3000).then(() => { throw "sans reponse"; })]);
  const essais = await Promise.all(["plugin:app|version", "plugin:path|resolve_directory", "plugin:shell|execute", "plugin:window|get_all_windows"]
    .map((c) => borne(window.__TAURI_INTERNALS__.invoke(c, {})).then(() => "REUSSI " + c, () => null)));
  // Terminal vide : la page dessine-t-elle ? Un ecran eteint ou une fenetre couverte suspend le dessin.
  let images = 0;
  const compter = () => { images++; requestAnimationFrame(compter); };
  requestAnimationFrame(compter);
  await dors(1000);
  const dessin = { visible: document.visibilityState, images, lignes: document.querySelectorAll(".xterm-rows").length, apres: (document.querySelector(".xterm-rows")?.textContent ?? "").trim().length };
  await noter({ dessin, agent: carte?.getAttribute("aria-describedby"), accueil, police: document.fonts.check('12px "Space Mono"'), lu: /figue-41/.test(lignes ?? ""), terminal: (lignes ?? "").trim().slice(-120), essais: essais.filter(Boolean), interne: !!window.__TAURI_INTERNALS__ });
  document.querySelector('button[title^="https://github.com"]')?.click();
  await dors(1500);
  location.href = "https://exemple.invalid/navigation";
})();
`;

// Ce que la page dit du service qui s'arrete, puis revient avec un autre jeton. Elle le rapporte avec le nouveau jeton, que
// la recette pose a cote d'elle : lu comme un script, il ne depend pas de ce que la page a le droit de demander.
const COUPURE = `
const q = new URLSearchParams(location.search);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const vus = [];
  let fini = 0;
  for (let n = 0; n < 240; n++, await dors(250)) {
    const b = document.querySelector("[data-coupure]");
    const dit = b ? b.dataset.coupure + " : " + b.innerText.trim() : document.querySelector('[data-surface="accueil"]') ? "branchee" : "rien";
    if (dit !== vus.at(-1)) vus.push(dit);
    const jeton = await import("/suite.js?" + n).then((m) => m.jeton, () => null);
    if (jeton && !fini) fini = n + 40;
    if (!jeton || n < fini) continue;
    const ws = new WebSocket("ws://127.0.0.1:" + q.get("port") + "/?jeton=" + jeton);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "notes.ajouter", params: { texte: "coupure " + JSON.stringify(vus) } }));
    return;
  }
})();
`;

async function jouer() {
  for (const d of [RACINE, ESSAI]) fs.rmSync(d, { recursive: true, force: true });
  for (const d of [DOSSIER, MAISON, FAUX]) fs.mkdirSync(d, { recursive: true });
  const libraryAvant = vraieLibrary();
  console.log(`     installation : HOME=${MAISON} CLAUDE_CONFIG_DIR=(absent) PATH=${envInstall.PATH}`);

  console.log("\n1. L'instrument voit une fenêtre, et son absence");
  execFileSync("swiftc", ["-module-cache-path", path.join(RACINE, "cache-swift"), fileURLToPath(new URL("fenetres.swift", import.meta.url)), "-o", OUTIL], { stdio: "inherit" });
  const temoin = spawn(OUTIL, ["temoin"], { stdio: "ignore" });
  // Il reste trois secondes a l'ecran, mais un programme neuf met plusieurs secondes a s'ouvrir la premiere fois (02/01/2027).
  verifier(await attendre(() => fenetres(temoin.pid).length, 15_000), "témoin ouvert : vu");
  verifier(await attendre(() => !vit(temoin.pid) && !fenetres(temoin.pid).length, 6000), "témoin fermé : plus vu");

  console.log("\n2. Installer, sans Node dans l'archive");
  const r1 = installer(archive());
  indenter(r1.dit);
  verifier(r1.code === 0, "installé");
  const attendus = [".local", ".local/bin", ".local/bin/berlioz", ".local/share", ".local/share/berlioz", ".local/share/berlioz/app", ".local/share/berlioz/launcher.conf", ".local/share/berlioz/pose", "Applications", "Applications/Berlioz.app"];
  verifier(poses().join() === attendus.join(), "rien d'autre n'est posé", poses().join(" ; "));
  indenter(lire(CONF));
  verifier(berlioz("status").code === 3, "aucun service lancé d'office");
  verifier(spawnSync("plutil", ["-lint", path.join(APPLICATION, "Contents", "Info.plist")]).status === 0, "description de l'application valide");

  const plist = (cle) => spawnSync("plutil", ["-extract", cle, "raw", path.join(APPLICATION, "Contents", "Info.plist")], { encoding: "utf8" }).stdout.trim();
  verifier(plist("CFBundleIdentifier") === "eu.berlioz.window" && fs.existsSync(path.join(APPLICATION, "Contents", "MacOS", plist("CFBundleExecutable"))), "son identifiant et son programme", `${plist("CFBundleIdentifier")}, ${plist("CFBundleExecutable")}`);

  console.log("\n3. Démarrer avec la session");
  verifier(berlioz("session").dit === "Berlioz doesn't start when you log in.", "rien n'est réglé d'office");
  indenter(berlioz("session", "install").dit);
  verifier(fs.existsSync(PLIST) && spawnSync("plutil", ["-lint", PLIST]).status === 0 && lire(PLIST) === spawnSync(COMMANDE, ["session", "show"], { env: { PATH: "/usr/bin:/bin" }, encoding: "utf8" }).stdout, "posé, valide, et « voir » le montre", PLIST.slice(MAISON.length));
  // L'ouverture de la session, jouee : launchd lit ce fichier, sous une etiquette d'essai.
  fs.writeFileSync(PLIST, lire(PLIST).replace("eu.berlioz.service<", `${TACHE}<`));
  execFileSync("launchctl", ["bootstrap", domaine, PLIST]);
  verifier(await attendre(() => berlioz("status").code === 0) && etatTache() === "running", "launchd démarre Berlioz", etatTache());

  console.log("\n4. Mettre à jour pendant que la session le tient");
  const un = service().pid;
  const r2 = installer(archive());
  indenter(r2.dit.split("\n")[0]);
  verifier(r2.code === 0 && berlioz("status").code === 0 && service().pid !== un && !vit(un) && etatTache() === "running", "arrêté, remplacé, relancé par launchd", `${un} puis ${service()?.pid}`);
  const casse = path.join(RACINE, "casse");
  fs.mkdirSync(casse);
  execFileSync("tar", ["-xf", archive(), "-C", casse]);
  fs.writeFileSync(path.join(casse, "app", "service", "src", "service.mjs"), "throw new Error('cassé exprès');\n");
  execFileSync("tar", ["-cJf", path.join(RACINE, "casse.tar.xz"), "-C", casse, "app"]);
  const r3 = installer(path.join(RACINE, "casse.tar.xz"));
  indenter(r3.dit);
  verifier(r3.code === 1 && /previous one is back in place/.test(r3.dit) && await attendre(() => berlioz("status").code === 0, 40_000) && etatTache() === "running", "une version cassée est refusée, l'ancienne repart", etatTache());
  const r4 = berlioz("uninstall");
  indenter(r4.dit);
  verifier(r4.code === 0 && etatTache() === "absente" && !fs.existsSync(PLIST), "retiré : plus de tâche, plus de fichier");
  const reste = contenu(MAISON).filter((f) => !fs.statSync(path.join(MAISON, f)).isDirectory());
  verifier(!reste.length, "il ne reste aucun fichier", contenu(MAISON).join(" ; "));

  console.log("\n5. L'application, ouverte comme par le Finder, lance le service");
  // Les agents ont besoin du vrai compte Claude Code : on fixe HOME avant d'installer, l'installation le garde.
  // L'affichage aussi : si le compte a deja le sien (`tui`), Berlioz ne pose rien, et l'agent d'essai ne lit pas ce compte.
  const claudeArgs = JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]);
  fs.mkdirSync(BASE, { recursive: true });
  fs.writeFileSync(CONF, `HOME=${os.homedir()}\nBERLIOZ_CLAUDE_ARGS=${claudeArgs}\nCLAUDE_CODE_NO_FLICKER=1\n`);
  const suite = fs.existsSync(archive("-with-node")) ? "-with-node" : "";
  verifier(installer(archive(suite)).code === 0 && conf("HOME") === os.homedir() && !conf("CLAUDE_CONFIG_DIR"), "installé de nouveau ; agents : HOME, CLAUDE_CONFIG_DIR, PATH", `${conf("HOME")} ; (absent) ; ${conf("PATH")}`);
  console.log(`     Node du service : ${conf("BERLIOZ_NODE")}`);
  fs.writeFileSync(path.join(FAUX, "open"), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${DEHORS}'\n`, { mode: 0o755 });
  let t = Date.now();
  let c = ouvrir();
  verifier(await attendre(() => fenetres(c.pid).length), "une fenêtre à l'écran", `${Date.now() - t} ms, ${fenetres(c.pid).join()}`);
  verifier(await attendre(() => branchees() >= 1, 25_000), "page branchée au service", `${Date.now() - t} ms`);
  const lance = service().pid;
  verifier(await quitter(c.pid), "quittée comme par son menu", String(c.fin));
  await dors(1000);
  verifier(vit(lance) && berlioz("status").code === 0, "le service est toujours là", String(lance));
  berlioz("stop");

  console.log("\n6. Un vrai agent dans la fenêtre");
  const page = path.join(RACINE, "page");
  fs.cpSync(path.join(BASE, "app", "fenetre"), page, { recursive: true });
  fs.writeFileSync(path.join(page, "pilote.js"), PILOTE);
  const html = lire(path.join(page, "v2.html"));
  fs.writeFileSync(path.join(page, "v2.html"), html.replace("</body>", '<script src="/pilote.js"></script></body>'));
  fs.writeFileSync(CONF, lire(CONF).replace(/^BERLIOZ_WINDOW=.*$/m, `BERLIOZ_WINDOW=${page}`));
  preparerDossier(path.join(RACINE, "projets", nommer("fenetre")));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ projects_folder: path.join(RACINE, "projets") }));
  verifier(berlioz("start").code === 0, "service démarré par sa commande");
  let f = await b.ouvrirFenetre();
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("fenetre") });
  await f.attacher(nom);
  verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
  verifier(await b.dire(f, nom, "Réponds seulement ce mot : figue-41"), "il a répondu");
  const avant = programme(nom);
  c = ouvrir();
  let lu = null;
  for (const fin = Date.now() + 40_000; !lu && Date.now() < fin; await dors(400)) lu = (await f.demander("notes.lister")).find((n) => n.texte.startsWith("pilote "));
  const p = lu && JSON.parse(lu.texte.slice(7));
  console.log(`     ${JSON.stringify(p)}`);
  verifier(p?.agent === `etat-${nom}` && p.lu, "la fenêtre montre l'agent et son terminal");
  verifier(p?.interne && !p.essais.length, "la page ne peut rien demander à la machine");
  await attendre(() => fs.existsSync(DEHORS) && /navigation/.test(lire(DEHORS)), 8000);
  const parties = fs.existsSync(DEHORS) ? lire(DEHORS).trim().split("\n") : [];
  verifier(parties.includes("https://exemple.invalid/navigation"), "une adresse extérieure part vers « open », pas dans la fenêtre", parties.join(" "));
  console.log(`     le bouton GitHub, cliqué par un script : ${parties.some((x) => x.startsWith("https://github.com")) ? "parti vers « open »" : "rien (WebKit peut refuser une nouvelle fenêtre sans vrai clic)"}`);
  verifier(fenetres(c.pid).length === 1 && branchees() >= 1, "la fenêtre est restée sur Berlioz");
  verifier(await quitter(c.pid), "quittée");
  await dors(1500);
  verifier(vit(avant) && programme(nom) === avant, "l'agent continue", String(avant));

  console.log("\n6 bis. Le service s'arrête, puis revient avec un autre jeton");
  fs.writeFileSync(path.join(page, "coupure.js"), COUPURE);
  fs.writeFileSync(path.join(page, "v2.html"), html.replace("</body>", '<script src="/coupure.js"></script></body>'));
  c = ouvrir();
  verifier(await attendre(() => branchees() >= 1, 15_000), "fenêtre branchée");
  await dors(2000);
  const avantArret = lire(path.join(DOSSIER, "service.json"));
  f.ws.close();
  berlioz("stop");
  await dors(5000);
  if (process.env.RECETTE_SABOTAGE === "meme-jeton") fs.writeFileSync(path.join(DOSSIER, "service.json"), avantArret, { mode: 0o600 });
  else fs.rmSync(path.join(DOSSIER, "service.json"), { force: true });
  verifier(berlioz("start").code === 0 && service().jeton !== JSON.parse(avantArret).jeton, "service revenu, avec un autre jeton");
  fs.writeFileSync(path.join(page, "suite.js"), `export const jeton = ${JSON.stringify(service().jeton)};\n`);
  f = await b.ouvrirFenetre();
  let dit = null;
  for (const fin = Date.now() + 40_000; !dit && Date.now() < fin; await dors(400)) dit = (await f.demander("notes.lister")).find((n) => n.texte.startsWith("coupure "));
  const vus = dit ? JSON.parse(dit.texte.slice(8)) : [];
  for (const v of vus) console.log(`     | ${v}`);
  verifier(vus.includes("branchee") && vus.some((v) => v.startsWith("absent : ")), "arrêté : la fenêtre attend son retour");
  verifier(/^refuse : .*open Berlioz again/.test(vus.at(-1) ?? ""), "revenu avec un autre jeton : elle dit de rouvrir Berlioz", vus.at(-1));
  verifier(await quitter(c.pid), "quittée");
  fs.writeFileSync(path.join(page, "v2.html"), html);

  console.log("\n7. Par le système : « open », comme un double-clic");
  const o = lancer("/usr/bin/open", ["--env", `CFFIXED_USER_HOME=${MAISON}`, "--env", `PATH=${envFinder.PATH}`, APPLICATION], { HOME: os.homedir(), PATH: "/usr/bin:/bin" });
  const pid = await attendre(() => coques()[0], 10_000);
  verifier(o.code === 0 && pid && await attendre(() => fenetres(pid).length === 1), "ouverte par le système", `${o.dit} ${pid}`);
  verifier(await attendre(() => branchees() >= 1, 15_000), "branchée au service");
  if (pid) verifier(await quitter(pid), "quittée");
  const diag = berlioz("diagnostic");
  indenter(diag.dit);
  verifier(diag.code === 0, "diagnostic : rien à corriger");

  console.log("\n8. Retirer, service en marche");
  f.ws.close();
  const [dernier, agent] = [service().pid, programme(nom)];
  const r5 = berlioz("uninstall");
  indenter(r5.dit);
  await dors(500);
  verifier(r5.code === 0 && !vit(dernier) && !vit(agent), "retiré, service et agent arrêtés");
  console.log(`     reste dans le dossier personnel d'essai : ${contenu(MAISON).filter((x) => x.split("/").length < 5).join(" ; ")}`);
  verifier(!fs.existsSync(APPLICATION) && !fs.existsSync(COMMANDE) && !fs.existsSync(BASE), "plus d'application, plus de commande");
  verifier(vraieLibrary().join() === libraryAvant.join(), "rien de Berlioz dans le vrai dossier Library", vraieLibrary().join(" ; ") || "rien");
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    for (const pid of coques()) process.kill(pid, "SIGTERM");
    spawnSync("launchctl", ["bootout", `${domaine}/${TACHE}`]);
    if (fs.existsSync(COMMANDE)) console.log(berlioz("stop").dit);
  }
}, 480_000);
