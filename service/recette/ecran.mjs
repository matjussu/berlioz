// Un ecran virtuel et ce qui s'y voit : rien ne s'ouvre sur le bureau de l'utilisateur.
//
// RECETTE_X : la racine ou sont Xvfb, xdotool et openbox. Sans les installer : `apt-get download xvfb xdotool
// libxdo3 libxfont2 openbox libobrender32 libobt2 libimlib2t64 libid3tag0`, puis `dpkg-deb -x` de chacun.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PORT, attendre, dors } from "./outils.mjs";

const X = process.env.RECETTE_X || "/";
export const PYTHON = process.env.RECETTE_PYTHON || "python3"; // avec Pillow, pour les captures
// RECETTE_AFFICHEUR : un autre numero, pour que deux recettes tournent en meme temps.
const ECRAN = process.env.RECETTE_AFFICHEUR || ":97";

// Ce qu'il faut a une fenetre pour s'afficher la, et la marque de cette recette sur tout ce qui en descend.
const MARQUE = `RECETTE_ECRAN=${process.pid}`;
export const AFFICHAGE = { RECETTE_ECRAN: String(process.pid), DISPLAY: ECRAN, GDK_BACKEND: "x11", LIBGL_ALWAYS_SOFTWARE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1" };
export const envX = { ...process.env, ...AFFICHAGE };
for (const n of ["WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete envX[n];
const outil = (nom) => path.join(X, "usr", "bin", nom);
const envOutils = { ...envX, LD_LIBRARY_PATH: path.join(X, "usr", "lib", "x86_64-linux-gnu"), XDG_DATA_DIRS: `${path.join(X, "usr", "share")}:/usr/share` };

export const lances = [];
export function lancer(programme, args, env, marque) {
  const p = spawn(programme, args, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  // Tout le groupe : `dbus-run-session` tue seul laisse son bus, et tout ce que ce bus a ouvert.
  p.kill = (signal = "SIGTERM") => { try { return process.kill(-p.pid, signal); } catch { return false; } };
  p.dit = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { p.dit += d; });
  p.marque = marque;
  p.sorti = new Promise((ok) => p.on("exit", ok));
  lances.push(p);
  return p;
}

export const xdo = (...a) => spawnSync(outil("xdotool"), a, { env: envOutils, encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean);
// Les fenetres que le gestionnaire tient, et elles seules : la bulle d'aide d'un bouton survole est aussi une fenetre
// visible, au nom du programme (mesure le 02/01/2027 : vue a cote de la vraie, et la fermer prenait 15 s pour rien).
const tenues = () => (spawnSync("xprop", ["-root", "_NET_CLIENT_LIST"], { env: envX, encoding: "utf8" }).stdout.match(/0x[0-9a-f]+/g) ?? []).map((x) => String(Number(x)));
export const vues = (titre) => { const t = tenues(); return xdo("search", "--onlyvisible", "--name", `^${titre}$`).filter((id) => t.includes(id)); };
export const cliquer = (id, x, y) => xdo("mousemove", "--window", id, String(x), String(y), "click", "1");
// Les liaisons ouvertes entre une page et le service, vues par le systeme et non par la page.
export const branchees = () => execFileSync("ss", ["-Htnp", "state", "established", `dport = :${PORT}`], { encoding: "utf8" }).split("\n").filter((l) => l.includes("WebKitNetwork")).length;

export function capturer(dossier, nom) {
  const f = path.join(dossier, `${nom}.png`);
  execFileSync(PYTHON, ["-c", "import sys; from PIL import ImageGrab; ImageGrab.grab(xdisplay=sys.argv[1]).save(sys.argv[2])", ECRAN, f]);
  return f;
}

// L'ecran, et la preuve qu'on y voit une fenetre ouverte et l'absence d'une fenetre fermee.
export async function ouvrirEcran(verifier) {
  lancer(outil("Xvfb"), [ECRAN, "-screen", "0", "1400x900x24", "-nolisten", "tcp"], envOutils, "Xvfb");
  await dors(1000);
  lancer(outil("openbox"), ["--config-file", path.join(X, "etc", "xdg", "openbox", "rc.xml")], envOutils, "openbox");
  await dors(1000);
  // Sans bureau, GTK prend « hintmedium », et l'espace apres une virgule disparait presque (mesure des ecrans, 02/01/2027).
  // « slight » est ce que donne un bureau GNOME. Apres openbox : l'ecran virtuel oublie tout quand son dernier programme part.
  const lettres = (...a) => spawnSync("xprop", ["-root", ...a], { env: envX, encoding: "utf8" }).stdout;
  lettres("-f", "RESOURCE_MANAGER", "8s", "-set", "RESOURCE_MANAGER", "Xft.hinting:\t1\nXft.hintstyle:\thintslight\n");
  verifier(lettres("RESOURCE_MANAGER").includes("hintslight"), "lettres ajustées comme sur un bureau");
  verifier(!vues("temoin").length, "aucun témoin au départ");
  const temoin = lancer("zenity", ["--info", "--title", "temoin", "--text", "x"], envX, "temoin");
  verifier(await attendre(() => vues("temoin").length, 8000), "témoin ouvert : vu");
  temoin.kill();
  verifier(await attendre(() => !vues("temoin").length, 5000), "témoin fermé : plus vu");
  verifier(!vues("Berlioz").length, "pas encore de fenêtre Berlioz");
}

// Par le gestionnaire de fenetres, comme l'utilisateur : toutes les fenetres Berlioz, une par une. La touche se perd
// parfois : on la refait, trois fois au plus.
export async function fermer() {
  for (const id of vues("Berlioz")) {
    for (let n = 0; n < 3 && vues("Berlioz").includes(id); n++) {
      xdo("windowactivate", "--sync", id);
      xdo("key", "alt+F4");
      await attendre(() => !vues("Berlioz").includes(id), 5000);
    }
  }
  return !vues("Berlioz").length;
}

const marques = () => fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => { try { return fs.readFileSync(`/proc/${p}/environ`, "utf8").split("\0").includes(MARQUE); } catch { return false; } });

export async function toutArreter(verifier) {
  const avant = marques().length;
  for (const p of lances.reverse()) if (p.exitCode === null) { p.kill(); await Promise.race([p.sorti, dors(3000)]); }
  await attendre(() => !marques().length, 5000);
  const restes = marques().map((p) => { try { return fs.readFileSync(`/proc/${p}/comm`, "utf8").trim(); } catch { return p; } });
  verifier(avant > 0 && !restes.length, "tout ce que l'écran virtuel a ouvert est fermé", `${avant} avant, ${restes.join(" ") || "aucun"} après`);
}
