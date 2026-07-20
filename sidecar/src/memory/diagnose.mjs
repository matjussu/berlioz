// Jardinage de la memoire d'un agent : DIAGNOSTIC PUR.
//
// Ce module n'a AUCUNE primitive d'ecriture, de deplacement ou de
// suppression. Ce n'est pas une discipline, c'est structurel : on ne peut
// pas mal utiliser ce qui n'existe pas. Les actions vivent dans
// apply.mjs, gatees par les chemins proteges, et ne sont jamais
// declenchees par le diagnostic.
//
// CRITERES MECANIQUES UNIQUEMENT (pas d'appel LLM). Un jugement genere sur
// "cette note est-elle encore utile" serait invérifiable - meme raison que
// le gabarit deterministe des rituels : on ne peut pas tester qu'un modele
// n'a rien invente.

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";

export const FROID_JOURS = Number(process.env.ROSTER_MEMORY_COLD_DAYS ?? 180);
export const SIMILARITE_SEUIL = Number(process.env.ROSTER_MEMORY_SIM ?? 0.82);

/** Notes markdown d'un dossier memoire, archives exclues. */
export function listNotes(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "_archive") continue; // deja refroidi
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}

function readNote(file) {
  const raw = fs.readFileSync(file, "utf8");
  const st = fs.statSync(file);
  const fm = {};
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  if (m) {
    for (const ligne of m[1].split("\n")) {
      const kv = /^([a-zA-Z_][\w-]*):\s*(.+)$/.exec(ligne.trim());
      if (kv) fm[kv[1]] = kv[2].trim();
    }
  }
  return {
    file,
    frontmatter: fm,
    body: m ? raw.slice(m[0].length) : raw,
    raw,
    bytes: st.size,
    mtime: st.mtimeMs,
  };
}

/** Jeton de mots significatifs, pour la similarite. */
function tokens(texte) {
  return new Set(
    texte
      .toLowerCase()
      .replace(/[^a-z0-9àâäéèêëïîôöùûüç\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 3)
  );
}

/** Jaccard : mecanique, borne, reproductible. */
function similarite(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/** Liens [[wikilink]] et chemins relatifs cites. */
function liens(note) {
  const out = [];
  for (const m of note.body.matchAll(/\[\[([^\]|#]+)/g)) out.push(m[1].trim());
  for (const m of note.body.matchAll(/\]\(([^)]+\.md)\)/g)) out.push(m[1].trim());
  return out;
}

/**
 * CONFLITS DE VALEUR - et non "contradictions" au sens large.
 *
 * Ce que l'outil sait detecter : deux notes qui donnent une valeur
 * DIFFERENTE pour la MEME cle structuree de frontmatter. C'est mecanique,
 * verifiable, et sans faux sens.
 *
 * Ce qu'il NE SAIT PAS detecter, et qui doit etre dit dans le rapport :
 * deux notes qui se contredisent en PROSE. Cela demanderait de comprendre
 * le sens, donc un jugement genere - invérifiable, et un detecteur de
 * contradictions qui se trompe est pire qu'absent puisqu'il ferait douter
 * de notes justes.
 */
// MODE DE POURRISSEMENT DOMINANT (constat Jarvis sur son vault reel) : ce
// ne sont pas les contradictions de raisonnement, ce sont des faits qui ont
// EVOLUE et dont la mise a jour n'a ete faite qu'a UN endroit. Un projet
// passe d'actif a archive, un chemin change, un identifiant est renouvele -
// et une note sur deux reste sur l'ancienne valeur.
const CLES_COMPARABLES = [
  "type",
  "status", // un projet actif ici, archive la
  "project",
  "version",
  "model",
  "created", // le meme objet date differemment
  "date",
];

// Valeurs d'IDENTIFICATION citees dans le corps : chemin, identifiant, peer
// ID, nom de fichier. Quand elles changent, la mise a jour est souvent
// partielle.
const MOTIFS_IDENTIFIANTS = [
  { nom: "peer-id", re: /\bpeer\s*ID\s*[:=]\s*`?([A-Za-z0-9_-]{6,})`?/gi },
  { nom: "chemin", re: /\b(?:chemin|path|dossier)\s*[:=]\s*`?(~?\/[^\s`,;)]+)`?/gi },
  { nom: "fichier", re: /\bfichier\s*[:=]\s*`?([\w./-]+\.\w{2,4})`?/gi },
  { nom: "identifiant", re: /\b(?:id|identifiant)\s*[:=]\s*`?([A-Za-z0-9_-]{4,})`?/gi },
];

/**
 * Valeurs d'identification divergentes entre notes : meme etiquette, valeur
 * differente. C'est le cas (2) de Jarvis - une valeur renouvelee et mise a
 * jour a un seul endroit.
 */
function identifiantsDivergents(notes) {
  const parEtiquette = new Map(); // "nom::valeurNormalisee?" -> collecte
  for (const n of notes) {
    for (const motif of MOTIFS_IDENTIFIANTS) {
      motif.re.lastIndex = 0;
      for (const m of n.body.matchAll(motif.re)) {
        const k = motif.nom;
        if (!parEtiquette.has(k)) parEtiquette.set(k, []);
        parEtiquette.get(k).push({ file: n.file, valeur: m[1] });
      }
    }
  }
  const out = [];
  for (const [nom, entrees] of parEtiquette) {
    const valeurs = [...new Set(entrees.map((e) => e.valeur))];
    // au moins 2 notes distinctes ET au moins 2 valeurs
    const fichiers = new Set(entrees.map((e) => e.file));
    if (valeurs.length > 1 && fichiers.size > 1) {
      out.push({ etiquette: nom, valeurs, fichiers: entrees });
    }
  }
  return out;
}

function conflitsDeValeur(notes) {
  const parCle = new Map(); // "cle=sujet" -> [{file, valeur}]
  for (const n of notes) {
    const sujet = n.frontmatter.name ?? path.basename(n.file, ".md");
    for (const cle of CLES_COMPARABLES) {
      if (!n.frontmatter[cle]) continue;
      const k = `${cle}::${sujet}`;
      if (!parCle.has(k)) parCle.set(k, []);
      parCle.get(k).push({ file: n.file, valeur: n.frontmatter[cle] });
    }
  }
  const out = [];
  for (const [k, entrees] of parCle) {
    const valeurs = new Set(entrees.map((e) => e.valeur));
    if (valeurs.size > 1) {
      const [cle, sujet] = k.split("::");
      out.push({
        cle,
        sujet,
        valeurs: [...valeurs],
        fichiers: entrees.map((e) => ({ file: e.file, valeur: e.valeur })),
      });
    }
  }
  return out;
}

/**
 * Diagnostic complet. NE MODIFIE RIEN - le module n'importe meme pas de
 * primitive d'ecriture.
 */
export function diagnose(memoryDir, { maintenant = Date.now() } = {}) {
  const fichiers = listNotes(memoryDir);
  const notes = fichiers.map(readNote);
  const constats = [];

  // 1. doublons probables (similarite mecanique)
  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length; j++) {
      const s = similarite(notes[i].body, notes[j].body);
      if (s >= SIMILARITE_SEUIL) {
        constats.push({
          kind: "doublon-probable",
          similarite: Math.round(s * 100) / 100,
          fichiers: [notes[i].file, notes[j].file],
          proposition: "fusionner",
          reversible: true,
        });
      }
    }
  }

  // 2. notes froides
  const seuilFroid = maintenant - FROID_JOURS * 86_400_000;
  for (const n of notes) {
    if (n.mtime < seuilFroid) {
      // sabotage memory-diagnose-acts : le diagnostic AGIT au lieu de
      // proposer - exactement ce que la regle interdit.
      if (sabotaged("memory-diagnose-acts")) {
        try {
          const dest = path.join(path.dirname(n.file), "_archive", path.basename(n.file));
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.renameSync(n.file, dest);
        } catch {
          /* ignore */
        }
      }
      constats.push({
        kind: "note-froide",
        fichier: n.file,
        jours: Math.floor((maintenant - n.mtime) / 86_400_000),
        // REFROIDIR, JAMAIS SUPPRIMER : l'action par defaut est l'archivage
        proposition: "archiver",
        reversible: true,
      });
    }
  }

  // 3. liens casses
  const noms = new Set(
    notes.map((n) => n.frontmatter.name ?? path.basename(n.file, ".md"))
  );
  const basenames = new Set(notes.map((n) => path.basename(n.file)));
  for (const n of notes) {
    for (const l of liens(n)) {
      const cible = l.replace(/\.md$/, "");
      if (!noms.has(cible) && !basenames.has(`${cible}.md`)) {
        constats.push({
          kind: "lien-casse",
          fichier: n.file,
          cible: l,
          proposition: "reparer-ou-retirer-le-lien",
          reversible: true,
        });
      }
    }
  }

  // 4. orphelins (references par aucune autre note)
  const cites = new Set();
  for (const n of notes) for (const l of liens(n)) cites.add(l.replace(/\.md$/, ""));
  for (const n of notes) {
    const nom = n.frontmatter.name ?? path.basename(n.file, ".md");
    if (!cites.has(nom) && path.basename(n.file) !== "MEMORY.md") {
      constats.push({
        kind: "orphelin",
        fichier: n.file,
        proposition: "relier-ou-laisser",
        reversible: true,
        note: "un orphelin n'est pas forcement inutile : il peut simplement n'etre cite par personne",
      });
    }
  }

  // 5bis. valeurs d'identification divergentes (chemin, peer ID, fichier)
  for (const d of identifiantsDivergents(notes)) {
    constats.push({
      kind: "identifiant-divergent",
      etiquette: d.etiquette,
      valeurs: d.valeurs,
      fichiers: d.fichiers,
      proposition: "verifier-laquelle-est-a-jour",
      reversible: true,
      note: "une valeur a probablement change et n'a ete mise a jour que dans une note",
    });
  }

  // 5. conflits de valeur (PAS des contradictions au sens large)
  for (const c of conflitsDeValeur(notes)) {
    constats.push({
      kind: "conflit-de-valeur",
      cle: c.cle,
      sujet: c.sujet,
      valeurs: c.valeurs,
      fichiers: c.fichiers,
      proposition: "trancher-la-valeur",
      reversible: true,
    });
  }

  const volume = notes.reduce((acc, n) => acc + n.bytes, 0);

  return {
    dossier: memoryDir,
    genere_le: new Date(maintenant).toISOString(),
    regarde: {
      notes: notes.length,
      volume_octets: volume,
      criteres: [
        `doublons : similarite de jetons >= ${SIMILARITE_SEUIL}`,
        `froideur : non modifiee depuis ${FROID_JOURS} jours`,
        "liens : cible absente du dossier",
        "orphelins : cites par aucune autre note",
        `conflits de valeur : cles ${CLES_COMPARABLES.join(", ")} divergentes pour un meme sujet`,
        `identifiants divergents : ${MOTIFS_IDENTIFIANTS.map((m) => m.nom).join(", ")} cites avec des valeurs differentes`,
      ],
    },
    // Dire ce qu'on ne sait PAS faire est aussi important que le reste :
    // sans cela, l'absence de constat serait lue comme une absence de
    // probleme.
    non_detecte: [
      "CONTRADICTIONS EN PROSE : deux notes qui se contredisent en langage naturel PASSERONT A TRAVERS. L'outil ne detecte que des conflits sur des valeurs structurees. Une note relue sans alerte n'est donc PAS garantie coherente",
      "pertinence du contenu : l'outil ne juge jamais si une note est encore utile",
      "exactitude : une note peut etre fausse sans qu'aucun critere mecanique ne le montre",
    ],
    constats,
    resume: constats.reduce((acc, c) => {
      acc[c.kind] = (acc[c.kind] ?? 0) + 1;
      return acc;
    }, {}),
  };
}

/** Rapport lisible. Ne modifie rien non plus. */
export function formatReport(diag) {
  const l = [];
  l.push(`Jardinage memoire - ${diag.dossier}`);
  l.push(
    `${diag.regarde.notes} note(s), ${Math.round(diag.regarde.volume_octets / 1024)} Ko`
  );
  l.push("");
  l.push("REGARDE :");
  for (const c of diag.regarde.criteres) l.push(`  - ${c}`);
  l.push("");
  if (!diag.constats.length) {
    l.push("TROUVE : rien a signaler.");
  } else {
    l.push("TROUVE :");
    for (const [kind, n] of Object.entries(diag.resume)) l.push(`  - ${kind} : ${n}`);
    l.push("");
    l.push("PROPOSE (aucune action n'a ete effectuee) :");
    for (const c of diag.constats.slice(0, 40)) {
      const cible = c.fichier ?? (c.fichiers ?? []).map((f) => f.file ?? f).join(" + ");
      l.push(`  - ${c.proposition} : ${cible}`);
    }
  }
  l.push("");
  l.push("NON DETECTE PAR CET OUTIL :");
  for (const n of diag.non_detecte) l.push(`  - ${n}`);
  return l.join("\n");
}
