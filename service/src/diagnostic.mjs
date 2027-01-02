// Ce qu'on demande a quelqu'un qui dit « ca ne marche pas chez moi » : les valeurs figees a l'installation,
// et ce que Berlioz trouve vraiment avec elles. Aucun secret : ni jeton, ni compte, ni valeur inconnue.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lieux } from "./fichiers.mjs";
import { enMarche } from "./gestes.mjs";
import { ClaudeCode } from "./harnais/claude-code.mjs";
import { FENETRE } from "./servir.mjs";
import { clesInconnues, direInconnue } from "./reglages.mjs";
import { gestesSession } from "./session.mjs";
import { Trousseau } from "./trousseau.mjs";

export const NODE_MIN = 22;
const FIGEES = ["HOME", "PATH", "CLAUDE_CONFIG_DIR", "BERLIOZ_HOME", "BERLIOZ_PORT", "BERLIOZ_NODE", "BERLIOZ_SERVICE", "BERLIOZ_WINDOW"];

// { code, dit } ; code null si le programme n'a pas pu etre lance.
const executer = (c, a) => new Promise((ok) => execFile(c, a, { timeout: 15_000 }, (e, sortie, erreurs) =>
  ok({ code: e ? (typeof e.code === "number" ? e.code : null) : 0, dit: `${sortie}${erreurs}`.trim() })));
const premiere = (f, motif) => { try { return motif.exec(fs.readFileSync(f, "utf8"))?.[1] ?? null; } catch { return null; } };

export async function diagnostic({ dossier, port, env = process.env }) {
  const l = lieux(path.resolve(dossier));
  const lignes = [];
  let defauts = 0;
  const titre = (t) => lignes.push("", t);
  const dire = (nom, valeur) => lignes.push(`  ${`${nom}:`.padEnd(20)} ${valeur}`);
  const juger = (nom, bon, valeur) => { if (!bon) defauts++; dire(nom, `${bon ? "" : "TO FIX, "}${valeur}`); };

  const app = env.BERLIOZ_COMMANDE && path.dirname(env.BERLIOZ_COMMANDE);
  const version = app && premiere(path.join(app, "version"), /^version=(.*)$/m);
  const commit = app && premiere(path.join(app, "version"), /^commit=(.*)$/m);
  lignes.push(`Berlioz check-up ${version ? `${version} (${commit})` : "(not installed: run from its sources)"}`);
  dire("system", `${premiere("/etc/os-release", /^PRETTY_NAME="?([^"\n]*)/m) ?? (process.platform === "darwin" ? `macOS ${(await executer("sw_vers", ["-productVersion"])).dit}` : os.type())}, ${process.platform}-${process.arch}, kernel ${os.release()}`);

  titre(env.BERLIOZ_LANCEUR ? `Values set in ${env.BERLIOZ_LANCEUR}` : "Values of this terminal");
  for (const n of FIGEES) dire(n, env[n] || "(not set)");
  let ajoutees = [];
  try { ajoutees = fs.readFileSync(env.BERLIOZ_LANCEUR, "utf8").split("\n").map((x) => /^([A-Z0-9_]+)=/.exec(x)?.[1]).filter((n) => n && !FIGEES.includes(n)); } catch { /* deja dit par la commande */ }
  if (ajoutees.length) dire("added by hand", `${ajoutees.join(", ")} (values not shown)`);

  titre("What Berlioz finds with these values");
  juger("Node", parseInt(process.versions.node, 10) >= NODE_MIN, `${process.versions.node}, ${process.execPath} (needs ${NODE_MIN} or later)`);
  const cc = new ClaudeCode({ lieux: l, env });
  const { version: vue, minimum, convient } = await cc.exigence();
  juger("Claude Code", convient, vue ? `${vue}, ${cc.chemin()} (needs ${minimum} or later)` : "missing from the PATH above, or it doesn't answer");
  if (vue) {
    // La reponse porte aussi l'adresse du compte : on n'en garde que oui ou non.
    const { dit } = await executer(cc.chemin(), ["auth", "status"]);
    let connecte = null;
    try { connecte = JSON.parse(dit).loggedIn; } catch { /* forme inconnue */ }
    juger("its account", connecte !== false, `${connecte === null ? "unknown" : connecte ? "logged in" : "not logged in"}, settings in ${cc.config}`);
  }
  const s = await enMarche(l);
  dire("service", s ? `running (process ${s.pid}, port ${s.port})` : `stopped, will use port ${port}`);
  dire("Berlioz folder", fs.existsSync(l.dossier) ? "there" : "not created yet");
  try { for (const c of clesInconnues(l)) dire("settings", direInconnue(c)); } catch (e) { juger("settings", false, e.message); }
  const page = env.BERLIOZ_WINDOW || FENETRE;
  juger("window page", fs.existsSync(path.join(page, "v2.html")), page);
  if (app) {
    const coque = path.join(app, process.platform === "darwin" ? "Berlioz.app/Contents/MacOS/berlioz-window" : "berlioz-window");
    const { code, dit } = process.platform === "linux" ? await executer("ldd", [coque]) : { code: 0, dit: "" };
    const manque = [...new Set(dit.split("\n").filter((x) => x.includes("not found")).map((x) => x.trim()))];
    juger("window program", fs.existsSync(coque) && !manque.length, manque.length ? `it lacks ${manque.join("; ")}`
      : !fs.existsSync(coque) ? `missing (${coque})` : process.platform !== "linux" ? "there" : code === 0 ? "all its libraries are there" : "libraries not checked (ldd doesn't answer)");
    dire("at login", gestesSession({ dossier, commande: env.BERLIOZ_COMMANDE }).posee() ? "Berlioz starts" : "Berlioz doesn't start");
  }
  // Lire une entree qui n'existe pas : rien n'est ecrit. Le trousseau ne sert qu'a l'agenda et aux emails.
  const trousseau = await new Trousseau(l.dossier).lire("diagnostic").then(() => "answers", (e) => `needed for the calendar and emails only. ${e.message}`);
  dire("system keychain", trousseau);

  lignes.push("", defauts ? `Things to fix: ${defauts}.${env.BERLIOZ_LANCEUR ? " If a program moved, run the Berlioz installer again: it keeps what works and redoes the rest." : ""}` : "Nothing to fix.",
    "This text holds no secret, only paths on your disk.");
  return { defauts, texte: lignes.join("\n") };
}
