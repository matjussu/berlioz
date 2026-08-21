// Vecteur MEMOIRE ANNONCEE (a sec). Deux endroits ou une memoire peut etre
// presente et rester INCONNUE :
//   M1-M9   le prompt systeme  - l'index MEMORY.md arrive-t-il REELLEMENT
//           dans les options de session du SDK, y compris celui des
//           SOUS-MAGASINS deposes sous memory/ ?
//   M10-M12 le rapport d'import - les magasins que l'import NE transporte
//           PAS sont-ils enumeres, ou disparaissent-ils en silence ?
//
// Les deux repondent au meme defaut : des fichiers de memoire que personne
// n'annonce valent une amnesie, avec en prime la confiance qu'ils inspirent.
//
// Le defaut du 23/07 : l'import ne copiait aucune memoire, et la session n'en
// lisait aucune. Corriger la copie seule aurait produit le pire des deux -
// des fichiers de memoire bien presents sur le disque, un agent toujours
// amnesique, et un rapport d'import qui annonce "memoire reprise". On teste
// donc l'ACTIVATION, pas la presence.
//
// A SEC grace a buildSessionOptions, fonction pure : prouver que l'index
// atteint query() ne coute pas une session. Le vecteur e2e
// (test-memoire-e2e.mjs) prouve la suite - que l'agent s'en SERT.
//
// GARDE ANTI-PREUVE-DEGENEREE : chaque controle verifie d'abord que son
// decor porte quelque chose. Un jeton vide serait cherche dans un texte
// quelconque et trouve partout ; le vecteur passerait au vert en ne prouvant
// rien - exactement le digest de la chaine vide du 20/07.
//
// Usage : node test-memoire-injection.mjs
//   ROSTER_SABOTAGE=memoire-non-injectee        -> ROUGE (M1-M9)
//   ROSTER_SABOTAGE=memoire-sous-magasins-muets -> ROUGE (M7-M9)
//   ROSTER_SABOTAGE=import-sous-magasins-muets  -> ROUGE (M10-M12)

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { PLAFOND_INDEX } from "./src/memory/injection.mjs";
import { tracerPromptSysteme, lireTraces } from "./src/memory/trace-prompt.mjs";
import { inventory, formatReport } from "./src/import/detect.mjs";
import { encodagesProjet, magasinsHarnaisSousProjets } from "./src/import/memoire.mjs";
import { readOnlySource } from "./src/import/safety.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const base = {
  mySlug: "nora",
  peerLine: "aucun autre agent sur le bus pour l'instant.",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: () => {},
  buildEnv: () => ({}),
  onStderr: () => {},
};

const RACINE = fs.mkdtempSync(path.join(os.tmpdir(), "memoire-inject-"));
const append = (agentDir) =>
  buildSessionOptions({ ...base, agentDir }).systemPrompt.append;

/** Un agent avec une memoire a l'emplacement demande. Rend le jeton pose. */
function agentAvecMemoire(nom, rel, { contenu } = {}) {
  const dir = path.join(RACINE, nom);
  const memDir = path.join(dir, rel);
  fs.mkdirSync(memDir, { recursive: true });
  const jeton = `JETON-${crypto.randomUUID()}`;
  const texte =
    contenu ?? `# Index\n\n- [Regle](regle.md) - le jeton de recette est ${jeton}.\n`;
  fs.writeFileSync(path.join(memDir, "MEMORY.md"), texte);
  return { dir, jeton, texte, memDir };
}

try {
  // ---------- M1 : l'index d'un agent natif ou importe en copie ----------
  {
    const { dir, jeton, texte } = agentAvecMemoire("natif", "memory");
    // decor : sans ces deux controles, M1 chercherait une chaine vide.
    check(texte.includes(jeton) && jeton.length > 10, "M1 (decor): le fixture porte un jeton non vide");
    check(
      fs.statSync(path.join(dir, "memory", "MEMORY.md")).size > 0,
      "M1 (decor): l'index existe et n'est pas vide"
    );
    const a = append(dir);
    check(a.includes(jeton), "M1: le jeton de l'index MEMORY.md arrive dans le prompt systeme");
    check(a.includes("memory/"), "M1: le bloc dit ou sont les notes completes");
  }

  // ---------- M2 : mode reference (le dossier de travail EST le setup) ----------
  {
    const { dir, jeton } = agentAvecMemoire("reference", path.join(".claude", "memory"));
    const a = append(dir);
    check(a.includes(jeton), "M2: la memoire en .claude/memory est injectee (mode reference)");
  }

  // ---------- M3 : la racine memory/ prime sur .claude/memory ----------
  // Un agent importe en mode copie a les deux : sa memoire Roster, et celle
  // du setup d'origine s'il en portait une. C'est la sienne qui compte.
  {
    const { dir, jeton } = agentAvecMemoire("les-deux", "memory");
    fs.mkdirSync(path.join(dir, ".claude", "memory"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".claude", "memory", "MEMORY.md"),
      "# Index de l'ancien setup\n- JETON-AUTRE-SETUP\n"
    );
    const a = append(dir);
    check(a.includes(jeton), "M3: memory/ est l'index retenu quand les deux existent");
    check(!a.includes("JETON-AUTRE-SETUP"), "M3: le second index n'est PAS injecte en plus");
  }

  // ---------- M4 : rien a injecter => aucun bloc fabrique ----------
  {
    const vide = path.join(RACINE, "sans-memoire");
    fs.mkdirSync(vide, { recursive: true });
    const a = append(vide);
    check(!a.includes("MEMOIRE PROCEDURALE"), "M4: sans memoire, aucun bloc memoire n'est fabrique");
    check(a.includes('Tu es l\'agent "nora"'), "M4: l'append d'origine (identite) est intact");
    check(a.includes("bus_publish"), "M4: l'append d'origine (bus) est intact");
  }
  {
    const { dir } = agentAvecMemoire("index-vide", "memory", { contenu: "   \n\n" });
    const a = append(dir);
    check(
      !a.includes("MEMOIRE PROCEDURALE"),
      "M4: un index VIDE ne produit pas une section qui aurait l'air d'une memoire"
    );
  }

  // ---------- M5 : la coupe est ANNONCEE, jamais muette ----------
  {
    const gros = "# Index\n" + "- note de remplissage\n".repeat(4000);
    const { dir } = agentAvecMemoire("gros-index", "memory", { contenu: gros });
    check(
      Buffer.byteLength(gros) > PLAFOND_INDEX,
      "M5 (decor): le fixture depasse reellement le plafond"
    );
    const a = append(dir);
    check(a.includes("COUPE"), "M5: la troncature de l'index est annoncee dans le bloc");
    check(
      a.includes(String(Buffer.byteLength(gros))),
      "M5: la taille reelle de l'index est dite (on sait ce qui manque)"
    );
  }

  // ---------- M6 : le contrat de session n'a pas bouge ----------
  // La memoire s'AJOUTE. Si elle deplacait quoi que ce soit d'autre, on aurait
  // paye la memoire avec une regression silencieuse ailleurs.
  {
    const { dir } = agentAvecMemoire("contrat", "memory");
    const o = buildSessionOptions({
      ...base,
      agentDir: dir,
      model: "claude-opus-4-8",
      effort: "high",
      resumeSessionId: "s-42",
    });
    check(o.settingSources?.includes("project"), "M6: settingSources project (CLAUDE.md projet) preserve");
    check(o.permissionMode === "auto", "M6: permissionMode 'auto' preserve (gate systematique, auto-mode 2.4)");
    check(Boolean(o.mcpServers?.["roster-bus"]), "M6: roster-bus toujours monte");
    check(Boolean(o.hooks?.PreToolUse), "M6: le hook PreToolUse est toujours arme");
    check(o.model === "claude-opus-4-8", "M6: le modele n'a pas bouge");
    check(o.effort === "high", "M6: l'effort n'a pas bouge");
    check(o.resume === "s-42", "M6: la reprise de session est preservee");
    check(o.cwd === dir, "M6: le dossier de travail n'a pas bouge");
  }

  // ---------- M7 : les SOUS-MAGASINS sont nommes, avec leur propre index ----
  // Un import a deux magasins depose le second dans memory/projet/ avec son
  // MEMORY.md a lui. Avant ce vecteur, il etait copie puis jamais annonce :
  // memoire presente et inconnue, le defaut d'origine deplace d'un cran.
  {
    const { dir, jeton, memDir } = agentAvecMemoire("deux-magasins", "memory");
    const sous = path.join(memDir, "projet");
    fs.mkdirSync(sous, { recursive: true });
    const jetonSous = `JETON-SOUS-${crypto.randomUUID()}`;
    fs.writeFileSync(
      path.join(sous, "MEMORY.md"),
      `# Index du magasin de convention\n\n- [Regle](r.md) - ${jetonSous}\n`
    );
    fs.writeFileSync(path.join(sous, "r.md"), "---\nname: r\n---\n\nCorps.\n");
    // decor : sans jetons DISTINCTS, un bloc qui ne porterait que la racine
    // passerait pour un bloc qui porte les deux.
    check(
      jeton !== jetonSous && jetonSous.length > 10,
      "M7 (decor): racine et sous-magasin portent des jetons differents et non vides"
    );
    const a = append(dir);
    check(a.includes(jeton), "M7: l'index de la racine est toujours injecte");
    check(
      a.includes(jetonSous),
      "M7: l'index PROPRE du sous-magasin est injecte lui aussi"
    );
    check(a.includes("memory/projet/"), "M7: le sous-magasin est NOMME dans le bloc");
    check(
      /2 magasins DISTINCTS/.test(a),
      "M7: le bloc dit combien de magasins distincts composent la memoire"
    );
  }

  // ---------- M8 : un sous-magasin SEUL suffit a produire un bloc ----------
  // Cas reel d'un setup ou seule la convention projet portait un index.
  {
    const dir = path.join(RACINE, "racine-sans-index");
    const sous = path.join(dir, "memory", "projet");
    fs.mkdirSync(sous, { recursive: true });
    const jeton = `JETON-ORPHELIN-${crypto.randomUUID()}`;
    fs.writeFileSync(path.join(sous, "MEMORY.md"), `# Index\n\n- ${jeton}\n`);
    const a = append(dir);
    check(
      a.includes("MEMOIRE PROCEDURALE"),
      "M8: un sous-magasin seul suffit a produire un bloc memoire"
    );
    check(a.includes(jeton), "M8: son index est injecte bien que la racine n'en ait pas");
    check(
      /n'a PAS de MEMORY.md/.test(a),
      "M8: l'absence d'index a la racine est DITE, pas masquee"
    );
  }

  // ---------- M9 : compte juste, et rien de fabrique ----------
  {
    const { dir, memDir } = agentAvecMemoire("sous-sans-index", "memory");
    const brut = path.join(memDir, "brut");
    fs.mkdirSync(brut, { recursive: true });
    fs.writeFileSync(path.join(brut, "a.md"), "note a\n");
    fs.writeFileSync(path.join(brut, "b.md"), "note b\n");
    fs.mkdirSync(path.join(memDir, "creux"), { recursive: true });
    const a = append(dir);
    check(
      a.includes("memory/brut/") && /2 note\(s\), SANS MEMORY.md/.test(a),
      "M9: un sous-magasin sans index est nomme, compte, et sa limite est dite"
    );
    check(
      !a.includes("memory/creux/"),
      "M9: un dossier sans note ni index n'est PAS annonce (aucune memoire fabriquee)"
    );
  }

  // ---------- M10-M12 : le RAPPORT d'import enumere ce qu'il ne transporte pas
  //
  // Le harnais tient un magasin par dossier de travail. magasinsMemoire ne
  // regarde que l'encodage de la RACINE source : les magasins des sous-projets
  // (9 sur le setup reel de Matteo, 62 notes) ne partent pas. Les taire serait
  // l'omission silencieuse d'origine, un cran plus loin.
  {
    const base = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "memoire-sousprojets-"))
    );
    const source = path.join(base, "setup");
    const home = path.join(base, "home");
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, "CLAUDE.md"), "# Agent de recette\n");
    const enc = encodagesProjet(source)[0];

    /** Pose un magasin harnais. Rend le nombre de .md reellement ecrits. */
    const poser = (nomEncode, notes, { index = true } = {}) => {
      const dir = path.join(home, ".claude", "projects", nomEncode, "memory");
      fs.mkdirSync(dir, { recursive: true });
      if (index) fs.writeFileSync(path.join(dir, "MEMORY.md"), "# Index\n");
      for (let i = 0; i < notes; i++)
        fs.writeFileSync(path.join(dir, `n${i}.md`), `note ${i}\n`);
      return notes + (index ? 1 : 0);
    };
    poser(enc, 3); // le magasin de la RACINE : repris, donc hors de cette liste
    const nAlpha = poser(`${enc}-alpha`, 2);
    const nGamma = poser(`${enc}-beta-gamma`, 4);
    const nFantome = poser(`${enc}-fantome`, 1);
    poser(`${enc}-vide`, 0, { index: false }); // aucun .md : rien a declarer
    fs.mkdirSync(path.join(source, "alpha"), { recursive: true });
    fs.mkdirSync(path.join(source, "beta", "gamma"), { recursive: true });

    const sp = magasinsHarnaisSousProjets(source, { home });
    // DECOR : sans ces controles, M10 pourrait tourner sur une liste vide et
    // conclure "tout est declare" en ne declarant rien - le digest de la
    // chaine vide du 20/07, transpose.
    check(
      sp.length === 3,
      `M10 (decor): le fixture porte 3 magasins de sous-projets non vides (vu: ${sp.length})`
    );
    check(
      sp.reduce((a, m) => a + m.notes, 0) === nAlpha + nGamma + nFantome,
      "M10 (decor): leurs notes sont comptees exactement"
    );
    check(
      !sp.some((m) => m.dossier_encode === enc),
      "M10: le magasin de la RACINE n'est pas compte ici - il est repris, pas omis"
    );
    check(
      !sp.some((m) => /vide/.test(m.sous_projet)),
      "M10: un magasin VIDE n'est pas declare (pas d'artefact creux)"
    );
    const gamma = sp.find((m) => m.dossier_encode === `${enc}-beta-gamma`);
    check(
      gamma?.sous_projet === "beta/gamma" && gamma.chemin_confirme,
      "M10: le chemin de travail reel est retrouve sous la source (encodage a sens unique leve)"
    );
    const fantome = sp.find((m) => m.dossier_encode === `${enc}-fantome`);
    check(
      Boolean(fantome) && fantome.chemin_confirme === false,
      "M10: un encodage non resolvable est declare quand meme, chemin NON CONFIRME"
    );

    const inv = inventory(readOnlySource(source), { home });
    const rapport = formatReport(inv, { mode: "copy", agentSlug: "heritier" });
    const lignes = rapport.split("\n");
    check(/NON REPRIS/.test(rapport), "M11: le rapport a une section NON REPRIS");
    for (const m of sp) {
      check(
        lignes.some(
          (l) =>
            l.includes(m.sous_projet) &&
            l.includes(`${m.notes} note`) &&
            /NON REPRISE/.test(l)
        ),
        `M11: "${m.sous_projet}" est nomme, compte (${m.notes}) et declare NON REPRISE sur la MEME ligne`
      );
    }
    check(
      inv.memory_sous_projets.length === sp.length,
      "M11: l'inventaire porte la liste, pas seulement le texte du rapport"
    );

    // M12 : et quand il n'y en a aucun, rien n'est invente.
    const inv2 = inventory(readOnlySource(source), { home: path.join(base, "vierge") });
    check(
      inv2.memory_sous_projets.length === 0 &&
        !/sous-projet/i.test(formatReport(inv2, { mode: "copy" })),
      "M12: sans magasin de sous-projet, le rapport n'en fabrique aucun"
    );

    fs.rmSync(base, { recursive: true, force: true });
  }

  // ---------- M13-M15 : l'INSTRUMENT de trace du prompt systeme ----------
  //
  // Ajoute le 24/07. Le temoin de test-memoire-e2e echouait 1 fois sur 4 et
  // rien n'observait le prompt systeme : impossible de distinguer une course
  // d'injection (defaut de production) d'une variance du modele. L'instrument
  // repare cet aveuglement, et il doit lui-meme prouver trois choses.
  {
    const { dir, jeton } = agentAvecMemoire("trace", "memory");
    const fichier = path.join(RACINE, "traces", "prompt.jsonl");
    const options = buildSessionOptions({ ...base, agentDir: dir });

    // M14 d'abord : SANS la variable, l'instrument ne fait RIEN. Un instrument
    // qui modifie ce qu'il observe ne vaut rien - on compare l'objet d'options
    // avant et apres l'appel, pas seulement le fichier absent.
    const avant = JSON.stringify(options.systemPrompt);
    const inerte = tracerPromptSysteme(options, { slug: "nora", env: {} });
    check(inerte === null, "M14: sans la variable d'environnement, l'instrument est inerte");
    check(
      !fs.existsSync(fichier),
      "M14: sans la variable, aucun fichier de trace n'est ecrit"
    );
    check(
      JSON.stringify(options.systemPrompt) === avant,
      "M14: l'instrument ne touche PAS l'objet d'options qu'il observe"
    );

    // M13 : avec la variable, la trace porte ce que le SDK recevrait.
    const ecrit = tracerPromptSysteme(options, {
      slug: "nora",
      env: { ROSTER_TRACE_PROMPT_SYSTEME: fichier },
    });
    check(ecrit === fichier, "M13: avec la variable, l'instrument ecrit sa trace");
    const traces = lireTraces(fichier);
    // Cette ligne-ci reste VERTE sous le levier : elle prouve que l'instrument
    // a bien tourne. C'est ce qui rend le rouge de la suivante attribuable a
    // l'injection retiree, et non a une panne d'instrument.
    check(traces.length === 1, "M13: la trace est relisible, une ligne par montage");
    const t = traces[0] ?? {};
    check(
      t.append === options.systemPrompt.append,
      "M13: la trace porte l'append REELLEMENT remis au SDK, mot pour mot"
    );
    check(
      t.bytes === Buffer.byteLength(options.systemPrompt.append) && t.bytes > 0,
      `M13 (decor): la taille tracee est celle de l'append (${t.bytes} octets), pas zero`
    );
    check(
      t.sha256 ===
        crypto.createHash("sha256").update(options.systemPrompt.append).digest("hex"),
      "M13: l'empreinte tracee est celle de l'append, pas celle de la chaine vide"
    );

    // M15 : LA FALSIFICATION. Sous ROSTER_SABOTAGE=memoire-non-injectee, le
    // bloc ne part pas et ces deux lignes DOIVENT rougir. Un instrument qui
    // repondrait "injecte" des deux cotes ne mesurerait rien - c'est le defaut
    // meme qu'on repare. Rejoue par test:falsify via l'entree deja existante
    // sur ce script et ce levier.
    check(
      t.bloc_memoire_present === true,
      "M15: l'instrument voit le bloc memoire dans l'append (FAUX sous memoire-non-injectee)"
    );
    check(
      typeof t.append === "string" && t.append.includes(jeton),
      "M15: le jeton du decor est dans l'append trace (ABSENT sous memoire-non-injectee)"
    );

    // Une trace ABSENTE n'est pas une injection absente : la relecture rend []
    // et c'est a l'appelant de le lire NON MESURE. La sonde le fait.
    check(
      lireTraces(path.join(RACINE, "traces", "jamais-ecrit.jsonl")).length === 0,
      "M13: un fichier de trace absent rend une liste vide, pas une mesure fabriquee"
    );
  }
} finally {
  fs.rmSync(RACINE, { recursive: true, force: true });
}

console.log(
  echecs === 0
    ? "\nMEMOIRE ANNONCEE : M1-M15 = PASS (a sec)"
    : `\nMEMOIRE ANNONCEE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
