// LA CONSIGNE POSEE PAR LE MOTEUR ARRIVE DANS LE FIL (C6, ordre 2026-09-10-0745).
//
// CE QUE CE VECTEUR PROTEGE. Un tour parti du MOTEUR - un import, une creation -
// n'est declenche par aucune frappe. Or la bulle "Vous" du fil est posee par
// l'ECRAN au moment de la frappe (useRoster.send -> dispatch user-msg). Un geste
// d'import ouvrait donc la fenetre de l'intendant sur un fil VIDE : ni ce qui
// avait ete demande, ni - le temps que l'agent demarre - le moindre signe qu'il
// se passait quelque chose. Mesure du 10/09 avant correctif (vecteur
// intendance-partielle) : `[data-role="user"]` = 0 bulle dans le panneau.
//
// POURQUOI ICI ET PAS SEULEMENT DANS LE VECTEUR D'INTERFACE. La propriete a DEUX
// moities symetriques - une bulle qui MANQUE, et une bulle qui DOUBLE - et la
// seconde ne se voit pas depuis le vecteur d'interface : elle porte sur la
// saisie locale, que ce vecteur-la ne joue pas. Un levier qu'aucun vecteur ne
// charge est un levier sans temoin (cf `feedback_surface_no_vector_ever_loads`),
// donc les deux moities sont mesurees ICI, au point d'emission.
//
// ANTI-DEGENERE. Le piege serait d'emettre la bulle a CHAQUE chatSend : l'import
// serait couvert... et chaque message tape apparaitrait deux fois, une fois par
// l'ecran et une fois par le moteur. On exige donc les deux sens : evenement
// present sur le chemin moteur, ABSENT sur le chemin saisie.
//
// PERIMETRE. Aucune session SDK : les enfants sont des doublures. Ce vecteur juge
// l'EMISSION - que l'evenement parte, avec la consigne INTEGRALE et le RESUME
// COURT a cote (option B, 10/09). Pas le rendu (c'est
// verify/intendance-partielle.verif.mjs, sur le DOM) ni la forme de la bulle
// (c'est src/lib/chat-consigne.test.mjs). Trois etages, trois temoins.
//
// FALSIFICATION (regle 9) :
//   ROSTER_SABOTAGE=consigne-sans-bulle       -> IMPORT et CREATION rougissent
//   ROSTER_SABOTAGE=consigne-aussi-sur-saisie -> SAISIE rougit (double livraison)
//
// Usage : node sidecar/test-consigne-fil.mjs   (exit 0 = vert)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { consigneImport, SLUG_INTENDANT } from "./src/projects/intendance.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/dodo-child.mjs");

let echecs = 0;
function check(cond, libelle) {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
}

class Harness {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: this.ws,
        ROSTER_CHILD_PATH: CHILD,
        ROSTER_IDLE_SUSPEND_MS: "3600000",
        ROSTER_IDLE_SCAN_MS: "3600000",
      },
    });
    this.send = makeWriter(this.proc.stdin);
    return new Promise((resolve) => {
      readJsonLines(this.proc.stdout, (msg) => {
        if (typeof msg.id === "number") {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result);
          else p.reject(new Error(msg.error.message));
        } else if (msg.event) {
          this.events.push(msg);
          if (msg.event === "supervisor.ready") resolve();
        }
      });
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  consignes(agent) {
    return this.events.filter((e) => e.event === "chat.consigne" && e.params?.agent === agent);
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

const neuf = (tag) => fs.mkdtempSync(path.join(os.tmpdir(), `roster-consigne-${tag}-`));
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

// Le dossier source EXISTE : un import sur un dossier absent echouerait pour une
// raison sans rapport, et le vecteur mesurerait cet echec-la.
const SOURCE = fs.mkdtempSync(path.join(os.tmpdir(), "roster-consigne-source-"));
fs.writeFileSync(path.join(SOURCE, "CLAUDE.md"), "# Atelier\n");

// ---------------------------------------------------------------------------
// A. IMPORT : le moteur pose la bulle, UNE fois, avec le texte reellement envoye
// ---------------------------------------------------------------------------
{
  const h = new Harness(neuf("import"));
  await h.start();
  await h.rpc("intendance.importer", { source: SOURCE });
  await dodo(300);

  const posees = h.consignes(SLUG_INTENDANT);
  check(posees.length === 1, `IMPORT : le moteur pose la consigne UNE fois (${posees.length} evenement(s))`);
  // Le texte doit etre CELUI QUI PART A L'AGENT, pas un resume : un fil qui
  // montrerait autre chose que ce qui a ete envoye serait pire qu'un fil vide.
  check(
    posees[0]?.params?.text === consigneImport(SOURCE),
    "IMPORT : l'evenement porte EXACTEMENT la consigne envoyee a l'agent, pas un resume",
  );
  // LE RESUME COURT VOYAGE A COTE, il ne REMPLACE pas l'integrale (option B,
  // arbitrage Matteo du 10/09). Les deux champs, jamais l'un a la place de
  // l'autre : c'est l'ecran qui choisit lequel il montre en tete de fil, et le
  // moteur qui garantit qu'il peut montrer les deux.
  const libelle = posees[0]?.params?.libelle;
  check(
    libelle === `Importer le projet ${SOURCE}`,
    `IMPORT : le moteur fournit le resume court ("${libelle}")`,
  );
  // Il est DERIVE de la cible, pas extrait du prompt : on exige qu'il nomme le
  // dossier reellement importe. Un resume qui ne citerait pas sa cible pourrait
  // etre une constante, et il verdirait sur n'importe quel import.
  check(
    typeof libelle === "string" && libelle.includes(SOURCE) && !libelle.includes("\n"),
    "IMPORT : le resume nomme la cible reelle et tient sur une ligne",
  );
  check(
    posees[0]?.params?.origine === "intendance",
    `IMPORT : l'origine est nommee (${posees[0]?.params?.origine ?? "aucune"}) - c'est elle qui empeche d'attribuer le texte a Matteo`,
  );
  // L'ordre importe : la demande doit etre emise AVANT le statut du tour, sinon
  // le fil peut afficher un agent au travail avant de dire ce qu'on lui a demande.
  const iConsigne = h.events.findIndex((e) => e.event === "chat.consigne");
  const iStatut = h.events.findIndex(
    (e, i) => e.event === "agent.status" && e.params?.slug === SLUG_INTENDANT && i > iConsigne,
  );
  check(
    iConsigne >= 0 && iStatut > iConsigne,
    "IMPORT : la consigne est emise AVANT le statut du tour (la demande precede la reponse)",
  );
  await h.stop();
}

// ---------------------------------------------------------------------------
// B. CREATION : meme chemin, donc meme garantie - et on le MESURE
//
// `intendance.creer` et `intendance.importer` appellent tous deux
// `lancerIntendance`. L'argument suffirait a le croire ; il ne suffit pas a
// l'etablir (regle 10). Harnais SEPARE parce qu'une operation d'intendance est
// exclusive : la seconde serait refusee tant que la premiere n'est pas close, et
// le vecteur mesurerait ce refus au lieu de la consigne.
// ---------------------------------------------------------------------------
{
  const h = new Harness(neuf("creation"));
  await h.start();
  await h.rpc("intendance.creer", { nom: "Atelier", but: "ranger l'etabli", dossiers: [] });
  await dodo(300);

  const posees = h.consignes(SLUG_INTENDANT);
  check(posees.length === 1, `CREATION : le moteur pose la consigne UNE fois (${posees.length} evenement(s))`);
  check(
    /Cree le projet "Atelier"/.test(posees[0]?.params?.text ?? ""),
    "CREATION : l'evenement porte la consigne de creation, pas celle d'un import",
  );
  // Le resume suit le GENRE, pas seulement la cible : un import et une creation
  // ne se disent pas de la meme facon, et un resume qui dirait "Importer" sur
  // une creation serait faux tout en restant vert sur la cible.
  check(
    posees[0]?.params?.libelle === 'Créer le projet "Atelier"',
    `CREATION : le resume court suit le genre ("${posees[0]?.params?.libelle}")`,
  );
  await h.stop();
}

// ---------------------------------------------------------------------------
// C. SAISIE LOCALE : le moteur ne pose RIEN - l'ecran l'a deja fait
//
// C'est le controle qui empeche la correction de devenir un defaut. Sans lui,
// "la consigne apparait" serait satisfait par un moteur qui double CHAQUE
// message tape.
// ---------------------------------------------------------------------------
{
  const h = new Harness(neuf("saisie"));
  await h.start();
  await h.rpc("agent.create", { slug: "ordinaire", name: "Ordinaire" });
  await h.rpc("agent.start", { agent: "ordinaire" });
  await dodo(300);
  await h.rpc("chat.send", { agent: "ordinaire", text: "bonjour" });
  await dodo(300);

  const posees = h.consignes("ordinaire");
  check(
    posees.length === 0,
    `SAISIE : le moteur ne pose AUCUNE bulle sur la saisie locale (${posees.length} evenement(s)) - l'ecran a deja pose la sienne, en emettre une doublerait chaque message tape`,
  );
  // Controle POSITIF du decor : sans lui, un `chat.send` qui aurait echoue
  // silencieusement donnerait le meme zero, et l'assertion ci-dessus verdirait
  // sans avoir rien mesure.
  const statuts = h.events.filter(
    (e) => e.event === "agent.status" && e.params?.slug === "ordinaire",
  );
  check(
    statuts.length > 0,
    `SAISIE : decor valide - le tour est bien parti (${statuts.length} statut(s) emis), donc le zero ci-dessus mesure quelque chose`,
  );
  await h.stop();
}

fs.rmSync(SOURCE, { recursive: true, force: true });
console.log(echecs === 0 ? "\nCONSIGNE-FIL : tout est vert" : `\nCONSIGNE-FIL : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
