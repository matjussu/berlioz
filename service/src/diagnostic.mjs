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
import { gestesSession } from "./session.mjs";
import { Trousseau } from "./trousseau.mjs";

export const NODE_MIN = 22;
const FIGEES = ["HOME", "PATH", "CLAUDE_CONFIG_DIR", "BERLIOZ_DOSSIER", "BERLIOZ_PORT", "BERLIOZ_NODE", "BERLIOZ_SERVICE", "BERLIOZ_FENETRE"];

// { code, dit } ; code null si le programme n'a pas pu etre lance.
const executer = (c, a) => new Promise((ok) => execFile(c, a, { timeout: 15_000 }, (e, sortie, erreurs) =>
  ok({ code: e ? (typeof e.code === "number" ? e.code : null) : 0, dit: `${sortie}${erreurs}`.trim() })));
const premiere = (f, motif) => { try { return motif.exec(fs.readFileSync(f, "utf8"))?.[1] ?? null; } catch { return null; } };

export async function diagnostic({ dossier, port, env = process.env }) {
  const l = lieux(path.resolve(dossier));
  const lignes = [];
  let defauts = 0;
  const titre = (t) => lignes.push("", t);
  const dire = (nom, valeur) => lignes.push(`  ${`${nom} :`.padEnd(20)} ${valeur}`);
  const juger = (nom, bon, valeur) => { if (!bon) defauts++; dire(nom, `${bon ? "" : "À CORRIGER, "}${valeur}`); };

  const app = env.BERLIOZ_COMMANDE && path.dirname(env.BERLIOZ_COMMANDE);
  const version = app && premiere(path.join(app, "version"), /^version=(.*)$/m);
  const commit = app && premiere(path.join(app, "version"), /^commit=(.*)$/m);
  lignes.push(`Diagnostic de Berlioz ${version ? `${version} (${commit})` : "(pas installé : lancé depuis son dépôt)"}`);
  dire("système", `${premiere("/etc/os-release", /^PRETTY_NAME="?([^"\n]*)/m) ?? (process.platform === "darwin" ? `macOS ${(await executer("sw_vers", ["-productVersion"])).dit}` : os.type())}, ${process.platform}-${process.arch}, noyau ${os.release()}`);

  titre(env.BERLIOZ_LANCEUR ? `Valeurs figées dans ${env.BERLIOZ_LANCEUR}` : "Valeurs de ce terminal");
  for (const n of FIGEES) dire(n, env[n] || "(absent)");
  let ajoutees = [];
  try { ajoutees = fs.readFileSync(env.BERLIOZ_LANCEUR, "utf8").split("\n").map((x) => /^([A-Z0-9_]+)=/.exec(x)?.[1]).filter((n) => n && !FIGEES.includes(n)); } catch { /* deja dit par la commande */ }
  if (ajoutees.length) dire("ajoutées à la main", `${ajoutees.join(", ")} (valeurs non montrées)`);

  titre("Ce que Berlioz trouve avec ces valeurs");
  juger("Node", parseInt(process.versions.node, 10) >= NODE_MIN, `${process.versions.node}, ${process.execPath} (il faut au moins ${NODE_MIN})`);
  const cc = new ClaudeCode({ lieux: l, env });
  const { version: vue, minimum, convient } = await cc.exigence();
  juger("Claude Code", convient, vue ? `${vue}, ${cc.chemin()} (il faut au moins ${minimum})` : "introuvable dans le PATH ci-dessus, ou il ne répond pas");
  if (vue) {
    // La reponse porte aussi l'adresse du compte : on n'en garde que oui ou non.
    const { dit } = await executer(cc.chemin(), ["auth", "status"]);
    let connecte = null;
    try { connecte = JSON.parse(dit).loggedIn; } catch { /* forme inconnue */ }
    juger("son compte", connecte !== false, `${connecte === null ? "état inconnu" : connecte ? "connecté" : "pas connecté"}, réglages dans ${cc.config}`);
  }
  const s = await enMarche(l);
  dire("service", s ? `en marche (programme ${s.pid}, port ${s.port})` : `arrêté ; il écoutera sur le port ${port}`);
  dire("dossier de Berlioz", fs.existsSync(l.dossier) ? "présent" : "pas encore créé");
  const page = env.BERLIOZ_FENETRE || FENETRE;
  juger("page de la fenêtre", fs.existsSync(path.join(page, "v2.html")), page);
  if (app) {
    const coque = path.join(app, process.platform === "darwin" ? "Berlioz.app/Contents/MacOS/berlioz-fenetre" : "berlioz-fenetre");
    const { code, dit } = process.platform === "linux" ? await executer("ldd", [coque]) : { code: 0, dit: "" };
    const manque = [...new Set(dit.split("\n").filter((x) => x.includes("not found")).map((x) => x.trim()))];
    juger("fenêtre native", fs.existsSync(coque) && !manque.length, manque.length ? `il lui manque ${manque.join(" ; ")}`
      : !fs.existsSync(coque) ? `introuvable (${coque})` : process.platform !== "linux" ? "présente" : code === 0 ? "toutes ses bibliothèques sont là" : "bibliothèques non vérifiées (ldd ne répond pas)");
    dire("avec la session", gestesSession({ dossier, commande: env.BERLIOZ_COMMANDE }).posee() ? "Berlioz démarre à l'ouverture de la session" : "non");
  }
  // Lire une entree qui n'existe pas : rien n'est ecrit. Le trousseau ne sert qu'a l'agenda et aux emails.
  const trousseau = await new Trousseau(l.dossier).lire("diagnostic").then(() => "répond", (e) => `ne répond pas (l'agenda et les emails en ont besoin) : ${e.message}`);
  dire("trousseau", trousseau);

  lignes.push("", defauts ? `${defauts} point(s) à corriger.${env.BERLIOZ_LANCEUR ? ` Si un programme a bougé, relance l'installation de Berlioz : elle garde ce qui marche et refait le reste.` : ""}` : "Rien à corriger.",
    "Ce texte ne contient aucun secret, seulement des chemins de ton disque.");
  return { defauts, texte: lignes.join("\n") };
}
