// Import d'un setup Claude Code en agent Roster.
//
// Deux modes :
//   copy      : le contenu est COPIE dans le workspace Roster, l'agent vit
//               sa vie, la source reste intacte (mode par defaut).
//   reference : l'agent Roster travaille DANS le dossier existant. Les
//               fichiers sont alors partages avec la session Claude Code
//               d'origine. REFUSE si la cible est un setup protege.
//
// Toute ecriture passe par assertWritable : rien ne sort du workspace.

import fs from "node:fs";
import path from "node:path";
import {
  readOnlySource,
  assertWritable,
  isProtectedExplicit,
  fingerprintSetup,
} from "./safety.mjs";
import { inventory, formatReport } from "./detect.mjs";

/**
 * Copie un arbre. Les liens symboliques sont SUIVIS (un setup qui symlinke
 * ses skills doit les retrouver dans la copie) et chaque lien rencontre est
 * SIGNALE : le silence sur un lien est interdit, l'utilisateur doit savoir
 * que du contenu vient d'ailleurs. Un lien casse n'interrompt pas l'import,
 * il est signale et ignore.
 *
 * @param {object[]} symlinks accumulateur de signalements
 */
function copyTree(srcAbs, destAbs, { writeRoot, emit, skip = () => false, symlinks, base }) {
  let lst;
  try {
    lst = fs.lstatSync(srcAbs);
  } catch (e) {
    symlinks.push({
      path: path.relative(base, srcAbs),
      kind: "illisible",
      detail: String(e?.code || e),
      copied: false,
    });
    return;
  }

  if (lst.isSymbolicLink()) {
    let target = "";
    try {
      target = fs.readlinkSync(srcAbs);
    } catch {
      /* illisible : signale plus bas comme casse */
    }
    let st;
    try {
      st = fs.statSync(srcAbs); // suit le lien
    } catch {
      symlinks.push({
        path: path.relative(base, srcAbs),
        kind: "lien casse",
        target,
        copied: false,
      });
      return; // ne fait PAS planter l'import
    }
    symlinks.push({
      path: path.relative(base, srcAbs),
      kind: st.isDirectory() ? "lien vers dossier" : "lien vers fichier",
      target,
      copied: true,
    });
    // suite du traitement sur la CIBLE (contenu reellement copie)
  }

  let st;
  try {
    st = fs.statSync(srcAbs);
  } catch {
    return;
  }

  if (st.isDirectory()) {
    assertWritable(destAbs, { writeRoot, emit });
    fs.mkdirSync(destAbs, { recursive: true });
    for (const name of fs.readdirSync(srcAbs)) {
      if (skip(name)) continue;
      copyTree(path.join(srcAbs, name), path.join(destAbs, name), {
        writeRoot,
        emit,
        skip,
        symlinks,
        base,
      });
    }
  } else if (st.isFile()) {
    assertWritable(destAbs, { writeRoot, emit });
    fs.mkdirSync(path.dirname(destAbs), { recursive: true });
    fs.copyFileSync(srcAbs, destAbs);
  }
}

/**
 * @param {object} opts
 * @param {string} opts.sourceDir dossier a importer (jamais modifie)
 * @param {string} opts.slug slug de l'agent Roster a creer
 * @param {"copy"|"reference"} opts.mode
 * @param {string} opts.workspaceDir racine Roster (SEULE zone d'ecriture)
 * @param {(evt: string, params: object) => void} [opts.emit]
 * @param {boolean} [opts.dryRun] inventaire seul, aucune ecriture
 */
export function importSetup({
  sourceDir,
  slug,
  mode = "copy",
  workspaceDir,
  emit,
  dryRun = false,
}) {
  if (!["copy", "reference"].includes(mode))
    throw new Error(`mode inconnu: ${mode} (attendu copy ou reference)`);

  const src = readOnlySource(sourceDir);
  if (!fs.existsSync(src.root))
    throw new Error(`dossier introuvable: ${sourceDir}`);

  // Empreinte AVANT : sert de preuve d'immuabilite (I3).
  const before = fingerprintSetup(src.root);

  const inv = inventory(src);
  if (!inv.is_claude_setup) {
    return {
      imported: false,
      reason: "aucun setup Claude Code detecte",
      inventory: inv,
      report: formatReport(inv),
      fingerprint_before: before.digest,
      fingerprint_after: fingerprintSetup(src.root).digest,
    };
  }

  // Le mode reference ferait travailler un agent Roster DANS la source.
  // Sur un setup de production, c'est refuse - pas seulement deconseille.
  if (mode === "reference" && isProtectedExplicit(src.root)) {
    const err = new Error(
      `mode reference refuse sur "${src.root}" : ce setup est protege ` +
        `(agent de production). Utiliser le mode copie.`
    );
    emit?.("import.reference-refused", { source: src.root });
    throw err;
  }

  if (dryRun) {
    return {
      imported: false,
      dry_run: true,
      inventory: inv,
      report: formatReport(inv, { mode, agentSlug: slug }),
      fingerprint_before: before.digest,
      fingerprint_after: fingerprintSetup(src.root).digest,
    };
  }

  const agentDir = path.join(workspaceDir, "agents", slug);
  assertWritable(agentDir, { writeRoot: workspaceDir, emit });
  fs.mkdirSync(agentDir, { recursive: true });

  const warnings = [];
  const symlinks = [];

  if (mode === "copy") {
    if (inv.claude_md) {
      const dest = path.join(agentDir, "CLAUDE.md");
      assertWritable(dest, { writeRoot: workspaceDir, emit });
      fs.copyFileSync(src.abs("CLAUDE.md"), dest);
    }
    for (const sub of ["skills", "agents", "commands"]) {
      const rel = `.claude/${sub}`;
      if (!src.isDir(rel)) continue;
      copyTree(src.abs(rel), path.join(agentDir, ".claude", sub), {
        writeRoot: workspaceDir,
        emit,
        // les hooks ne sont pas repris : ne pas les copier evite de laisser
        // croire qu'ils s'executeront
        skip: (name) => name === "hooks",
        symlinks,
        base: src.root,
      });
    }
    const broken = symlinks.filter((s) => !s.copied);
    const followed = symlinks.filter((s) => s.copied);
    if (followed.length)
      warnings.push(
        `${followed.length} lien(s) symbolique(s) suivi(s) a la copie : ` +
          followed.map((s) => `${s.path} -> ${s.target}`).join(", ") +
          `. Le contenu a ete copie, la copie ne restera pas synchronisee ` +
          `avec la cible d'origine.`
      );
    if (broken.length)
      warnings.push(
        `${broken.length} lien(s) symbolique(s) CASSE(S), non copie(s) : ` +
          broken.map((s) => `${s.path} -> ${s.target ?? "?"}`).join(", ") +
          `. Ce contenu est ABSENT de l'agent importe.`
      );
  } else {
    // reference : rien n'est copie, l'agent pointe la source
    warnings.push(
      "Mode reference : l'agent Roster travaille DANS le dossier d'origine. " +
        "Les fichiers sont partages avec la session Claude Code existante ; " +
        "des modifications simultanees peuvent se marcher dessus."
    );
  }

  // agent.json : la config Roster de l'agent importe
  const meta = {
    slug,
    name: slug,
    description: `Importe depuis ${src.root} (mode ${mode})`,
    allowed_tools: ["Read", "Glob", "Grep"],
    last_session_id: null,
    created: new Date().toISOString(),
    imported_from: src.root,
    import_mode: mode,
    // en mode reference, la session travaille dans la source
    working_dir: mode === "reference" ? src.root : agentDir,
    mcp_declared: inv.mcp ? Object.keys(inv.mcp) : [],
    model: inv.model ?? null,
  };
  const metaPath = path.join(agentDir, "agent.json");
  assertWritable(metaPath, { writeRoot: workspaceDir, emit });
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n");

  // Config MCP recopiee mais NON activee : demarrer des serveurs tiers a
  // l'insu de l'utilisateur serait une mauvaise surprise.
  if (inv.mcp) {
    const mcpPath = path.join(agentDir, "mcp-imported.json");
    assertWritable(mcpPath, { writeRoot: workspaceDir, emit });
    fs.writeFileSync(
      mcpPath,
      JSON.stringify({ mcpServers: inv.mcp, activated: false }, null, 2) + "\n"
    );
    warnings.push(
      `${Object.keys(inv.mcp).length} serveur(s) MCP declares mais NON actives : ` +
        `verifier commandes et jetons avant activation.`
    );
  }

  const report = formatReport(inv, { mode, agentSlug: slug });
  const after = fingerprintSetup(src.root);
  const untouched = before.digest === after.digest;
  if (!untouched) {
    emit?.("security.source-modified", {
      source: src.root,
      before: before.digest,
      after: after.digest,
    });
  }

  return {
    imported: true,
    slug,
    mode,
    agent_dir: agentDir,
    working_dir: meta.working_dir,
    inventory: {
      found: inv.found,
      unsupported: inv.unsupported,
      ignored: inv.ignored,
      mcp: meta.mcp_declared,
    },
    warnings: [...warnings, ...inv.unsupported.map((u) => `Non repris : ${u}`)],
    report,
    source_untouched: untouched,
    fingerprint_before: before.digest,
    fingerprint_after: after.digest,
  };
}
