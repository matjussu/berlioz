// SENS D'UN APPEL D'OUTIL : lecture, ecriture, delegation, ou commit.
//
// Recopie de l'ancien Berlioz (etiquette `v1-sdk`, `sidecar/src/observability/sens-outil.mjs`, 29/12/2026), sans ses leviers. Le
// sismographe de l'accueil trace l'ecriture vers le haut, la lecture vers le bas, le commit en
// barre orange. La delegation a son propre sens pour qu'un agent dont les sous-agents travaillent
// ne paraisse pas arrete.
//
// Ce qui compte comme commit a ete mesure sur 14 jours de conversations de ce poste (11/09/2026,
// 5588 appels Bash) : `git commit` et `gh pr merge`. `git push` reste une ecriture, il suit un
// commit deja compte dans 138 cas sur 156.
//
// REGLE DU DOUTE : quand le sens est incertain, c'est une ECRITURE. On suggere plus d'effet qu'il
// n'y en a peut-etre eu, jamais moins.

export const SENS = {
  LECTURE: "lecture",
  ECRITURE: "ecriture",
  DELEGATION: "delegation",
  COMMIT: "commit",
};

/** Outils dont le sens ne depend pas de leurs arguments. */
const PAR_OUTIL = new Map([
  // Lecture : ils rapportent, ils ne changent rien.
  ["Read", SENS.LECTURE],
  ["Glob", SENS.LECTURE],
  ["Grep", SENS.LECTURE],
  ["NotebookRead", SENS.LECTURE],
  ["WebFetch", SENS.LECTURE],
  ["WebSearch", SENS.LECTURE],
  ["BashOutput", SENS.LECTURE],
  ["ListMcpResourcesTool", SENS.LECTURE],
  ["ReadMcpResourceTool", SENS.LECTURE],
  ["TaskGet", SENS.LECTURE],
  ["TaskList", SENS.LECTURE],
  ["TaskOutput", SENS.LECTURE],

  // Ecriture : ils laissent une trace.
  ["Write", SENS.ECRITURE],
  ["Edit", SENS.ECRITURE],
  ["MultiEdit", SENS.ECRITURE],
  ["NotebookEdit", SENS.ECRITURE],
  ["TaskCreate", SENS.ECRITURE],
  ["TaskUpdate", SENS.ECRITURE],
  ["TodoWrite", SENS.ECRITURE],

  // Delegation : le travail part ailleurs et devient invisible d'ici.
  ["Task", SENS.DELEGATION],
  ["Agent", SENS.DELEGATION],
]);

/**
 * Verbes de commande dont on SAIT qu'ils ne modifient rien. Toute commande qui
 * ne commence pas par l'un d'eux est une ecriture, par defaut.
 */
const VERBES_LECTURE = new Set([
  "ls", "cat", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg",
  "find", "fd", "wc", "stat", "file", "du", "df", "ps", "pwd", "whoami", "id",
  "which", "type", "env", "printenv", "date", "uname", "hostname", "uptime",
  "echo", "basename", "dirname", "realpath", "readlink", "diff", "cmp", "sha256sum",
  "md5sum", "jq", "column", "sort", "uniq", "tr", "cut", "nl", "seq", "tree",
]);

/** Sous-commandes `git` qui ne modifient ni l'index, ni l'arbre, ni le depot. */
const GIT_LECTURE = new Set([
  "status", "log", "diff", "show", "branch", "remote", "config", "blame",
  "describe", "rev-parse", "ls-files", "ls-tree", "shortlog", "reflog",
  "cat-file", "count-objects", "whatchanged", "grep",
]);

/**
 * Options qui prennent leur valeur dans le mot SUIVANT. Sans elles, le chemin de
 * `git -C <chemin> status` passerait pour la sous-commande.
 */
const GIT_OPTIONS_A_VALEUR = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
const GH_OPTIONS_A_VALEUR = new Set(["-R", "--repo"]);

/**
 * Marqueurs qui rendent une commande ECRIVANTE quel que soit son verbe : une
 * redirection, un tuyau vers un ecrivain, un enchainement. `ls > liste.txt`
 * commence par un verbe de lecture et cree pourtant un fichier.
 */
const MARQUEURS_ECRITURE = /(^|[^0-9<>])>{1,2}[^&]|\|\s*(tee|xargs|sh|bash|zsh)\b|(^|\s)(sudo|rm|mv|cp|install|chmod|chown|mkdir|touch|truncate|dd|tee)\b/;

/**
 * Les segments d'une commande enchainee, chacun reduit a ses mots et a son
 * verbe. On saute les affectations d'environnement (`FOO=1 ls`) ; le verbe perd
 * son chemin (`/usr/bin/ls` -> `ls`).
 * Le retour a la ligne separe aussi : sans lui, 131 des 275 commandes reelles qui
 * commitent ou fusionnent echappaient au jalon (mesure du 11/09/2026). La ligne
 * continuee par `\` est d'abord recollee.
 */
function segmentsDe(brut) {
  return brut
    .replace(/\\\r?\n/g, " ")
    .split(/&&|\|\||;|\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((segment) => {
      const mots = segment.split(/\s+/).filter((m) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(m));
      return { mots, verbe: mots.length ? mots[0].replace(/^.*\//, "") : null };
    });
}

/** Les mots d'un segment qui ne sont pas des options, verbe exclu. */
function positionnels(mots, optionsAValeur) {
  const out = [];
  for (let i = 1; i < mots.length; i++) {
    if (optionsAValeur.has(mots[i])) i++;
    else if (!mots[i].startsWith("-")) out.push(mots[i]);
  }
  return out;
}

/** Ce segment enregistre-t-il le travail ? `git commit` ou `gh pr merge`. */
function estJalon({ mots, verbe }) {
  if (verbe === "git") return positionnels(mots, GIT_OPTIONS_A_VALEUR)[0] === "commit";
  if (verbe === "gh") {
    const [objet, action] = positionnels(mots, GH_OPTIONS_A_VALEUR);
    return objet === "pr" && action === "merge";
  }
  return false;
}

/**
 * Sens d'une commande shell, par son VERBE.
 *
 * `ls` lit, `rm -rf` ecrit, et c'est le meme outil. On ne cherche pas a comprendre la commande, on
 * cherche seulement a savoir si on est SUR qu'elle ne change rien. Dans le
 * doute, elle ecrit.
 */
export function sensCommande(commande) {
  if (typeof commande !== "string" || !commande.trim()) return SENS.ECRITURE;
  const brut = commande.trim();
  const segments = segmentsDe(brut);

  // LE JALON D'ABORD, avant les marqueurs d'ecriture : le message d'un commit
  // est du texte libre, et un `>` ou un `rm` dans ce texte ne doit pas le
  // ramener a une ecriture ordinaire. On juge le VERBE de chaque segment, jamais
  // le texte : `echo "git commit"` ne commite rien. Un jalon l'emporte sur les
  // ecritures qui l'entourent (`git add x && git commit`) : c'est lui que la
  // barre orange doit montrer.
  if (segments.some(estJalon)) return SENS.COMMIT;

  // Une redirection ou un enchainement suffit a trancher vers l'ecriture,
  // avant meme de regarder le verbe.
  if (MARQUEURS_ECRITURE.test(brut)) return SENS.ECRITURE;
  if (!segments.length) return SENS.ECRITURE;

  for (const { mots, verbe } of segments) {
    if (!mots.length) continue;
    if (verbe === "cd") continue; // un deplacement ne dit rien du sens
    if (verbe === "git") {
      const sous = positionnels(mots, GIT_OPTIONS_A_VALEUR)[0];
      if (!sous || !GIT_LECTURE.has(sous)) return SENS.ECRITURE;
      continue;
    }
    if (!VERBES_LECTURE.has(verbe)) return SENS.ECRITURE;
  }
  // Tous les segments sont surs : c'est une lecture.
  return SENS.LECTURE;
}

/**
 * Sens d'un appel d'outil. Un appel fait par un sous-agent est une delegation,
 * quel que soit l'outil : de la ou on regarde, le detail appartient a un autre.
 * Un outil inconnu (MCP, ou plus recent que cette table) tombe dans la regle du doute.
 */
export function sensOutil(nom, entree = {}, { sousAgent = false } = {}) {
  if (sousAgent) return SENS.DELEGATION;
  if (nom === "Bash") return sensCommande(entree?.command);
  return PAR_OUTIL.get(nom) ?? SENS.ECRITURE;
}
