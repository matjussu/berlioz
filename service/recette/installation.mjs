// La recette de l'installation, dans un dossier personnel d'essai : de l'archive au retrait, en passant par
// l'entree de bureau, un vrai agent, une mise a jour pendant qu'il est allume et une mise a jour ratee.
//
//   node paquet/construire.mjs ; node paquet/construire.mjs --avec-node
//   RECETTE_X=<dossier> node service/recette/installation.mjs       (RECETTE_X : voir ecran.mjs)
// Falsification, la recette doit echouer : BERLIOZ_SABOTAGE=sans-rechargement (la page ouverte ne prend plus la nouvelle version).
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";
import { ouvrirAgent, poserReperes, repere, toucher } from "./reperes.mjs";
import { AFFICHAGE, branchees, capturer, fermer, lancer, ouvrirEcran, toutArreter, vues } from "./ecran.mjs";

const RACINE = lieu("recette-installation");
const MAISON = path.join(RACINE, "ma maison");   // ou Berlioz s'installe
const BUREAU = path.join(RACINE, "bureau");      // le HOME du bureau, different de celui du terminal : le cas existe
const DOSSIER = path.join(MAISON, "Berlioz");
const BASE = path.join(MAISON, ".local", "share", "berlioz");
const CONF = path.join(BASE, "lanceur.conf");
const COMMANDE = path.join(MAISON, ".local", "bin", "berlioz");
const ENTREE = path.join(MAISON, ".local", "share", "applications", "eu.berlioz.fenetre.desktop");
const PAQUETS = process.env.RECETTE_PAQUETS || fileURLToPath(new URL("../../paquet/sortie", import.meta.url));
const archive = (suite = "") => path.join(PAQUETS, `berlioz-${process.platform}-${process.arch}${suite}.tar.xz`);
const MOT = `figue-${process.pid % 1000}`;
const VRAI_HOME = process.env.HOME;

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const lire = (f) => fs.readFileSync(f, "utf8");
const service = () => JSON.parse(lire(path.join(DOSSIER, "service.json")));
const programme = (nom) => JSON.parse(lire(path.join(DOSSIER, "agents", nom, "programme.json"))).pid;
const conf = (nom) => new RegExp(`^${nom}=(.*)$`, "m").exec(lire(CONF))?.[1];
const environ = (pid, nom) => lire(`/proc/${pid}/environ`).split("\0").find((x) => x.startsWith(`${nom}=`))?.slice(nom.length + 1);
// Chaque fichier du dossier personnel d'essai, avec de quoi voir qu'il a change ; l'interieur d'`app` compte pour un.
function etatDuDisque(racine = MAISON) {
  const vu = new Map();
  for (const f of fs.readdirSync(racine, { recursive: true }).sort()) {
    const c = path.join(racine, f);
    if (c.startsWith(path.join(BASE, "app") + path.sep)) continue;
    const st = fs.lstatSync(c);
    vu.set(f, st.isDirectory() ? "dossier" : st.isSymbolicLink() ? `lien vers ${fs.readlinkSync(c)}` : `${st.size} octets, ${st.mtimeMs}`);
  }
  return vu;
}
const nouveaux = (avant, apres) => [...apres].filter(([f, x]) => avant.get(f) !== x).map(([f]) => f);

// Le terminal de l'utilisateur, avec un autre HOME. Les trois valeurs qui decident du compte des agents.
const envInstall = (plus = {}) => {
  const env = { ...process.env, HOME: MAISON, BERLIOZ_PORT: String(PORT), ...plus };
  for (const n of ["XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "CLAUDE_CONFIG_DIR", "BERLIOZ_DOSSIER"]) if (!(n in plus)) delete env[n];
  if (!env.HOME.startsWith(`${RACINE}/`)) throw new Error(`HOME n'est pas un dossier d'essai : ${env.HOME}`);
  return env;
};
const installer = (a, plus, ...options) => { const r = spawnSync("sh", [path.join(PAQUETS, "installer.sh"), a, ...options], { env: envInstall(plus), encoding: "utf8", timeout: 120_000 }); return { code: r.status, dit: (r.stdout + r.stderr).trim() }; };
const berlioz = (...a) => { const r = spawnSync(COMMANDE, a, { env: { HOME: BUREAU, PATH: "/usr/bin:/bin", XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR }, encoding: "utf8", timeout: 60_000 }); return { code: r.status, dit: (r.stdout + r.stderr).trim() }; };
const indenter = (t) => console.log(t.split("\n").map((l) => `     | ${l}`).join("\n"));
const faux = (nom, script) => { const d = path.join(RACINE, "faux", nom); fs.mkdirSync(d, { recursive: true }); for (const [f, t] of Object.entries(script)) fs.writeFileSync(path.join(d, f), `#!/bin/sh\n${t}\n`, { mode: 0o755 }); return d; };
// L'archive sans Node, changee : `changer` recoit son dossier `app`.
function refaire(nom, changer) {
  const d = path.join(RACINE, nom);
  fs.mkdirSync(d);
  execFileSync("tar", ["-xf", archive(), "-C", d]);
  changer(path.join(d, "app"));
  execFileSync("tar", ["-cJf", `${d}.tar.xz`, "-C", d, "app"]);
  return `${d}.tar.xz`;
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [DOSSIER, BUREAU, path.join(MAISON, ".claude"), path.join(MAISON, ".local", "bin"), path.join(RACINE, "captures"), path.join(RACINE, "projets")]) fs.mkdirSync(d, { recursive: true });
  // Deja la avant Berlioz, et a l'utilisateur : rien de tout cela ne doit bouger.
  fs.writeFileSync(path.join(MAISON, ".claude", "settings.json"), "{}");
  fs.writeFileSync(path.join(MAISON, ".local", "bin", "autre"), "x");
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  preparerDossier(path.join(RACINE, "projets", nommer("pose")));
  const avant = etatDuDisque();
  const e = envInstall();
  console.log(`     installation : HOME=${e.HOME}\n                    CLAUDE_CONFIG_DIR=${e.CLAUDE_CONFIG_DIR ?? "(absent)"}\n                    PATH=${e.PATH}`);

  console.log("\n1. Ce qui manque est dit, et rien n'est posé");
  const sansNode = archive(), avecNode = archive("-avec-node");
  const systeme = "/usr/bin:/bin";
  const bonClaude = faux("claude-bon", { claude: "echo 2.1.400" });
  const dit = (r, ...motifs) => r.code === 1 && motifs.every((m) => m.test(r.dit)) && !nouveaux(avant, etatDuDisque()).length;
  for (const [cas, a, plus, ...motifs] of [
    ["Claude Code absent", avecNode, { PATH: systeme }, /Claude Code is missing\. Berlioz needs 2\.1\.\d+ or later/],
    ["Claude Code trop ancien", avecNode, { PATH: `${faux("claude-vieux", { claude: "echo 2.1.99" })}:${systeme}` }, /2\.1\.99 is too old.*claude update/],
    ["Node trop ancien, archive sans Node", sansNode, { PATH: `${bonClaude}:${faux("node-vieux", { node: "echo 20.1.0" })}:${systeme}` }, /Node 20\.1\.0 is too old.*avec-node/],
    ["bibliothèque de la fenêtre absente", avecNode, { PATH: `${bonClaude}:${faux("ldd", { ldd: "echo '	libwebkit2gtk-4.1.so.0 => not found'" })}:${systeme}` }, /libwebkit2gtk-4\.1\.so\.0/, /sudo apt install libwebkit2gtk-4\.1-0/],
    ["système trop ancien", avecNode, { PATH: `${bonClaude}:${faux("glibc", { ldd: "echo \"x: version 'GLIBC_2.39' not found (required by x)\"" })}:${systeme}` }, /too old for this archive, which needs GLIBC_2\.39/],
    ["archive d'un autre système", avecNode, { PATH: `${bonClaude}:${faux("uname", { uname: "[ \"$1\" = -s ] && echo Darwin || echo arm64" })}:${systeme}` }, /made for linux-x64, and this computer is darwin-arm64/],
    ["tout à la fois", sansNode, { PATH: `${faux("rien", { ldd: "echo '	libsoup-3.0.so.0 => not found'", node: "echo 18.0.0" })}:${systeme}` }, /Claude Code/, /Node 18/, /libsoup/],
  ]) {
    const r = installer(a, plus);
    verifier(dit(r, ...motifs), cas, r.dit.split("\n").filter((l) => /^ +-|Berlioz:/.test(l)).join(" ; ").slice(0, 230));
  }
  // Une version publiee, imitee sur cette machine : la bonne archive y est prise, et une archive abimee refusee.
  const publiee = path.join(RACINE, "publiee");
  fs.mkdirSync(publiee);
  const adresse = `http://127.0.0.1:${PORT + 1000}`;
  const serveur = lancer("python3", ["-I", "-m", "http.server", String(PORT + 1000), "--bind", "127.0.0.1", "--directory", publiee], process.env, "serveur");
  const copier = () => { for (const f of [avecNode, `${avecNode}.sha256`]) fs.copyFileSync(f, path.join(publiee, path.basename(f))); };
  copier();
  await dors(800);
  fs.appendFileSync(path.join(publiee, path.basename(avecNode)), "x");
  verifier(dit(installer(adresse), /download is damaged/), "archive téléchargée abîmée");
  verifier(dit(installer(`${adresse}/autre.tar.xz`), /Can't download .*autre\.tar\.xz/), "adresse sans archive");
  copier();
  fs.writeFileSync(COMMANDE, "la mienne");
  const r0 = installer(avecNode);
  verifier(r0.code === 1 && /already exists/.test(r0.dit) && lire(COMMANDE) === "la mienne", "une commande « berlioz » étrangère n'est pas écrasée");
  fs.rmSync(COMMANDE);

  console.log("\n2. Installer depuis une adresse de version, avec Node dans l'archive");
  const r1 = installer(adresse);
  serveur.kill();
  indenter(r1.dit);
  const poses = nouveaux(avant, etatDuDisque());
  verifier(r1.code === 0, "installé");
  console.log(`     posé : ${poses.join(" ; ")}`);
  const attendus = [".local/share", ".local/share/applications", ".local/share/applications/eu.berlioz.fenetre.desktop", ".local/share/berlioz", ".local/share/berlioz/app", ".local/share/berlioz/lanceur.conf", ".local/share/berlioz/pose", ".local/bin/berlioz"];
  verifier(JSON.stringify([...poses].sort()) === JSON.stringify([...attendus].sort()), "rien d'autre n'est posé, ni changé");
  indenter(lire(CONF));
  verifier(conf("HOME") === MAISON && conf("BERLIOZ_DOSSIER") === DOSSIER && conf("PATH") === e.PATH, "valeurs figées");
  verifier(spawnSync("desktop-file-validate", [ENTREE], { encoding: "utf8" }).status === 0, "entrée de bureau valide");
  verifier(berlioz("status").code === 3, "aucun service lancé d'office");

  console.log("\n3. Corriger à la main, puis ouvrir depuis le bureau");
  // Les agents d'essai ont besoin du vrai compte Claude Code : on corrige HOME, comme un utilisateur le ferait.
  const args = JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]);
  fs.writeFileSync(CONF, `${lire(CONF).replace(/^HOME=.*$/m, `HOME=${VRAI_HOME}`)}BERLIOZ_CLAUDE_ARGS=${args}\n`);
  verifier(conf("HOME") === VRAI_HOME && !conf("CLAUDE_CONFIG_DIR"), "agents : HOME, CLAUDE_CONFIG_DIR, PATH", `${conf("HOME")} ; ${conf("CLAUDE_CONFIG_DIR") ?? "(absent)"} ; ${conf("PATH")}`);
  await ouvrirEcran(verifier);
  const dehors = path.join(RACINE, "dehors.txt");
  const navigateur = faux("navigateur", { "xdg-open": `printf '%s %s\\n' "$1" "$HOME" >> '${dehors}'` });
  // Rien de ce terminal : ce qu'un bureau donne a ses programmes, avec un autre HOME et un PATH sans nvm.
  const envBureau = { HOME: BUREAU, PATH: `${navigateur}:/usr/local/bin:/usr/bin:/bin`, LANG: "C.UTF-8", XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, ...AFFICHAGE };
  const ouvrir = () => lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", "sh", "-c", 'gio launch "$1"; exec sleep 600', "sh", ENTREE], envBureau, "bureau");
  poserReperes(path.join(BASE, "app", "fenetre")); // la mise a jour, plus bas, remet la page de l'archive
  if (process.env.BERLIOZ_SABOTAGE === "sans-rechargement") {
    const scripts = path.join(BASE, "app", "fenetre", "assets");
    const touches = fs.readdirSync(scripts).filter((x) => x.endsWith(".js")).map((x) => path.join(scripts, x)).filter((x) => lire(x).includes("window.location.reload()"));
    if (!touches.length) throw new Error("sabotage : aucun rechargement dans la page");
    for (const x of touches) fs.writeFileSync(x, lire(x).replaceAll("window.location.reload()", "void 0"));
  }
  const ouverte = Date.now();
  const bureau = ouvrir();
  verifier(await attendre(() => vues("Berlioz").length === 1, 10_000), "la fenêtre s'ouvre par son entrée", bureau.dit.trim().slice(0, 200));
  verifier(await attendre(() => branchees() >= 1, 25_000), "page branchée au service");
  const un = service();
  verifier(fs.readlinkSync(`/proc/${un.pid}/exe`) === path.join(BASE, "app", "node", "bin", "node"), "le service tourne sur le Node de l'archive");
  verifier(environ(un.pid, "HOME") === VRAI_HOME && environ(un.pid, "PATH") === conf("PATH"), "avec les valeurs figées, pas celles du bureau");
  const classe = execFileSync("xprop", ["-id", vues("Berlioz")[0], "WM_CLASS"], { env: { ...process.env, ...AFFICHAGE }, encoding: "utf8" }).trim();
  verifier(classe.includes(`"${/^StartupWMClass=(.*)$/m.exec(lire(ENTREE))[1]}"`), "la fenêtre porte le nom que son entrée annonce", classe);
  let f = await b.ouvrirFenetre();
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("pose") });
  await f.attacher(nom);
  verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
  const rep = await b.dire(f, nom, `Retiens ce mot : ${MOT}. Réponds seulement « noté ».`);
  verifier(rep, "il répond", rep);
  const fiche = await ouvrirAgent(f, ouverte);
  verifier(fiche, "un clic sur la ligne de l'agent ouvre sa fiche", String(fiche));
  await dors(2500);
  capturer(path.join(RACINE, "captures"), "1-installe");
  const lien = await toucher(f, "lien", ouverte);
  verifier(lien, "le clic est tombé sur le lien GitHub", String(lien));
  await attendre(() => fs.existsSync(dehors), 5000);
  verifier(fs.existsSync(dehors) && lire(dehors).trim().endsWith(` ${BUREAU}`), "un lien part au navigateur, avec le HOME du bureau", fs.existsSync(dehors) ? lire(dehors).trim() : "rien");
  const diag = berlioz("diagnostic");
  indenter(diag.dit);
  verifier(diag.code === 0 && !diag.dit.includes(un.jeton), "diagnostic : rien à corriger, aucun jeton");

  console.log("\n4. Mettre à jour pendant qu'il est allumé, vers l'archive sans Node");
  const reglages = lire(path.join(DOSSIER, "berlioz.json"));
  const ancien = programme(nom);
  f.ws.close();
  // Un autre commit, et des reperes : eux seuls disent quelle page la fenetre montre.
  const neuve = refaire("neuve", (app) => {
    fs.writeFileSync(path.join(app, "version"), lire(path.join(app, "version")).replace(/^commit=.*$/m, "commit=essai"));
    poserReperes(path.join(app, "fenetre"));
  });
  const maj = Date.now();
  const r2 = installer(neuve);
  indenter(r2.dit);
  const deux = service();
  verifier(r2.code === 0 && deux.pid !== un.pid && !vit(un.pid) && !vit(ancien) && vit(deux.pid), "service arrêté puis relancé", `${un.pid} puis ${deux.pid}`);
  verifier(!fs.existsSync(path.join(BASE, "app", "node")) && conf("BERLIOZ_NODE") === execFileSync("sh", ["-c", "command -v node"], { env: e, encoding: "utf8" }).trim(), "le Node de l'archive est parti, celui de la machine le remplace", conf("BERLIOZ_NODE"));
  verifier(conf("HOME") === VRAI_HOME && conf("BERLIOZ_CLAUDE_ARGS") === args && conf("BERLIOZ_PORT") === String(PORT), "les corrections à la main sont gardées");
  verifier(lire(path.join(DOSSIER, "berlioz.json")) === reglages, "réglages intacts");
  verifier(await attendre(() => branchees() >= 1, 15_000), "la fenêtre ouverte se rebranche seule");
  f = await b.ouvrirFenetre();
  verifier(await repere(f, "fiche", maj, 15_000), "sa page est la nouvelle, et la fiche s'y est rouverte");
  await f.attacher(nom);
  verifier(await b.attendrePret(f, nom), "l'agent est revenu");
  const mot = await b.dire(f, nom, "Quel mot devais-tu retenir ? Réponds par ce mot seul.");
  verifier(mot.includes(MOT), "avec sa mémoire", mot);

  console.log("\n5. Une mise à jour qui ne démarre pas laisse l'ancienne");
  const casse = refaire("casse", (app) => fs.writeFileSync(path.join(app, "service", "src", "service.mjs"), "throw new Error('cassé exprès');\n"));
  const confAvant = lire(CONF);
  f.ws.close();
  const r3 = installer(casse);
  indenter(r3.dit);
  verifier(r3.code === 1 && /previous one is back in place/.test(r3.dit) && vit(service().pid) && lire(CONF) === confAvant && !fs.existsSync(path.join(BASE, "depot")), "l'ancienne tourne de nouveau", `programme ${service().pid}`);

  console.log("\n6. Ce qui bouge après l'installation est dit");
  berlioz("stop");
  await fermer();
  const essaiConf = async (nomCas, de, vers, motif) => {
    fs.writeFileSync(CONF, confAvant.replace(de, vers));
    const r = berlioz("start");
    verifier(r.code === 1 && motif.test(r.dit), nomCas, r.dit.slice(0, 260));
  };
  await essaiConf("Node a bougé", /^BERLIOZ_NODE=.*$/m, "BERLIOZ_NODE=/absent/v22/bin/node", /Node is no longer.*\/absent\/v22\/bin\/node.*Run the Berlioz installer again/);
  bureau.kill();
  ouvrir();
  await attendre(() => vues("Berlioz").length === 1, 10_000);
  await dors(3000);
  capturer(path.join(RACINE, "captures"), "2-node-a-bouge");
  verifier(vues("Berlioz").length === 1 && branchees() === 0, "la fenêtre le dit aussi", "à regarder dans la capture");
  await fermer();
  // Reinstaller repare : le Node disparu est remplace, le reste garde.
  const r4 = installer(sansNode);
  verifier(r4.code === 0 && lire(CONF) === confAvant && berlioz("start").code === 0, "relancer l'installation répare");

  console.log("\n7. Retirer, service en marche");
  const dernier = service().pid;
  const r5 = berlioz("uninstall");
  indenter(r5.dit);
  await dors(500);
  const apres = etatDuDisque();
  verifier(r5.code === 0 && !vit(dernier), "retiré, service arrêté");
  const reste = nouveaux(avant, apres);
  const horsBerlioz = reste.filter((x) => !x.startsWith("Berlioz"));
  console.log(`     de plus qu'avant l'installation, hors du dossier de Berlioz : ${horsBerlioz.join(" ; ") || "rien"}`);
  console.log(`     dans le dossier de Berlioz : ${fs.readdirSync(DOSSIER).join(" ; ")}`);
  console.log(`     dans le dossier du bureau : ${fs.readdirSync(BUREAU, { recursive: true }).filter((x) => x.split("/").length < 4).join(" ; ") || "rien"}`);
  verifier(horsBerlioz.every((x) => [".local/share", ".local/share/applications"].includes(x)) && ![...avant.keys()].some((x) => !apres.has(x)), "il ne reste rien de l'installation, rien d'autre n'a disparu");
  verifier(fs.existsSync(path.join(DOSSIER, "agents", nom, "agent.json")) && lire(path.join(DOSSIER, "berlioz.json")) === reglages, "agents et réglages toujours là");
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    if (fs.existsSync(COMMANDE)) console.log(berlioz("stop").dit);
    await toutArreter(b.verifier);
  }
}, 420_000);
