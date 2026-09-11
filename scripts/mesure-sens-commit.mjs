// MESURE : quels appels Bash marquent un JALON (sens COMMIT, refonte V7, lot 1d).
//
// Lit les transcriptions Claude Code de ce poste (~/.claude/projects/*/*.jsonl)
// sur une fenetre de N jours (14 par defaut) et ne rend QUE des comptes : aucun
// texte de commande, aucun message, aucun chemin. C'est la trace citee par le
// commentaire de SENS.COMMIT (sidecar/src/observability/sens-outil.mjs).
//
// Deux mesures dans le meme passage :
//  1. ce qui a tranche la definition : `git commit`, `gh pr merge`, `git push`,
//     et combien de push suivent un commit pas encore pousse dans la session ;
//  2. la classification REELLE : sensCommande() sur chaque commande du corpus,
//     croisee avec la reconnaissance par motif. Un ecart se rend en FORME
//     (`git(add) > git(commit)`, tout autre verbe devient `x`), jamais en texte.
//
// Usage : node scripts/mesure-sens-commit.mjs [jours]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sensCommande, SENS } from "../sidecar/src/observability/sens-outil.mjs";

const RACINE = path.join(os.homedir(), ".claude", "projects");
const JOURS = Number(process.argv[2] || 14);
const depuis = Date.now() - JOURS * 86400e3;

const MOTIF = {
  commit: /\bgit(\s+(-C|-c)\s+\S+|\s+--[\w-]+(=\S+)?)*\s+commit\b/,
  commitAvecOptions: /\bgit(\s+(-C|-c)\s+\S+|\s+--[\w-]+(=\S+)?)+\s+commit\b/,
  push: /\bgit(\s+(-C|-c)\s+\S+)*\s+push\b/,
  merge: /\bgh\s+pr\s+merge\b/,
  gitC: /\bgit\s+-C\s+\S+/,
};

/** La forme d'une commande : ses verbes, sans rien de ce qu'elle dit. */
function forme(cmd) {
  return cmd
    .replace(/\\\r?\n/g, " ")
    .split(/&&|\|\||;|\r?\n/)
    .map((s) => s.trim().split(/\s+/).filter((m) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(m)))
    .filter((mots) => mots.length)
    .map((mots) => {
      const verbe = mots[0].replace(/^.*\//, "");
      if (verbe === "cd") return "cd";
      if (verbe !== "git" && verbe !== "gh") return "x";
      const sous = mots.slice(1).find((m, i, t) => !m.startsWith("-") && !["-C", "-c", "-R"].includes(t[i - 1]));
      return /^[a-z-]{2,16}$/.test(sous ?? "") ? `${verbe}(${sous})` : verbe;
    })
    .join(" > ");
}

const fichiers = [];
for (const d of fs.readdirSync(RACINE)) {
  const p = path.join(RACINE, d);
  if (!fs.statSync(p).isDirectory()) continue;
  for (const f of fs.readdirSync(p)) if (f.endsWith(".jsonl")) fichiers.push(path.join(p, f));
}

const n = {
  sessions: 0, bash: 0, multilignes: 0,
  commit: 0, commitAvecOptions: 0, push: 0, merge: 0, gitC: 0,
  pushApresCommit: 0, pushSansCommit: 0, commitsJamaisPousses: 0,
  classesCommit: 0, motifEtSens: 0, motifSeul: 0, sensSeul: 0,
};
const sessions = { commit: new Set(), push: new Set(), merge: new Set() };
const ecarts = { motifSeul: {}, sensSeul: {} };

for (const f of fichiers) {
  let active = false;
  let nonPousses = 0;
  for (const l of fs.readFileSync(f, "utf8").split("\n")) {
    if (!l.includes('"Bash"')) continue;
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (!(Date.parse(e.timestamp) >= depuis)) continue;
    for (const c of e.message?.content ?? []) {
      if (c?.type !== "tool_use" || c.name !== "Bash") continue;
      const cmd = String(c.input?.command ?? "");
      active = true;
      n.bash++;
      if (cmd.includes("\n")) n.multilignes++;
      const estCommit = MOTIF.commit.test(cmd);
      const estMerge = MOTIF.merge.test(cmd);
      if (estCommit) {
        n.commit++;
        sessions.commit.add(f);
        nonPousses++;
      }
      if (MOTIF.commitAvecOptions.test(cmd)) n.commitAvecOptions++;
      if (MOTIF.gitC.test(cmd)) n.gitC++;
      if (estMerge) {
        n.merge++;
        sessions.merge.add(f);
      }
      if (MOTIF.push.test(cmd)) {
        n.push++;
        sessions.push.add(f);
        if (nonPousses > 0) n.pushApresCommit++;
        else n.pushSansCommit++;
        nonPousses = 0;
      }
      const jalon = sensCommande(cmd) === SENS.COMMIT;
      if (jalon) n.classesCommit++;
      const motif = estCommit || estMerge;
      if (motif && jalon) n.motifEtSens++;
      else if (motif) {
        n.motifSeul++;
        ecarts.motifSeul[forme(cmd)] = (ecarts.motifSeul[forme(cmd)] ?? 0) + 1;
      } else if (jalon) {
        n.sensSeul++;
        ecarts.sensSeul[forme(cmd)] = (ecarts.sensSeul[forme(cmd)] ?? 0) + 1;
      }
    }
  }
  if (active) n.sessions++;
  n.commitsJamaisPousses += nonPousses;
}

console.log(
  JSON.stringify(
    {
      mesure_le: new Date().toISOString().slice(0, 10),
      fenetre_jours: JOURS,
      ...n,
      sessionsCommit: sessions.commit.size,
      sessionsPush: sessions.push.size,
      sessionsMerge: sessions.merge.size,
      ecarts,
    },
    null,
    1,
  ),
);
