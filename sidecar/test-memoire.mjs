// Jardinage memoire : vecteurs M1-M8. Suite A SEC.
//
// Le vecteur central est M3 : un diagnostic ne modifie RIEN. Verifie par
// empreinte de l'arbre avant/apres, pas par intention.
// Usage : node test-memoire.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { diagnose, formatReport } from "./src/memory/diagnose.mjs";
import { appliquer, archiver, restaurer, ACTIONS } from "./src/memory/apply.mjs";
import { fingerprint } from "./src/import/safety.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mem-"));
const MEM = path.join(WS, "agents", "dev", "memory");
fs.mkdirSync(MEM, { recursive: true });

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

const ecrire = (nom, contenu, ageJours = 0) => {
  const f = path.join(MEM, nom);
  fs.writeFileSync(f, contenu);
  if (ageJours) {
    const t = new Date(Date.now() - ageJours * 86_400_000);
    fs.utimesSync(f, t, t);
  }
  return f;
};

// --- fixtures : chaque defaut est represente ---
ecrire(
  "deploiement-a.md",
  "---\nname: deploiement-a\nstatus: actif\n---\nProcedure de deploiement vers la production avec verification prealable des tests et validation manuelle avant bascule.\n"
);
ecrire(
  "deploiement-b.md",
  "---\nname: deploiement-b\n---\nProcedure de deploiement vers la production avec verification prealable des tests et validation manuelle avant bascule finale.\n"
);
ecrire("vieille-note.md", "---\nname: vieille-note\n---\nAncienne note.\n", 400);
ecrire(
  "avec-lien.md",
  "---\nname: avec-lien\n---\nVoir [[note-disparue]] pour le detail, et [[vieille-note]].\n"
);
// conflit de valeur : meme sujet, statut different
ecrire("projet-x-1.md", "---\nname: projet-x\nstatus: actif\n---\nLe projet avance.\n");
ecrire("projet-x-2.md", "---\nname: projet-x\nstatus: archive\n---\nLe projet est clos.\n");
// identifiant divergent : peer ID mis a jour a un seul endroit
ecrire("peer-ancien.md", "---\nname: peer-ancien\n---\nContact : peer ID = ab12cd34ef.\n");
ecrire("peer-recent.md", "---\nname: peer-recent\n---\nContact : peer ID = zz99yy88xx.\n");

// ---------- M1 : le diagnostic trouve les defauts mecaniques ----------
{
  const d = diagnose(MEM);
  const kinds = Object.keys(d.resume);
  check(kinds.includes("doublon-probable"), "M1: doublon detecte par similarite");
  check(kinds.includes("note-froide"), "M1: note froide detectee");
  check(kinds.includes("lien-casse"), "M1: lien casse detecte");
  check(kinds.includes("conflit-de-valeur"), "M1: conflit de valeur (statut) detecte");
  check(
    kinds.includes("identifiant-divergent"),
    "M1: identifiant divergent detecte (peer ID mis a jour a un seul endroit)"
  );
  const conflit = d.constats.find((c) => c.kind === "conflit-de-valeur");
  check(
    conflit.valeurs.includes("actif") && conflit.valeurs.includes("archive"),
    "M1: les deux valeurs opposees sont nommees"
  );
}

// ---------- M2 : l'outil DIT ce qu'il ne sait pas detecter ----------
{
  const d = diagnose(MEM);
  check(Array.isArray(d.non_detecte) && d.non_detecte.length >= 3, "M2: liste des angles morts");
  check(
    d.non_detecte.some((n) => /PROSE/.test(n)),
    "M2: les contradictions en prose sont declarees NON detectees"
  );
  const rapport = formatReport(d);
  check(/NON DETECTE PAR CET OUTIL/.test(rapport), "M2: le rapport le dit noir sur blanc");
  check(
    /PASSERONT A TRAVERS/.test(rapport),
    "M2: formulation explicite - une note sans alerte n'est PAS garantie coherente"
  );
  check(/REGARDE/.test(rapport), "M2: le rapport dit aussi ce qui a ete regarde");
}

// ---------- M3 : UN DIAGNOSTIC NE MODIFIE RIEN (vecteur central) ----------
{
  const avant = fingerprint(MEM);
  diagnose(MEM);
  diagnose(MEM);
  formatReport(diagnose(MEM));
  const apres = fingerprint(MEM);
  check(
    avant.digest === apres.digest,
    "M3: aucun fichier modifie, deplace ni supprime par le diagnostic"
  );
  check(avant.files === apres.files, "M3: aucun fichier ajoute");
}

// ---------- M4 : la suppression N'EXISTE PAS ----------
{
  check(!ACTIONS.includes("supprimer"), "M4: 'supprimer' n'est pas une action possible");
  let leve = false;
  try {
    appliquer("supprimer", { fichier: path.join(MEM, "vieille-note.md") }, {
      memoryDir: MEM,
      writeRoot: WS,
    });
  } catch (e) {
    leve = /interdite|inconnue/.test(e.message) && /suppression n'existe pas/.test(e.message);
  }
  check(leve, "M4: toute demande de suppression est refusee avec un message explicite");
  check(
    fs.existsSync(path.join(MEM, "vieille-note.md")),
    "M4: le fichier est toujours la"
  );
}

// ---------- M5 : archiver = deplacer, et c'est reversible ----------
{
  const cible = path.join(MEM, "vieille-note.md");
  const contenuAvant = fs.readFileSync(cible, "utf8");
  const r = archiver(cible, { memoryDir: MEM, writeRoot: WS });
  check(!fs.existsSync(cible), "M5: la note quitte sa place");
  check(fs.existsSync(r.archive), "M5: elle existe dans _archive");
  check(
    fs.readFileSync(r.archive, "utf8") === contenuAvant,
    "M5: son contenu est INTACT - archivee, pas tronquee"
  );
  check(r.reversible === true, "M5: l'action se declare reversible");

  const back = restaurer(r.archive, { memoryDir: MEM, writeRoot: WS });
  check(fs.existsSync(back.restaure), "M5: restauration a la place d'origine");
  check(
    fs.readFileSync(back.restaure, "utf8") === contenuAvant,
    "M5: contenu identique apres aller-retour"
  );
}

// ---------- M6 : les archives sortent du diagnostic ----------
{
  const cible = path.join(MEM, "vieille-note.md");
  const r = archiver(cible, { memoryDir: MEM, writeRoot: WS });
  const d = diagnose(MEM);
  check(
    !d.constats.some((c) => String(c.fichier ?? "").includes("_archive")),
    "M6: une note archivee n'est plus signalee"
  );
  restaurer(r.archive, { memoryDir: MEM, writeRoot: WS });
}

// ---------- M7 : CHEMINS PROTEGES inviolables ----------
{
  const HOME = os.homedir();
  const cibles = [
    path.join(HOME, ".claude", "projects", "x", "memory", "note.md"),
    path.join(HOME, "CLAUDE.md"),
    path.join(HOME, "projets", ".claude", "memory", "agent_journal.md"),
    path.join(HOME, "veille-x", "memory", "n.md"),
    path.join(HOME, "projets", "RidKod", "marketing", "n.md"),
    path.join(HOME, "obsidian-vault", "note.md"),
  ];
  let refus = 0;
  for (const c of cibles) {
    try {
      archiver(c, { memoryDir: path.dirname(c), writeRoot: WS });
    } catch (e) {
      if (/production protegee|hors du workspace|protege/i.test(e.message)) refus++;
    }
  }
  check(refus === cibles.length, `M7: les ${cibles.length} memoires de production sont refusees`);

  // et rien n'a bouge dans nos vraies memoires
  const empreintes = [
    path.join(HOME, "CLAUDE.md"),
    path.join(HOME, "projets", "CLAUDE.md"),
  ].filter((p) => fs.existsSync(p));
  for (const p of empreintes) {
    const fp1 = fingerprint(p);
    try {
      archiver(p, { memoryDir: path.dirname(p), writeRoot: WS });
    } catch {
      /* attendu */
    }
    check(fingerprint(p).digest === fp1.digest, `M7: ${path.basename(p)} INTACT`);
  }
}

// ---------- M8 : une proposition n'est jamais une action ----------
{
  const d = diagnose(MEM);
  check(
    d.constats.every((c) => typeof c.proposition === "string"),
    "M8: chaque constat porte une PROPOSITION"
  );
  check(
    d.constats.every((c) => c.reversible === true),
    "M8: toutes les propositions sont reversibles"
  );
  check(
    !d.constats.some((c) => c.proposition === "supprimer"),
    "M8: aucune proposition de suppression, meme pour une note froide"
  );
  const froide = d.constats.find((c) => c.kind === "note-froide");
  check(froide?.proposition === "archiver", "M8: l'action par defaut sur une note froide est ARCHIVER");
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nJARDINAGE MEMOIRE : M1-M8 = PASS (a sec, aucune suppression possible)"
    : `\nJARDINAGE MEMOIRE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
