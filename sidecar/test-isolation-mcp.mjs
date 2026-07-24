// ISOLATION MCP PAR AGENT - vecteurs A SEC.
//
// Garantie portee ici : le reglage qui coupe l'heritage des connecteurs
// claude.ai ambiants est POSE dans le settings.json de chaque agent, SANS
// detruire ce que ce fichier contient deja.
//
// Ce que ces vecteurs prouvent (deterministe, sans session SDK) :
//   I1  un dossier neuf repart avec le reglage
//   I2  une config existante est FUSIONNEE, jamais ecrasee (contrainte dure
//       du lot : ne pas casser le fonctionnel pour gagner l'isolation)
//   I3  idempotence : deja pose -> aucune reecriture
//   I4  settings.json illisible -> ETAT ILLISIBLE et fichier INTACT (on ne
//       detruit pas une config qu'on n'a pas su lire, et on le DIT)
//   I5  JSON valide mais pas un objet -> meme traitement
//   I6  le supervisor pose le reglage a la CREATION de l'agent (point A)
//   I7  un agent cree AVANT ce lot (settings sans le reglage) est rattrape
//       au montage par la meme fonction que l'enfant appelle (point B)
//
// Ce qu'ils ne prouvent PAS, et c'est le partage assume : qu'un CLI reel
// obeisse au reglage. Ca, c'est test-isolation-mcp-e2e.mjs, sur vraies
// sessions, ou le CLI annonce lui-meme son verdict.
//
// Usage : node test-isolation-mcp.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { garantirIsolationMcp, isolationDeclaree, REGLAGE, ETAT } from "./src/mcp/isolation.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

const neuf = (nom) => fs.mkdtempSync(path.join(os.tmpdir(), `iso-${nom}-`));

/**
 * Lecture TOLERANTE, expres. Sous le levier "isolation-mcp-absente" le fichier
 * n'existe pas du tout : un throw ferait sortir le vecteur par une trace de
 * pile au lieu d'une ligne FAIL. La suite de falsification lirait bien un code
 * non nul, mais le rapport de diagnostic (1ere ligne FAIL) n'aurait rien a
 * montrer - un test doit rougir en disant QUOI.
 */
const lireSettings = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
  } catch {
    return null;
  }
};

// ---------- I1 : dossier neuf ----------
{
  const dir = neuf("neuf");
  const r = garantirIsolationMcp(dir);
  check(r.etat === ETAT.POSE, "I1: etat POSE sur un dossier neuf");
  const s = lireSettings(dir);
  check(s?.[REGLAGE] === true, `I1: ${REGLAGE} === true dans le settings.json ecrit`);
  check(isolationDeclaree(dir), "I1: l'isolation est DECLAREE au disque (relecture)");
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- I2 : fusion, jamais ecrasement ----------
{
  const dir = neuf("fusion");
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  const avant = {
    mcpServers: {
      "obsidian-vault": { command: "node", args: ["/opt/obsidian-mcp.js"] },
      qmd: { command: "qmd", args: ["mcp"] },
    },
    enabledPlugins: ["superpowers", "context7"],
    permissions: { allow: ["Read"], deny: ["Bash(rm:*)"] },
  };
  fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify(avant, null, 2));

  garantirIsolationMcp(dir);
  const s = lireSettings(dir);

  check(s?.[REGLAGE] === true, "I2: le reglage est pose sur une config existante");
  // LE COEUR DU VECTEUR. Un agent importe (Jarvis) arrive avec SES MCP dans ce
  // fichier ; les perdre pour gagner l'isolation serait casser le fonctionnel.
  check(
    JSON.stringify(s?.mcpServers) === JSON.stringify(avant.mcpServers),
    "I2: les mcpServers declares sont INTACTS (obsidian-vault, qmd)"
  );
  check(
    JSON.stringify(s?.enabledPlugins) === JSON.stringify(avant.enabledPlugins),
    "I2: enabledPlugins intact"
  );
  check(
    JSON.stringify(s?.permissions) === JSON.stringify(avant.permissions),
    "I2: permissions intactes"
  );
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- I3 : idempotence ----------
//
// L'EXISTENCE EST ASSERTEE AVANT D'ETRE LUE. Sans cela, sous le levier
// "isolation-mcp-absente" (aucun fichier ecrit), la lecture jetait un ENOENT et
// le vecteur SORTAIT PAR UN CRASH : I4 a I7 ne tournaient jamais sous ce levier,
// donc une regression y serait restee invisible, et le nombre de rouges cessait
// d'etre une mesure. Un levier doit produire un ROUGE PROPRE, pas une pile
// d'appels - sinon on ne mesure plus la garantie, on mesure l'endroit ou le
// test s'est interrompu. (Correction demandee par l'audit du 24/07.)
{
  const dir = neuf("idem");
  garantirIsolationMcp(dir);
  const p = path.join(dir, ".claude", "settings.json");
  if (check(fs.existsSync(p), "I3: le settings.json existe apres le 1er appel (prealable a l'idempotence)")) {
    const contenu1 = fs.readFileSync(p, "utf8");
    const r2 = garantirIsolationMcp(dir);
    const contenu2 = fs.readFileSync(p, "utf8");
    check(r2.etat === ETAT.DEJA, "I3: 2e appel -> etat DEJA (aucune ecriture)");
    check(contenu1 === contenu2, "I3: le fichier est identique octet pour octet");
  } else {
    // Le prealable est faux : on le DIT pour chaque assertion qui en depend,
    // au lieu de les taire (un vecteur muet se lit comme un vecteur satisfait).
    check(false, "I3: 2e appel -> etat DEJA (non evaluable : aucun settings.json a comparer)");
    check(false, "I3: le fichier est identique octet pour octet (non evaluable : aucun fichier)");
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- I4 : settings illisible -> intact + dit ----------
{
  const dir = neuf("casse");
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  const p = path.join(dir, ".claude", "settings.json");
  const brut = '{ "mcpServers": { "qmd": ';  // JSON tronque
  fs.writeFileSync(p, brut);

  const r = garantirIsolationMcp(dir);
  check(r.etat === ETAT.ILLISIBLE, "I4: JSON invalide -> etat ILLISIBLE");
  check(fs.readFileSync(p, "utf8") === brut, "I4: le fichier est INTACT (rien n'a ete detruit)");
  check(
    !isolationDeclaree(dir),
    "I4: l'isolation n'est PAS declaree - l'echec est visible, pas avale"
  );
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- I5 : JSON valide mais pas un objet ----------
{
  const dir = neuf("tableau");
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  const p = path.join(dir, ".claude", "settings.json");
  fs.writeFileSync(p, "[1,2,3]");
  const r = garantirIsolationMcp(dir);
  check(r.etat === ETAT.ILLISIBLE, "I5: JSON non-objet -> ILLISIBLE (pas de cle posee sur un tableau)");
  check(fs.readFileSync(p, "utf8") === "[1,2,3]", "I5: fichier intact");
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- I6 : le supervisor pose le reglage a la CREATION ----------
// Point d'application (A). Pas de session SDK : on cree un agent par le vrai
// RPC du superviseur et on lit son settings.json sur le disque.
{
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "iso-sup-"));
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: ws,
      ROSTER_CHILD_PATH: path.join(__dirname, "test/spy-child.mjs"),
      ROSTER_SPY_LOG: path.join(ws, "spy.jsonl"),
    },
  });
  const send = makeWriter(proc.stdin);
  const pending = new Map();
  let nextId = 1;
  const pret = new Promise((resolve) => {
    readJsonLines(proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error.message));
        return;
      }
      if (msg.event === "supervisor.ready") resolve();
    });
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });

  await pret;
  await rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
  const dirAgent = path.join(ws, "agents", "jarvis");
  check(
    isolationDeclaree(dirAgent),
    "I6: le supervisor pose le reglage des la creation de l'agent (point A)"
  );

  proc.stdin.end();
  await new Promise((r) => proc.on("exit", r));
  fs.rmSync(ws, { recursive: true, force: true });
}

// ---------- I7 : rattrapage d'un agent d'avant le lot ----------
// Point d'application (B). L'enfant appelle cette meme fonction au montage :
// un dossier qui existait avant ce lot (ou un dossier IMPORTE, arrive avec le
// settings.json de son ancienne vie) repart isole sans intervention.
{
  const dir = neuf("ancien");
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".claude", "settings.json"),
    JSON.stringify({ mcpServers: { "obsidian-vault": { command: "node" } } }, null, 2)
  );
  check(!isolationDeclaree(dir), "I7: l'agent d'avant le lot n'est PAS isole au depart");
  garantirIsolationMcp(dir);
  check(isolationDeclaree(dir), "I7: apres montage, il l'est (point B, rattrapage)");
  check(
    lireSettings(dir)?.mcpServers?.["obsidian-vault"] !== undefined,
    "I7: son MCP declare a survecu au rattrapage"
  );
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? "\nTOUS LES VECTEURS PASSENT" : `\n${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
