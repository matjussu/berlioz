// La fiche de mission (contrat, section 3) : gabarit, lecture, controles, consignes. Module pur.

import { appeler } from "./courrier.mjs";

export const TITRES_COMPTE_RENDU = [
  "Ce que tu voulais", "Ce qui est fait", "Ce qui reste", "Les difficultés", "Les règles à revoir",
];

// Le gabarit dit lui-meme comment le remplir : apres un resume de contexte, c'est lui que l'agent relit.
export const GABARIT = `# Mission

## Objectif
<!-- Une phrase, d'après le premier message de l'utilisateur. -->

## Tâches
<!-- Une par ligne : - [ ] à faire, - [~] en cours, - [?] attend l'utilisateur, - [x] faite. -->

## Attente
<!-- Une seule ligne, à jour à chaque fin de tour :
Attente : un ordre
ou
Attente : une réponse de l'utilisateur : « ta question »
ou, si tu attends un équipier ou un autre agent
Attente : un agent : <son nom> -->

## Journal
<!-- - JJ/MM HHhMM : décision, fait marquant ou difficulté, une ligne. -->

## Compte rendu
<!-- Vide tant que la mission est ouverte. -->
`;

const simple = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'").toLowerCase().trim();
const SECTIONS = { objectif: "objectif", taches: "taches", attente: "attente", journal: "journal", "compte rendu": "compte_rendu" };
const TITRES = new Map(TITRES_COMPTE_RENDU.map((t) => [simple(t), t]));
const MARQUES = { x: "fait", "~": "en-cours", "?": "t-attend", " ": "a-faire" };

// Un titre du compte rendu, sous les formes qu'un agent lui donne : « ### T », « **T** », « T : suite ».
function titreCompteRendu(ligne) {
  const nu = ligne.replace(/^[\s#>*_-]+/, "");
  const [, tete, suite = ""] = /^([^:*_]+?)\s*(?:[:*_]+\s*(.*))?$/.exec(nu) ?? [];
  const titre = tete && TITRES.get(simple(tete));
  return titre ? { titre, suite } : null;
}

function lireAttente(texte) {
  const trouvees = [...texte.matchAll(/^[\s>*_-]*Attente[\s*_]*:[\s*_]*(.+)$/gim)];
  if (!trouvees.length) return null;
  const dit = trouvees.at(-1)[1].replace(/[*_]+$/, "").trim();
  // Avant les deux-points ou la citation : ce qui est attendu. Dans le doute, c'est l'utilisateur.
  const quoi = /^[^:«]*/.exec(dit)[0];
  const nom = (/(?:^|[\s'’`«])([a-z0-9_]+(?:[.-][a-z0-9_-]+)*-\d+)(?=$|[\s,;.:)`»])/.exec(dit) ?? /^un (?:autre )?agent\s*:\s*[`«\s]*([a-z0-9_][a-z0-9_.-]*[a-z0-9_])/.exec(dit))?.[1] ?? null;
  if (!/utilisateur/i.test(quoi) && (/\b(?:sous-)?agents?\b|équipiers?|equipiers?/i.test(quoi) || (nom && quoi.includes(nom)))) {
    return { type: "agent", question: null, agent: nom, ...(/sous-agent/i.test(quoi) ? { sous_agent: true } : {}) };
  }
  if (!/^(?:une |la |ta )?r[ée]ponse/i.test(dit)) return { type: "ordre", question: null };
  const citee = /«\s*(.+?)\s*»/.exec(dit)?.[1] ?? /:\s*(.+)$/.exec(dit)?.[1];
  return { type: "reponse", question: citee || dit };
}

export function lireMission(texte) {
  const corps = { objectif: "", taches: "", attente: "", journal: "", compte_rendu: "" };
  let ici = null;
  for (const ligne of texte.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const titre = /^#{1,3}\s+(.+?)\s*:?\s*$/.exec(ligne)?.[1];
    const section = titre && SECTIONS[simple(titre)];
    if (section) ici = section;
    else if (ici) corps[ici] += `${ligne}\n`;
  }
  const compteRendu = {};
  let titre = null;
  for (const ligne of corps.compte_rendu.split("\n")) {
    const t = titreCompteRendu(ligne);
    if (t) { titre = t.titre; compteRendu[titre] = t.suite ? `${t.suite}\n` : ""; }
    else if (titre) compteRendu[titre] += `${ligne}\n`;
  }
  for (const t of Object.keys(compteRendu)) compteRendu[t] = compteRendu[t].trim();
  return {
    objectif: corps.objectif.replace(/\s+/g, " ").trim(),
    taches: [...corps.taches.matchAll(/^\s*[-*]\s*\[([ xX~?])\]\s*(.+?)\s*$/gm)]
      .map(([, m, t]) => ({ etat: MARQUES[m.toLowerCase()], texte: t })),
    // La ligne Attente vaut ou qu'elle soit : un agent la range parfois au journal.
    attente: lireAttente(corps.attente) ?? lireAttente(corps.journal),
    journal: corps.journal.split("\n").map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean),
    compte_rendu: compteRendu,
  };
}

// Ce que la cloture reclame en plus du compte rendu, dans le dossier du projet.
export const OU_EN_EST_ON = "Où en est-on";

export const titresManquants = (m) => TITRES_COMPTE_RENDU.filter((t) => !m.compte_rendu[t]);

// « Ce qui reste », une ligne par chose. « Rien » n'est pas une chose a faire.
export const resteAFaire = (m) =>
  (m.compte_rendu["Ce qui reste"] ?? "").split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*(?:\[.\]\s*)?/, "").trim())
    .filter((l) => l && !/^(?:rien|aucun|aucune|néant)\b[^,;:]{0,30}$/i.test(l));

// ---- Ce que Berlioz dit a l'agent a la fin d'un tour ------------------------------------------

const ATTENTE = "« Attente : un ordre », ou « Attente : une réponse de l'utilisateur : « ta question » », " +
  "ou, si c'est un équipier ou un autre agent que tu attends, « Attente : un agent : <son nom> »";

// `interroge` : sa reponse finit par une question. Mesure du 29/12/2026 (haiku) : deux fois sur quatre,
// l'agent interroge l'utilisateur et laisse « Attente : un ordre » ; il s'afficherait alors libre.
export function rappelFiche(m, chemin, { interroge = false } = {}) {
  const manque = [
    ...(m.objectif ? [] : ["sous « ## Objectif », l'objectif en une phrase, d'après ce que l'utilisateur t'a demandé"]),
    ...(m.attente ? [] : [`sous « ## Attente », ce que tu attends maintenant : ${ATTENTE}`]),
  ];
  if (!manque.length && interroge && m.attente.type !== "reponse") {
    return `Règle Berlioz : ta réponse finit par une question, et la ligne Attente de ta fiche (${chemin}) ne le dit pas. ` +
      "Si tu attends la réponse de l'utilisateur, écris-y « Attente : une réponse de l'utilisateur : « ta question » » ; sinon, laisse-la. Puis termine ton tour en reposant ta question, sans rien d'autre.";
  }
  return manque.length ? `Règle Berlioz : ta fiche de mission (${chemin}) est incomplète. Écris ${manque.join(" ; et ")}. Puis termine ton tour.` : null;
}

const titres = (liste) => liste.map((t) => `« ### ${t} »`).join(", ");

// Signee : dans un projet ou deux missions avancent, le texte de l'une ne vaut pas pour l'autre.
const demandeOuEnEstOn = (fichier, nom) =>
  `réécris ${fichier} : trois lignes au plus qui disent où en est le projet à quelqu'un qui n'a rien suivi, la dernière signée « AAAA-MM-JJ, ${nom} »`;

export const demandeCompteRendu = (chemin, ouEnEstOn = null, nom = null) =>
  `[Berlioz] L'utilisateur termine cette mission. Écris maintenant le compte rendu dans ta fiche (${chemin}), sous « ## Compte rendu », ` +
  `avec ces cinq titres, chacun suivi d'au moins une ligne : ${titres(TITRES_COMPTE_RENDU)}. ` +
  "Sous « Ce qui reste », une ligne par chose à faire, compréhensible sans avoir suivi la mission, ou « Rien ». " +
  (ouEnEstOn ? `Puis ${demandeOuEnEstOn(ouEnEstOn, nom)}. ` : "") +
  "Mets aussi tes tâches et ta ligne Attente à jour, puis termine ton tour : Berlioz t'éteindra.";

export function rappelCompteRendu(manque, chemin, ouEnEstOn = null, nom = null) {
  const absents = manque.filter((t) => t !== OU_EN_EST_ON);
  return "Règle Berlioz : l'utilisateur termine cette mission et le compte rendu est incomplet. " +
    (absents.length ? `Dans ${chemin}, sous « ## Compte rendu », écris ce qui manque, avec au moins une ligne sous chaque titre : ${titres(absents)}. ` : "") +
    (manque.includes(OU_EN_EST_ON) ? `Pour le projet, ${demandeOuEnEstOn(ouEnEstOn, nom)}. ` : "") +
    "Puis termine ton tour.";
}

// ---- Consignes de demarrage -------------------------------------------------------------------

const BERLIOZ = "Les messages qui commencent par [Berlioz] viennent du programme qui te fait tourner, pas de l'utilisateur. " +
  "Si SendMessage répond que plusieurs sessions portent le nom de ton destinataire, renvoie avec n'importe laquelle des références : " +
  "rien ne partira, et Berlioz te donnera l'adresse exacte à utiliser. " +
  "Un message [Berlioz] qui t'informe n'appelle aucune réponse ni aucun travail : prends-en note en une phrase.";

const nommes = (fiches) => fiches.map((f) => `${appeler(f)}${f.type === "principal" ? ", l'agent principal" : ""}`).join(" ; ");
const COURRIER = "Écris à un autre agent quand tu as quelque chose à lui demander ou à lui apprendre, pas pour accuser réception ni remercier : sans cela, vous vous répondriez sans fin. ";
// La liste date de l'allumage : le refus de Berlioz donne celle du moment.
const equipe = (autres) => (autres.length ? `Les agents permanents de l'utilisateur : ${nommes(autres)}. ` : "") +
  "D'autres ont pu arriver depuis : si l'utilisateur en nomme un que tu ne connais pas, écris à ce nom, et Berlioz te dira à qui tu peux écrire. ";

const chezLui = (fiche) => `Travaille dans ton dossier, ${fiche.dossier} : ne fouille pas le reste du disque. Ce que tu n'y trouves pas,`;

export function consigne(fiche, { persistants = [], role = null, chemin = null, projet: tenus = null } = {}) {
  const autres = persistants.filter((f) => f.nom !== fiche.nom);
  const libre = `Avec SendMessage, tu peux écrire aux agents permanents et aux agents de travail, à personne d'autre. ${equipe(autres)}${COURRIER}`;
  const projet = fiche.projet ? ` sur le projet ${fiche.projet}` : "";
  if (fiche.type === "principal") {
    return `Tu es « ${fiche.nom} », l'agent principal de Berlioz : tu tiens l'intendance et la mémoire partagée. ` +
      "Berlioz t'annonce l'ouverture, la clôture et l'interruption des missions des agents de travail : tu en prends note, " +
      "sans faire leur travail, ni répondre à leurs questions, ni ouvrir leur fiche tant qu'on ne te le demande pas. " +
      `${libre}${BERLIOZ}`;
  }
  if (fiche.type === "persistant") {
    return `Tu es « ${fiche.nom_affiche} », un agent permanent de Berlioz ; pour les autres agents, ton nom est « ${fiche.nom} ». ` +
      "L'utilisateur te garde d'un jour à l'autre : ton rôle, tes règles et ta mémoire sont ceux de ton dossier. " +
      `Tu n'as ni fiche de mission ni compte rendu à tenir pour Berlioz. ${libre}${BERLIOZ}`;
  }
  if (fiche.type === "equipier") {
    return `Tu es « ${fiche.nom} », un équipier de Berlioz${projet}. Ton rôle : ${role || "aider ton agent de travail"}. ` +
      `${chezLui(fiche)} demande-le à ton agent de travail. ` +
      `Tu travailles pour l'agent « ${fiche.parent} » : tu lui rends compte avec SendMessage, à lui et à personne d'autre. ${BERLIOZ}`;
  }
  // « Elle existe deja » : sur 402 conversations d'essai (29/12/2026 et 01/01/2027, haiku), 28 agents ont voulu creer son dossier
  // par une commande a leur premier tour. En mode de permission manuel, c'est une question posee a l'utilisateur pour rien.
  return `Tu es « ${fiche.nom} », un agent de travail de Berlioz${projet}. Ta mission est ce que l'utilisateur te demande dans son premier message. ` +
    `${chezLui(fiche)} demande-le à l'utilisateur. ` +
    `Tu tiens ta fiche de mission, ${chemin}, dès le premier tour et avant chaque fin de tour : l'objectif en une phrase, ` +
    "les tâches (- [ ] à faire, - [~] en cours, - [?] attend l'utilisateur, - [x] faite), le journal, une ligne par décision ou difficulté. " +
    "Elle existe déjà, dans son dossier : lis-la avec Read et écris-la avec Edit, jamais par une commande, qui pourrait demander une permission à l'utilisateur. " +
    `Sous « ## Attente », une seule ligne dit ce que tu attends : ${ATTENTE}. ` +
    (tenus ? `Avant de commencer, relis avec Read ce que les missions passées ont laissé, si ces fichiers existent : ${tenus.ouEnEstOn}, ${tenus.decisions} et ${tenus.reste}. ` +
      `Chaque décision de l'utilisateur sur le projet s'ajoute aussitôt à la fin de ${tenus.decisions}, une ligne : « - AAAA-MM-JJ : la décision ». ` +
      `Les maquettes, captures et prototypes vont dans ${tenus.artefacts}/. ` : "") +
    "Le compte rendu reste vide jusqu'à ce que l'utilisateur termine la mission ; ce n'est jamais toi qui la termines. " +
    `Avec SendMessage, tu peux écrire aux agents permanents, à tes équipiers et à tes propres sous-agents, à personne d'autre. ${equipe(autres)}${COURRIER}` +
    'Un équipier est un autre agent, dans ton dossier, que l\'utilisateur voit et à qui il peut parler : pour en allumer un, lance la commande ' +
    'berlioz teammate "<son rôle, en un ou deux mots>", qui te rend son nom. ' +
    "Pour attendre une réponse de lui, écris-le sous « ## Attente » et termine ton tour, sans commande qui patiente : sa réponse te réveille. " +
    'Quand tu n\'as plus besoin de lui, éteins-le : ' +
    `berlioz teammate dismiss "<son nom>". ${BERLIOZ}`;
}
