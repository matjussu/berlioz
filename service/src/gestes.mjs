// Les gestes en ligne de commande : demarrer (detache), arreter, dire l'etat. Le service qui tourne se
// reconnait a sa porte locale, dans un dossier que l'utilisateur seul peut ecrire : un numero de port ou
// de programme repris par un autre ne trompe pas.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { estAllume } from "./etats.mjs";
import { lieux, lireJson, preparerLieux } from "./fichiers.mjs";
import { ClaudeCode } from "./harnais/claude-code.mjs";
import { porteOccupee } from "./porte.mjs";

export const PROGRAMME = fileURLToPath(new URL("../bin/berlioz-service.mjs", import.meta.url));
const DEMARRAGE_MS = 20_000;
const ARRET_MS = 15_000;
const dors = (ms) => new Promise((ok) => setTimeout(ok, ms));
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const nommes = (fiches) => fiches.map((f) => f.nom).join(", ");

// { pid, port, jeton } du service qui tourne sur ce dossier, ou null.
export async function enMarche(l) {
  return (await porteOccupee(l.porte)) ? lireJson(l.service) : null;
}

export async function demarrer({ dossier, port }) {
  const l = lieux(path.resolve(dossier));
  preparerLieux(l);
  const deja = await enMarche(l);
  if (deja) return { deja: true, port: deja.port, texte: `Berlioz tourne déjà sur ${l.dossier} (programme ${deja.pid}).` };
  if (!(await new ClaudeCode({ lieux: l }).version())) {
    const f = process.env.BERLIOZ_LANCEUR;
    throw new Error("Claude Code est introuvable ou ne répond pas. S'il n'est pas installé : https://claude.com/claude-code. " +
      (f ? `S'il a bougé depuis l'installation de Berlioz, relance-la, ou corrige PATH dans ${f}.` : "Puis recommence."));
  }
  const journal = path.join(l.dossier, "service.log");
  const sortie = fs.openSync(journal, "w", 0o600);
  const enfant = spawn(process.execPath, [PROGRAMME], {
    cwd: l.dossier, detached: true, stdio: ["ignore", sortie, sortie], env: { ...process.env, BERLIOZ_DOSSIER: l.dossier, BERLIOZ_PORT: String(port) },
  });
  fs.closeSync(sortie);
  let fini = false;
  enfant.on("exit", () => { fini = true; }).on("error", () => { fini = true; });
  enfant.unref();
  for (const limite = Date.now() + DEMARRAGE_MS; Date.now() < limite && !fini; await dors(100)) {
    const s = await enMarche(l);
    if (s?.pid === enfant.pid) return { deja: false, port: s.port, texte: `Berlioz est démarré sur ${l.dossier} (programme ${s.pid}, port ${s.port}).` };
  }
  // Un autre demarrage, au meme instant, a pu gagner.
  const autre = await enMarche(l);
  if (autre) return { deja: true, port: autre.port, texte: `Berlioz tourne déjà sur ${l.dossier} (programme ${autre.pid}).` };
  if (!fini) enfant.kill("SIGTERM");
  const dit = fs.readFileSync(journal, "utf8").trim().split("\n").findLast((x) => x.startsWith("Berlioz : "))?.slice(10);
  throw new Error(`${dit ?? "le service ne répond pas"}. Détail : ${journal}`);
}

export async function arreter({ dossier }) {
  const l = lieux(path.resolve(dossier));
  const s = await enMarche(l);
  if (!s) return { texte: `Berlioz ne tourne pas sur ${l.dossier}.` };
  const allumes = (await demander(s, "agents.lister")).filter((f) => estAllume(f.etat));
  process.kill(s.pid, "SIGTERM");
  for (const limite = Date.now() + ARRET_MS; vit(s.pid); await dors(100)) {
    if (Date.now() > limite) throw new Error(`le service (programme ${s.pid}) ne s'arrête pas`);
  }
  const coupes = allumes.filter((f) => f.etat === "travaille" && !f.attend);
  return { texte: ["Berlioz est arrêté.",
    ...(allumes.length ? [`Fermés avec lui, ils reprendront leur conversation au prochain démarrage : ${nommes(allumes)}.`] : []),
    ...(coupes.length ? [`Coupés en plein travail, il faudra leur dire de continuer : ${nommes(coupes)}.`] : [])].join("\n") };
}

export async function etat({ dossier }) {
  const l = lieux(path.resolve(dossier));
  const s = await enMarche(l);
  if (!s) return { marche: false, dossier: l.dossier, texte: `Berlioz ne tourne pas sur ${l.dossier}.` };
  const [service, agents] = [await demander(s, "service.etat"), await demander(s, "agents.lister")];
  const fiches = agents.map(({ nom, type, etat, question }) => ({ nom, type, etat, question }));
  return {
    marche: true, dossier: l.dossier, pid: s.pid, port: s.port, version: service.version, harnais: service.harnais, agents: fiches,
    texte: [`Berlioz tourne sur ${l.dossier} (programme ${s.pid}, port ${s.port}).`,
      ...service.harnais.map((h) => `Harnais : ${h.nom} ${h.version ?? "introuvable"}${h.version && !h.convient ? `, trop ancien : il faut au moins la ${h.minimum}` : ""}.`),
      ...fiches.map((f) => `  ${f.nom} : ${f.etat}${f.question ? `, « ${f.question} »` : ""}`)].join("\n"),
  };
}

function demander({ port, jeton }, method) {
  return new Promise((ok, non) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/?jeton=${jeton}`, { handshakeTimeout: 5000 });
    const minuterie = setTimeout(() => ws.terminate(), 15_000);
    ws.on("open", () => ws.send(JSON.stringify({ id: 1, method, params: {} })));
    ws.on("message", (m) => {
      const r = JSON.parse(m);
      if (r.id !== 1) return;
      if (r.ok) ok(r.result); else non(new Error(r.error));
      ws.close();
    });
    // Le message d'erreur de la bibliotheque peut citer l'adresse, donc le jeton.
    ws.on("error", () => non(new Error("le service ne répond pas")));
    ws.on("close", () => { clearTimeout(minuterie); non(new Error("le service ne répond pas")); });
  });
}
