// Les projets (contrat, section 2) : un dossier ou il y a tout. Berlioz n'ecrit que dans `.berlioz/`,
// et une ligne dans l'exclusion locale de git pour que ce dossier ne parte pas en ligne.
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ecrireJson, heure, jour, lireJson } from "./fichiers.mjs";
import { lireMission, resteAFaire } from "./mission.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";
import { ecrireReglages, lireReglages } from "./reglages.mjs";

const estDossier = (d) => !!fs.statSync(d, { throwIfNoEntry: false })?.isDirectory();
const berliozDe = (dossier) => path.join(dossier, ".berlioz");

// Le dossier d'un projet par son nom : un sous-dossier de `dossier_projets`, ou un projet ajoute a la main.
export function dossierProjet(lieux, nom) {
  if (typeof nom !== "string" || !nom || path.basename(nom) !== nom || nom.startsWith(".")) {
    throw new ErreurRequete("Choose a project by its name, without a path.");
  }
  const { dossier_projets, projets } = lireReglages(lieux);
  const candidats = [...(dossier_projets ? [path.join(dossier_projets, nom)] : []), ...projets.filter((d) => path.basename(d) === nom)];
  const dossier = candidats.find(estDossier);
  if (!dossier) throw new ErreurRequete(`Berlioz has no project called ${nom}. ${dossier_projets ? "Add its folder first." : "Choose your projects folder in the settings, or add this one."}`);
  return dossier;
}

// Ce que les agents tiennent pour le projet, d'une mission a l'autre.
export const fichiersProjet = (dossier) => ({
  ouEnEstOn: path.join(berliozDe(dossier), "status.md"),
  decisions: path.join(berliozDe(dossier), "decisions.md"),
  reste: path.join(berliozDe(dossier), "todo.md"),
  artefacts: path.join(berliozDe(dossier), "artifacts"),
});

const lireTexte = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };

export function lireOuEnEstOn(dossier) {
  const f = fichiersProjet(dossier).ouEnEstOn;
  const contenu = lireTexte(f).replace(/<!--[\s\S]*?-->/g, "").replace(/^#.*$/gm, "").trim();
  return contenu ? { texte: contenu, heure: heure(fs.statSync(f).mtime) } : null;
}

// Une ligne par decision, sous les dates qu'un agent ecrit : AAAA-MM-JJ, JJ/MM/AAAA ou JJ/MM. La plus
// recente d'abord ; le meme jour, la derniere ecrite.
export function lireDecisions(contenu, maintenant = new Date()) {
  return contenu.replace(/<!--[\s\S]*?-->/g, "").split("\n").flatMap((ligne) => {
    const [, dit] = /^\s*[-*]\s+(.+?)\s*$/.exec(ligne) ?? [];
    if (!dit) return [];
    const [tete, a, m, j, jj, mm, aa] = /^[*_]*(?:(\d{4})-(\d\d)-(\d\d)|(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?)(?:[ T,àa]*\d{1,2}[h:]\d{2})?[*_]*\s*[:,-]?[*_]*\s*/.exec(dit) ?? [];
    if (!tete) return [{ date: null, texte: dit }];
    const mois = (m ?? mm).padStart(2, "0");
    const quantieme = (j ?? jj).padStart(2, "0");
    let annee = Number(a ?? aa ?? maintenant.getFullYear());
    if (!a && !aa && `${annee}-${mois}-${quantieme}` > jour(maintenant)) annee--;
    return [{ date: `${annee}-${mois}-${quantieme}`, texte: dit.slice(tete.length) }];
  }).reverse().sort((x, y) => (y.date ?? "").localeCompare(x.date ?? ""));
}

const TYPES = { image: "png jpg jpeg gif webp svg avif", page: "html htm", texte: "md txt csv json", document: "pdf docx pptx xlsx", video: "mp4 webm mov" };
const typeDe = (nom) => Object.entries(TYPES).find(([, e]) => e.split(" ").includes(path.extname(nom).slice(1).toLowerCase()))?.[0] ?? "autre";

// Ce qui est pose dans `artifacts/`, le plus recent d'abord. Un sous-dossier compte pour un artefact.
function artefacts(dossier) {
  const racine = fichiersProjet(dossier).artefacts;
  let entrees = [];
  try { entrees = fs.readdirSync(racine, { withFileTypes: true }); } catch { return []; }
  return entrees.filter((e) => !e.name.startsWith(".") && (e.isFile() || e.isDirectory())).map((e) => {
    const chemin = path.join(racine, e.name);
    return { nom: e.name, chemin, type: e.isDirectory() ? "dossier" : typeDe(e.name), vu: fs.statSync(chemin, { throwIfNoEntry: false })?.mtimeMs ?? 0 };
  }).sort((a, b) => b.vu - a.vu).map(({ vu, ...x }) => x);
}

// `project.json` se complete a la main : ses cles sont en anglais. La fenetre recoit les champs du protocole.
const ACTIF = "active";

// Le seul endroit qui cree `.berlioz/`. Sans effet s'il existe deja.
export function preparerProjet(dossier) {
  if (fs.existsSync(berliozDe(dossier))) return;
  fs.mkdirSync(path.join(berliozDe(dossier), "missions"), { recursive: true });
  ecrireJson(path.join(berliozDe(dossier), "project.json"), {
    name: path.basename(dossier), description: null, status: ACTIF, links: [], documents: [],
  });
  exclureDeGit(dossier);
}

// Fait une fois, a la creation du dossier : l'utilisateur peut retirer la ligne.
function exclureDeGit(dossier) {
  let exclusion;
  try {
    exclusion = path.resolve(dossier, execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], {
      cwd: dossier, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim());
  } catch {
    return; // pas un depot
  }
  let texte = "";
  try { texte = fs.readFileSync(exclusion, "utf8"); } catch { fs.mkdirSync(path.dirname(exclusion), { recursive: true }); }
  if (/^\/?\.berlioz\/?$/m.test(texte)) return;
  fs.appendFileSync(exclusion, `${texte && !texte.endsWith("\n") ? "\n" : ""}.berlioz/\n`);
}

// Toutes les missions, la plus recente d'abord.
function missions(dossier) {
  const racine = path.join(berliozDe(dossier), "missions");
  let noms = [];
  try { noms = fs.readdirSync(racine); } catch { return []; }
  return noms.flatMap((n) => {
    const fiche = path.join(racine, n, "mission.md");
    const faits = path.join(racine, n, "facts.json");
    let f = null;
    try { f = lireJson(faits); } catch { /* illisible : absente de la page */ }
    if (!f) return [];
    const vue = Math.max(...[fiche, faits].map((x) => fs.statSync(x, { throwIfNoEntry: false })?.mtimeMs ?? 0));
    const { titre, agent, etat, ouverte, close } = f;
    return [{ titre, agent, etat, ouverte, close, fiche, vue }];
  }).sort((a, b) => Date.parse(b.ouverte) - Date.parse(a.ouverte));
}

function resume(dossier) {
  const m = missions(dossier);
  return {
    nom: path.basename(dossier), dossier,
    missions_ouvertes: m.filter((x) => x.etat !== "close").length,
    derniere_activite: m.length ? heure(new Date(Math.max(...m.map((x) => x.vue)))) : null,
  };
}

// Tous les dossiers ou un agent peut s'ouvrir, projet de Berlioz ou pas encore.
function candidats(lieux) {
  const { dossier_projets, projets } = lireReglages(lieux);
  let freres = [];
  try { freres = fs.readdirSync(dossier_projets).filter((n) => !n.startsWith(".")).map((n) => path.join(dossier_projets, n)); } catch { /* non regle */ }
  return [...new Set([...freres, ...projets])].filter(estDossier);
}

export const nomsProjets = (lieux) => candidats(lieux).map((d) => path.basename(d));
const connus = (lieux) => candidats(lieux).filter((d) => estDossier(berliozDe(d)));

const git = (dossier, args) => new Promise((ok) => {
  execFile("git", args, { cwd: dossier, maxBuffer: 64 << 20, timeout: 10_000 }, (e, sortie) => ok(e ? null : sortie));
});

const LANGAGES = {
  JavaScript: "js mjs cjs jsx", TypeScript: "ts tsx mts cts", Python: "py", Rust: "rs", Go: "go", Java: "java", Kotlin: "kt kts",
  Swift: "swift", C: "c h", "C++": "cpp cc hpp cxx", "C#": "cs", Ruby: "rb", PHP: "php", Shell: "sh bash zsh", HTML: "html htm",
  CSS: "css scss sass less", SQL: "sql", Dart: "dart", Vue: "vue", Svelte: "svelte", Lua: "lua", TeX: "tex",
};
const PAR_EXTENSION = new Map(Object.entries(LANGAGES).flatMap(([l, e]) => e.split(" ").map((x) => [x, l])));

// `liste` : la sortie de `git ls-tree -r -l -z`. Parts en octets, les cinq premiers langages.
export function langages(liste) {
  const poids = new Map();
  for (const ligne of liste.split("\0")) {
    const [, taille, extension] = /^\S+ blob \S+\s+(\d+)\t.*\.([A-Za-z0-9]+)$/s.exec(ligne) ?? [];
    const l = PAR_EXTENSION.get(extension?.toLowerCase());
    if (l) poids.set(l, (poids.get(l) ?? 0) + Number(taille));
  }
  const total = [...poids.values()].reduce((a, b) => a + b, 0);
  return [...poids].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nom, p]) => ({ nom, pct: Math.round((100 * p) / total) }));
}

async function lireGit(dossier) {
  if (await git(dossier, ["rev-parse", "--git-dir"]) === null) return null;
  const [log, arbre] = await Promise.all([
    git(dossier, ["log", "-10", "--format=%h%x00%cI%x00%an%x00%s", "--", "."]), git(dossier, ["ls-tree", "-r", "-l", "-z", "HEAD"]),
  ]);
  return {
    commits: (log ?? "").split("\n").filter(Boolean).map((l) => {
      const [sha, quand, auteur, sujet] = l.split("\0");
      return { sha, heure: quand, auteur, sujet };
    }),
    langages: langages(arbre ?? ""),
  };
}

function documents(dossier, designes) {
  const chemins = designes.length ? designes : ["README.md", "CLAUDE.md"];
  return chemins.filter((d) => typeof d === "string").map((d) => ({ nom: path.basename(d), chemin: path.resolve(dossier, d) }))
    .filter((d) => d.chemin.startsWith(dossier + path.sep) && fs.existsSync(d.chemin));
}

const lireProjet = (dossier) => {
  const { description = null, status = ACTIF, links = [], documents: d = [] } = lireJson(path.join(berliozDe(dossier), "project.json"), {}) ?? {};
  return {
    description, etat: status === ACTIF ? "actif" : status, liens: (Array.isArray(links) ? links : []).map((l) => ({ nom: l?.name, url: l?.url })),
    documents: documents(dossier, Array.isArray(d) ? d : []),
  };
};

// Les fichiers que la page d'un projet montre, chacun avec le dossier dont il ne sort pas.
export const fichiersDesProjets = (lieux) => connus(lieux).flatMap((dossier) => {
  let cles = [];
  try { cles = lireProjet(dossier).documents; } catch { /* project.json illisible */ }
  return [
    ...cles.map((d) => ({ fichier: d.chemin, dossier })),
    ...missions(dossier).map((m) => ({ fichier: m.fiche, dossier: path.dirname(m.fiche) })),
    ...artefacts(dossier).map((a) => ({ fichier: a.chemin, dossier: fichiersProjet(dossier).artefacts, artefact: true })),
  ];
});

export const listerProjets = (lieux) => connus(lieux).map(resume)
  .sort((a, b) => (Date.parse(b.derniere_activite) || 0) - (Date.parse(a.derniere_activite) || 0) || a.nom.localeCompare(b.nom));

export function gestesProjets(lieux, emettre) {
  return {
    "projets.lister": () => listerProjets(lieux),
    "projet.lire": async (p) => {
      const dossier = dossierProjet(lieux, texte(p, "nom"));
      if (!estDossier(berliozDe(dossier))) throw new ErreurRequete(`${p.nom} isn't a Berlioz project yet. Add it first.`);
      const toutes = missions(dossier);
      const derniere = toutes.filter((m) => m.close).sort((a, b) => Date.parse(b.close) - Date.parse(a.close))[0];
      let reste = null;
      if (derniere) {
        try { reste = { agent: derniere.agent, lignes: resteAFaire(lireMission(fs.readFileSync(derniere.fiche, "utf8"))) }; } catch { /* fiche effacee */ }
      }
      return {
        ...resume(dossier), ...lireProjet(dossier),
        ou_en_est_on: lireOuEnEstOn(dossier), decisions: lireDecisions(lireTexte(fichiersProjet(dossier).decisions)), artefacts: artefacts(dossier),
        missions: toutes.map(({ vue, ...m }) => m), reste, git: await lireGit(dossier),
      };
    },
    "projet.creer": (p) => {
      let dossier = path.resolve(texte(p, "dossier"));
      if (!path.isAbsolute(p.dossier) || !estDossier(dossier)) throw new ErreurRequete("Berlioz can't find this folder. Choose one that exists, with its full path.");
      const nom = path.basename(dossier);
      // Par le chemin reel : un lien vers le dossier personnel est le dossier personnel.
      const vrai = fs.realpathSync(dossier);
      if (`${fs.realpathSync(os.homedir())}${path.sep}`.startsWith(vrai.endsWith(path.sep) ? vrai : vrai + path.sep) || nom.startsWith(".")) {
        throw new ErreurRequete(`${dossier} can't be a project: it is hidden, or it holds your whole home folder. Choose another folder.`);
      }
      const { dossier_projets, projets } = lireReglages(lieux);
      let deja = null;
      try { deja = dossierProjet(lieux, nom); } catch { /* nom libre */ }
      if (deja && fs.realpathSync(deja) !== vrai) throw new ErreurRequete(`Another project is already called ${nom}: ${deja}. Rename one of the two folders.`);
      // Le meme dossier, vu par un lien : il garde le chemin sous lequel Berlioz le connait.
      dossier = deja ?? dossier;
      preparerProjet(dossier);
      if (path.dirname(dossier) !== dossier_projets && !projets.includes(dossier)) {
        ecrireReglages(lieux, { projets: [...projets, dossier] });
        emettre("reglages.change", { reglages: lireReglages(lieux) });
      }
      emettre("projets.change", { projets: listerProjets(lieux) });
      return resume(dossier);
    },
  };
}
