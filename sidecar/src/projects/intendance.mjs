// L'INTENDANCE - importer et creer un projet, par un agent.
//
// POURQUOI UN AGENT ET PAS DU CODE QUI ANALYSE. Deux raisons, la seconde est
// la plus forte (arbitrage de Matteo, 26/07) :
//  - une passerelle codee en dur casse des qu'un projet change de forme ;
//  - aucun code ne reconnaitra jamais un backlog ecrit a la main dans un
//    format libre, alors qu'un agent qui lit le dossier le reconnaitra. Ce
//    n'est pas seulement plus robuste, c'est la seule facon que ca marche.
// Coherence produit : Berlioz pilote des agents, et son geste d'import est
// lui-meme un agent.
//
// ------------------------------------------------------------------------
// CE QUE CE MODULE EST, ET CE QU'IL N'EST PAS
//
// Il ne lit AUCUN dossier de projet. C'est le travail de l'agent, et lui seul.
// Ce module tient le JOURNAL de ce que l'agent a ecrit, et c'est tout - mais
// c'est ce qui rend le geste utilisable.
//
// L'IMPORT EST UNE OPERATION LONGUE QUI TOUCHE DE VRAIS FICHIERS ET QUI PEUT
// ECHOUER A MOITIE. C'est la propriete qui commande toute la conception. Un
// import qui cree le projet, retrouve trois decisions, puis se casse sur les
// assets n'est ni un succes ni un echec : c'est un etat dont il faut pouvoir
// sortir. Un ecran qui n'afficherait que "reussi" ou "echoue" obligerait a
// aller lire le disque pour savoir ou on en est - donc a faire a la main
// exactement ce qu'on venait d'automatiser.
//
// Le journal est APPEND-ONLY et il est ecrit AU MOMENT de l'ecriture, pas a la
// fin. Une operation interrompue par un arret du moteur laisse donc une trace
// de ce qui avait deja ete fait. Un journal ecrit a la fin ne survit pas a ce
// qu'il est cense documenter.

import fs from "node:fs";
import path from "node:path";

/** Slug de l'agent d'intendance. Un seul, partage par les operations : c'est
 *  une fonction du produit, pas un agent de l'utilisateur. */
export const SLUG_INTENDANT = "intendance";

const dossier = (workspace) => path.join(workspace, "intendance");
const fichier = (workspace, id) => path.join(dossier(workspace), `${id}.jsonl`);

/** Les verbes que l'intendant a le droit d'appeler. Liste FERMEE : un agent
 *  qui remplit un tableau de bord n'a aucune raison de pouvoir demarrer un
 *  autre agent ou toucher aux canaux. */
export const VERBES_INTENDANCE = [
  "project.create",
  "project.decision",
  "project.chantier",
];

/**
 * Ouvre une operation et rend son identifiant.
 *
 * L'identifiant est DERIVE de l'horodatage et du genre, jamais tire au sort :
 * deux operations lancees dans la meme milliseconde sont un cas qui n'existe
 * pas ici (elles viennent d'un geste humain), et un identifiant lisible se
 * retrouve a l'oeil dans le dossier.
 */
export function ouvrirOperation(workspace, { genre, cible, projet = null, maintenant = new Date().toISOString() }) {
  fs.mkdirSync(dossier(workspace), { recursive: true });
  const id = `${maintenant.replace(/[:.]/g, "-")}-${genre}`;
  ajouter(workspace, id, {
    t: "ouverture",
    genre,
    cible,
    projet,
    at: maintenant,
  });
  return id;
}

/** Une ligne de journal. Append-only, une ecriture par ligne. */
function ajouter(workspace, id, ligne) {
  fs.mkdirSync(dossier(workspace), { recursive: true });
  fs.appendFileSync(fichier(workspace, id), JSON.stringify(ligne) + "\n");
}

/**
 * Note une ECRITURE tentee par l'intendant, qu'elle ait reussi ou non.
 *
 * On note AUSSI les echecs, et c'est le point : un journal qui ne garderait
 * que les succes rendrait un import a moitie casse indiscernable d'un import
 * plus court. C'est la difference entre "il n'a pas trouve de decisions" et
 * "il n'a pas pu les ecrire".
 */
export function noterEcriture(workspace, id, { verbe, cible, ok, detail = null, maintenant = new Date().toISOString() }) {
  if (!id) return;
  ajouter(workspace, id, { t: "ecriture", verbe, cible, ok: Boolean(ok), detail, at: maintenant });
}

/**
 * Clot une operation.
 *
 * L'ETAT EST CALCULE, jamais declare par l'appelant. Un appelant qui dirait
 * "reussi" pendant que le journal porte trois echecs produirait exactement le
 * mensonge que ce journal existe pour empecher.
 */
export function cloreOperation(workspace, id, { raison = null, maintenant = new Date().toISOString() } = {}) {
  if (!id) return null;
  ajouter(workspace, id, { t: "cloture", raison, at: maintenant });
  return lireOperation(workspace, id);
}

/**
 * Relit une operation et en DERIVE l'etat.
 *
 * Quatre etats, et ils ne se confondent pas :
 *   "en-cours"   ouverte, pas encore close
 *   "faite"      close, au moins une ecriture, aucune en echec
 *   "partielle"  close, des ecritures reussies ET des ecritures en echec
 *   "vaine"      close, aucune ecriture reussie
 *
 * "partielle" n'est pas un demi-echec de politesse : c'est l'etat ou de vrais
 * fichiers ont ete touches et ou l'utilisateur doit savoir lesquels.
 */
export function lireOperation(workspace, id) {
  const f = fichier(workspace, id);
  if (!fs.existsSync(f)) return null;
  const lignes = fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  const ouverture = lignes.find((l) => l.t === "ouverture") ?? null;
  const cloture = lignes.find((l) => l.t === "cloture") ?? null;
  const ecritures = lignes.filter((l) => l.t === "ecriture");
  const reussies = ecritures.filter((e) => e.ok);
  const echouees = ecritures.filter((e) => !e.ok);

  let etat;
  if (!cloture) etat = "en-cours";
  else if (echouees.length > 0 && reussies.length > 0) etat = "partielle";
  else if (reussies.length === 0) etat = "vaine";
  else etat = "faite";

  return {
    id,
    genre: ouverture?.genre ?? null,
    cible: ouverture?.cible ?? null,
    projet: ouverture?.projet ?? null,
    ouverte_a: ouverture?.at ?? null,
    close_a: cloture?.at ?? null,
    raison: cloture?.raison ?? null,
    etat,
    // CE QU'IL A ECRIT, nommement. C'est la moitie de la demande : on voit
    // l'agent travailler, et on sait ce qu'il a laisse derriere lui.
    ecritures: ecritures.map((e) => ({
      verbe: e.verbe,
      cible: e.cible,
      ok: e.ok,
      detail: e.detail ?? null,
      at: e.at,
    })),
    reussies: reussies.length,
    echouees: echouees.length,
  };
}

/** Les operations, la plus recente en tete. */
export function listerOperations(workspace) {
  const d = dossier(workspace);
  if (!fs.existsSync(d)) return [];
  return fs
    .readdirSync(d)
    .filter((n) => n.endsWith(".jsonl"))
    .map((n) => n.slice(0, -6))
    .sort()
    .reverse()
    .map((id) => lireOperation(workspace, id))
    .filter(Boolean);
}

/** L'operation encore ouverte, s'il y en a une. Il ne peut y en avoir qu'une :
 *  l'intendant est un agent unique et il ne fait qu'une chose a la fois. */
export function operationEnCours(workspace) {
  return listerOperations(workspace).find((o) => o.etat === "en-cours") ?? null;
}

// ---------------------------------------------------------------------------
// LES CONSIGNES DONNEES A L'AGENT
//
// Elles sont ICI et pas dans l'interface : ce sont des consignes de produit,
// pas un texte d'ecran. Elles disent QUOI faire et surtout ou s'arreter.
// ---------------------------------------------------------------------------

/** CLAUDE.md de l'agent d'intendance. */
export const CLAUDE_MD_INTENDANT = `# Intendance

Tu remplis les tableaux de bord de Berlioz a partir de vrais dossiers de projet.

## Comment tu explores un dossier

Tu utilises \`Glob\` pour lister, \`Grep\` pour chercher, \`Read\` pour lire.
N'utilise PAS \`Bash\`, meme pour un simple \`find\` ou \`ls\`. Ce n'est pas une
question de style : \`Bash\` peut ecrire, donc il est gate, donc il SUSPEND ton
tour jusqu'a ce qu'un humain approuve. Un import qui s'arrete pour demander la
permission de lister un dossier ne se termine jamais quand personne ne regarde.
\`Glob\`, \`Grep\` et \`Read\` passent sans approbation et suffisent a tout.

## Ce que tu fais

Tu LIS un dossier et tu ECRIS dans Berlioz, avec les outils \`mcp__berlioz-projet__*\`.
Tu ne modifies JAMAIS le dossier source. Aucune exception : il appartient a
quelqu'un d'autre, et un import qui modifie sa source n'est plus un import.

## Ce que tu cherches

- le fichier d'instructions (\`CLAUDE.md\`, \`AGENTS.md\`) et les \`.md\` de racine ;
- un backlog, sous n'importe quelle forme. Il n'a pas de format : une liste a
  puces dans un \`.md\`, un tableau, un fichier nomme autrement. C'est pour ca
  que c'est toi qui lis et pas un analyseur ;
- des decisions deja prises, et leur motif quand il est ecrit.

Tu ne t'occupes PAS des documents et des images : Berlioz SCANNE le dossier du
projet tout seul et les reflete en place. Les ranger a la main serait redire ce
que le scan lit deja.

## Comment tu ecris

Un chantier par element de backlog. Une decision par decision, avec son motif
tel qu'il est ecrit dans le dossier - tu ne le reformules pas et tu n'en
inventes pas. Si un motif n'est pas ecrit, laisse-le vide : une justification
fabriquee est pire qu'une absence.

## Quand tu ne sais pas

Tu le dis et tu passes. Un tableau de bord a moitie rempli et honnete vaut
mieux qu'un tableau de bord complet et invente. Rien de ce que tu ecris ne doit
etre une supposition presentee comme une lecture.
`;

/**
 * LIBELLE COURT D'UNE OPERATION, pour la tete du fil (option B, 10/09).
 *
 * Il est DERIVE du couple structure (genre, cible) que `lancerIntendance` tient
 * deja, jamais extrait de la consigne par une expression reguliere : le prompt
 * est du texte libre, il change au premier reglage de la consigne, et une regex
 * dessus rendrait un libelle faux sans que rien ne plante. Meme doctrine que la
 * derivation d'un champ a haute precision - on lit la source structuree.
 *
 * Il vit ICI, a cote des consignes qu'il resume, parce que c'est ce module qui
 * connait le vocabulaire de l'intendance. L'evenement `chat.consigne`, lui,
 * reste GENERIQUE : il transporte un `libelle` sans savoir d'ou il vient, donc
 * une autre origine (un rituel, un reveil) pourra fournir le sien sans toucher
 * au transport.
 *
 * Un genre inconnu n'invente rien et ne rend pas une chaine vide : il se rend
 * lui-meme avec sa cible. Un libelle vide ferait retomber la bulle sur le pave
 * verbatim en croyant l'avoir resume.
 */
export function libelleOperation({ genre, cible }) {
  const quoi = String(cible ?? "").trim();
  if (genre === "import") return quoi ? `Importer le projet ${quoi}` : "Importer un projet";
  if (genre === "creation") return quoi ? `Créer le projet "${quoi}"` : "Créer un projet";
  return quoi ? `${genre} : ${quoi}` : String(genre ?? "operation");
}

/** Consigne d'un IMPORT. */
export function consigneImport(source) {
  return [
    `Importe le projet situe dans ${source}.`,
    "",
    `Explore avec Glob (par exemple ${source}/**/*.md), Grep et Read. N'utilise PAS Bash :`,
    "il est gate et suspendrait ton tour jusqu'a une approbation humaine.",
    "",
    "Lis ce dossier, puis remplis le tableau de bord Berlioz :",
    "1. cree le projet avec `projet_creer`, en liant le dossier, et donne-lui une",
    "   description d'UNE phrase tiree de ce que tu as lu (vide si le dossier ne le dit pas),",
    "   ainsi que les LIENS EXTERNES que le dossier donne noir sur blanc : badge du README,",
    "   `homepage` du package.json, adresse de production citee dans le CLAUDE.md. N'en devine",
    "   aucun. Le depot git n'est pas a donner : Berlioz le deduit du remote ;",
    "2. inscris les elements de backlog que tu trouves avec `projet_chantier` ;",
    "3. inscris les decisions deja prises avec `projet_decision`.",
    "",
    "Tu ne ranges AUCUN document ni image : Berlioz scanne le dossier et les",
    "reflete tout seul. N'ECRIS RIEN dans le dossier source. Termine en resumant,",
    "en une ligne par point, ce que tu as ecrit et ce que tu n'as pas trouve.",
  ].join("\n");
}

/** Consigne d'une CREATION. */
export function consigneCreation({ nom, but, dossiers = [] }) {
  return [
    `Cree le projet "${nom}".`,
    but ? `Son but : ${but}` : "Son but n'a pas ete precise.",
    dossiers.length
      ? `Dossiers lies : ${dossiers.join(", ")}`
      : "Aucun dossier lie n'a ete indique.",
    "",
    "Cree le projet avec `projet_creer`, puis, si les dossiers lies existent,",
    "lis-les et inscris ce que tu y trouves comme pour un import - y compris les",
    "liens externes que les fichiers donnent explicitement, et aucun que tu devines.",
    "Si un dossier lie n'existe pas, dis-le au lieu de le creer en silence.",
  ].join("\n");
}

/**
 * Consigne d'une CREATION D'AGENT (brique 1 : creation intelligente).
 *
 * L'intendant redige le CLAUDE.md d'un NOUVEL agent, que l'utilisateur relira
 * AVANT que l'agent existe. Il n'ecrit RIEN sur le disque et ne cree pas
 * l'agent : il rend son texte par l'outil `agent_brouillon`, et c'est tout. La
 * creation reelle vient apres, a la validation de l'utilisateur.
 *
 * Le style est IMPOSE ici (regle 11 du projet : ni emoji ni tiret long), parce
 * que le fichier genere est un livrable et que la consigne est le seul endroit
 * ou l'exiger avant la generation.
 */
export function consigneBrouillonAgent({ nom, role, outils = "", lien = "", avecImage = false, catalogue = { plugins: [], categories: [], connecteurs: [] } }) {
  const lignesCatalogue = [
    catalogue.plugins?.length
      ? `- Plugins : ${catalogue.plugins.map((p) => `${p.id} (${p.nom})`).join(", ")}`
      : null,
    catalogue.categories?.length
      ? `- Categories (bundles de plugins) : ${catalogue.categories.map((c) => `${c.id} [${(c.plugins ?? []).join(", ")}]`).join(" ; ")}`
      : null,
    catalogue.connecteurs?.length
      ? `- Connecteurs : ${catalogue.connecteurs.map((c) => `${c.id} (${c.nom})`).join(", ")}`
      : null,
  ].filter(Boolean);

  return [
    `Redige le fichier d'instructions (CLAUDE.md) d'un nouvel agent nomme "${nom}".`,
    role
      ? `Son role, tel que l'utilisateur l'a decrit : ${role}`
      : "Son role n'a pas ete precise : deduis un role plausible et utile a partir du nom, sans inventer de mission qui n'a pas ete demandee.",
    "",
    outils
      ? `L'utilisateur a mentionne des outils qu'il aimerait pour cet agent : ${outils}. Tiens-en compte dans le TEXTE (une phrase de contexte au plus), mais N'INSTALLE RIEN et ne promets aucun outil : le jeu d'outils reel est decide ailleurs.`
      : "L'utilisateur n'a mentionne aucun outil particulier.",
    "",
    lien
      ? `L'utilisateur a DEPOSE un lien a analyser comme CONTEXTE : ${lien}. Ouvre-le avec WebFetch, lis-le, et applique ce qui est pertinent au CLAUDE.md que tu produis et a tes recommandations. Si le lien est inaccessible, dis-le dans ton resume et continue sans lui.`
      : "L'utilisateur n'a depose aucun lien.",
    "",
    avecImage
      ? "L'utilisateur a JOINT une IMAGE a analyser comme CONTEXTE : elle est jointe a ce message, REGARDE-la et applique ce qu'elle t'apprend au CLAUDE.md que tu produis et a tes recommandations. Decris brievement dans ton resume ce que tu en as tire."
      : "L'utilisateur n'a joint aucune image.",
    "",
    "DOCUMENTE-TOI SUR LE WEB pendant que tu prepares le fichier, avec les outils",
    "WebSearch et WebFetch, pour DEUX buts :",
    "1. les bonnes pratiques ACTUELLES d'ecriture d'un CLAUDE.md et les",
    "   recommandations d'Anthropic pour un agent - applique-les au fichier que tu",
    "   produis ;",
    "2. de quoi juger quels outils de la maison seraient utiles a ce role.",
    "Cherche vraiment, ne te fie pas a ta memoire : les URLs de doc changent",
    "(docs.anthropic.com redirige). Si une recherche echoue, dis-le dans ton resume",
    "et continue sans elle.",
    "",
    "Ecris un CLAUDE.md RICHE et utile, pas un squelette : l'identite de l'agent,",
    "ce qu'il fait et ce qu'il ne fait pas, comment il communique, ses regles de",
    "travail. Reste fidele a ce que l'utilisateur a decrit : n'invente pas de",
    "responsabilites qu'il n'a pas donnees.",
    "",
    "STYLE OBLIGATOIRE : aucun emoji, aucun tiret long (ni cadratin ni demi-",
    "cadratin). Utilise le tiret simple, les deux-points ou la virgule. Ecris en",
    "francais. Le meme style vaut pour tes recommandations ci-dessous.",
    "",
    "RECOMMANDE des outils de la maison utiles a ce role, SANS RIEN BRANCHER. Tu ne",
    "choisis QUE dans ce catalogue, rien d'autre n'existe :",
    ...(lignesCatalogue.length ? lignesCatalogue : ["- (catalogue vide : ne recommande aucun outil)"]),
    "Rends tes recommandations dans le parametre `recommandations` de l'outil",
    "agent_brouillon : une liste d'objets {type, id, nom, pourquoi}, ou type vaut",
    '"plugin", "categorie" ou "connecteur", id est l\'identifiant EXACT du',
    "catalogue ci-dessus, et pourquoi dit en une phrase sobre en quoi c'est utile a",
    "CE role. Ne recommande que ce qui sert vraiment : une liste vide est une",
    "reponse valable. Tu RECOMMANDES, tu ne branches rien - c'est l'utilisateur qui",
    "decidera plus tard.",
    "",
    "DONNE AUSSI quelques CONSEILS a l'utilisateur sur cet agent, dans le parametre",
    "`conseils` : une liste d'objets {type, texte}, ou type vaut :",
    '- "conception" : ce que tu as decide sur le perimetre, ce que l\'agent fait et',
    "  ne fait pas, un choix de conception que tu as pris ;",
    '- "amelioration" : une suggestion pour rendre l\'agent meilleur (une capacite,',
    "  une precision de role, une pratique) ;",
    '- "vigilance" : un piege ou un point d\'attention (un risque, une ambiguite, une',
    "  chose a surveiller).",
    "Melange les types selon ce qui est PERTINENT a cet agent, sans forcer les trois.",
    "Chaque texte est UNE ou DEUX phrases sobres. Ces conseils sont INFORMATIFS : ils",
    "s'affichent a l'utilisateur, rien n'est fait automatiquement. Meme style (regle",
    "11 : ni emoji ni tiret long). Une liste vide est acceptable si tu n'as rien",
    "d'utile a dire.",
    "",
    "Quand ton CLAUDE.md est pret, appelle l'outil `agent_brouillon` en lui",
    "passant le TEXTE COMPLET du CLAUDE.md, tes `recommandations` et tes `conseils`.",
    "N'ECRIS RIEN sur le disque et ne cree pas l'agent : l'utilisateur relit ton",
    "brouillon d'abord, et c'est lui qui valide.",
  ].join("\n");
}
