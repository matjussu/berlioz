// SENS D'UN APPEL D'OUTIL : lecture, ecriture, ou delegation.
//
// A quoi ca sert : la bande d'activite d'un agent n'est PAS un chronometre.
// Intention de Matteo (25/07) : voir d'un coup d'oeil quel agent tourne,
// depuis quand, et ce qu'il fait. Trait vers le haut il ecrit, trait vers le
// bas il lit.
//
// TROIS MOTIFS, PAS DEUX. Le troisieme n'est pas un raffinement, c'est une
// condition de non-mensonge. Quand un agent lance un sous-agent, les outils du
// sous-agent ne remontent pas un par un : le moteur ne voit qu'un compteur
// (ObservedState.subagents). Sans motif dedie, la bande serait PLATE pendant
// qu'un agent travaille a plein regime - et une bande plate veut dire "arrete"
// dans ce langage visuel. Ce serait exactement le faux vert que le projet
// traque. La delegation dit : "il se passe quelque chose que je ne peux pas
// detailler", ce qui est vrai, et c'est different de "il ne se passe rien".
//
// REGLE DU DOUTE : quand le sens d'un appel est incertain, on classe en
// ECRITURE. Se tromper vers "il ecrit" est le sens prudent : on suggere plus
// d'effet qu'il n'y en a peut-etre eu, jamais moins.

import { sabotaged } from "../sabotage.mjs";

export const SENS = {
  LECTURE: "lecture",
  ECRITURE: "ecriture",
  DELEGATION: "delegation",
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
  // TodoWrite ne touche pas aux fichiers de l'utilisateur, mais il ECRIT le
  // plan de l'agent, qui est precisement ce que le lot progression donne a
  // lire. Il tombe donc du cote prudent, conformement a la regle du doute.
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
 * Marqueurs qui rendent une commande ECRIVANTE quel que soit son verbe : une
 * redirection, un tuyau vers un ecrivain, un enchainement. `ls > liste.txt`
 * commence par un verbe de lecture et cree pourtant un fichier.
 */
const MARQUEURS_ECRITURE = /(^|[^0-9<>])>{1,2}[^&]|\|\s*(tee|xargs|sh|bash|zsh)\b|(^|\s)(sudo|rm|mv|cp|install|chmod|chown|mkdir|touch|truncate|dd|tee)\b/;

/** Le sens rendu quand on NE SAIT PAS. Le levier l'inverse, ce qui est le
 *  sens dangereux : on suggererait moins d'effet qu'il n'y en a eu. */
function doute() {
  return sabotaged("activite-doute-vers-lecture") ? SENS.LECTURE : SENS.ECRITURE;
}

/**
 * Sens d'une commande shell, par son VERBE.
 *
 * `ls` lit, `rm -rf` ecrit, et c'est le meme outil : c'est le cas dur que
 * l'ordre designe nommement. On ne cherche pas a comprendre la commande, on
 * cherche seulement a savoir si on est SUR qu'elle ne change rien. Dans le
 * doute, elle ecrit.
 */
export function sensCommande(commande) {
  if (typeof commande !== "string" || !commande.trim()) return doute();
  const brut = commande.trim();

  // Une redirection ou un enchainement suffit a trancher vers l'ecriture,
  // avant meme de regarder le verbe.
  if (MARQUEURS_ECRITURE.test(brut)) return SENS.ECRITURE;

  // On isole le premier verbe reel : on saute les affectations d'environnement
  // (`FOO=1 ls`) et les changements de repertoire enchaines (`cd x && ls`).
  const segments = brut.split(/&&|\|\||;/).map((s) => s.trim()).filter(Boolean);
  if (!segments.length) return doute();

  for (const segment of segments) {
    const mots = segment.split(/\s+/).filter((m) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(m));
    if (!mots.length) continue;
    let verbe = mots[0].replace(/^.*\//, ""); // /usr/bin/ls -> ls
    if (verbe === "cd") continue; // un deplacement ne dit rien du sens
    if (verbe === "git") {
      const sous = mots.slice(1).find((m) => !m.startsWith("-"));
      if (!sous || !GIT_LECTURE.has(sous)) return doute();
      continue;
    }
    if (!VERBES_LECTURE.has(verbe)) return doute();
  }
  // Tous les segments sont surs : c'est une lecture.
  return SENS.LECTURE;
}

/**
 * Sens d'un appel d'outil.
 *
 * @param {string} nom  nom de l'outil, tel qu'il arrive dans le flux
 * @param {object} entree  `input` du bloc tool_use, tel quel
 * @param {object} appelant  `caller` du bloc tool_use, s'il est present
 */
export function sensOutil(nom, entree = {}, appelant = null) {
  // Un appel qui vient d'un SOUS-AGENT est une delegation vue du parent, quel
  // que soit l'outil : de la ou on regarde, le detail appartient a un autre.
  if (appelant?.type && appelant.type !== "direct") {
    // Levier : la delegation perd son motif propre et se fond dans la lecture.
    // La bande redevient alors plate pendant qu'un sous-agent travaille.
    return sabotaged("activite-delegation-plate") ? SENS.LECTURE : SENS.DELEGATION;
  }
  if (nom === "Task" && sabotaged("activite-delegation-plate")) return SENS.LECTURE;

  if (nom === "Bash") return sensCommande(entree?.command);

  const connu = PAR_OUTIL.get(nom);
  if (connu) return connu;

  // Un outil MCP fait ce que son serveur veut : on ne sait pas. Regle du doute.
  // Idem pour tout outil ajoute au SDK depuis l'ecriture de cette table - et
  // c'est voulu : une table qui vieillit doit vieillir du cote prudent.
  return doute();
}
