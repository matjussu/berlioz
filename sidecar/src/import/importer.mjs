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
import { dossierMemoireHarnais } from "./memoire.mjs";
import { declarer, FICHIER as FICHIER_MCP } from "../mcp/declares.mjs";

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

  // Le magasin de memoire du harnais vit HORS du dossier source quand celui-ci
  // n'est pas le HOME (~/.claude/projects/<cwd encode>/memory). On le fait
  // entrer dans le perimetre de l'empreinte : sans cela, la preuve
  // "source intacte" ne couvrirait pas ce qu'on lit et copie desormais.
  const memoireHorsSource = dossierMemoireHarnais(src.root);
  const fpOpts = {
    extraPaths: memoireHorsSource ? [memoireHorsSource] : [],
  };

  // Empreinte AVANT : sert de preuve d'immuabilite (I3).
  const before = fingerprintSetup(src.root, fpOpts);

  const inv = inventory(src);
  if (!inv.is_claude_setup) {
    return {
      imported: false,
      reason: "aucun setup Claude Code detecte",
      inventory: inv,
      report: formatReport(inv),
      fingerprint_before: before.digest,
      fingerprint_after: fingerprintSetup(src.root, fpOpts).digest,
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
      fingerprint_after: fingerprintSetup(src.root, fpOpts).digest,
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
    // MEMOIRE. Les magasins restent SEPARES et etiquetes : sur un setup reel
    // (Claudette) les deux portent chacun un MEMORY.md, et une fusion a plat
    // en ecraserait un par l'autre sans que personne le voie. Le magasin
    // injecte au demarrage prend la racine memory/ ; l'autre va dans un
    // sous-dossier, ou le jardinage (memory/diagnose.mjs) le voit quand meme
    // puisque sa marche est recursive.
    const seulMagasin = inv.memory.length === 1;
    for (const m of inv.memory) {
      let sous = "memory";
      if (!seulMagasin && m.origine === "projet") {
        // Le magasin injecte est deja pose a la racine. Si celui-ci portait
        // deja un dossier "projet", on ne se pose pas dessus : on prend un
        // nom libre et on le DIT. Ecraser des notes en silence pour gagner un
        // nom serait la perte de memoire qu'on est en train de reparer.
        let nom = "projet";
        for (let i = 2; fs.existsSync(path.join(agentDir, "memory", nom)); i++)
          nom = `projet-${i}`;
        if (nom !== "projet")
          warnings.push(
            `Le magasin de memoire de convention a ete depose dans ` +
              `memory/${nom}/ : un dossier "projet" existait deja dans la ` +
              `memoire reprise, et rien n'a ete ecrase.`
          );
        sous = path.join("memory", nom);
      }
      copyTree(m.dir, path.join(agentDir, sous), {
        writeRoot: workspaceDir,
        emit,
        symlinks,
        base: m.dir,
      });
      emit?.("memory.imported", {
        agent: slug,
        origine: m.origine,
        source: m.dir,
        notes: m.notes,
        index: m.index,
        destination: sous,
      });
    }
    if (inv.memory.length) {
      warnings.push(
        `Memoire reprise : ` +
          inv.memory
            .map(
              (m) =>
                `${m.notes} note(s) ${m.origine}${m.index ? " avec index" : " SANS index"}` +
                (m.dans_la_source ? "" : ` (lues HORS du dossier source : ${m.dir})`)
            )
            .join(" ; ") +
          `. Copie : l'agent Roster fait vivre la sienne, la memoire d'origine ` +
          `reste celle de l'agent source.`
      );
    } else {
      warnings.push(
        "Aucune memoire trouvee dans la source : l'agent importe demarrera " +
          "sans memoire procedurale."
      );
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
    if (inv.memory.length)
      warnings.push(
        `Memoire NON copiee (mode reference) : ${inv.memory
          .map((m) => `${m.notes} note(s) ${m.origine}`)
          .join(", ")}. L'agent Roster ecrira dans la memoire de l'agent ` +
          `source, qui n'est pas la sienne.`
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
    // Provenance de la memoire : d'ou elle vient, combien de notes, et si un
    // index a suivi. En mode reference rien n'est copie, la liste reste vide
    // et le rapport le dit - plutot qu'une liste qui laisserait croire l'inverse.
    memory_imported:
      mode === "copy"
        ? inv.memory.map((m) => ({
            origine: m.origine,
            source: m.dir,
            notes: m.notes,
            index: m.index,
          }))
        : [],
    // Ce qui N'A PAS suivi, trace a cote de ce qui a suivi : les magasins
    // harnais des sous-projets de la source. Sans cette trace, six mois plus
    // tard, agent.json laisserait croire que la memoire reprise etait toute
    // la memoire.
    memory_non_reprise: (inv.memory_sous_projets ?? []).map((m) => ({
      sous_projet: m.sous_projet,
      chemin_confirme: m.chemin_confirme,
      source: m.dir,
      notes: m.notes,
      index: m.index,
    })),
  };
  const metaPath = path.join(agentDir, "agent.json");
  assertWritable(metaPath, { writeRoot: workspaceDir, emit });
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n");

  // Config MCP recopiee, DECLAREE, et qui ne monte pas tant qu'elle n'a pas
  // ete montree une fois.
  //
  // AVANT, ce bloc ecrivait `mcp-imported.json` avec `activated:false` - un
  // drapeau que PERSONNE ne lisait. Le fichier decrivait une protection qui
  // n'existait pas : rien ne montait, mais rien n'aurait empeche de monter non
  // plus. Il est remplace par un magasin dont le montage LIT reellement l'etat
  // (mcp/declares.mjs), avec `valides` vide a l'import.
  if (inv.mcp) {
    const mcpPath = path.join(agentDir, FICHIER_MCP);
    assertWritable(mcpPath, { writeRoot: workspaceDir, emit });
    const pose = declarer(agentDir, inv.mcp);
    const n = Object.keys(pose.declares).length;
    warnings.push(
      `${n} serveur(s) MCP DECLARES et non montes : un serveur MCP execute une ` +
        `commande, il ne demarrera qu'apres avoir ete montre et valide en une ` +
        `fois. Empreinte a valider : ${pose.empreinte}.`
    );
    // Un nom refuse n'est pas une broutille : "roster-bus" est le canal qui
    // porte l'identite d'expediteur. Le taire laisserait croire le serveur
    // repris.
    for (const r of pose.refuses)
      warnings.push(`Serveur MCP "${r.nom}" NON repris : ${r.raison}.`);
  }

  const report = formatReport(inv, { mode, agentSlug: slug });
  const after = fingerprintSetup(src.root, fpOpts);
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
      memory: meta.memory_imported,
    },
    warnings: [...warnings, ...inv.unsupported.map((u) => `Non repris : ${u}`)],
    report,
    source_untouched: untouched,
    fingerprint_before: before.digest,
    fingerprint_after: after.digest,
  };
}
