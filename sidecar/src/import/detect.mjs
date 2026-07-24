// Detection et inventaire d'un setup Claude Code existant.
// LECTURE SEULE : ce module ne recoit qu'un accesseur readOnlySource, il
// n'a aucun moyen d'ecrire dans la source.

import path from "node:path";
import { magasinsMemoire, magasinsHarnaisSousProjets } from "./memoire.mjs";

/**
 * Ce que Roster sait reprendre, et ce qu'il ne sait pas (dit honnetement).
 *
 * `memory` a rejoint la liste le 23/07. Avant, la memoire n'etait NI dans
 * `supported` NI dans `unsupported` : elle n'etait ni reprise, ni declaree
 * non reprise. Une omission silencieuse est pire qu'un refus assume - le
 * refus se lit dans le rapport, l'omission ne se lit nulle part.
 *
 * `memory` ici veut dire : les magasins du DOSSIER SOURCE lui-meme. Ceux que
 * le harnais tient pour ses SOUS-PROJETS ne partent pas, et sont enumeres
 * dans `unsupported` a l'inventaire (24/07) - meme regle, un cran plus loin.
 */
export const SUPPORT = {
  supported: [
    "CLAUDE.md",
    "skills",
    "agents",
    "commands",
    "settings",
    "mcp",
    "memory",
  ],
  unsupported: ["hooks", "plugins", "statusline", "output-styles"],
};

function readJsonSafe(src, rel) {
  try {
    return src.readJson(rel);
  } catch (e) {
    return { __error: String(e?.message || e) };
  }
}

function listMarkdownDir(src, rel) {
  if (!src.isDir(rel)) return [];
  const out = [];
  for (const name of src.list(rel)) {
    const child = path.posix.join(rel, name);
    if (src.isDir(child)) {
      // skill en dossier : SKILL.md attendu a l'interieur
      if (src.exists(path.posix.join(child, "SKILL.md"))) {
        out.push({ name, kind: "dir", entry: path.posix.join(child, "SKILL.md") });
      } else {
        out.push({ name, kind: "dir", entry: null });
      }
    } else if (name.endsWith(".md")) {
      out.push({ name: name.replace(/\.md$/, ""), kind: "file", entry: child });
    }
  }
  return out;
}

/**
 * Inventorie un dossier. Retourne toujours un objet exploitable, meme quand
 * rien n'est trouve (`is_claude_setup: false`).
 */
export function inventory(src, { home } = {}) {
  const optsMem = home ? { home } : {};
  const found = [];
  const ignored = [];
  const unsupported = [];

  const hasClaudeMd = src.exists("CLAUDE.md");
  const hasDotClaude = src.isDir(".claude");
  const isSetup = hasClaudeMd || hasDotClaude;

  const inv = {
    root: src.root,
    is_claude_setup: isSetup,
    claude_md: null,
    skills: [],
    agents: [],
    commands: [],
    settings: null,
    mcp: null,
    model: null,
    memory: [],
    memory_sous_projets: [],
    found,
    ignored,
    unsupported,
  };
  if (!isSetup) return inv;

  if (hasClaudeMd) {
    const text = src.read("CLAUDE.md");
    inv.claude_md = { path: "CLAUDE.md", bytes: Buffer.byteLength(text), text };
    found.push(`CLAUDE.md (${Math.round(Buffer.byteLength(text) / 1024)} Ko)`);
  } else {
    ignored.push("CLAUDE.md absent : l'agent importe n'aura pas d'instructions");
  }

  if (hasDotClaude) {
    inv.skills = listMarkdownDir(src, ".claude/skills");
    if (inv.skills.length) found.push(`${inv.skills.length} skill(s)`);
    inv.agents = listMarkdownDir(src, ".claude/agents");
    if (inv.agents.length) found.push(`${inv.agents.length} sous-agent(s)`);
    inv.commands = listMarkdownDir(src, ".claude/commands");
    if (inv.commands.length) found.push(`${inv.commands.length} commande(s)`);

    for (const f of ["settings.json", "settings.local.json"]) {
      const rel = `.claude/${f}`;
      if (!src.exists(rel)) continue;
      const data = readJsonSafe(src, rel);
      if (data.__error) {
        ignored.push(`${rel} illisible : ${data.__error}`);
        continue;
      }
      inv.settings = { ...(inv.settings ?? {}), [f]: data };
      found.push(rel);
      if (data.model && !inv.model) inv.model = data.model;

      // PERMISSIONS : jamais reprises. Decision Jarvis 2026-07-20, et la
      // raison est de securite, pas de commodite : une allow rule de
      // settings court-circuite silencieusement les gates de permission
      // (constate le matin meme sur canUseTool). Importer les permissions
      // d'un setup existant pourrait donc neutraliser le centre
      // d'approbation sans que personne le voie. Refus par defaut ASSUME.
      const perms = data.permissions ?? {};
      const counts = ["allow", "deny", "ask"]
        .map((k) => (Array.isArray(perms[k]) ? `${perms[k].length} ${k}` : null))
        .filter(Boolean);
      if (counts.length) {
        inv.permissions_not_imported = {
          file: rel,
          allow: perms.allow ?? [],
          deny: perms.deny ?? [],
          ask: perms.ask ?? [],
        };
        unsupported.push(
          `permissions de ${rel} (${counts.join(", ")}) : NON REPRISES par ` +
            `securite. Une allow rule peut court-circuiter le centre ` +
            `d'approbation de Roster. Elles peuvent etre recreees en regles ` +
            `d'approbation apres revue.`
        );
      }
      // signale ce qu'on ne sait pas reprendre, sans faire semblant
      if (data.hooks)
        unsupported.push(
          `hooks de ${rel} (${Object.keys(data.hooks).join(", ")}) : non repris, Roster n'execute pas les hooks Claude Code`
        );
      if (data.enabledPlugins)
        unsupported.push(
          `plugins actives dans ${rel} (${Object.keys(data.enabledPlugins).length}) : non repris`
        );
      if (data.statusLine) unsupported.push(`statusLine de ${rel} : non repris`);
      if (data.outputStyle) unsupported.push(`outputStyle de ${rel} : non repris`);
    }

    if (src.isDir(".claude/hooks")) {
      unsupported.push(
        `.claude/hooks/ (${src.list(".claude/hooks").length} fichier(s)) : non repris`
      );
    }
  }

  // MEMOIRE : deux magasins possibles, distincts (cf import/memoire.mjs).
  // Sans cette detection, un agent importe demarrait AMNESIQUE et rien dans
  // le rapport ne le disait.
  inv.memory = magasinsMemoire(src.root, optsMem);
  for (const m of inv.memory) {
    const ou = m.origine === "harnais" ? "harnais Claude Code" : "convention projet";
    found.push(
      `memoire ${m.origine} : ${m.notes} note(s)${m.index ? " + index MEMORY.md" : ", SANS index"} (${ou}, ${m.dir})`
    );
    if (!m.index) {
      // L'index est ce qui est injecte au demarrage de session. Sans lui, les
      // notes sont copiees mais rien ne les ANNONCE a l'agent.
      ignored.push(
        `magasin memoire ${m.origine} sans MEMORY.md : ses notes seront copiees ` +
          `mais aucun index ne sera injecte au demarrage de session.`
      );
    }
  }
  if (!inv.memory.length) {
    ignored.push(
      "aucune memoire trouvee : l'agent importe demarrera sans memoire procedurale."
    );
  }

  // MAGASINS HARNAIS DES SOUS-PROJETS. Le harnais en tient un par dossier de
  // travail : une source comme ~/projets en a un pour elle-meme (repris) et un
  // par sous-projet ou une session a tourne (jamais repris). magasinsMemoire ne
  // regarde que l'encodage de la racine, donc ceux-la sortaient du rapport sans
  // un mot. On les ENUMERE : l'omission silencieuse est ce que ce lot repare,
  // la reproduire un cran plus loin serait le meme mensonge deplace.
  inv.memory_sous_projets = magasinsHarnaisSousProjets(src.root, optsMem);
  if (inv.memory_sous_projets.length) {
    const total = inv.memory_sous_projets.reduce((a, m) => a + m.notes, 0);
    unsupported.push(
      `${inv.memory_sous_projets.length} magasin(s) de memoire harnais de ` +
        `SOUS-PROJETS (${total} note(s) au total) : NON REPRIS. L'import ne ` +
        `transporte que le magasin du dossier source lui-meme. Detail ci-dessous.`
    );
    for (const m of inv.memory_sous_projets) {
      unsupported.push(
        `  memoire harnais de "${m.sous_projet}" : ${m.notes} note(s)` +
          `${m.index ? " + index MEMORY.md" : ", SANS index"} (${m.dir}) : ` +
          `NON REPRISE` +
          (m.chemin_confirme
            ? "."
            : ` (chemin de travail NON CONFIRME : l'encodage du harnais est a ` +
              `sens unique, ce magasin peut appartenir a un dossier voisin ` +
              `plutot qu'a un sous-projet de la source).`)
      );
    }
  }

  // MCP : .mcp.json a la racine, ou mcpServers dans les settings
  if (src.exists(".mcp.json")) {
    const data = readJsonSafe(src, ".mcp.json");
    if (data.__error) {
      ignored.push(`.mcp.json illisible : ${data.__error}`);
    } else {
      inv.mcp = data.mcpServers ?? data;
      found.push(`.mcp.json (${Object.keys(inv.mcp).length} serveur(s))`);
    }
  }
  for (const key of Object.keys(inv.settings ?? {})) {
    const s = inv.settings[key];
    if (s?.mcpServers) {
      inv.mcp = { ...(inv.mcp ?? {}), ...s.mcpServers };
      found.push(`mcpServers de ${key}`);
    }
  }

  return inv;
}

/** Rapport lisible. Ne masque JAMAIS ce qui n'a pas ete repris. */
export function formatReport(inv, { mode, agentSlug } = {}) {
  const lines = [];
  if (!inv.is_claude_setup) {
    return [
      `Aucun setup Claude Code detecte dans ${inv.root}.`,
      "",
      "Attendu : un fichier CLAUDE.md ou un dossier .claude/.",
      "Aucun agent n'a ete cree.",
    ].join("\n");
  }
  lines.push(`Setup Claude Code detecte : ${inv.root}`);
  if (agentSlug) lines.push(`Agent Roster : ${agentSlug} (mode ${mode})`);
  lines.push("");
  lines.push("REPRIS :");
  for (const f of inv.found) lines.push(`  - ${f}`);
  if (!inv.found.length) lines.push("  (rien)");

  if (inv.unsupported.length) {
    lines.push("");
    lines.push("NON REPRIS (non supporte par Roster) :");
    for (const u of inv.unsupported) lines.push(`  - ${u}`);
  }
  if (inv.ignored.length) {
    lines.push("");
    lines.push("IGNORE :");
    for (const i of inv.ignored) lines.push(`  - ${i}`);
  }
  if (inv.mcp) {
    const names = Object.keys(inv.mcp);
    lines.push("");
    lines.push(
      `MCP declares (${names.length}) : ${names.join(", ")}.`,
      "  Un serveur MCP EXECUTE une commande dans la session de l'agent. Aucun",
      "  de ceux-ci ne demarrera tant que l'ensemble n'aura pas ete montre et",
      "  valide en une fois. Verifier les commandes et les jetons avant.",
      "  Mesure du 24/07 : sans cette retenue, un .mcp.json apporte par le",
      "  dossier demarre ses serveurs ~3 s apres le montage, et un MCP declare",
      "  en frontmatter d'un sous-agent demarre a la premiere invocation."
    );
  }
  if (inv.memory?.length) {
    lines.push("");
    lines.push(`MEMOIRE (${inv.memory.length} magasin(s)) :`);
    for (const m of inv.memory) {
      const cible =
        m.origine === "harnais"
          ? "copie dans memory/ (magasin injecte au demarrage)"
          : "copie dans memory/projet/ (magasin de convention, non injecte)";
      lines.push(`  - ${m.origine} : ${m.notes} note(s), ${m.dir}`);
      lines.push(`    ${mode === "reference" ? "non copiee (mode reference)" : cible}`);
      if (!m.dans_la_source) {
        // Ramener des fichiers venus d'ailleurs sans le dire serait une
        // surprise : meme regle que les liens symboliques suivis.
        lines.push(
          "    HORS du dossier source : lu par un accesseur lecture seule dedie,",
          "    chemin derive de la source, jamais fourni par l'appelant."
        );
      }
      if (!m.index) lines.push("    SANS MEMORY.md : rien ne sera injecte au demarrage.");
    }
  } else {
    lines.push("");
    lines.push(
      "MEMOIRE : aucune trouvee. L'agent importe demarrera sans memoire",
      "  procedurale (ni index injecte, ni notes a ouvrir)."
    );
  }
  // Sans ce rappel, la section MEMOIRE se lirait comme un inventaire complet
  // alors qu'elle ne couvre que ce qui est repris.
  if (inv.memory_sous_projets?.length) {
    const total = inv.memory_sous_projets.reduce((a, m) => a + m.notes, 0);
    lines.push("");
    lines.push(
      `  + ${inv.memory_sous_projets.length} magasin(s) harnais de sous-projets`,
      `  (${total} note(s)) NON REPRIS - enumeres en section NON REPRIS :`,
      `  ${inv.memory_sous_projets.map((m) => `${m.sous_projet} (${m.notes})`).join(", ")}.`
    );
  }
  if (inv.permissions_not_imported) {
    const p = inv.permissions_not_imported;
    lines.push("");
    lines.push(
      `PERMISSIONS NON REPRISES (${p.file}) :`,
      `  ${p.allow.length} allow, ${p.deny.length} deny, ${p.ask.length} ask.`,
      "  Refus par defaut assume : dans Roster, le modele de permission est",
      "  le centre d'approbation. Reprendre des allow rules pourrait le",
      "  court-circuiter silencieusement. A recreer en regles d'approbation",
      "  apres revue, si necessaire."
    );
  }
  lines.push("");
  lines.push("La source n'a PAS ete modifiee.");
  return lines.join("\n");
}
