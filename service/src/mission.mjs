// La fiche de mission (contrat, section 3) : gabarit, lecture, controles, consignes. Module pur.

import { appeler } from "./courrier.mjs";

export const TITRES_COMPTE_RENDU = ["What you wanted", "What is done", "What is left", "Difficulties", "Rules to review"];

// Ce que les phrases ecrites aux agents citent de la fiche.
const NOMS = {
  objectif: "## Goal", attente: "## Waiting for", compteRendu: "## Final report", reste: "What is left", rien: "Nothing",
  ordre: "Waiting for: instructions", reponse: 'Waiting for: an answer from the user: "your question"', agent: "Waiting for: an agent: <its name>",
};

// Un agent n'a pas toujours l'heure : a qui on la demandait sans plus, il ecrivait 00:00 (recette/missions.mjs, 02/01/2027).
const HEURE = "Leave the time out if you do not know it, never make one up.";

// Le gabarit dit lui-meme comment le remplir : apres un resume de contexte, c'est lui que l'agent relit.
export const GABARIT = `# Mission

${NOMS.objectif}
<!-- One sentence, from the user's first message. -->

## Tasks
<!-- One per line: - [ ] to do, - [~] in progress, - [?] waiting for the user, - [x] done. -->

${NOMS.attente}
<!-- A single line, up to date at the end of every turn:
${NOMS.ordre}
or
${NOMS.reponse}
or, if you are waiting for a teammate or another agent
${NOMS.agent} -->

## Log
<!-- - YYYY-MM-DD HH:MM: decision, notable fact or difficulty, one line.
${HEURE} -->

${NOMS.compteRendu}
<!-- Empty as long as the mission is open. -->
`;

const simple = (t) => t.replace(/\s+/g, " ").toLowerCase().trim();
const SECTIONS = { goal: "objectif", tasks: "taches", "waiting for": "attente", log: "journal", "final report": "compte_rendu" };
const TITRES = new Map(TITRES_COMPTE_RENDU.map((t) => [simple(t), t]));
const MARQUES = { x: "fait", "~": "en-cours", "?": "t-attend", " ": "a-faire" };

// Un titre du compte rendu, sous les formes qu'un agent lui donne : « ### T », « **T** », « T : suite ».
function titreCompteRendu(ligne) {
  const nu = ligne.replace(/^[\s#>*_-]+/, "");
  const [, tete, suite = ""] = /^([^:*_]+?)\s*(?:[:*_]+\s*(.*))?$/.exec(nu) ?? [];
  const titre = tete && TITRES.get(simple(tete));
  return titre ? { titre, suite } : null;
}

// La question est dans la langue de l'utilisateur : ses guillemets aussi, droits, courbes ou francais.
function lireAttente(texte) {
  const trouvees = [...texte.matchAll(/^[\s>*_-]*Waiting for[\s*_]*:[\s*_]*(.+)$/gim)];
  if (!trouvees.length) return null;
  const dit = trouvees.at(-1)[1].replace(/[*_]+$/, "").trim();
  // Avant les deux-points ou la citation : ce qui est attendu. Dans le doute, c'est l'utilisateur.
  const quoi = /^[^:"“«]*/.exec(dit)[0];
  const nom = (/(?:^|[\s'’`"“«])([a-z0-9_]+(?:[.-][a-z0-9_-]+)*-\d+)(?=$|[\s,;.:)'’`"”»])/.exec(dit) ?? /^an(?:other)? agent\s*:\s*[`"“«\s]*([a-z0-9_][a-z0-9_.-]*[a-z0-9_])/i.exec(dit))?.[1] ?? null;
  const utilisateur = /\buser\b/i.test(quoi);
  if (!utilisateur && (/\b(?:sub-?)?agents?\b|\bteammates?\b/i.test(quoi) || (nom && quoi.includes(nom)))) {
    return { type: "agent", question: null, agent: nom, ...(/sub-?agent/i.test(quoi) ? { sous_agent: true } : {}) };
  }
  const citee = /["“«](.+)["”»]/.exec(dit)?.[1].trim();
  // « the user: "Which one?" » : sans le mot « answer », la question suffit.
  if (!/\b(?:answer|reply|response)\b/i.test(quoi) && !(utilisateur && citee)) return { type: "ordre", question: null };
  return { type: "reponse", question: citee || /:\s*(.+)$/.exec(dit)?.[1] || dit };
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
    // La ligne « Waiting for » vaut ou qu'elle soit : un agent la range parfois au journal.
    attente: lireAttente(corps.attente) ?? lireAttente(corps.journal),
    journal: corps.journal.split("\n").map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean),
    compte_rendu: compteRendu,
  };
}

// Ce que la cloture reclame en plus du compte rendu, dans le dossier du projet.
export const OU_EN_EST_ON = "Where things stand";

export const titresManquants = (m) => TITRES_COMPTE_RENDU.filter((t) => !m.compte_rendu[t]);

// « What is left », une ligne par chose. « Nothing » n'est pas une chose a faire ; un agent qui ecrit dans la langue de
// l'utilisateur le dit aussi en francais.
export const resteAFaire = (m) =>
  (m.compte_rendu[NOMS.reste] ?? "").split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*(?:\[.\]\s*)?/, "").trim())
    .filter((l) => l && !/^(?:(?:nothing|rien|aucun|aucune|néant)\b[^,;:]{0,30}|none[.!]?)$/i.test(l));

// ---- Ce que Berlioz dit a l'agent a la fin d'un tour ------------------------------------------

const ATTENTE = `"${NOMS.ordre}", or "${NOMS.reponse}", or, if you are waiting for a teammate or another agent, "${NOMS.agent}"`;

// `interroge` : sa reponse finit par une question. Mesure du 29/12/2026 (haiku) : deux fois sur quatre,
// l'agent interroge l'utilisateur et laisse la ligne qui dit qu'il attend un ordre ; il s'afficherait alors libre.
export function rappelFiche(m, chemin, { interroge = false } = {}) {
  const manque = [
    ...(m.objectif ? [] : [`under "${NOMS.objectif}", the goal in one sentence, from what the user asked you`]),
    ...(m.attente ? [] : [`under "${NOMS.attente}", what you are waiting for now: ${ATTENTE}`]),
  ];
  if (!manque.length && interroge && m.attente.type !== "reponse") {
    return `Berlioz rule: your answer ends with a question, and the line under "${NOMS.attente}" in your mission sheet (${chemin}) doesn't say so. ` +
      `If you are waiting for the user's answer, write "${NOMS.reponse}" there; if not, leave it. Then end your turn by asking your question again, and nothing else.`;
  }
  return manque.length ? `Berlioz rule: your mission sheet (${chemin}) is incomplete. Write ${manque.join("; and ")}. Then end your turn.` : null;
}

const titres = (liste) => liste.map((t) => `"### ${t}"`).join(", ");

// Signee : dans un projet ou deux missions avancent, le texte de l'une ne vaut pas pour l'autre.
const demandeOuEnEstOn = (fichier, nom) =>
  `rewrite ${fichier}: three lines at most that tell someone who hasn't followed where the project stands, the last one signed "YYYY-MM-DD, ${nom}"`;

export const demandeCompteRendu = (chemin, ouEnEstOn = null, nom = null) =>
  `[Berlioz] The user is finishing this mission. Write the final report now in your mission sheet (${chemin}), under "${NOMS.compteRendu}", ` +
  `with these five headings, each followed by at least one line: ${titres(TITRES_COMPTE_RENDU)}. ` +
  `Under "${NOMS.reste}", one line per thing left to do, clear to someone who hasn't followed the mission, or "${NOMS.rien}". ` +
  (ouEnEstOn ? `Then ${demandeOuEnEstOn(ouEnEstOn, nom)}. ` : "") +
  `Also bring your tasks and the line under "${NOMS.attente}" up to date, then end your turn: Berlioz will turn you off.`;

export function rappelCompteRendu(manque, chemin, ouEnEstOn = null, nom = null) {
  const absents = manque.filter((t) => t !== OU_EN_EST_ON);
  return "Berlioz rule: the user is finishing this mission and the final report is incomplete. " +
    (absents.length ? `In ${chemin}, under "${NOMS.compteRendu}", write what is missing, with at least one line under each heading: ${titres(absents)}. ` : "") +
    (manque.includes(OU_EN_EST_ON) ? `For the project, ${demandeOuEnEstOn(ouEnEstOn, nom)}. ` : "") +
    "Then end your turn.";
}

// ---- Consignes de demarrage -------------------------------------------------------------------

// La langue : Berlioz ecrit en anglais au milieu de la conversation, ce qui ne doit pas changer celle de l'utilisateur.
const BERLIOZ = "Answer the user in the language they write to you in, even though Berlioz writes to you in English. " +
  "Messages that start with [Berlioz] come from the program that runs you, not from the user. " +
  "If SendMessage says that several sessions have the name of your recipient, send again with any of the references: " +
  "nothing will be sent, and Berlioz will give you the exact address to use. " +
  "A [Berlioz] message that only tells you something needs no reply and no work: take note of it in one sentence.";

const nommes = (fiches) => fiches.map((f) => `${appeler(f)}${f.type === "principal" ? ", the main agent" : ""}`).join("; ");
const COURRIER = "Write to another agent when you have something to ask or to tell it, not to acknowledge or to thank: otherwise you would answer each other forever. ";
// La liste date de l'allumage : le refus de Berlioz donne celle du moment.
const equipe = (autres) => (autres.length ? `The user's permanent agents: ${nommes(autres)}. ` : "") +
  "Others may have arrived since: if the user names one you don't know, write to that name, and Berlioz will tell you who you can write to. ";

const chezLui = (fiche) => `Work in your folder, ${fiche.dossier}: don't search the rest of the disk. For anything you don't find there,`;

export function consigne(fiche, { persistants = [], role = null, chemin = null, projet: tenus = null } = {}) {
  const autres = persistants.filter((f) => f.nom !== fiche.nom);
  const libre = `With SendMessage, you can write to permanent agents and to work agents, and to no one else. ${equipe(autres)}${COURRIER}`;
  const projet = fiche.projet ? ` on the project ${fiche.projet}` : "";
  if (fiche.type === "principal") {
    return `You are "${fiche.nom}", the main agent of Berlioz: you take care of the housekeeping and the shared memory. ` +
      "Berlioz tells you when the missions of work agents open, close or are interrupted: you take note of it, " +
      "without doing their work, answering their questions, or opening their mission sheets unless you are asked to. " +
      `${libre}${BERLIOZ}`;
  }
  if (fiche.type === "persistant") {
    return `You are "${fiche.nom_affiche}", a permanent agent of Berlioz; to other agents, your name is "${fiche.nom}". ` +
      "The user keeps you from one day to the next: your role, your rules and your memory are those of your folder. " +
      `You have no mission sheet or final report to keep for Berlioz. ${libre}${BERLIOZ}`;
  }
  if (fiche.type === "equipier") {
    return `You are "${fiche.nom}", a teammate in Berlioz${projet}. Your role: ${role || "help your work agent"}. ` +
      `${chezLui(fiche)} ask your work agent. ` +
      `You work for the agent "${fiche.parent}": you report to it with SendMessage, and write to no one else. ${BERLIOZ}`;
  }
  // « It already exists » : sur 402 conversations d'essai (29/12/2026 et 01/01/2027, haiku), 28 agents ont voulu creer son dossier
  // par une commande a leur premier tour. En mode de permission manuel, c'est une question posee a l'utilisateur pour rien.
  return `You are "${fiche.nom}", a work agent of Berlioz${projet}. Your mission is what the user asks for in their first message. ` +
    `${chezLui(fiche)} ask the user. ` +
    `You keep your mission sheet, ${chemin}, from the first turn and before the end of every turn: the goal in one sentence, ` +
    "the tasks (- [ ] to do, - [~] in progress, - [?] waiting for the user, - [x] done), the log, one line per decision or difficulty (- YYYY-MM-DD HH:MM: what happened). " +
    `${HEURE} ` +
    "It already exists, and so does its folder: read it with Read and write it with Edit, never with a command, which could ask the user for a permission. " +
    "Write in it in the user's language, and keep its headings as they are. " +
    `Under "${NOMS.attente}", a single line says what you are waiting for, in exactly one of these forms: ${ATTENTE}. ` +
    (tenus ? `Before you start, read with Read what past missions left, if these files exist: ${tenus.ouEnEstOn}, ${tenus.decisions} and ${tenus.reste}. ` +
      `Every decision the user makes about the project is added at once to the end of ${tenus.decisions}, on one line: "- YYYY-MM-DD: the decision". ` +
      `Mockups, screenshots and prototypes go in ${tenus.artefacts}/. ` : "") +
    "The final report stays empty until the user finishes the mission; you never finish it yourself. " +
    `With SendMessage, you can write to permanent agents, to your teammates and to your own subagents, and to no one else. ${equipe(autres)}${COURRIER}` +
    "A teammate is another agent, in your folder, that the user can see and talk to: to start one, run the command " +
    'berlioz teammate "<its role, in one or two words>", which gives you its name. ' +
    `To wait for its answer, write so under "${NOMS.attente}" and end your turn, without a command that waits: its answer wakes you up. ` +
    "When you no longer need it, turn it off: " +
    `berlioz teammate dismiss "<its name>". ${BERLIOZ}`;
}
