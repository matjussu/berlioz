// Coller une image quand le bureau est sous Wayland. Weston tourne dans l'ecran virtuel : il a donc un clavier et une
// souris, et rien ne s'ouvre sur le bureau.
//
//   RECETTE_X=<dossier> RECETTE_WESTON=<dossier> node service/recette/coller-wayland.mjs
//
// RECETTE_WESTON : la racine de Weston, sans l'installer : `apt-get download weston libweston-14-0 wl-clipboard`,
// puis `dpkg-deb -x` de chacun.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SONDE, coller } from "./coller.mjs";
import { branchees, capturer, cliquer, envX, lancer, lances, ouvrirEcran, toutArreter, vues, xdo } from "./ecran.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, poserLanceur, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-wayland");
const DOSSIER = path.join(RACINE, "berlioz");
const COQUE = fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
const WESTON = process.env.RECETTE_WESTON || "/";
const BIB = path.join(WESTON, "usr", "lib", "x86_64-linux-gnu");
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const COURT = `/tmp/wl-${process.pid}`; // une prise de Wayland a un chemin court

const module = (d, n) => `${n}.so=${path.join(BIB, d, `${n}.so`)}`;
const envWeston = {
  ...envX, XDG_RUNTIME_DIR: COURT, LD_LIBRARY_PATH: `${BIB}:${path.join(BIB, "weston")}`,
  WESTON_MODULE_MAP: [module("libweston-14", "x11-backend"), module("weston", "desktop-shell"), `weston-desktop-shell=${path.join(WESTON, "usr/libexec/weston-desktop-shell")}`, `weston-keyboard=${path.join(WESTON, "usr/libexec/weston-keyboard")}`].join(";"),
};
const envWl = { ...envX, XDG_RUNTIME_DIR: COURT, WAYLAND_DISPLAY: "wl-essai", GDK_BACKEND: "wayland", XDG_DATA_HOME: path.join(RACINE, "xdg", "data"), XDG_CACHE_HOME: path.join(RACINE, "xdg", "cache"), XDG_CONFIG_HOME: path.join(RACINE, "xdg", "config") };
delete envWl.DISPLAY;

// L'outil courant des bureaux Wayland : il se rend actif un instant pour prendre le presse-papiers.
async function tenir(genre, fichier) {
  const p = lancer("/bin/sh", ["-c", 'exec "$1" --foreground --type "$2" < "$3"', "sh", path.join(WESTON, "usr", "bin", "wl-copy"), genre, fichier], envWl, "presse-papiers");
  await dors(1000);
  if (p.exitCode !== null) throw new Error(`wl-copy : ${p.dit}`);
  return p;
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  const sonde = path.join(RACINE, "sonde");
  for (const d of [sonde, DOSSIER]) fs.mkdirSync(d, { recursive: true });
  fs.mkdirSync(COURT, { mode: 0o700 });
  preparerDossier(path.join(RACINE, "projets", nommer("wayland")));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  fs.writeFileSync(path.join(sonde, "v2.html"), '<!doctype html><title>x</title><script src="/sonde.js"></script>');
  fs.writeFileSync(path.join(sonde, "sonde.js"), SONDE);

  console.log("\n1. Un bureau Wayland dans l'écran virtuel");
  await ouvrirEcran(verifier);
  lancer(path.join(WESTON, "usr", "bin", "weston"), ["--backend=x11", "--renderer=pixman", "--width=1380", "--height=860", "--socket=wl-essai", "--no-config", "--idle-time=0"], envWeston, "weston");
  verifier(await attendre(() => fs.existsSync(path.join(COURT, "wl-essai")) && xdo("search", "--onlyvisible", "--class", "[Ww]eston").length, 10_000), "Weston est là");
  const [bureau] = xdo("search", "--onlyvisible", "--class", "[Ww]eston");

  console.log("\n2. Un agent et la fenêtre");
  const commande = poserLanceur(path.join(RACINE, "pose"), {
    BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: PORT, BERLIOZ_FENETRE: sonde,
    BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]),
  });
  const geste = (nom) => spawnSync(commande, [nom], { encoding: "utf8" });
  try {
    geste("start");
    const f = await b.ouvrirFenetre();
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("wayland") });
    await f.attacher(nom);
    verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
    lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", COQUE], { ...envWl, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_COMMANDE: commande }, "coque");
    verifier(await attendre(() => branchees() >= 1, 20_000), "la page est ouverte");
    verifier(!vues("Berlioz").length, "sous Wayland : X11 ne voit pas cette fenêtre");
    const sondes = async () => (await f.demander("notes.lister")).filter((n) => n.texte.startsWith("active ")).at(-1)?.texte;
    // La place des fenetres est au hasard : on clique ici et la jusqu'a ce que la page se dise active.
    const activer = async () => {
      for (const [x, y] of [[700, 450], [300, 700], [1000, 250], [500, 300], [900, 700]]) {
        await dors(400);
        cliquer(bureau, x, y);
        await dors(700);
        if (await sondes() === "active true") return;
      }
      capturer(RACINE, "inactive");
      throw new Error("la fenêtre ne devient pas active");
    };
    await activer();
    capturer(RACINE, "wayland");

    console.log("\n3. Coller");
    await coller({ f, nom, racine: RACINE, verifier, tenir, activer, vit: () => branchees() >= 1 && lances.find((p) => p.marque === "coque").exitCode === null });
    f.ws.close();
  } finally {
    geste("stop");
  }
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    await toutArreter(verifier);
    fs.rmSync(COURT, { recursive: true, force: true });
  }
});
