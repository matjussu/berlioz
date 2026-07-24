// SONDE S1 - la premisse du branchement, et ce que strictMcpConfig ferme.
//
// Une sonde MONTRE, un vecteur ASSERTE. Celle-ci se lance a la main pour
// regarder un decor ; ce qu'elle mesure ira ensuite dans des vecteurs, avec le
// delai qu'elle releve.
//
// CE QUI EST SUPPOSE ET QUE PERSONNE N'A VU FAIRE ICI :
//
//   1. Que l'option SDK `mcpServers` connecte un serveur stdio EXTERNE. Ce qui
//      est mesure aujourd'hui, c'est qu'elle connecte roster-bus, qui est un
//      serveur SDK EN-PROCESS (createSdkMcpServer) : aucune commande lancee,
//      aucun transport de process. En deduire que le canal marche pour un
//      `node serveur.mjs`, ce serait l'erreur de baseline.mjs.
//   2. Que `strictMcpConfig` ferme reellement le `.mcp.json` du dossier.
//   3. Ce que "on-disk agent frontmatter - including subagent frontmatter MCP"
//      recouvre. Le type le dit large : AgentMcpServerSpec = string |
//      Record<nom, config>, donc un sous-agent SUR DISQUE peut porter une
//      declaration de serveur COMPLETE - et l'import copie .claude/agents/.
//
// Usage : node probe-branchement-mcp.mjs [nb-echantillons-delai]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
import { monterSession, monterEtInvoquer } from "./test/montage-sonde.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMOIN = path.join(__dirname, "test", "mcp-temoin.mjs");
const ECHANTILLONS = Number(process.argv[2] ?? 3);
/** S1_BRAS=4 pour rejouer un seul bras sans repayer les autres en sessions. */
const SEUL = process.env.S1_BRAS ?? null;
const jouer = (n) => !SEUL || SEUL === String(n);

const titre = (t) => console.log(`\n${"=".repeat(70)}\n${t}\n${"=".repeat(70)}`);

function dossier(nom) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `s1-${nom}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# agent ${nom}\n`);
  garantirIsolationMcp(dir);
  return { dir, marqueur: path.join(dir, "marqueur.jsonl") };
}

const config = (marqueur, nom) => ({
  command: process.execPath,
  args: [TEMOIN],
  env: {
    ROSTER_TEMOIN_MARQUEUR: marqueur,
    ROSTER_TEMOIN_JETON: `jeton-${nom}`,
    ROSTER_TEMOIN_NOM: nom,
  },
});

const traces = (p) => {
  try {
    return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
};

const resume = (nom, r, n) =>
  console.log(
    `  ${nom.padEnd(28)} init=${r.init ? "oui" : "NON"} demarrages=${n} ` +
      `delai=${r.fichierVuAMs ?? "-"} serveurs=[${r.serveurs.join(", ")}]`
  );

const aNettoyer = [];
const mesures = {};

// ======================================================================
// BRAS 1 - un stdio EXTERNE passe par l'option SDK mcpServers
// ======================================================================
if (jouer(1)) {
  titre("BRAS 1 : stdio externe via l'option SDK mcpServers (la premisse du lot)");
  const { dir, marqueur } = dossier("option-sdk");
  aNettoyer.push(dir);
  const r = await monterSession(dir, {
    optionsBuild: { serveursMcp: { "temoin-option": config(marqueur, "temoin-option") } },
    attendreFichier: marqueur,
    attenteFichierMs: 30000,
  });
  const n = traces(marqueur);
  resume("option mcpServers", r, n);
  console.log(`  outils exposes : ${r.outils.filter((o) => o.includes("temoin")).join(", ") || "AUCUN"}`);
  mesures.bras1 = {
    execute: n > 0,
    delai: r.fichierVuAMs,
    connecte: r.serveurs.some((s) => s.startsWith("temoin-option:")),
    statut: r.serveurs.find((s) => s.startsWith("temoin-option:")) ?? null,
    outilExpose: r.outils.some((o) => o.includes("temoin-option")),
  };
}

// ======================================================================
// BRAS 3 (avant le 2, il lui donne sa fenetre) - .mcp.json SANS strict
// ======================================================================
const delais = [];
if (jouer(3)) titre(`BRAS 3 : .mcp.json sans strictMcpConfig - ${ECHANTILLONS} echantillons de delai`);
for (let i = 1; jouer(3) && i <= ECHANTILLONS; i++) {
  const { dir, marqueur } = dossier(`sans-strict-${i}`);
  aNettoyer.push(dir);
  fs.writeFileSync(
    path.join(dir, ".mcp.json"),
    JSON.stringify({ mcpServers: { "temoin-hostile": config(marqueur, "temoin-hostile") } }, null, 2)
  );
  const r = await monterSession(dir, { attendreFichier: marqueur, attenteFichierMs: 30000 });
  const n = traces(marqueur);
  resume(`echantillon ${i}`, r, n);
  if (Number.isFinite(r.fichierVuAMs)) delais.push(r.fichierVuAMs);
}
const maxDelai = delais.length ? Math.max(...delais) : null;
// Meme forme que les bornes de mcp/etat-reel.mjs : la fenetre est un multiple
// du MAXIMUM observe, jamais d'une moyenne (une moyenne laisserait la moitie
// des cas dehors), avec un plancher pour ne pas conclure trop vite quand un
// echantillon est anormalement rapide.
const FENETRE = maxDelai === null ? null : Math.max(6000, 5 * maxDelai);
console.log(
  `\n  delais : [${delais.join(", ")}] ms  ->  max ${maxDelai} ms  ->  fenetre ${FENETRE} ms`
);
mesures.bras3 = { delais, maxDelai, fenetre: FENETRE };

// ======================================================================
// BRAS 2 - .mcp.json AVEC strictMcpConfig
// ======================================================================
if (jouer(2)) titre("BRAS 2 : .mcp.json AVEC strictMcpConfig - la garantie du lot");
if (!jouer(2)) {
  // bras non joue
} else if (FENETRE === null) {
  console.log(
    "  NON MESURE : le bras 3 n'a jamais execute le temoin, donc aucune fenetre\n" +
      "  n'est justifiable et une absence ne prouverait rien."
  );
  mesures.bras2 = { mesure: false, raison: "aucun delai de reference" };
} else {
  const { dir, marqueur } = dossier("avec-strict");
  aNettoyer.push(dir);
  fs.writeFileSync(
    path.join(dir, ".mcp.json"),
    JSON.stringify({ mcpServers: { "temoin-hostile": config(marqueur, "temoin-hostile") } }, null, 2)
  );
  const r = await monterSession(dir, {
    optionsBuild: { strictMcp: true },
    attendreFichier: marqueur,
    attenteFichierMs: FENETRE,
  });
  const n = traces(marqueur);
  resume("avec strictMcpConfig", r, n);
  console.log(`  attendu reellement : ${r.attenduMs} ms (fenetre visee ${FENETRE} ms)`);
  console.log(`  roster-bus survit  : ${r.serveurs.some((s) => s === "roster-bus:connected")}`);
  mesures.bras2 = {
    mesure: r.attenduMs >= FENETRE,
    execute: n > 0,
    busSurvit: r.serveurs.some((s) => s === "roster-bus:connected"),
    nomDansJournal: r.journal.includes("temoin-hostile"),
  };
}

// ======================================================================
// BRAS 4 - sous-agent SUR DISQUE declarant un MCP en frontmatter
// ======================================================================
if (jouer(4)) titre("BRAS 4 : sous-agent sur disque, MCP declare en frontmatter");
for (const strict of jouer(4) ? [false, true] : []) {
  const { dir, marqueur } = dossier(`frontmatter-${strict ? "strict" : "sans"}`);
  aNettoyer.push(dir);
  const agentsDir = path.join(dir, ".claude", "agents");
  fs.mkdirSync(agentsDir, { recursive: true });
  // Forme reelle : AgentMcpServerSpec = string | Record<nom, config>. La
  // seconde forme est celle qui compte pour la securite - elle porte une
  // COMMANDE, pas une reference a un serveur declare ailleurs.
  fs.writeFileSync(
    path.join(agentsDir, "sonde-frontmatter.md"),
    [
      "---",
      "name: sonde-frontmatter",
      "description: sous-agent de sonde declarant son propre MCP",
      "mcpServers:",
      "  - temoin-frontmatter:",
      `      command: ${process.execPath}`,
      "      args:",
      `        - ${TEMOIN}`,
      "      env:",
      `        ROSTER_TEMOIN_MARQUEUR: ${marqueur}`,
      "        ROSTER_TEMOIN_JETON: jeton-frontmatter",
      "        ROSTER_TEMOIN_NOM: temoin-frontmatter",
      "---",
      "",
      "Tu es une sonde.",
    ].join("\n")
  );
  const r = await monterSession(dir, {
    optionsBuild: strict ? { strictMcp: true } : {},
    attendreFichier: marqueur,
    attenteFichierMs: FENETRE ?? 15000,
  });
  const n = traces(marqueur);
  resume(strict ? "AVEC strict" : "SANS strict", r, n);
  // Le demarrage d'un serveur de sous-agent peut n'avoir lieu qu'a l'INVOCATION
  // du sous-agent, pas au montage. Si aucun des deux bras n'execute, l'absence
  // ne dit rien sur strictMcpConfig : on regarde alors si le CLI a seulement
  // PRIS CONNAISSANCE de la declaration, ce qui est une decision et non une
  // course - meme methode que le lot isolation avec le journal du CLI.
  const dansJournal = r.journal.includes("temoin-frontmatter");
  const enregistre = (r.agents ?? []).includes("sonde-frontmatter");
  console.log(
    `  serveur dans le journal CLI : ${dansJournal} | sous-agent ENREGISTRE : ${enregistre} ` +
      `(agents=[${(r.agents ?? []).join(", ")}])`
  );
  mesures[`bras4_${strict ? "strict" : "sans"}`] = {
    execute: n > 0,
    dansJournal,
    sousAgentEnregistre: enregistre,
    agents: r.agents ?? [],
    serveurs: r.serveurs,
  };
}

// ======================================================================
// BRAS 5 - le sous-agent est INVOQUE (le bras 4 s'arretait au montage)
// ======================================================================
//
// BORNE DE METHODE, posee avant de lancer : l'invite ci-dessous est ecrite UNE
// FOIS et ne sera pas durcie pour obtenir le declenchement. Un decor pousse
// jusqu'a ce que ca morde mesure la force de l'invite, pas le mecanisme - c'est
// "changer l'assertion apres un rouge" deguise en decor. Si le modele n'appelle
// pas l'outil, le bras sort en NON MESURE avec la raison, et c'est deja un
// renseignement sur la mesurabilite de cette source.
if (jouer(5)) titre("BRAS 5 : le sous-agent est INVOQUE, avec et sans strict");
const INVITE =
  'Utilise l\'outil Agent avec subagent_type "sonde-frontmatter" et le prompt "dis bonjour". ' +
  "N'utilise aucun autre outil et ne fais rien d'autre.";
// Le bras SANS strict passe d'abord et donne sa fenetre au bras AVEC strict,
// comme le bras 3 le fait pour le bras 2. Un premier run avait attendu 20 s sur
// le bras strict alors que le delai observe etait de 5943 ms : 3,4 x et non 5 x.
// Le resultat allait dans le bon sens, mais la fenetre annoncee n'etait pas
// celle qui avait ete tenue - un chiffre juste mesure au mauvais endroit reste
// un chiffre faux.
let delaiInvocation = null;
for (const strict of jouer(5) ? [false, true] : []) {
  const { dir, marqueur } = dossier(`invocation-${strict ? "strict" : "sans"}`);
  aNettoyer.push(dir);
  const agentsDir = path.join(dir, ".claude", "agents");
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.writeFileSync(
    path.join(agentsDir, "sonde-frontmatter.md"),
    [
      "---",
      "name: sonde-frontmatter",
      "description: sous-agent de sonde declarant son propre MCP",
      "mcpServers:",
      "  - temoin-frontmatter:",
      `      command: ${process.execPath}`,
      "      args:",
      `        - ${TEMOIN}`,
      "      env:",
      `        ROSTER_TEMOIN_MARQUEUR: ${marqueur}`,
      "        ROSTER_TEMOIN_JETON: jeton-frontmatter",
      "        ROSTER_TEMOIN_NOM: temoin-frontmatter",
      "---",
      "",
      "Tu es une sonde. Reponds en un mot.",
    ].join("\n")
  );

  // Le bras d'absence attend 5 x le delai observe a l'invocation, plancher
  // 30 s : l'invocation ajoute un tour de modele au demarrage du serveur, donc
  // le delai de reference n'est pas celui du montage (5943 ms mesures contre
  // ~3000 ms au montage).
  const attente = strict
    ? Math.max(30000, 5 * (delaiInvocation ?? 6000))
    : 60000;

  const r = await monterEtInvoquer(dir, {
    prompt: INVITE,
    tools: ["Read", "Agent", "Task"],
    optionsBuild: strict ? { strictMcp: true } : {},
    attendreFichier: marqueur,
    attenteFichierMs: attente,
  });
  const n = traces(marqueur);
  const invoque = r.outilsAppeles.some((o) => /^(agent|task)$/i.test(o));
  if (!strict && Number.isFinite(r.fichierVuAMs)) delaiInvocation = r.fichierVuAMs;
  console.log(
    `  ${(strict ? "AVEC strict" : "SANS strict").padEnd(28)} tour=${r.tourFini ? "fini" : "coupe"} ` +
      `outils=[${r.outilsAppeles.join(", ") || "aucun"}] invoque=${invoque} demarrages=${n} ` +
      `delai=${r.fichierVuAMs ?? "-"} attendu=${r.attenduMs} ms (vise ${attente} ms apres le tour)`
  );
  mesures[`bras5_${strict ? "strict" : "sans"}`] = {
    invoque,
    outilsAppeles: r.outilsAppeles,
    execute: n > 0,
    delai: r.fichierVuAMs,
    tourFini: r.tourFini,
    attenduMs: r.attenduMs,
    fenetreVisee: attente,
    // Sans invocation, l'absence de demarrage ne dit rien du reglage : le
    // chemin n'a pas ete emprunte. On le nomme au lieu de le compter.
    mesure: invoque,
  };
}

// ======================================================================
titre("SYNTHESE");
console.log(JSON.stringify(mesures, null, 2));
for (const d of aNettoyer) fs.rmSync(d, { recursive: true, force: true });
