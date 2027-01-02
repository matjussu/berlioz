// Le harnais Claude Code : seul endroit du service qui connait ce programme.
// Il offre les gestes du contrat (section 9) : lancer, reprendre, ecrire, signaux, eteindre, jauge.
//
// Comportements mesures le 29/12/2026 sur Claude Code 2.1.358 (haiku, dossier de test) :
// - une session sans aucun message n'a pas de conversation sur disque : --resume sort en 1 ;
// - une interruption (Echap) et un refus de permission n'emettent AUCUN signal, pas meme
//   Notification apres 64 s ; la conversation porte alors « [Request interrupted by user » ;
// - une permission accordee ne se signale qu'a la fin de l'outil (PostToolUse) ;
// - Ctrl+C interrompt le tour, un deuxieme vide la ligne ou quitte ; SIGHUP et SIGTERM emettent
//   SessionEnd (raison « other »), SIGKILL n'emet rien ; /clear emet SessionEnd (« clear ») puis
//   SessionStart avec une nouvelle session.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ecrireJson, heure, lireJson } from "../fichiers.mjs";
import { lireConversation } from "./conversation.mjs";
import { approuveDesServeurs, contenuDe, reglesDe, serveursDuDossier, sessionsDans } from "./dossier.mjs";
import { ErreurRequete } from "../protocole.mjs";
import { sensOutil } from "./sens-outil.mjs";

const OUTILS_AGENT = fileURLToPath(new URL("../../bin/agent", import.meta.url));
const PROGRAMME_SIGNAL = fileURLToPath(new URL("../../bin/berlioz-signal.cjs", import.meta.url));
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const debut = (t, n = 200) => String(t ?? "").slice(0, n);

// ---- Parties pures ----------------------------------------------------------------------------

const cite = (t) => `'${String(t).replaceAll("'", `'\\''`)}'`;

export function reglagesAgent({ node = process.execPath, signal = PROGRAMME_SIGNAL, ligneEtat = null, lus = [], tenus = [], commandes = [], refuses = [], greffonsRefuses = [] } = {}) {
  const permis = [...lus.map((f) => `Read(/${f})`), ...tenus.flatMap((f) => [`Read(/${f})`, `Edit(/${f})`]), ...commandes.map((c) => `Bash(${c})`)];
  const appel = (plus = {}, matcher) => [
    { ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: node, args: [signal], timeout: 5, ...plus }] },
  ];
  return {
    // Une regle Edit vaut pour tous les outils qui ecrivent un fichier ; « // » ouvre un chemin complet.
    ...(permis.length ? { permissions: { allow: permis } } : {}),
    hooks: {
      SessionStart: appel(),
      UserPromptSubmit: appel(),
      PreToolUse: appel(),
      // Closent une permission et disent si un envoi est parti : l'agent n'attend pas leur reponse.
      PostToolUse: appel({ async: true }),
      PostToolUseFailure: appel({ async: true }),
      PermissionRequest: appel(),
      Stop: appel(),
      StopFailure: appel(),
      Notification: appel({}, "idle_prompt"),
      SessionEnd: appel(),
    },
    // C'est Berlioz qui relance, un agent apres l'autre et selon son reglage : seul, Claude Code (2.1.234 et suivantes)
    // les ferait tous repartir. Mesure du 29/12/2026 : il ouvre alors un menu a la place de la saisie (`fermerLimite`).
    autoContinueAtUsageLimit: false,
    // Un refus l'emporte sur tout accord, deja donne ou porte par le projet, et Claude Code ne pose plus la question.
    ...(refuses.length ? { disabledMcpjsonServers: refuses } : {}),
    // Greffon par greffon : ceux qui ne sont pas nommes gardent le reglage de l'utilisateur (mesure du 02/01/2027).
    ...(greffonsRefuses.length ? { enabledPlugins: Object.fromEntries(greffonsRefuses.map((n) => [n, false])) } : {}),
    // Memes marges et meme cadence que la ligne d'etat de l'utilisateur.
    statusLine: { ...(ligneEtat ?? {}), type: "command", command: `${cite(node)} ${cite(signal)} ligne-etat` },
  };
}

// Une permission et la fin de son outil se reconnaissent a leur contenu : le signal de permission
// ne porte pas l'identifiant de l'outil. Les reponses a un questionnaire s'ajoutent a son entree.
const cleOutil = (c) =>
  JSON.stringify([c.tool_name, c.tool_name === "AskUserQuestion" ? c.tool_input?.questions : c.tool_input]);

function questionPermission(c) {
  const e = c.tool_input ?? {};
  if (c.tool_name === "AskUserQuestion") return debut(e.questions?.[0]?.question || "A question", 300);
  const objet = e.command ?? e.file_path ?? e.url ?? e.query ?? e.description ?? "";
  return debut(`Permission needed: ${c.tool_name}${objet ? ` (${String(objet).split("\n")[0]})` : ""}`, 300);
}

// Du signal de Claude Code au signal de Berlioz (contrat, section 6). null : rien a en dire.
export function traduire(c) {
  const sousAgent = c.agent_id ? { sous_agent: true } : {};
  switch (c.hook_event_name) {
    case "SessionStart":
      return { signal: "allume", session: c.session_id, modele: c.model ?? null, source: c.source };
    case "UserPromptSubmit": {
      const texte = c.prompt ?? "";
      const pair = /^\s*<cross-session-message\b([^>]*)>\s*/.exec(texte);
      if (!pair) {
        // Le rapport d'un sous-agent arrive comme un message : « <agent-message from=… » (mesure du
        // 29/12/2026). La fin d'une tache de fond, « <task-notification », aussi : suppose, non mesure.
        // La reprise propre a Claude Code, si l'utilisateur la choisit dans son menu (mesure du 29/12/2026).
        const auteur = texte.startsWith("[Berlioz]") ? "berlioz" : /^Your claude\.ai usage limit has reset\./.test(texte) || /^\s*<(?:task-notification|agent-message)\b/.test(texte) ? "harnais" : "utilisateur";
        return { signal: "message", auteur, debut: debut(texte) };
      }
      const champ = (nom) => new RegExp(`\\b${nom}="([^"]*)"`).exec(pair[1])?.[1] ?? null;
      const dit = texte.slice(pair[0].length).replace(/\s*<\/cross-session-message>\s*$/, "");
      return { signal: "message", auteur: champ("from-name") ?? champ("from") ?? "unknown", adresse: champ("from"), debut: debut(dit), texte: dit };
    }
    case "PreToolUse":
      return {
        signal: "outil", outil: c.tool_name, ...sousAgent,
        sens: sensOutil(c.tool_name, c.tool_input, { sousAgent: !!c.agent_id }),
        ...(c.tool_name === "SendMessage" ? { ...destinataire(c.tool_input?.to), debut: debut(c.tool_input?.message), texte: String(c.tool_input?.message ?? ""), appel: c.tool_use_id } : {}),
      };
    case "PostToolUse":
    case "PostToolUseFailure":
      return { signal: "outil-fini", outil: c.tool_name, cle: cleOutil(c), ...sousAgent,
        // Un envoi qui n'est pas parti rend `success: false` sans etre un echec de l'outil (mesure du 29/12/2026).
        ...(c.tool_name === "SendMessage" ? { appel: c.tool_use_id, remis: c.hook_event_name === "PostToolUse" && c.tool_response?.success === true } : {}) };
    case "PermissionRequest":
      return { signal: "demande", outil: c.tool_name, cle: cleOutil(c), question: questionPermission(c),
        // Un questionnaire peut compter plusieurs questions : une touche Entree ne le clot pas.
        ...(c.tool_name === "AskUserQuestion" ? { questionnaire: true } : {}), ...sousAgent };
    case "Stop":
      return { signal: "fin-de-tour", modele: c.model ?? null, effort: c.effort?.level ?? null, relance: !!c.stop_hook_active, reponse: debut(c.last_assistant_message, 500),
        ...(finitParQuestion(c.last_assistant_message) ? { interroge: true } : {}) };
    case "StopFailure":
      return {
        signal: "tour-coupe", modele: c.model ?? null, effort: c.effort?.level ?? null, erreur: debut(c.error ?? "unknown"),
        // `passagere` : revenir plus tard peut suffire. Un compte, une facture ou un modele demandent l'utilisateur.
        cause: c.error === "rate_limit" ? "limite-usage" : "fournisseur", passagere: c.error === "server_error", raison: RAISONS[c.error] ?? "Claude couldn't finish this turn.",
        detail: debut(c.last_assistant_message, 300) || null,
      };
    case "Notification":
      return c.notification_type === "idle_prompt" ? { signal: "attend" } : null;
    case "SessionEnd":
      return { signal: "eteint", raison: c.reason ?? null, ...(["clear", "resume"].includes(c.reason) ? { continue: true } : {}) };
    default:
      return null;
  }
}

// Ce que l'utilisateur lit quand un tour s'arrete sur une erreur (`error` du signal StopFailure).
const CONNEXION = "Claude Code needs you to sign in again. Do it in its terminal.";
const COMPTE = "There is a problem with your Claude account or its billing.";
const RAISONS = {
  rate_limit: "Usage limit reached.", server_error: "Claude can't be reached, or is having problems.",
  authentication_failed: CONNEXION, oauth_org_not_allowed: CONNEXION, cloud_credential_error: CONNEXION,
  billing_error: COMPTE, account_on_hold: COMPTE,
  model_not_found: "The model this agent uses isn't available.", max_output_tokens: "The answer was too long and was cut.",
};

// La derniere erreur d'une conversation, si elle n'est pas d'avant `depuis` (ms) : est-ce la limite d'usage du compte, et quand
// revient-elle ? `resetsAt` est une heure exacte, en secondes ; l'heure ecrite dans la phrase, elle, ne se lit pas.
export function lireLimite(lignes, depuis = 0) {
  for (const ligne of [...lignes].reverse()) {
    if (!ligne.includes('"isApiErrorMessage":true')) continue;
    let o;
    try { o = JSON.parse(ligne); } catch { continue; }
    if (o.isApiErrorMessage !== true) continue;
    if (!(Date.parse(o.timestamp) >= depuis)) return null;
    const quota = o.quotaLimits ?? o.apiErrorParams?.rate_limit_info;
    const usage = o.apiError === "usage_limit_reached" || quota?.status === "rejected";
    const retour = usage && Number.isInteger(quota?.resetsAt) ? quota.resetsAt * 1000 : null;
    // Deja passee, ou a plus de huit jours : ce n'est pas une heure de retour a laquelle se fier.
    return { usage, retour: retour > Date.now() && retour < Date.now() + 8 * 86_400_000 ? retour : null };
  }
  return null;
}
const menuLimite = ({ lignes }) => {
  const t = lignes.map((l) => l.texte).join("\n");
  return /What do you want to do\?/.test(t) && /\. Stop and wait for limit to reset/.test(t);
};

// « nom [ref] » choisit une session parmi plusieurs du meme nom.
function destinataire(to) {
  const [, vers, ref] = /^(.*?)( \[[^\]]*\])?$/s.exec(String(to ?? ""));
  return ref ? { vers, reference: true } : { vers };
}

// Un sous-agent s'adresse par son identifiant, et Claude Code garde sa trace dans le dossier de la
// session qui l'a lance (mesure du 29/12/2026) : le fichier prouve a qui il est, et survit a un
// redemarrage du service.
export function estSousAgent(conversation, id) {
  return !!conversation && /^a[A-Za-z0-9_-]{8,}$/.test(id) &&
    fs.existsSync(path.join(conversation.replace(/\.jsonl$/, ""), "subagents", `agent-${id}.jsonl`));
}

export const finitParQuestion = (t) => /\?[\s*_»"”)`]*$/.test(String(t ?? ""));

// Le plus recent de ce dont Berlioz se sert, d'apres le journal des versions de Claude Code : SendMessage
// entre sessions (2.1.224), remis a un nom seul (2.1.232). Le reste est plus ancien : `--safe-mode` 2.1.169,
// `rate_limits` 2.1.80, StopFailure 2.1.78, `--name` 2.1.76. Mesure du 29/12/2026 : la 2.1.232 accepte
// toutes nos options de lancement ; les recettes, elles, n'ont tourne que sur la 2.1.358.
export const VERSION_MIN = "2.1.232";
export function convient(version) {
  const n = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? "")?.slice(1).map(Number);
  if (!n) return false;
  const min = VERSION_MIN.split(".").map(Number);
  const i = n.findIndex((x, k) => x !== min[k]);
  return i < 0 || n[i] > min[i];
}

// La reponse a un signal que Berlioz refuse.
export function refuser(evenement, raison) {
  // Pas `decision: "block"` : l'agent continue aussi, mais son terminal affiche « stop hook problem ».
  if (evenement === "Stop") return { hookSpecificOutput: { hookEventName: "Stop", additionalContext: raison } };
  if (evenement === "PreToolUse") {
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: raison } };
  }
  return null;
}

// L'adresse d'une session locale : sa porte, que Claude Code inscrit dans son registre (lu le 29/12/2026 sur la
// 2.1.358 : `/run/user/1000/cc-socks/<pid>.sock` sous Linux, `/tmp/cc-socks/<pid>.sock` sur un Mac ; le champ
// existe dans la 2.1.232). Elle porte le numero de son programme, celui du terminal.
export function adresseDe(pid, config) {
  let porte = null;
  try { porte = lireJson(path.join(config, "sessions", `${pid}.json`))?.messagingSocketPath; } catch { /* en cours d'ecriture */ }
  return porte && fs.existsSync(porte) ? `uds:${porte}` : null;
}
export const programmeDe = (adresse) => Number(/^uds:.*\/(\d+)\.sock$/.exec(adresse ?? "")?.[1]) || null;

// La saisie de Claude Code : une ligne « ❯ » en premiere colonne entre deux filets. Dans une question
// ouverte, le « ❯ » d'un choix est decale et aucun filet ne le suit (ecrans releves le 29/12/2026).
const FILET = /^─{10,}/;
// En plein ecran, une saisie trop haute defile : son filet devient « ─── ↑ 13 more ─── », et le « ❯ » est au-dessus.
const BORD = /^─+(?: [↑↓] \d+ more ─+)?/;
const largeur = (l) => BORD.exec(l.texte)?.[0].length ?? 0;
const estBord = (l) => largeur(l) >= 10;
function saisie({ lignes, curseur }) {
  let bas = -1;
  for (let y = lignes.length - 1; y > curseur.y; y--) if (estBord(lignes[y])) bas = y;
  let haut = curseur.y;
  while (haut >= 0 && !estBord(lignes[haut])) haut--;
  if (bas < 0 || haut < 0 || !(lignes[haut + 1].texte.startsWith("❯") || /^─+ ↑/.test(lignes[haut].texte))) return null;
  // En plein ecran, Claude Code dessine sa mascotte a droite de la saisie : elle s'arrete ou s'arrete son filet.
  const large = largeur(lignes[bas]);
  const zone = lignes.slice(haut + 1, bas).map((l) => l.vif.slice(0, l.colonnes?.[large] ?? large));
  const premiere = lignes[haut + 1].texte.slice(0, lignes[haut + 1].colonnes?.[large] ?? large);
  return { vif: zone.join("").slice(1), curseur, montre: premiere.slice(1) };
}

export function saisieLibre(ecran) {
  const s = saisie(ecran);
  if (s?.curseur.x !== 2) return false;
  // Une suggestion est grisee, sauf la lettre ou le curseur est dessine : « Send a message to try again », apres une
  // panne (mesure du 29/12/2026). Un brouillon d'une seule lettre, lui, n'a rien de grise derriere.
  const vif = s.vif.trim();
  return !vif || (vif.length === 1 && s.montre.trim().length > 1 && s.montre.trim().startsWith(vif));
}

const serre = (t) => t.replace(/\s+/g, "");
// Les images deja posees dans la saisie (« [Image #2] »), ou null si elle n'est pas a l'ecran.
export function imagesPosees(ecran) {
  const s = saisie(ecran);
  return s && new Set(serre(s.vif).match(/\[Image#\d+\]/g));
}
export function saisieFinitPar(ecran, texte) {
  const s = saisie(ecran);
  return !!s && serre(s.vif).endsWith(serre(texte).slice(-20));
}

// La question « te fies-tu a ce dossier ? », ou null si l'ecran ne la montre pas. `exacte` : l'ecran ne dit
// rien d'autre, et pour ce dossier. Une ligne de plus (des permissions accordees d'avance, un choix inconnu)
// est une question que l'utilisateur n'a pas deja lue. Textes des versions 2.1.358 et 2.1.232.
// « repository » : posee dans un sous-dossier d'un depot, pour le depot entier. Jamais exacte, l'accord serait plus large.
const TITRES = ["Trust this folder?", "Trust this repository?", "Accessing workspace:"];
const MENTIONS = [
  "Files here can run code without asking. Learn more",
  "Files here can run code without asking. Learn more: https://code.claude.com/docs/en/permissions",
  "Quick safety check: Is this a project you created or one you trust? (Like your own code, a well-known open source project, or work from your team). If not, take a moment to review what's in this folder first. Claude Code'll be able to read, edit, and execute files here. Security guide",
].map(serre);
const CHOIX = /^ (❯| ) (?:\d\. )?(Yes, I trust this folder|No, exit)$/;
export function questionConfiance({ lignes }, dossier) {
  const textes = lignes.slice(lignes.findLastIndex((l) => FILET.test(l.texte)) + 1).map((l) => l.texte).filter(Boolean);
  if (!TITRES.includes(textes[0]?.trim())) return null;
  const [choix, pied] = [textes.slice(-3, -1).map((t) => CHOIX.exec(t)), textes.at(-1)];
  // Un chemin trop long est coupe sur plusieurs lignes, parfois derriere un trait.
  const corps = serre(textes.slice(1, -3).map((t) => t.replace(/^ │ /, " ")).join(""));
  const exacte = /^ enter to confirm · esc to cancel$/i.test(pied) && choix.every(Boolean) && choix[0][2] !== choix[1][2]
    && choix.filter((c) => c[1] === "❯").length === 1 && MENTIONS.some((m) => corps === serre(dossier) + m);
  if (!exacte) return { exacte };
  const ouiEnBas = choix[1][2].startsWith("Yes");
  return { exacte, oui: choix[ouiEnBas ? 1 : 0][1] === "❯", touche: ouiEnBas ? "\x1b[B" : "\x1b[A" };
}

// Une configuration passee en clair (--mcp-config '{…}') peut porter un jeton.
const sansSecret = (arg) => (arg.trimStart().startsWith("{") ? "{…}" : arg);

const pct = (v) => (typeof v === "number" ? v : null);

export function lireJauge(c) {
  const q = c.rate_limits;
  return {
    contexte_pct: pct(c.context_window?.used_percentage),
    modele: c.model?.display_name ?? c.model?.id ?? null,
    effort: c.effort?.level ?? null,
    quota: q ? { cinq_heures_pct: pct(q.five_hour?.used_percentage), semaine_pct: pct(q.seven_day?.used_percentage) } : null,
  };
}

// Le texte tape chez l'agent ne porte aucune touche de commande : un message ne doit pouvoir ni
// interrompre l'agent ni valider autre chose que lui-meme. « \n » reste un saut de ligne dans la
// saisie ; seul « \r » envoie.
export const texteTapable = (t) =>
  t.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "");

// Les deux variables par lesquelles un utilisateur choisit son affichage (le reglage `tui` est la troisieme facon).
const AFFICHAGE = ["CLAUDE_CODE_NO_FLICKER", "CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN"];

// L'environnement d'une session Claude Code ne doit pas passer a celles que le service lance :
// elles se prendraient pour ses filles. Noms releves le 29/12/2026 dans une session 2.1.358.
const HERITAGE = [
  "CLAUDECODE", "AI_AGENT", "CLAUDE_PID", "CLAUDE_EFFORT", "NoDefaultCurrentDirectoryInExePath",
  "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_BRIDGE_SESSION_ID", "CLAUDE_CODE_PERSONS_COREDUMP_FILTER",
  "CLAUDE_CODE_CHILD_NOTES_DIR", "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
  "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_EXECPATH", "TMUX", "TMUX_PANE",
];

// ---- Le harnais -------------------------------------------------------------------------------

const ECHAP = new Set(["\x1b", "\x1b[27u", "\x03", "\x1b[99;5u"]);
const CONFIANCE_MS = 60_000;
// Une image de 7 Mo a pris 3,7 s (29/12/2026).
const IMAGE_MS = 15_000;
// Claude Code montre le chemin sans ses liens.
const dossierReel = (d) => { try { return fs.realpathSync(d); } catch { return d; } };
const VALIDATION = /^(?:\r|\x1b\[13u|[1-9])$/;

export class ClaudeCode {
  nom = "claude-code";
  #lieux;
  #ouvrirTerminal;
  #ecouteurs = new Map();
  #version = null;
  #agents = new Map(); // nom -> { terminal, jauge, tour, file }

  constructor({ lieux, ouvrirTerminal, env = process.env }) {
    this.#lieux = lieux;
    this.#ouvrirTerminal = ouvrirTerminal;
    this.env = env;
    this.config = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
    // Son fichier general : a cote de son dossier, ou dedans quand l'utilisateur l'a deplace.
    this.general = path.join(env.CLAUDE_CONFIG_DIR || os.homedir(), ".claude.json");
    // Arguments ajoutes a chaque lancement, pour les essais : une liste JSON.
    this.argsEnPlus = env.BERLIOZ_CLAUDE_ARGS ? JSON.parse(env.BERLIOZ_CLAUDE_ARGS) : [];
  }

  #programme() {
    const env = this.env;
    const candidats = [
      env.BERLIOZ_CLAUDE,
      ...(env.PATH ?? "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "claude")),
      // Un service systeme n'a pas le PATH du terminal de l'utilisateur.
      path.join(path.dirname(process.execPath), "claude"),
      path.join(os.homedir(), ".local", "bin", "claude"),
      "/opt/homebrew/bin/claude", "/usr/local/bin/claude",
    ].filter(Boolean);
    for (const c of candidats) {
      try { fs.accessSync(c, fs.constants.X_OK); return c; } catch { /* suivant */ }
    }
    throw new Error("Claude Code is missing on this computer. Install it from https://claude.com/claude-code, then try again.");
  }

  chemin() { try { return this.#programme(); } catch { return null; } }

  version() {
    return new Promise((ok) => {
      let programme;
      try { programme = this.#programme(); } catch { return ok(null); }
      execFile(programme, ["--version"], { timeout: 10_000 }, (e, sortie) => ok(e ? null : sortie.trim().split(" ")[0]));
    });
  }

  // La version trouvee et celle qu'il faut. Relue tant qu'elle ne convient pas : l'utilisateur peut
  // installer ou mettre a jour Claude Code sans redemarrer le service.
  async exigence() {
    if (!this.#version || !convient(this.#version)) this.#version = await this.version();
    return { version: this.#version, minimum: VERSION_MIN, convient: convient(this.#version) };
  }

  // ---- les gestes ----

  // Une question sans outil, sans memoire et sans les reglages de l'utilisateur ; rend un objet au
  // schema demande (mesure du 29/12/2026 : 3,5 s en haiku).
  demander(consigne, schema) {
    return new Promise((ok, non) => {
      const p = execFile(this.#programme(), [
        "-p", "--output-format", "json", "--json-schema", JSON.stringify(schema), "--model", "haiku",
        "--safe-mode", "--strict-mcp-config", "--tools", "", "--no-session-persistence",
      ], { cwd: this.#lieux.dossier, env: this.#envPropre(), timeout: 60_000, maxBuffer: 16 << 20 }, (e, sortie) => {
        let r = null;
        try { r = JSON.parse(sortie); } catch { /* dit juste apres */ }
        if (r?.structured_output && !r.is_error) return ok(r.structured_output);
        non(new ErreurRequete(e?.killed ? "Claude Code took too long to answer. Try again." : `Claude Code couldn't read this sentence${typeof r?.result === "string" ? ` (${r.result.slice(0, 200)})` : ""}. Write it another way, then try again.`));
      });
      p.stdin.on("error", () => {});
      p.stdin.end(consigne);
    });
  }

  #envPropre() {
    const env = { ...this.env };
    for (const nom of Object.keys(env)) if (HERITAGE.includes(nom) || nom.startsWith("BERLIOZ_")) delete env[nom];
    return env;
  }

  // `options` : la taille du terminal, et ce que l'agent fait sans demander, lire des fichiers (`lus`), en
  // tenir (`tenus`) et lancer des commandes de Berlioz (`commandes`). `accepte` : le dossier reel que l'utilisateur
  // a deja accepte pour cet agent, si c'est encore le sien. `refuses` : les serveurs MCP refuses, null pour tous ceux
  // que le dossier declare. `greffonsRefuses` : de meme, null pour tous ceux que les reglages de l'utilisateur allument.
  lancer(agent, consigne = null, options = {}) {
    return this.#demarrer(agent, consigne, [], options);
  }

  reprendre(agent, consigne = null, options = {}) {
    // Un agent ouvert sans qu'on lui ait jamais parle n'a rien a reprendre : il repart neuf.
    const args = agent.session && this.#conversation(agent.session) ? ["--resume", agent.session] : [];
    const terminal = this.#demarrer(agent, consigne, args, options);
    if (options.accepte) this.#rendreConfiance(agent, terminal, options.accepte);
    return terminal;
  }

  // Quatre accords donnes au meme instant : Claude Code en perd parfois un (2 essais sur 11 le 29/12/2026, 0 sur 6
  // donnes l'un apres l'autre), et repose sa question a la reprise, ou personne n'est la pour repondre.
  async #rendreConfiance(agent, terminal, accepte) {
    const a = this.#agents.get(agent.nom);
    let essais = 0;
    for (const limite = Date.now() + CONFIANCE_MS; Date.now() < limite && terminal.vivant && !a.parle; await dors(200)) {
      const q = questionConfiance(terminal.ecran(), accepte);
      if (!q) continue;
      if (!q.exacte) return;
      // Cette reponse lancerait les serveurs que le projet approuve : elle revient a l'utilisateur.
      if (approuveDesServeurs(accepte) && !this.env.BERLIOZ_SABOTAGE?.includes("accord-aveugle")) return;
      if (q.oui) {
        terminal.frapper("\r");
        this.#dire(agent.nom, { signal: "confiance-rendue" });
        return;
      }
      if (++essais > 5) return;
      terminal.frapper(q.touche);
    }
  }

  // Ce qui arrete un agent avant son premier signal, quand on le reconnait.
  questionOuverte(agent) {
    const t = this.#agents.get(agent.nom)?.terminal;
    return t?.vivant && questionConfiance(t.ecran(), dossierReel(agent.dossier)) ? "Claude Code asks if you trust this folder. Answer in the terminal" : null;
  }

  // La saisie est-elle vide et ouverte ? Une question peut s'ouvrir a l'ecran sans aucun signal.
  pretAEcrire(agent) {
    const t = this.#agents.get(agent.nom)?.terminal;
    return !!t?.vivant && saisieLibre(t.ecran());
  }

  // Le tour vient d'etre coupe. Claude Code ecrit l'erreur dans la conversation a peu pres quand il la signale.
  async limite(agent, depuis) {
    const fichier = agent.session && this.#conversation(agent.session);
    for (const fin = Date.now() + 3000; fichier; await dors(200)) {
      const taille = fs.statSync(fichier, { throwIfNoEntry: false })?.size ?? 0;
      const vu = lireLimite(lignesNeuves(fichier, Math.max(0, taille - 256_000))[0], depuis);
      if (vu || Date.now() > fin) return vu;
    }
    return null;
  }

  // Le menu de la limite tient la place de la saisie. Echap le ferme sans rien choisir.
  async fermerLimite(agent) {
    const t = this.#agents.get(agent.nom)?.terminal;
    if (!t?.vivant || !menuLimite(t.ecran())) return;
    t.frapper("\x1b");
    for (const fin = Date.now() + 2000; Date.now() < fin && menuLimite(t.ecran()); ) await dors(50);
  }

  // Une frappe a la fois par agent : deux messages simultanes ne se melangent pas.
  ecrire(agent, texte, { entree = true } = {}) {
    const a = this.#agents.get(agent.nom);
    if (!a?.terminal.vivant) return Promise.reject(new Error(`${agent.nom_affiche ?? agent.nom} is off.`));
    const propre = texteTapable(texte);
    a.file = a.file.catch(() => {}).then(async () => {
      // Par petits morceaux : une longue arrivee d'un seul tenant serait prise pour un collage.
      for (let i = 0; i < propre.length; i += 100) {
        a.terminal.frapper(propre.slice(i, i + 100));
        await dors(10);
      }
      if (!entree) return;
      // Entree seulement quand le texte est visible dans la saisie : si une question s'est ouverte
      // entre-temps, elle ne doit pas recevoir de reponse.
      for (const limite = Date.now() + 3000; !saisieFinitPar(a.terminal.ecran(), propre); await dors(50)) {
        if (Date.now() > limite) throw new Error(`The text is typed in the terminal of ${agent.nom_affiche ?? agent.nom} but not sent. Look at its terminal, then press Enter there.`);
      }
      await dors(100);
      a.terminal.frapper("\r");
    });
    return a.file;
  }

  // La saisie est a l'ecran, meme avec un brouillon : ni question, ni menu a sa place.
  saisieOuverte(agent) {
    const t = this.#agents.get(agent.nom)?.terminal;
    return !!t?.vivant && imagesPosees(t.ecran()) !== null;
  }

  // Rend vrai une fois l'image prise. En collage : Claude Code reconnait le chemin et lit l'image aussitot. Tape comme
  // un texte, le chemin reste un chemin, et l'agent doit demander la permission de l'ouvrir (mesure le 29/12/2026).
  coller(agent, chemin) {
    const a = this.#agents.get(agent.nom);
    const pose = a.file.catch(() => {}).then(async () => {
      const avant = imagesPosees(a.terminal.ecran()) ?? new Set();
      a.terminal.frapper(`\x1b[200~${chemin}\x1b[201~`);
      for (const limite = Date.now() + IMAGE_MS; Date.now() < limite && a.terminal.vivant; await dors(50)) {
        if ([...(imagesPosees(a.terminal.ecran()) ?? [])].some((i) => !avant.has(i))) return true;
      }
      return false;
    });
    a.file = pose;
    return pose;
  }

  // `ecouteur(signal)` rend la raison d'un refus, ou rien.
  signaux(agent, ecouteur) {
    this.#ecouteurs.set(agent.nom, ecouteur);
    return () => this.#ecouteurs.delete(agent.nom);
  }

  #dire(nom, signal) {
    return this.#ecouteurs.get(nom)?.(signal) ?? null;
  }

  jauge(agent) {
    return this.#agents.get(agent.nom)?.jauge ?? null;
  }

  // Sous le capot. Rien que des noms, des chemins et des tailles : ni environnement, ni contenu de
  // fichier, ni configuration de serveur. Ce que la session a charge ne se lit qu'apres son premier
  // message ; avant, `constate` est faux, et seuls les CLAUDE.md presents sur le disque sont listes.
  async decrire(agent) {
    const l = this.#lieux.agent(agent.nom);
    const conversation = agent.session && this.#conversation(agent.session);
    const charge = conversation ? await lireConversation(conversation) : { fichiers: null, skills: null, mcp: null };
    const reglages = lireJson(l.reglages, null);
    const lancement = lireJson(l.lancement, null);
    // Une session sans aucun CLAUDE.md n'ecrit pas de ligne `instructions` : le reste dit qu'elle a charge.
    const constate = !!(charge.fichiers || charge.skills || charge.mcp);
    const fichiers = charge.fichiers ?? (constate ? [] : reglesDe(agent.dossier));
    return {
      constate,
      harnais: { nom: this.nom, version: (await this.exigence()).version },
      lance: lancement?.heure ?? null,
      commande: lancement?.commande ?? null,
      consigne: lancement?.consigne ?? null,
      reglages: reglages && { fichier: l.reglages, signaux: Object.keys(reglages.hooks ?? {}), permissions: reglages.permissions?.allow ?? [] },
      fichiers: fichiers.map((f) => ({ ...f, taille: fs.statSync(f.chemin, { throwIfNoEntry: false })?.size ?? null })),
      mcp: charge.mcp,
      skills: charge.skills,
    };
  }

  // Avant d'y lancer un agent : ce que Claude Code chargera dans ce dossier reel, et s'il y est deja ouvert ailleurs.
  examiner(dossier) {
    const siens = [...this.#agents.values()].filter((a) => a.terminal?.vivant).map((a) => a.terminal.pid);
    return { ...contenuDe(dossier, { config: this.config, general: this.general }), sessions: sessionsDans(dossier, { config: this.config, siens }) };
  }

  // Deux Ctrl+C d'abord : le premier interrompt le tour ou ferme une question ouverte, le second
  // vide la ligne de saisie. Sans eux, « /exit » s'ajouterait a un brouillon et partirait comme
  // un message (mesure du 29/12/2026), et son Entree validerait une permission en attente.
  async eteindre(agent) {
    const t = this.#agents.get(agent.nom)?.terminal;
    if (!t?.vivant) return;
    await this.fermerLimite(agent);
    const parti = (ms) => Promise.race([t.fin.then(() => true), dors(ms).then(() => false)]);
    for (const touche of ["\x03", "\x03"]) {
      t.frapper(touche);
      if (await parti(400)) return;
    }
    t.frapper("/exit");
    await dors(200);
    t.frapper("\r");
    if (await parti(5000)) return;
    t.tuer("SIGTERM");
    if (await parti(4000)) return;
    t.tuer("SIGKILL");
    await t.fin;
  }

  // ---- ce que le programme signale ----

  // Appele par le service pour chaque enveloppe de `berlioz-signal`. Rend la reponse a l'agent.
  recevoir(nom, genre, charge) {
    const a = this.#agents.get(nom);
    if (genre === "ligne-etat") {
      const jauge = lireJauge(charge);
      if (a && JSON.stringify(jauge) !== JSON.stringify(a.jauge)) {
        a.jauge = jauge;
        this.#dire(nom, { signal: "jauge", ...jauge });
      }
      return null;
    }
    const s = traduire(charge);
    if (!s) return null;
    if (a) a.parle = true;
    if (a && s.signal === "message") this.#ouvrirTour(nom, a, charge.transcript_path);
    if (s.vers !== undefined) {
      s.vers = this.#agentA(s.vers) ?? s.vers;
      const cible = this.#agents.get(s.vers)?.terminal;
      if (cible?.vivant) s.adresse_vers = adresseDe(cible.pid, this.config);
      if (estSousAgent(charge.transcript_path, s.vers)) s.a_lui = true;
    }
    if (s.adresse !== undefined) {
      const connu = this.#agentA(s.adresse);
      if (connu) s.auteur = connu; else s.externe = true;
      delete s.adresse;
    }
    const refus = this.#dire(nom, s);
    if (a && !refus && ["fin-de-tour", "tour-coupe", "eteint"].includes(s.signal)) this.#finirTour(a);
    return refus ? refuser(charge.hook_event_name, refus) : null;
  }

  // Une session repond a l'adresse de celle qui lui a ecrit, pas a son nom.
  #agentA(adresse) {
    const pid = programmeDe(adresse);
    for (const [nom, a] of this.#agents) if (pid && a.terminal.vivant && a.terminal.pid === pid) return nom;
    return null;
  }

  // Ce que l'utilisateur tape dit deux choses qu'aucun signal ne dit : il interrompt, ou il repond
  // a une permission. Une erreur ici se corrige d'elle-meme au signal suivant.
  observerFrappe(nom, donnees) {
    if (ECHAP.has(donnees)) this.#dire(nom, { signal: "interruption", vu: "frappe" });
    else if (VALIDATION.test(donnees)) this.#dire(nom, { signal: "reponse" });
  }

  // ---- interne ----

  #demarrer(agent, consigne, args, { colonnes, lignes, lus = [], tenus = [], commandes = [], pleinEcran = true, refuses = [], greffonsRefuses = [] } = {}) {
    const programme = this.#programme();
    const l = this.#lieux.agent(agent.nom);
    const reglages = this.#reglagesUtilisateur(agent.dossier);
    const ligneEtat = reglages.map((r) => r.statusLine).find((s) => s?.command) ?? null;
    ecrireJson(l.reglages, reglagesAgent({
      ligneEtat, lus, tenus, commandes, refuses: refuses ?? serveursDuDossier(dossierReel(agent.dossier)),
      // Un greffon dont aucun reglage ne parle ne se lance pas, meme installe (mesure du 02/01/2027, 2.1.358).
      greffonsRefuses: greffonsRefuses ?? [...new Set(reglages.flatMap((r) => Object.keys(r.enabledPlugins ?? {})))],
    }));
    const env = this.#envPropre();
    // Le plein ecran donne la souris a Claude Code : un clic place le curseur dans la saisie. Par une variable,
    // rien n'est ecrit chez l'utilisateur, et ses autres sessions ne changent pas. S'il a choisi, on n'y touche pas.
    const choisi = [env, ...reglages.map((r) => r.env)].some((e) => AFFICHAGE.some((n) => e?.[n])) || reglages.some((r) => r.tui);
    Object.assign(env, {
      COLORTERM: "truecolor",
      ...(choisi ? {} : { CLAUDE_CODE_NO_FLICKER: pleinEcran ? "1" : "0" }),
      BERLIOZ_PORTE: this.#lieux.porte,
      BERLIOZ_ATTENTE: this.#lieux.attente,
      BERLIOZ_AGENT: agent.nom,
      BERLIOZ_LANCEMENT: agent.lancement,
      ...(ligneEtat ? { BERLIOZ_LIGNE_ETAT: ligneEtat.command } : {}),
      ...(commandes.length ? { BERLIOZ_NODE: process.execPath, PATH: `${OUTILS_AGENT}${path.delimiter}${env.PATH ?? ""}` } : {}),
    });
    const complets = [
      ...args, "--name", agent.nom, "--settings", l.reglages,
      ...(consigne ? ["--append-system-prompt", consigne] : []),
      ...this.argsEnPlus,
    ];
    ecrireJson(l.lancement, { heure: heure(), commande: [programme, ...complets].map(sansSecret), consigne });
    const terminal = this.#ouvrirTerminal({
      programme, env, colonnes, lignes, dossier: agent.dossier,
      args: complets,
    });
    const a = { terminal, jauge: null, tour: null, file: Promise.resolve() };
    this.#agents.set(agent.nom, a);
    terminal.fin.then(() => this.#finirTour(a));
    return terminal;
  }

  #conversation(session) {
    const projets = path.join(this.config, "projects");
    if (!fs.existsSync(projets)) return null;
    return fs.readdirSync(projets).map((d) => path.join(projets, d, `${session}.jsonl`)).find((f) => fs.existsSync(f)) ?? null;
  }

  // Lecture seule, dans l'ordre de priorite de Claude Code : dossier local, dossier, utilisateur.
  #reglagesUtilisateur(dossier) {
    return [
      path.join(dossier, ".claude", "settings.local.json"),
      path.join(dossier, ".claude", "settings.json"),
      path.join(this.config, "settings.json"),
    ].flatMap((f) => {
      try { return lireJson(f) ?? []; } catch { return []; /* reglages illisibles : Claude Code le dira */ }
    });
  }

  // Pendant un tour, on surveille la conversation : c'est la seule trace d'une interruption faite
  // ailleurs que dans la fenetre (depuis le telephone) ou d'un refus choisi dans la liste.
  #ouvrirTour(nom, a, conversation) {
    this.#finirTour(a);
    if (!conversation) return;
    let lu = 0;
    try { lu = fs.statSync(conversation).size; } catch { /* premier message : pas encore de fichier */ }
    a.tour = setInterval(() => {
      const [textes, ou] = lignesNeuves(conversation, lu);
      lu = ou;
      if (!textes.some(estInterruption)) return;
      this.#finirTour(a);
      this.#dire(nom, { signal: "interruption", vu: "conversation" });
    }, 2000);
    a.tour.unref();
  }

  #finirTour(a) {
    clearInterval(a.tour);
    a.tour = null;
  }
}

// Les lignes entieres ajoutees a un fichier depuis la position `depuis`.
export function lignesNeuves(fichier, depuis) {
  let fd;
  try { fd = fs.openSync(fichier, "r"); } catch { return [[], depuis]; }
  try {
    const taille = fs.fstatSync(fd).size;
    if (taille <= depuis) return [[], depuis];
    const octets = Buffer.alloc(taille - depuis);
    fs.readSync(fd, octets, 0, octets.length, depuis);
    const fin = octets.lastIndexOf(10);
    if (fin < 0) return [[], depuis];
    return [octets.subarray(0, fin).toString("utf8").split("\n"), depuis + fin + 1];
  } finally {
    fs.closeSync(fd);
  }
}

// Le texte doit ouvrir un message de l'utilisateur : le meme texte cite dans un fichier lu par
// l'agent n'est pas une interruption.
export function estInterruption(ligne) {
  if (!ligne.includes("[Request interrupted by user")) return false;
  try {
    const e = JSON.parse(ligne);
    return e.type === "user" && !e.isSidechain && Array.isArray(e.message?.content) &&
      e.message.content.some((b) => b.type === "text" && b.text.startsWith("[Request interrupted by user"));
  } catch {
    return false;
  }
}
