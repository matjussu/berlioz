// Vecteur ARRET DE LA FLOTTE : aucun agent ne survit a son superviseur.
//
// Mesure du 22/07 : quatre enfants vivants ~11 h apres l'arret de Roster,
// reparentes a init, chacun avec son process `claude`, tirant sur le quota
// partage sans surveillance. Deuxieme occurrence en deux jours : ce n'est
// pas un accident d'arret brutal, c'est le comportement NOMINAL a chaque
// fermeture.
//
// Deux chemins, et il faut les DEUX :
//   - sortie ordonnee (SIGTERM) : le superviseur arrete sa flotte lui-meme ;
//   - CRASH (SIGKILL) : rien ne s'execute cote superviseur, donc c'est
//     l'enfant qui tient l'autre bout - il part quand son canal IPC se
//     ferme, ce que le noyau garantit quelle que soit la cause de la mort.
//
// IDENTIFICATION PAR MARQUAGE, jamais par ressemblance : le superviseur pose
// ROSTER_MARQUE dans l'environnement de chaque enfant, et les petits-enfants
// en heritent. Compter, c'est lire /proc/<pid>/environ - pas grep un nom de
// commande, qui matcherait le voisin (et, un jour, le tuerait).
//
// LE COMPTEUR EST VERIFIE DANS LES DEUX SENS. A vide il doit rendre zero, et
// systeme allume il doit rendre autre chose que zero. Sans ce second
// controle, un compteur casse rendrait zero apres le kill et signerait une
// garantie qui ne prouve rien.
//
// Usage : node test-arret-flotte.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(ICI, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-flotte-"));
const MARQUE = `test-flotte-${process.pid}`;

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

/** Les process portant NOTRE marque, petits-enfants compris. */
function marques() {
  const out = [];
  for (const nom of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(nom)) continue;
    try {
      const env = fs.readFileSync(`/proc/${nom}/environ`, "utf8");
      if (env.split("\0").includes(`ROSTER_MARQUE=${MARQUE}`)) out.push(Number(nom));
    } catch {
      /* process disparu ou illisible : il ne compte pas */
    }
  }
  return out;
}

/**
 * Chaque cas doit se mesurer LUI-MEME. Sans ce nettoyage, les survivants du
 * cas 1 etaient encore la au cas 2 et le faisaient rougir pour la faute du
 * precedent - un verdict emprunte, donc faux. Cible par la marque.
 */
function nettoyerMarques() {
  for (const pid of marques()) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* deja mort */
    }
  }
}

const attendre = async (predicat, ms, pas = 250) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (predicat()) return true;
    await new Promise((r) => setTimeout(r, pas));
  }
  return predicat();
};

function demarrerSuperviseur() {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_MARQUE_FORCEE: MARQUE },
  });
  const send = makeWriter(proc.stdin);
  let nextId = 1;
  const pending = new Map();
  const events = [];
  readJsonLines(proc.stdout, (msg) => {
    if (typeof msg.id === "number") {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error.message));
      return;
    }
    events.push(msg);
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  return { proc, rpc, events };
}

/**
 * ATTENDRE LE REPOS avant de tuer - et c'est le coeur du vecteur.
 *
 * Premiere version : on tuait le superviseur pendant que l'agent parlait.
 * Le vecteur passait au vert MEME avec le mecanisme d'arret sabote, donc il
 * ne prouvait rien. Cause : un enfant qui ECRIT sur un tuyau dont l'autre
 * bout vient de mourir prend un EPIPE et meurt de lui-meme. Ce n'etait pas
 * l'arret propre qui nettoyait, c'etait le decor du test.
 *
 * Or les quatre orphelins du 21/07 etaient IDLE : ils n'ecrivaient plus,
 * donc rien ne les tuait, et ils ont tenu onze heures. La condition de
 * production est le repos, pas l'activite. On l'attend explicitement.
 */
async function attendreRepos(sup, slug) {
  await attendre(
    () =>
      sup.events.some(
        (e) => e.event === "agent.status" && e.params?.agent === slug && e.params?.status === "idle"
      ),
    120_000
  );
  await new Promise((r) => setTimeout(r, 3000)); // silence franc
}

function creerAgent(slug) {
  const dir = path.join(WS, "agents", slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "agent.json"),
    JSON.stringify({ slug, name: slug, allowed_tools: ["Read"] }, null, 2) + "\n"
  );
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# ${slug}\n`);
}

try {
  // ---------- COMPTEUR A VIDE ----------
  check(marques().length === 0, "C0: systeme eteint, le compteur rend zero");

  // ================= CAS 1 : CRASH (SIGKILL du superviseur) =================
  {
    // L'agent existe AVANT le demarrage : le superviseur inventorie son
    // espace au boot, un dossier apparu apres lui reste un inconnu.
    creerAgent("crash1");
    const sup = demarrerSuperviseur();
    await attendre(() => sup.events.some((e) => e.event === "supervisor.ready"), 15_000);
    await sup.rpc("agent.start", { agent: "crash1" });
    // UN VRAI TOUR est necessaire. Le SDK ne lance son process `claude`
    // qu'a la premiere sollicitation : sans ce message, le vecteur ne
    // compterait qu'un seul etage et ne dirait RIEN du petit-fils - or
    // c'est precisement lui qui a survecu 11 h le 21/07. Un scenario qui
    // n'atteint pas le cas ne le couvre pas.
    await sup.rpc("chat.send", { agent: "crash1", text: "Dis OK." });
    const vivants = await attendre(() => marques().length >= 2, 90_000);
    check(
      vivants,
      `C1: les DEUX etages tournent et sont comptes (${marques().length} process marques)`
    );
    await attendreRepos(sup, "crash1");
    const avant = marques();
    check(
      avant.length >= 2,
      `C1: AU REPOS, les deux etages sont toujours la (${avant.length}) - condition du 21/07`
    );
    console.log(`     (${avant.length} process marque(s) : ${avant.join(", ")})`);

    // Le crash : rien ne s'execute cote superviseur apres ca.
    sup.proc.kill("SIGKILL");
    const nettoye = await attendre(() => marques().length === 0, 20_000);
    check(nettoye, `C1: apres SIGKILL du superviseur, zero survivant (reste ${marques().join(", ") || "rien"})`);
    nettoyerMarques();
  }

  // ============== CAS 2 : SORTIE ORDONNEE (SIGTERM) ==============
  {
    creerAgent("propre1");
    const sup = demarrerSuperviseur();
    await attendre(() => sup.events.some((e) => e.event === "supervisor.ready"), 15_000);
    await sup.rpc("agent.start", { agent: "propre1" });
    await sup.rpc("chat.send", { agent: "propre1", text: "Dis OK." });
    check(
      await attendre(() => marques().length >= 2, 90_000),
      `C2: les deux etages tournent (${marques().length} process marques)`
    );

    await attendreRepos(sup, "propre1");
    sup.proc.kill("SIGTERM");
    check(
      await attendre(() => marques().length === 0, 20_000),
      `C2: apres SIGTERM, zero survivant (reste ${marques().join(", ") || "rien"})`
    );
    // Le verrou ne doit pas survivre non plus : deux fois en deux jours il
    // est reste en place avec un pid mort, et c'est ce qui interdisait de
    // relancer.
    check(
      await attendre(() => !fs.existsSync(path.join(WS, "supervisor.lock")), 10_000),
      "C2: le verrou est relache par la sortie ordonnee"
    );
  }
} finally {
  // Nettoyage CIBLE par la marque : on ne tue que ce qu'on a nous-memes pose.
  for (const pid of marques()) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* deja mort */
    }
  }
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nTOUT VERT" : `\n${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
