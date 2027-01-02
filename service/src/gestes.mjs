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
// Les etats du contrat, dits a l'utilisateur.
const ETATS = { demarre: "starting", travaille: "working", "t-attend": "waiting for you", libre: "ready", eteint: "off", interrompu: "interrupted" };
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
  if (deja) return { deja: true, port: deja.port, texte: `Berlioz is already running on ${l.dossier} (process ${deja.pid}).` };
  if (!(await new ClaudeCode({ lieux: l }).version())) {
    const f = process.env.BERLIOZ_LANCEUR;
    throw new Error("Claude Code is missing or doesn't answer. If it isn't installed, get it from https://claude.com/claude-code. " +
      (f ? `If it moved since Berlioz was installed, run the Berlioz installer again, or fix PATH in ${f}.` : "Then try again."));
  }
  const { journal } = l;
  // A la suite : la purge vide ce fichier pendant que le service y ecrit.
  const sortie = fs.openSync(journal, "a", 0o600);
  const avant = fs.fstatSync(sortie).size;
  const enfant = spawn(process.execPath, [PROGRAMME], {
    cwd: l.dossier, detached: true, stdio: ["ignore", sortie, sortie], env: { ...process.env, BERLIOZ_HOME: l.dossier, BERLIOZ_PORT: String(port) },
  });
  fs.closeSync(sortie);
  let fini = false;
  enfant.on("exit", () => { fini = true; }).on("error", () => { fini = true; });
  enfant.unref();
  for (const limite = Date.now() + DEMARRAGE_MS; Date.now() < limite && !fini; await dors(100)) {
    const s = await enMarche(l);
    if (s?.pid === enfant.pid) return { deja: false, port: s.port, texte: `Berlioz has started on ${l.dossier} (process ${s.pid}, port ${s.port}).` };
  }
  // Un autre demarrage, au meme instant, a pu gagner.
  const autre = await enMarche(l);
  if (autre) return { deja: true, port: autre.port, texte: `Berlioz is already running on ${l.dossier} (process ${autre.pid}).` };
  if (!fini) enfant.kill("SIGTERM");
  const dit = fs.readFileSync(journal).subarray(avant).toString().trim().split("\n").findLast((x) => x.startsWith("Berlioz: "))?.slice(9);
  throw new Error(`${(dit ?? "The service doesn't answer").replace(/\.$/, "")}. Details: ${journal}`);
}

export async function arreter({ dossier }) {
  const l = lieux(path.resolve(dossier));
  const s = await enMarche(l);
  if (!s) return { texte: `Berlioz isn't running on ${l.dossier}.` };
  const allumes = (await demander(s, "agents.lister")).filter((f) => estAllume(f.etat));
  process.kill(s.pid, "SIGTERM");
  for (const limite = Date.now() + ARRET_MS; vit(s.pid); await dors(100)) {
    if (Date.now() > limite) throw new Error(`The service (process ${s.pid}) won't stop. Try again, or stop it yourself.`);
  }
  const coupes = allumes.filter((f) => f.etat === "travaille" && !f.attend);
  return { texte: ["Berlioz has stopped.",
    ...(allumes.length ? [`Closed with it, they will pick up their conversation at the next start: ${nommes(allumes)}.`] : []),
    ...(coupes.length ? [`These were cut short, and Berlioz will tell them to carry on: ${nommes(coupes)}.`] : [])].join("\n") };
}

export async function etat({ dossier }) {
  const l = lieux(path.resolve(dossier));
  const s = await enMarche(l);
  if (!s) return { marche: false, dossier: l.dossier, texte: `Berlioz isn't running on ${l.dossier}.` };
  const [service, agents] = [await demander(s, "service.etat"), await demander(s, "agents.lister")];
  const fiches = agents.map(({ nom, nom_affiche, type, etat, question }) => ({ nom, nom_affiche, type, etat, question }));
  return {
    marche: true, dossier: l.dossier, pid: s.pid, port: s.port, version: service.version, harnais: service.harnais, agents: fiches,
    texte: [`Berlioz is running on ${l.dossier} (process ${s.pid}, port ${s.port}).`,
      ...service.harnais.map((h) => `${h.nom === "claude-code" ? "Claude Code" : h.nom}: ${h.version ?? "missing"}${h.version && !h.convient ? `, too old: update it to ${h.minimum} or later` : ""}.`),
      ...fiches.map((f) => `  ${f.nom}${f.nom_affiche === f.nom ? "" : ` (${f.nom_affiche})`}: ${ETATS[f.etat] ?? f.etat}${f.question ? `, “${f.question}”` : ""}`)].join("\n"),
  };
}

const TYPES = { principal: "main", persistant: "permanent", travail: "work", equipier: "teammate" };
// Ce que rend `status --json`, pour un script de l'utilisateur.
export const enJson = ({ marche, dossier, pid, port, version, harnais, agents }) => ({
  running: marche, folder: dossier, pid, port, version,
  harness: harnais?.map((h) => ({ name: h.nom, version: h.version, minimum: h.minimum, supported: h.convient })),
  agents: agents?.map((f) => ({ name: f.nom, display_name: f.nom_affiche, type: TYPES[f.type], state: ETATS[f.etat] === "waiting for you" ? "waiting" : ETATS[f.etat], question: f.question })),
});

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
    ws.on("error", () => non(new Error("The service doesn't answer.")));
    ws.on("close", () => { clearTimeout(minuterie); non(new Error("The service doesn't answer.")); });
  });
}
