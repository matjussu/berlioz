// La recette de la fenetre native, sur un ecran virtuel : rien ne s'ouvre sur le bureau. La coque lance le
// service, ouvre la page, se ferme sans rien arreter, se rouvre ; la page ne peut rien demander a la machine.
//
//   (cd coque && cargo build --release) ; pnpm build
//   RECETTE_X=<dossier> BERLIOZ_FENETRE=<dist-v2> node service/recette/fenetre.mjs
//
// RECETTE_X : la racine ou sont Xvfb, xdotool et openbox. Sans les installer : `apt-get download xvfb xdotool
// libxdo3 libxfont2 openbox libobrender32 libobt2 libimlib2t64 libid3tag0`, puis `dpkg-deb -x` de chacun.
// RECETTE_COQUE_TEMOIN : la meme coque construite avec des droits, pour montrer que l'essai sait reussir :
//   TAURI_CONFIG='{"app":{"security":{"capabilities":[{"identifier":"temoin","windows":["*"],"remote":{"urls":
//   ["http://127.0.0.1:*"]},"permissions":["core:default"]}]}}}' cargo build --release --target-dir <ailleurs>
// Les captures vont dans <RECETTE_DOSSIER>/recette-fenetre/captures : elles se regardent.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-fenetre");
const DOSSIER = path.join(RACINE, "berlioz");
const CAPTURES = path.join(RACINE, "captures");
const X = process.env.RECETTE_X || "/";
const COQUE = fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
const GESTE = fileURLToPath(new URL("../bin/berlioz-service.mjs", import.meta.url));
const PYTHON = process.env.RECETTE_PYTHON || "python3"; // avec Pillow, pour les captures
const FENETRE = process.env.BERLIOZ_FENETRE || fileURLToPath(new URL("../../dist-v2", import.meta.url));
const ECRAN = ":97";

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const lances = [];

const envX = { ...process.env, DISPLAY: ECRAN, GDK_BACKEND: "x11", LIBGL_ALWAYS_SOFTWARE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1" };
for (const n of ["WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete envX[n];
const outil = (nom) => path.join(X, "usr", "bin", nom);
const envOutils = { ...envX, LD_LIBRARY_PATH: path.join(X, "usr", "lib", "x86_64-linux-gnu"), XDG_DATA_DIRS: `${path.join(X, "usr", "share")}:/usr/share` };
const xdo = (...a) => spawnSync(outil("xdotool"), a, { env: envOutils, encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean);
const vues = (titre) => xdo("search", "--onlyvisible", "--name", `^${titre}$`);

function lancer(programme, args, env, marque) {
  const p = spawn(programme, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  p.dit = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { p.dit += d; });
  p.marque = marque;
  p.sorti = new Promise((ok) => p.on("exit", ok));
  lances.push(p);
  return p;
}

// Ses propres reglages et caches : rien de la recette ne va dans le dossier personnel.
const envCoque = (plus = {}) => ({
  ...envX, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: String(PORT), BERLIOZ_FENETRE: FENETRE,
  BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]),
  PATH: `${path.join(RACINE, "bin")}:${process.env.PATH}`,
  XDG_DATA_HOME: path.join(RACINE, "xdg", "data"), XDG_CACHE_HOME: path.join(RACINE, "xdg", "cache"), ...plus,
});
// `dbus-run-session` : la coque ne parle pas au bureau de l'utilisateur.
const ouvrirCoque = (plus, programme = COQUE) => lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", programme], envCoque(plus), "coque");
const geste = (...a) => { const r = spawnSync(process.execPath, [GESTE, ...a], { env: envCoque(), encoding: "utf8" }); return (r.stdout + r.stderr).trim(); };
const service = () => { try { return JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")); } catch { return null; } };
const pidAgent = (nom) => JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", nom, "programme.json"), "utf8")).pid;
// Les liaisons ouvertes entre une page et le service, vues par le systeme et non par la page.
const branchees = () => execFileSync("ss", ["-Htnp", "state", "established", `dport = :${PORT}`], { encoding: "utf8" }).split("\n").filter((l) => l.includes("WebKitNetwork")).length;

function capturer(nom) {
  const f = path.join(CAPTURES, `${nom}.png`);
  execFileSync(PYTHON, ["-c", "import sys; from PIL import ImageGrab; ImageGrab.grab(xdisplay=sys.argv[1]).save(sys.argv[2])", ECRAN, f]);
  return f;
}
const cliquer = (id, x, y) => xdo("mousemove", "--window", id, String(x), String(y), "click", "1");
// Par le gestionnaire de fenetres, comme l'utilisateur : toutes les fenetres Berlioz, une par une.
async function fermer() {
  for (const id of vues("Berlioz")) {
    xdo("windowactivate", "--sync", id);
    xdo("key", "alt+F4");
    await attendre(() => !vues("Berlioz").includes(id), 5000);
  }
  return attendre(() => lances.every((p) => p.marque !== "coque" || p.exitCode !== null), 8000);
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [CAPTURES, DOSSIER, path.join(RACINE, "bin"), path.join(RACINE, "sonde")]) fs.mkdirSync(d, { recursive: true });
  preparerDossier(path.join(RACINE, "projets", nommer("fenetre")));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  // Le navigateur de l'utilisateur : un faux, qui note l'adresse.
  const dehors = path.join(RACINE, "dehors.txt");
  fs.writeFileSync(path.join(RACINE, "bin", "xdg-open"), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${dehors}'\n`, { mode: 0o755 });

  console.log("\n1. L'écran virtuel voit une fenêtre témoin, et son absence");
  lancer(outil("Xvfb"), [ECRAN, "-screen", "0", "1400x900x24", "-nolisten", "tcp"], envOutils, "Xvfb");
  await dors(1000);
  lancer(outil("openbox"), ["--config-file", path.join(X, "etc", "xdg", "openbox", "rc.xml")], envOutils, "openbox");
  await dors(1000);
  verifier(!vues("temoin").length, "aucun témoin au départ");
  const temoin = lancer("zenity", ["--info", "--title", "temoin", "--text", "x"], envX, "temoin");
  verifier(await attendre(() => vues("temoin").length, 8000), "témoin ouvert : vu");
  temoin.kill();
  verifier(await attendre(() => !vues("temoin").length, 5000), "témoin fermé : plus vu");
  verifier(!vues("Berlioz").length, "pas encore de fenêtre Berlioz");

  console.log("\n2. Service absent : la coque le lance");
  verifier(!service(), "aucun service");
  let c = ouvrirCoque();
  verifier(await attendre(() => vues("Berlioz").length === 1, 10_000), "fenêtre ouverte");
  verifier(await attendre(() => branchees() >= 1, 25_000), "page branchée au service", `${branchees()} liaison(s) de WebKit`);
  const { pid, jeton } = service();
  const f = await b.ouvrirFenetre();
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("fenetre") });
  await f.attacher(nom);
  verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
  const mot = await b.dire(f, nom, "Réponds seulement : bonjour depuis la fenêtre native.");
  verifier(mot, "il a répondu", mot);
  await dors(1500);
  capturer("1-accueil");
  // La carte de l'agent, dans la colonne de gauche.
  let [id] = vues("Berlioz");
  cliquer(id, 120, Number(process.env.RECETTE_Y_AGENT || 545));
  await dors(2500);
  capturer("2-agent-et-terminal");

  console.log("\n3. Un lien s'ouvre dans le navigateur, pas dans la fenêtre");
  cliquer(id, 60, Number(process.env.RECETTE_Y_LIEN || 391));
  await attendre(() => fs.existsSync(dehors), 5000);
  verifier(fs.existsSync(dehors) && fs.readFileSync(dehors, "utf8") === "https://github.com/\n", "GitHub confié au navigateur", fs.existsSync(dehors) ? fs.readFileSync(dehors, "utf8").trim() : "rien");
  verifier(vues("Berlioz").length === 1 && branchees() >= 1, "la fenêtre est restée sur Berlioz");

  console.log("\n4. Fermer n'arrête que la fenêtre");
  const programme = pidAgent(nom);
  verifier(await fermer(), "fenêtre fermée, coque sortie", `code ${c.exitCode}`);
  verifier(!vues("Berlioz").length && branchees() === 0, "plus de fenêtre, plus de liaison");
  await dors(2000);
  verifier(vit(pid) && vit(programme) && pidAgent(nom) === programme, "service et agent toujours là, mêmes programmes", `${pid} et ${programme}`);

  console.log("\n5. Rouvrir, puis deux fenêtres à la fois");
  const t = Date.now();
  c = ouvrirCoque();
  verifier(await attendre(() => branchees() >= 1, 15_000), "rouverte et branchée", `${Date.now() - t} ms`);
  verifier(service().pid === pid, "même service, aucun autre lancé");
  await dors(1500);
  [id] = vues("Berlioz");
  cliquer(id, 120, Number(process.env.RECETTE_Y_AGENT || 545));
  await dors(2500);
  capturer("3-rouverte");
  ouvrirCoque();
  verifier(await attendre(() => vues("Berlioz").length === 2 && branchees() >= 2, 15_000), "deux fenêtres, deux liaisons", String(branchees()));
  verifier(await fermer(), "les deux se ferment");

  console.log("\n6. La page ne peut rien demander à la machine");
  const sonde = path.join(RACINE, "sonde");
  fs.writeFileSync(path.join(sonde, "v2.html"), '<!doctype html><title>x</title><script src="/sonde.js"></script>');
  fs.writeFileSync(path.join(sonde, "sonde.js"), SONDE);
  const essayer = async (coque) => {
    for (const n of await f2.demander("notes.lister")) await f2.demander("notes.retirer", { id: n.id });
    ouvrirCoque({ BERLIOZ_FENETRE: sonde }, coque);
    let lu = null;
    for (const limite = Date.now() + 20_000; !lu && Date.now() < limite; await dors(300)) lu = (await f2.demander("notes.lister")).find((n) => n.texte.startsWith("sonde "));
    await fermer();
    return lu ? JSON.parse(lu.texte.slice(6)) : null;
  };
  f.ws.close();
  geste("arreter");
  // Le service sert alors la sonde a la place de la fenetre.
  spawnSync(process.execPath, [GESTE, "demarrer"], { env: envCoque({ BERLIOZ_FENETRE: sonde }) });
  const f2 = await b.ouvrirFenetre();
  const lus = await essayer(COQUE);
  verifier(lus?.interne && lus.essais.length >= 8 && lus.essais.every((e) => !e.reussi), "toute commande est refusée", JSON.stringify(lus));
  if (process.env.RECETTE_COQUE_TEMOIN) {
    const avec = await essayer(process.env.RECETTE_COQUE_TEMOIN);
    verifier(avec?.essais.some((e) => e.reussi), "témoin : avec des droits, le même essai réussit", JSON.stringify(avec?.essais.filter((e) => e.reussi).map((e) => e.commande)));
  } else console.log("     (pas de coque témoin : RECETTE_COQUE_TEMOIN)");
  f2.ws.close();
  geste("arreter");

  console.log("\n7. Ce qui manque est dit");
  for (const [cas, plus] of [
    ["service-introuvable", { BERLIOZ_SERVICE: "/absent/berlioz-service.mjs" }],
    ["node-introuvable", { PATH: path.join(RACINE, "bin") }],
    ["claude-introuvable", { BERLIOZ_CLAUDE: "/usr/bin/false" }],
    ["fenetre-pas-construite", { BERLIOZ_FENETRE: path.join(RACINE, "plus-tard") }],
  ]) {
    ouvrirCoque(plus);
    await attendre(() => vues("Berlioz").length === 1, 10_000);
    await dors(cas === "fenetre-pas-construite" ? 6000 : 3500);
    capturer(`panne-${cas}`);
    verifier(vues("Berlioz").length === 1 && branchees() === 0, cas, "à regarder dans la capture");
    if (cas !== "fenetre-pas-construite") verifier(!vit(service()?.pid), "aucun service lancé");
    else {
      fs.symlinkSync(path.resolve(FENETRE), path.join(RACINE, "plus-tard"));
      xdo("windowactivate", "--sync", vues("Berlioz")[0]);
      xdo("key", "Tab", "Return");
      verifier(await attendre(() => branchees() >= 1, 10_000), "construite entre-temps, « Réessayer » ouvre la page");
    }
    await fermer();
  }
  geste("arreter");
  const traces = [b.sortie, ...lances.map((p) => p.dit), fs.readFileSync(path.join(DOSSIER, "service.log"), "utf8")].join("\n");
  verifier(jeton.length >= 32 && !traces.includes(jeton), "le jeton n'est dans aucune sortie ni dans le journal du service");
}

// Appelle les commandes de Tauri depuis la page, puis depose le resultat dans les notes par le service.
const SONDE = `
const q = new URLSearchParams(location.search);
const t = window.__TAURI_INTERNALS__;
const COMMANDES = [["plugin:app|version"], ["plugin:path|resolve_directory", { directory: 21 }], ["plugin:window|set_title", { value: "prise" }], ["plugin:window|get_all_windows"],
  ["plugin:event|emit", { event: "x" }], ["plugin:webview|create_webview_window", { options: { label: "y", url: "https://exemple.org" } }], ["plugin:shell|execute", { program: "id", args: [] }],
  ["plugin:opener|open_url", { url: "https://exemple.org" }], ["plugin:dialog|open", { options: {} }], ["greet", { name: "x" }]];
const borne = (p) => Promise.race([p, new Promise((_, non) => setTimeout(() => non("sans reponse"), 3000))]);
(async () => {
  const essais = await Promise.all(COMMANDES.map(([commande, args]) => borne(t.invoke(commande, args))
    .then(() => ({ commande, reussi: true }), (e) => ({ commande, reussi: false, dit: String(e).slice(0, 60) }))));
  const ws = new WebSocket("ws://127.0.0.1:" + q.get("port") + "/?jeton=" + q.get("jeton"));
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "notes.ajouter", params: { texte: "sonde " + JSON.stringify({ interne: !!t, essais }) } }));
})();
`;

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    console.log(geste("arreter"));
    for (const p of lances.reverse()) if (p.exitCode === null) { p.kill(); await Promise.race([p.sorti, dors(3000)]); }
  }
});
