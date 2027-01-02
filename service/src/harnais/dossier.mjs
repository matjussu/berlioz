// Ce que Claude Code charge quand il est lance dans un dossier, et s'il y est deja ouvert. En lecture seule, et rien que
// des noms et des chemins : ces fichiers portent parfois des cles.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { heure } from "../fichiers.mjs";

const reel = (d) => { try { return fs.realpathSync(d); } catch { return null; } };
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const lire = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) ?? {}; } catch { return {}; } };
const cles = (o) => (o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o) : []);
// Le dossier, puis ceux qui le contiennent, jusqu'a `fin` compris.
const jusqua = (dossier, fin) => { const l = []; for (let d = dossier; ; d = path.dirname(d)) { l.push(d); if (d === fin || d === path.dirname(d)) return l; } };

// Les CLAUDE.md du dossier et de ceux qui le contiennent : Claude Code les lit tous.
export function reglesDe(dossier) {
  const vus = [];
  for (const d of jusqua(dossier)) {
    for (const n of ["CLAUDE.local.md", path.join(".claude", "CLAUDE.md"), "CLAUDE.md"]) {
      if (fs.existsSync(path.join(d, n))) vus.unshift({ chemin: path.join(d, n), type: n === "CLAUDE.local.md" ? "Local" : "Project" });
    }
  }
  return vus;
}


// Les serveurs declares par un `.mcp.json`, dans le dossier ou plus haut.
export const serveursDuDossier = (dossier) => [...new Set(jusqua(dossier).flatMap((d) => cles(lire(path.join(d, ".mcp.json")).mcpServers)))];

// Le projet approuve-t-il des serveurs d'avance ? Accepter son dossier les lance alors aussitot, et la question de
// confiance n'en dit rien (mesure du 02/01/2027, 2.1.358). `settings.local.json` n'est pas lu : la reponse de
// l'utilisateur y est gardee.
export function approuveDesServeurs(dossier) {
  const r = lire(path.join(dossier, ".claude", "settings.json"));
  return r.enableAllProjectMcpServers === true || (Array.isArray(r.enabledMcpjsonServers) && r.enabledMcpjsonServers.length > 0);
}

// Le depot git du dossier : sa racine, et celle du depot principal si c'est un worktree. Null hors d'un depot.
function depotDe(dossier) {
  const racine = jusqua(dossier).find((d) => fs.existsSync(path.join(d, ".git")));
  if (!racine) return null;
  let principal = racine;
  try {
    const git = path.resolve(racine, /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(racine, ".git"), "utf8"))[1]);
    principal = path.dirname(path.resolve(git, fs.readFileSync(path.join(git, "commondir"), "utf8").trim()));
  } catch { /* un depot ordinaire : `.git` est un dossier */ }
  return { racine, principal };
}

// `config` : le dossier de Claude Code ; `general` : son fichier general. Mesures du 29/12/2026 sur 2.1.358, avec une
// configuration vide : un `.mcp.json` place plus haut compte, meme au-dessus du depot ; les serveurs qu'un utilisateur
// ajoute pour lui seul dans un dossier sont ranges sous le depot principal ; la confiance donnee a un dossier vaut pour
// ceux qu'il contient, sauf s'il est au-dessus du depot, et dans un depot elle se demande pour le depot entier.
export function contenuDe(dossier, { config, general }) {
  const duUser = path.join(config, "CLAUDE.md");
  const regles = [...(fs.existsSync(duUser) ? [{ chemin: duUser, type: "User" }] : []), ...reglesDe(dossier).filter((r) => r.chemin !== duUser)];
  const reglages = [...new Set([path.join(config, "settings.json"), ...["settings.json", "settings.local.json"].map((n) => path.join(dossier, ".claude", n))])]
    .filter((f) => fs.existsSync(f));
  const { mcpServers, projects } = lire(general);
  const depot = depotDe(dossier);
  const chez = depot?.principal ?? dossier;
  const mcp = new Map();
  for (const n of [...cles(mcpServers), ...cles(projects?.[chez]?.mcpServers)]) mcp.set(n, { nom: n, origine: "utilisateur" });
  for (const n of serveursDuDossier(dossier)) if (!mcp.has(n)) mcp.set(n, { nom: n, origine: "dossier" });
  // Le dernier fichier l'emporte : un greffon peut etre allume partout et eteint ici.
  const greffons = Object.assign({}, ...reglages.map((f) => lire(f).enabledPlugins));
  const accepte = [...jusqua(dossier, depot?.racine), chez].some((d) => projects?.[d]?.hasTrustDialogAccepted === true);
  return { confiance: accepte ? null : chez, regles, reglages, mcp: [...mcp.values()], greffons: cles(greffons).filter((n) => greffons[n]) };
}

// Les Claude Code ouverts dans ce dossier, sans les `siens`. Deux sources, mesurees le 29/12/2026 sur 2.1.358 : son
// registre (10 sessions vivantes sur 10, un `claude -p` compris, et le dossier reste celui du lancement apres un
// `cd`) ; et sous Linux les programmes en cours, qui montrent aussi une session d'un autre dossier de configuration.
export function sessionsDans(dossier, { config, siens = [], proc = process.platform === "linux" ? "/proc" : null }) {
  const trouvees = new Map();
  const registre = path.join(config, "sessions");
  let fichiers = [];
  try { fichiers = fs.readdirSync(registre).filter((f) => /^\d+\.json$/.test(f)); } catch { /* jamais lance */ }
  for (const f of fichiers) {
    const s = lire(path.join(registre, f));
    if (!Number.isInteger(s.pid) || typeof s.cwd !== "string" || siens.includes(s.pid) || reel(s.cwd) !== dossier) continue;
    // Le numero d'un programme arrete peut resservir a un autre.
    if (vit(s.pid) && commande(s.pid, proc).some((m) => /claude/.test(m))) trouvees.set(s.pid, { nom: typeof s.name === "string" ? s.name : null, depuis: Number.isFinite(s.startedAt) ? heure(new Date(s.startedAt)) : null });
  }
  for (const n of proc ? fs.readdirSync(proc).filter((x) => /^\d+$/.test(x)) : []) {
    const pid = Number(n);
    if (trouvees.has(pid) || siens.includes(pid)) continue;
    let ou = null;
    try { ou = fs.readlinkSync(path.join(proc, n, "cwd")); } catch { continue; /* un autre utilisateur, ou deja fini */ }
    if (ou === dossier && estClaude(pid, proc)) trouvees.set(pid, { nom: null, depuis: null });
  }
  return [...trouvees.values()];
}

function commande(pid, proc) {
  try {
    return proc ? fs.readFileSync(path.join(proc, String(pid), "cmdline"), "utf8").split("\0")
      : execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim().split(/\s+/);
  } catch { return []; }
}

// Claude Code se lance aussi lui-meme pour chercher dans des fichiers (il porte alors un autre nom), pour Chrome et pour
// l'acces a distance : ce ne sont pas des sessions.
function estClaude(pid, proc) {
  const mots = commande(pid, proc);
  const nom = path.basename(mots[0] ?? "");
  const lui = /^claude(?:\.exe)?$/.test(nom) || (/^node(?:\.exe)?$/.test(nom) && /claude/.test(mots[1] ?? ""));
  return lui && !["remote-control", "--chrome-native-host"].includes(mots[1]);
}
