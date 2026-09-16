// JOURNAL DU MOTEUR SUR DISQUE (ordre 2026-09-16-1350, PR 1).
//
// POURQUOI. Le 16/09 le moteur est mort deux fois au lancement d'un agent sans
// laisser une ligne : aucun journal disque (grep `appendFileSync|.log` vide dans
// supervisor.mjs, dev-bridge.mjs, agent-child.mjs), et stderr part dans la
// console de la webview, qui meurt avec l'app. Analyse Jarvis du 16/09, vault
// 01-Projets/Actifs/Berlioz-Analyse-Plantages-Moteur-2026-09-16 : « cause non
// journalisee au niveau du message ». Sans ce fichier, la prochaine mort se
// devine au lieu de se lire.
//
// OU. `<WORKSPACE>/logs/moteur-AAAA-MM-JJ.log`, un fichier par jour, date LOCALE
// (celle de Matteo, Europe/Paris sur ce poste : `date` du 16/09 rend CEST). Le
// WORKSPACE est celui du processus : un pont de test (ROSTER_WORKSPACE=/tmp/...)
// ecrit dans son propre espace, jamais dans le journal de la prod.
//
// ECRITURE SYNCHRONE. La ligne qui compte est la derniere avant la sortie, et
// `process.exit` n'attend pas un flux asynchrone : un WriteStream perdrait
// precisement celle-la. Un echec d'ecriture est avale : un journal ne doit
// jamais tuer le moteur qu'il observe.
//
// FILET FATAL : 'uncaughtExceptionMonitor', et PAS des ecouteurs
// 'uncaughtException' / 'unhandledRejection'. Doc Node lue le 16/09 (context7,
// /nodejs/node) : ajouter un ecouteur 'uncaughtException' REMPLACE la mort par
// defaut (« the process will exit with 0 »), et un ecouteur 'unhandledRejection'
// empeche le rejet de devenir une exception. Le moniteur voit les deux origines
// (origin = 'uncaughtException' | 'unhandledRejection', mode `throw` par defaut
// depuis Node 15) sans rien changer a ce qui suit. Ce lot JOURNALISE la mort, il
// ne la change pas : les causes sont traitees par les PR 2 et 3 de l'ordre.
//
// LIMITE NOMMEE : un echec au chargement statique des imports (module absent,
// cas du 05/09 dans le skill deploy-berlioz) tue le processus avant que ce
// fichier ne soit evalue. Pour le superviseur, le tee de stderr du pont le
// capte quand meme ; pour le pont lui-meme, rien ne peut l'ecrire.

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "./sabotage.mjs";

// Au-dela, une ligne est tronquee : un evenement peut porter un fichier entier
// (planning, lecture d'asset) et le journal sert a diagnostiquer, pas a archiver.
const PLAFOND_LIGNE = 4000;

const deux = (n) => String(n).padStart(2, "0");

export function dateLocale(d = new Date()) {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** Horodatage local AVEC son decalage : lisible par Matteo, sans ambiguite UTC. */
export function horodatageLocal(d = new Date()) {
  const decalage = -d.getTimezoneOffset();
  const signe = decalage >= 0 ? "+" : "-";
  const abs = Math.abs(decalage);
  return (
    `${dateLocale(d)}T${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}` +
    `.${String(d.getMilliseconds()).padStart(3, "0")}${signe}${deux(Math.floor(abs / 60))}:${deux(abs % 60)}`
  );
}

export function cheminJournal(workspace, d = new Date()) {
  return path.join(workspace, "logs", `moteur-${dateLocale(d)}.log`);
}

export function tronquer(texte, plafond = PLAFOND_LIGNE) {
  const s = String(texte);
  return s.length <= plafond ? s : `${s.slice(0, plafond)} [tronque, ${s.length - plafond} caracteres de plus]`;
}

/**
 * Un journal pour un processus. `source` nomme l'etage ("pont", "superviseur")
 * et chaque ligne porte le PID : deux moteurs du meme jour (une relance) se
 * distinguent a la lecture. Une entree multiligne (une pile) garde ses lignes,
 * indentees sous l'en-tete.
 */
export function creerJournal({ workspace, source }) {
  function ligne(texte) {
    const d = new Date();
    const [premiere, ...suite] = String(texte).split("\n");
    const bloc =
      `${horodatageLocal(d)} [${source} ${process.pid}] ${premiere}` +
      suite.map((l) => `\n    ${l}`).join("") +
      "\n";
    const fichier = cheminJournal(workspace, d);
    try {
      fs.appendFileSync(fichier, bloc);
    } catch (e) {
      if (e?.code !== "ENOENT") return;
      try {
        fs.mkdirSync(path.dirname(fichier), { recursive: true });
        fs.appendFileSync(fichier, bloc);
      } catch {
        /* disque plein, droits : le moteur continue sans journal */
      }
    }
  }
  return { ligne, chemin: () => cheminJournal(workspace) };
}

/**
 * Ecrit la pile datee de toute exception non rattrapee et de tout rejet non
 * gere, AVANT la mort par defaut de Node, qui reste inchangee.
 * Levier regle 9 `journal-moteur-sans-filet` : le moniteur n'est pas pose, la
 * pile ne part plus que sur stderr et le vecteur test-journal-moteur rougit.
 */
export function installerFiletFatal(journal) {
  if (sabotaged("journal-moteur-sans-filet")) return;
  process.on("uncaughtExceptionMonitor", (err, origin) => {
    let pile;
    try {
      pile = err instanceof Error ? err.stack || String(err) : `valeur non-Error : ${String(err)}`;
    } catch {
      pile = "pile illisible";
    }
    journal.ligne(`FATAL ${origin} : ${pile}`);
  });
}

/**
 * Resume d'un message du protocole pour le journal du pont.
 *
 * `chat.stream` est reduit a son type et sa taille : il recopie chaque message
 * SDK d'une session, que le SDK ecrit deja dans le transcript de l'agent
 * (~/.claude/projects/-home-matteo-linux-AgentDesk-agents-*). Mesure du 16/09 :
 * 27,1 Mo de transcripts modifies dans la journee pour 13 sessions hebergees.
 * Le recopier doublerait ce volume sans rien apprendre d'une mort.
 * `agent.observed` est reduit a ce qui situe une mort (statut, outil en cours,
 * sante) : il porte l'etat complet de l'agent a chaque changement d'outil.
 * Mesure du 16/09 sur un run de verify:barre-agent (6 tours de doublure) :
 * 73 lignes et 165 598 octets sur 206 597, soit 80 % du journal a lui seul.
 * Une reponse RPC est reduite a son id, son issue et sa taille : un resultat
 * peut etre un fichier lu. Tout le reste passe entier (tronque au plafond).
 */
export function resumerSortie(msg, octets) {
  if (msg?.event === "chat.stream") {
    const p = msg.params?.payload;
    const type = p?.type ? `${p.type}${p.subtype ? `/${p.subtype}` : ""}` : "?";
    return `evt chat.stream agent=${msg.params?.agent} type=${type} octets=${octets}`;
  }
  if (msg?.event === "agent.observed") {
    const e = msg.params?.state ?? {};
    return (
      `evt agent.observed agent=${msg.params?.agent} changed=${(msg.params?.changed ?? []).join(",")} ` +
      `status=${e.status} busy=${e.busy} outil=${e.current_tool?.name ?? "-"} sante=${e.health?.state ?? "-"} octets=${octets}`
    );
  }
  if (msg?.event) return `evt ${tronquer(JSON.stringify(msg))}`;
  if (msg && "id" in msg) {
    return msg.ok
      ? `rep id=${msg.id} ok octets=${octets}`
      : `rep id=${msg.id} ERREUR ${tronquer(msg.error?.message ?? JSON.stringify(msg.error))}`;
  }
  return `sortie ${tronquer(JSON.stringify(msg))}`;
}

/** Une requete du client vers le superviseur : methode et id, jamais les params. */
export function resumerRequete(texte) {
  try {
    const m = JSON.parse(texte);
    return `req id=${m?.id} ${m?.method}`;
  } catch {
    return `req non-JSON octets=${Buffer.byteLength(texte)}`;
  }
}

/**
 * INJECTION DE PANNE, reservee au vecteur test-journal-moteur. Sans
 * ROSTER_TEST_PROVOQUER, ne fait rien. `rejet-<cible>` provoque un rejet de
 * promesse non gere 50 ms apres l'appel, dans le processus nomme : c'est la
 * mort que le filet doit ecrire. Ce n'est pas un levier de sabotage (il ne casse
 * aucune garantie, il fabrique l'evenement que la garantie doit voir).
 */
export function provoquerSiDemande(cible) {
  if (process.env.ROSTER_TEST_PROVOQUER !== `rejet-${cible}`) return;
  setTimeout(() => {
    Promise.reject(new Error(`rejet provoque par ROSTER_TEST_PROVOQUER=rejet-${cible}`));
  }, 50);
}
