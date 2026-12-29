// DONNÉES D'EXEMPLE, pour dessiner la fenêtre sans le service (?exemple). Elles
// ne prouvent rien : la jauge est relevée sur un vrai Claude Code (essai du
// 28/12/2026, statut-essai-b.json), les fiches et le terminal sont écrits à la main.

import type { Prise } from "../client";
import { aQui, quand } from "../horaire";
import type { Aujourdhui, Automatisation, Capot, Cible, Compris, FicheAgent, Geste, Horaire, Jauge, LigneCourrier, Mission, MissionProjet, Note, Projet, Reglages, Sections } from "../types";

const JAUGE: Jauge = {
  contexte_pct: 9,
  modele: "Opus 5.6",
  effort: "high",
  quota: { cinq_heures_pct: 0, semaine_pct: 90 },
};

const ilYA = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const L = "lecture", E = "ecriture", C = "commit", D = "delegation";
const gestes = (...l: [number, Geste["sens"]][]): Geste[] => l.map(([min, sens]) => ({ heure: ilYA(min), sens }));

function fiche(nom: string, plus: Partial<FicheAgent>): FicheAgent {
  return {
    nom,
    type: "travail",
    dossier: "/home/exemple",
    projet: null,
    mission: null,
    parent: null,
    etat: "libre",
    depuis: ilYA(3),
    question: null,
    attend: null,
    jauge: JAUGE,
    activite: [],
    ...plus,
  };
}

const dossierMission = (nom: string) => `/exemple/missions/${nom}`;
const AGENTS = (): FicheAgent[] => FICHES().map((a) => ({ ...a, mission: a.type === "travail" ? dossierMission(a.nom) : null }));
const FICHES = (): FicheAgent[] => [
  fiche("ridkod-1", { projet: "ridkod", etat: "travaille", depuis: ilYA(12), jauge: { ...JAUGE, contexte_pct: 61 }, activite: gestes([9.4, L], [9.2, L], [8.9, L], [7.6, E], [7.1, E], [6.8, C], [5, L], [4.6, L], [3.1, E], [2.2, E], [1.4, L], [0.6, C]) }),
  fiche("berlioz-1", { projet: "berlioz", etat: "travaille", attend: "berlioz-1.relecteur-1", depuis: ilYA(4), jauge: { ...JAUGE, contexte_pct: 38 }, activite: gestes([4, L], [3.8, L], [3.5, L], [2.9, D], [1.6, E], [1.2, E], [0.8, E]) }),
  fiche("jarvis", { type: "principal", depuis: ilYA(26) }),
  fiche("berlioz-1.claudette-1", { type: "equipier", parent: "berlioz-1", projet: "berlioz", depuis: ilYA(8), activite: gestes([9.8, L], [9.1, E], [8.7, E], [8.2, C]) }),
  fiche("berlioz-1.relecteur-1", { type: "equipier", parent: "berlioz-1", projet: "berlioz", etat: "travaille", depuis: ilYA(2), activite: gestes([1.9, L], [1.7, L], [1.3, L], [0.9, L], [0.4, L]) }),
  fiche("clairiere-2", {
    projet: "clairiere",
    etat: "t-attend",
    depuis: ilYA(41),
    activite: [],
    question: "Je fusionne la branche des prépas, ou tu veux la relire avant ?",
  }),
  fiche("sans-projet-3", { depuis: ilYA(95) }),
  fiche("berlioz-0", { projet: "berlioz", etat: "eteint", depuis: ilYA(3180), jauge: null }),
  fiche("memoire-1", { projet: "memoire", etat: "interrompu", depuis: ilYA(18) }),
];

const heureLocale = (min: number) => {
  const d = new Date(Date.now() - min * 60_000);
  const n = (x: number) => String(x).padStart(2, "0");
  return `${n(d.getDate())}/${n(d.getMonth() + 1)} ${n(d.getHours())}h${n(d.getMinutes())}`;
};

function mission(agent: string, projet: string | null, min: number, s: Partial<Sections>, equipiers: [string, string, string][] = []): Mission {
  return {
    texte: "",
    faits: {
      titre: s.objectif ?? null,
      projet,
      agent,
      ouverte: ilYA(min),
      ouverte_par: "utilisateur",
      dossier: projet ? `/home/exemple/projets/${projet}` : "/home/exemple/Berlioz/missions",
      etat: "ouverte",
      sans_fin: false,
      equipiers: equipiers.map(([nom, role, etat]) => ({ nom, role, etat })),
      close: null,
    },
    sections: { objectif: "", taches: [], attente: null, journal: [], compte_rendu: {}, ...s },
  };
}

const close = (m: Mission, min: number): Mission => ({ ...m, faits: { ...m.faits!, etat: "close", close: ilYA(min) } });
const MISSIONS = (): Record<string, Mission> => ({
  "berlioz-1": mission("berlioz-1", "berlioz", 320, {
    objectif: "Reprendre Berlioz : revoir les écrans et le moteur, cadrer la V1 avant tout développement.",
    taches: [
      { etat: "fait", texte: "Remettre Berlioz en marche" },
      { etat: "fait", texte: "Accueil et flotte" },
      { etat: "en-cours", texte: "Fiche d'agent" },
      { etat: "a-faire", texte: "Graphe" },
      { etat: "a-faire", texte: "Projets et planning" },
      { etat: "a-faire", texte: "Cadrage écrit de la V1" },
    ],
    journal: [
      `${heureLocale(140)} : prototype côte à côte montré.`,
      `${heureLocale(120)} : décision, le terminal reste tel quel pour la V1.`,
      `${heureLocale(115)} : décision, l'agent rédige la règle, le principal la range.`,
    ],
    attente: { type: "agent", question: null, agent: "relecteur-1" },
  }, [["berlioz-1.claudette-1", "prototype du terminal", "allume"], ["berlioz-1.relecteur-1", "relire le contrat", "allume"], ["berlioz-1.sonde-1", "mesurer la ligne d'état", "rendu"]]),
  "ridkod-1": mission("ridkod-1", "ridkod", 75, {
    objectif: "Corriger la reprise de leçon après une coupure du réseau.",
    taches: [
      { etat: "fait", texte: "Reproduire la perte de progression" },
      { etat: "en-cours", texte: "Garder la progression en attente dans `offline-queue.ts`" },
      { etat: "a-faire", texte: "Rejouer sur un téléphone lent" },
    ],
    journal: [`${heureLocale(40)} : la file est vidée avant la réponse du serveur.`],
  }),
  "clairiere-2": mission("clairiere-2", "clairiere", 190, {
    objectif: "Mettre en ligne les fiches des classes prépas.",
    taches: [
      { etat: "fait", texte: "Construire la base" },
      { etat: "fait", texte: "Test d'accès sur les noms et les sigles" },
      { etat: "t-attend", texte: "Fusionner la branche des prépas" },
      { etat: "a-faire", texte: "Mise en ligne" },
    ],
    attente: { type: "reponse", question: "Je fusionne la branche des prépas, ou tu veux la relire avant ?" },
  }),
  "memoire-1": mission("memoire-1", "memoire", 60, {
    objectif: "Écrire le plan du chapitre 2.",
    taches: [{ etat: "a-faire", texte: "Plan du chapitre 2" }],
  }),
  "sans-projet-3": mission("sans-projet-3", null, 95, {}),
  "berlioz-0": close(mission("berlioz-0", "berlioz", 4320, {
    objectif: "Le graphe se trace seul et garde ses cartes.",
    taches: [{ etat: "fait", texte: "Tracer les liens" }, { etat: "fait", texte: "Garder les cartes posées" }],
    compte_rendu: {
      "Ce que tu voulais": "Un graphe qui se dessine tout seul.",
      "Ce qui est fait": "- Les liens se tracent\n- Une carte posée reste où on l'a mise",
      "Ce qui reste": "- Écrire le cadrage de la V1\n- Installation en un clic",
      "Les difficultés": "Aucune.",
      "Les règles à revoir": "Rien.",
    },
  }), 3180),
});

const passee = (agent: string, titre: string, ouverte: number, close: number): MissionProjet => ({
  titre, agent, etat: "close", ouverte: ilYA(ouverte), close: ilYA(close), sans_fin: false, fiche: `${dossierMission(agent)}/mission.md`,
});
const J = 1440;
const PROJETS = (): Projet[] => {
  const p = (nom: string, plus: Partial<Projet>): Projet => ({
    nom, dossier: `/home/exemple/projets/${nom}`, missions_ouvertes: 0, derniere_activite: null, description: null, etat: "actif",
    liens: [], documents: [{ nom: "README.md", chemin: `/home/exemple/projets/${nom}/README.md` }], missions: [], ou_en_est_on: null, decisions: [], artefacts: [], reste: null, git: null, ...plus,
  });
  return [
    p("berlioz", {
      derniere_activite: ilYA(2),
      ou_en_est_on: { texte: "Cadrage de la V1 en cours. Les écrans sont revus un par un.", heure: ilYA(130) },
      decisions: [
        { date: "2026-12-28", texte: "La conversation est le vrai terminal Claude Code." },
        { date: "2026-12-28", texte: "Un projet est un dossier, tout est dedans." },
        { date: "2026-12-28", texte: "Le graphe se trace seul, on place les cartes à la main." },
        { date: null, texte: "Une décision sans date reste lisible." },
      ],
      artefacts: [["Schéma du moteur.md", "texte"], ["prototype-terminal.html", "page"], ["accueil.png", "image"], ["captures de la revue", "dossier"]].map(([nom, type]) => ({ nom, type, chemin: `/home/exemple/projets/berlioz/.berlioz/artefacts/${nom}` })),
      description: "Application de bureau pour piloter une équipe d'agents.",
      liens: [{ nom: "Dépôt GitHub", url: "https://github.com" }, { nom: "Maquette de référence", url: "https://claude.ai" }],
      documents: ["README.md", "CLAUDE.md", "docs/v2/CONTRAT.md", "docs/v2/.brouillon.md"].map((d) => ({ nom: d.split("/").pop()!, chemin: `/home/exemple/projets/berlioz/${d}` })),
      missions: [
        passee("berlioz-mac", "Livrer la version Mac", 40 * J, 19 * J),
        passee("berlioz-refonte", "Refondre les écrans d'après la charte", 110 * J, 105 * J),
        passee("berlioz-debut", "Créer le projet", 160 * J, 160 * J - 45),
      ],
      reste: { agent: "berlioz-0", lignes: ["Écrire le cadrage de la V1", "Remplacer le moteur par de vrais Claude Code", "Installation en un clic", "Relire la page d'accueil sur un petit écran"] },
      git: {
        commits: ["Contrat : registre du courrier, projets, capot", "Planning et graphe", "Mission dans la fiche", "Le cadre de la fenêtre"].map((sujet, i) => ({ sha: `c08ec4${i}`, heure: ilYA(200 + i * 900), auteur: "Exemple", sujet })),
        langages: [{ nom: "JavaScript", pct: 58 }, { nom: "TypeScript", pct: 31 }, { nom: "CSS", pct: 9 }, { nom: "HTML", pct: 2 }],
      },
    }),
    p("ridkod", { derniere_activite: ilYA(75) }),
    p("clairiere", { derniere_activite: ilYA(41) }),
    p("memoire", { derniere_activite: ilYA(1100) }),
    p("un-projet-au-nom-vraiment-tres-long-pour-voir", {}),
  ];
};

/** La prochaine fois qu'il sera cette heure-là, dans `jours` jours ou plus. */
const dans = (jours: number, h: number, m: number) => {
  const d = new Date();
  d.setDate(d.getDate() + jours);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const SEMAINE = ["lun", "mar", "mer", "jeu", "ven"];
const enClair = (a: { horaire: Horaire; cible: Cible; texte: string }) => `${quand(a.horaire)}, écrire à ${aQui(a.cible)} : « ${a.texte} »`;
const AUTOMATISATIONS = (): Automatisation[] => ([
  { slug: "resume-du-matin", phrase: "tous les matins de semaine à 8h30, demande à jarvis le résumé de la veille", horaire: { type: "weekly", jours: SEMAINE, heure: "08:30" }, cible: { agent: "jarvis" }, texte: "Fais-moi le résumé de la veille.", active: true, prochain: dans(1, 8, 30), passages: [-1, 0].map((j) => ({ heure: dans(j, 8, 30), prevu: dans(j, 8, 30), reussi: true, pourquoi: null, agent: "jarvis" })), en_cours: false },
  { slug: "dependances", phrase: "chaque lundi à 9h, ouvre un agent sur ridkod pour vérifier les dépendances", horaire: { type: "weekly", jours: ["lun"], heure: "09:00" }, cible: { nouvel_agent: { projet: "ridkod" } }, texte: "Vérifie les dépendances du projet et dis-moi lesquelles sont en retard.", active: true, prochain: dans(6, 9, 0), passages: [{ heure: dans(-1, 9, 0), prevu: dans(-1, 9, 0), reussi: false, pourquoi: "texte non remis : l'agent posait une question", agent: null }], en_cours: false },
  { slug: "sauvegarde", phrase: "toutes les 2 heures, demande à memoire-1 de sauvegarder", horaire: { type: "interval", minutes: 120 }, cible: { agent: "memoire-1" }, texte: "Sauvegarde le travail en cours.", active: false, prochain: null, passages: [], en_cours: false },
] as Omit<Automatisation, "en_clair">[]).map((a) => ({ ...a, en_clair: enClair(a) }));
/** Une lecture très grossière, pour dessiner : le vrai fait lire la phrase par Claude Code. */
const comprendre = (phrase: string): Compris => {
  const heure = /(\d{1,2})\s*h\s*(\d{2})?/.exec(phrase);
  const horaire = heure ? { heure: `${heure[1].padStart(2, "0")}:${heure[2] ?? "00"}` } : null;
  const lu = {
    horaire: horaire && ((/semaine/.test(phrase) ? { type: "weekly", jours: SEMAINE, ...horaire } : { type: "daily", ...horaire }) as Horaire),
    cible: /jarvis/.test(phrase) ? { agent: "jarvis" } : null,
    texte: "Fais-moi le résumé de la veille.",
  };
  return {
    nom: "essai",
    phrase,
    ...lu,
    en_clair: lu.horaire && lu.cible && enClair({ ...lu, horaire: lu.horaire, cible: lu.cible }),
    problemes: [...(lu.horaire ? [] : ["La phrase ne dit pas à quelle heure."]), ...(lu.cible ? [] : ["La phrase ne dit pas à qui."])],
  };
};

const AUJOURDHUI = (): Aujourdhui => ({
  agenda: {
    connecte: true,
    lu: ilYA(4),
    erreur: null,
    evenements: [
      { debut: dans(0, 0, 0), fin: dans(1, 0, 0), titre: "Semaine de révision", lieu: null, journee: true },
      { debut: ilYA(200), fin: ilYA(140), titre: "Dentiste", lieu: "12 rue des Lilas", journee: false },
      { debut: ilYA(20), fin: ilYA(-40), titre: "Point hebdomadaire", lieu: null, journee: false },
      { debut: ilYA(-120), fin: ilYA(-180), titre: "Relecture du plan du chapitre 2 avec toute l'équipe", lieu: "Salle B12", journee: false },
    ],
  },
  emails: {
    connecte: true,
    lu: ilYA(2),
    erreur: null,
    compte: "toi@exemple.invalid",
    non_lus: 5,
    derniers: ["Compte rendu de lundi", "Ta commande est partie", "Invitation : point hebdomadaire", "Votre facture de décembre est disponible dans votre espace"].map((objet, i) => ({ de: `Expéditeur ${i + 1}`, objet, heure: ilYA(25 + i * 400), lu: i > 1 })),
  },
});
/** Un carré orange, pour voir une image s'ouvrir. */
const IMAGE = "R0lGODdhAQABAIAAAP9KAAAAACwAAAAAAQABAAACAkQBADs=";

const COURRIER = (): LigneCourrier[] => [
  { heure: ilYA(318), de: "berlioz", vers: "jarvis", debut: "Mission ouverte : berlioz-1 sur berlioz. Objectif : reprendre Berlioz.", refuse: false, remis: true },
  { heure: ilYA(130), de: "berlioz-1", vers: "berlioz-1.claudette-1", debut: "Monte un prototype du terminal, les deux versions côte à côte. Rends-moi une capture de chaque.", refuse: false, remis: true },
  { heure: ilYA(96), de: "berlioz-1.claudette-1", vers: "berlioz-1", debut: "Les deux versions tournent. Captures dans artefacts/. La molette saccade dans la seconde.", refuse: false, remis: true },
  { heure: ilYA(90), de: "berlioz-1.claudette-1", vers: "jarvis", debut: "Le prototype du terminal est prêt.", refuse: true, remis: false },
  { heure: ilYA(34), de: "berlioz", vers: "berlioz-1.claudette-1", debut: "Ton agent a changé d'objectif : relis sa fiche avant de continuer.", refuse: false, remis: false },
  { heure: ilYA(12), de: "berlioz-1", vers: "jarvis", debut: "Règle à ranger : dans le choix du modèle, on ferme par Échap, jamais par Entrée.", refuse: false, remis: true },
];

const G = "\x1b[38;5;246m";
const N = "\x1b[0m";
const ecran = (colonnes: number) =>
  [
    `\x1b[48;5;237m❯ on passe à la fiche d'agent, donne-moi ton avis${" ".repeat(Math.max(0, colonnes - 50))}${N}`,
    "",
    "● Je relis les captures de la fiche, puis je te réponds.",
    `  ${G}Read 3 files (ctrl+o to expand)${N}`,
    "",
    "● Mon avis en trois points :",
    "",
    "  1. \x1b[1mGarder l'en-tête\x1b[0m, il dit qui travaille et sur quoi.",
    "  2. \x1b[1mRemplacer la conversation par le terminal\x1b[0m : rien à redessiner, rien à perdre.",
    "  3. \x1b[1mAlléger les réglages\x1b[0m, ils se lisent dans Claude Code.",
    "",
    `${G}✻ Worked for 41s${N}`,
    "",
    `${G}${"─".repeat(colonnes)}${N}`,
    "❯\u00a0",
    `${G}${"─".repeat(colonnes)}${N}`,
    `  \x1b[33m⏵⏵ auto mode on${N} ${G}(shift+tab to cycle)${N}`,
  ].join("\r\n") + "\x1b[2A\r\x1b[2C";

/** sans-projet-3 n'a encore rien reçu : sa liste n'est pas complète. */
const capot = (nom: string): Capot => {
  const consigne = `Tu es « ${nom} », un agent de travail de Berlioz. Ta mission est ce que l'utilisateur te demande dans son premier message. Tu tiens ta fiche de mission dès le premier tour et avant chaque fin de tour : l'objectif en une phrase, les tâches, le journal, une ligne par décision ou difficulté.`;
  const neuf = nom === "sans-projet-3";
  return {
    constate: !neuf,
    harnais: { nom: "claude-code", version: "2.1.358" },
    lance: ilYA(320),
    commande: ["/usr/local/bin/claude", "--name", nom, "--settings", `/home/exemple/Berlioz/agents/${nom}/reglages.json`, "--append-system-prompt", consigne],
    consigne,
    reglages: { fichier: `/home/exemple/Berlioz/agents/${nom}/reglages.json`, signaux: ["SessionStart", "PreToolUse", "Stop"], permissions: ["Edit(mission.md)", "Bash(berlioz equipier *)"] },
    fichiers: [
      { chemin: "/home/exemple/.claude/CLAUDE.md", type: "User", taille: 4300 },
      { chemin: "/home/exemple/projets/berlioz/CLAUDE.md", type: "Project", taille: 31000 },
      ...(neuf ? [] : [{ chemin: "/home/exemple/.claude/projects/berlioz/memory/MEMORY.md", type: "AutoMem", taille: 18200 }]),
    ],
    mcp: neuf ? null : [["vault-obsidian", 14], ["gmail", 22], ["agenda", 9], ["lecteur-pdf", 1]].map(([n, o]) => ({ nom: String(n), etat: "branche" as const, outils: Number(o) })).concat([{ nom: "whisper", etat: "en-echec" as never, outils: 0 }]),
    skills: neuf ? null : ["decision", "deploy-berlioz", "docx", "impeccable", "journal", "order", "planning", "prism", "verify-web", "vocal"],
  };
};

const refuser = (m: string): never => {
  throw new Error(m);
};

export function priseExemple(): Prise {
  // `?exemple=neuf` : un premier lancement. `sans-claude` : le même, sans le harnais. `sans-principal` : des
  // agents, mais pas encore de principal, et rien de connecté.
  const cas = new URLSearchParams(window.location.search).get("exemple");
  const neuve = cas === "neuf" || cas === "sans-claude";
  const sansPrincipal = neuve || cas === "sans-principal";
  let agents = neuve ? [] : AGENTS().filter((a) => !sansPrincipal || a.type !== "principal");
  const missions = MISSIONS();
  const courrier = COURRIER();
  let projets = neuve ? [] : PROJETS();
  let automatisations = neuve ? [] : AUTOMATISATIONS();
  const poserAutomatisations = (l: Automatisation[]) => {
    automatisations = l;
    dire({ event: "automatisations.change", params: { automatisations } });
    return null;
  };
  let aujourdhui: Aujourdhui = sansPrincipal ? { agenda: { connecte: false }, emails: { connecte: false } } : AUJOURDHUI();
  const poserJour = (plus: Partial<Aujourdhui>) => {
    aujourdhui = { ...aujourdhui, ...plus };
    dire({ event: "aujourdhui.change", params: aujourdhui });
    return Object.values(plus)[0];
  };
  let reglages: Reglages = {
    dossier_projets: "/home/exemple/projets",
    principal: sansPrincipal ? null : { nom: "jarvis", dossier: "/home/exemple" },
    liens: [
      { nom: "GitHub", url: "https://github.com" },
      { nom: "Vercel", url: "https://vercel.com" },
      { nom: "Claude", url: "https://claude.ai" },
      { nom: "Documentation", url: "https://exemple.invalid/une/adresse/assez/longue/pour/etre/coupee/a/l/affichage?et=la&suite=aussi" },
    ],
    projets: [],
  };
  /** Un projet, avec les missions que les agents d'exemple portent en ce moment. */
  const projet = (nom: unknown): Projet | undefined => {
    const p = projets.find((x) => x.nom === nom);
    if (!p) return undefined;
    const vivantes = Object.values(missions).flatMap(({ faits: f, sections }): MissionProjet[] =>
      f && f.projet === nom ? [{ titre: sections.objectif || null, agent: f.agent, etat: f.etat, ouverte: f.ouverte, close: f.close, sans_fin: false, fiche: `${dossierMission(f.agent)}/mission.md` }] : [],
    );
    const toutes = [...vivantes, ...p.missions];
    return { ...p, missions: toutes, missions_ouvertes: toutes.filter((m) => m.etat !== "close").length };
  };
  const posees: Record<string, { x: number; y: number }> = {};
  // Un faux message, pour voir passer un carré : `berliozExemple.message(de, vers)`.
  const message = (de: string, vers: string, refuse = false, remis = !refuse) => {
    const ligne = { heure: ilYA(0), de, vers, debut: "Un message d'exemple.", refuse, remis };
    courrier.push(ligne);
    dire({ event: "courrier.nouveau", params: { ligne } });
  };
  (window as unknown as { berliozExemple: unknown }).berliozExemple = { message, poserJour };
  let notes: Note[] = neuve ? [] : [
    { id: "1", texte: "Relire le contrat de Berlioz", fait: false, creee: ilYA(300) },
    { id: "2", texte: "Changer la batterie du portable", fait: false, creee: ilYA(200) },
    { id: "3", texte: "Rendre le dossier de stats", fait: true, creee: ilYA(100) },
  ];
  const poserNotes = (l: Note[]) => {
    notes = l;
    dire({ event: "notes.change", params: { notes } });
    return null;
  };
  const prise: Prise = { onopen: null, onmessage: null, onclose: null, onerror: null, close() {}, send };
  const dire = (m: unknown) => prise.onmessage?.({ data: JSON.stringify(m) });

  const poserMission = (nom: string, m: Mission) => {
    missions[nom] = m;
    dire({ event: "mission.change", params: { agent: nom } });
  };

  function repondre(method: string, p: Record<string, unknown>): unknown {
    const poser = (nom: unknown, plus: Partial<FicheAgent>) => {
      agents = agents.map((a) => (a.nom === nom ? { ...a, ...plus, depuis: ilYA(0) } : a));
      return agents.find((a) => a.nom === nom);
    };
    switch (method) {
      case "agents.lister":
        return agents;
      case "mission.lire":
        return missions[String(p.agent)];
      case "mission.terminer": {
        const nom = String(p.agent);
        const m = missions[nom];
        poserMission(nom, { ...m, faits: { ...m.faits!, etat: "en-cloture" } });
        setTimeout(() => {
          const compte_rendu = {
            "Ce que tu voulais": m.sections.objectif,
            "Ce qui est fait": "- L'accueil trié par attention\n- La fiche d'agent, avec son vrai terminal",
            "Ce qui reste": "- Le graphe\n- Le planning",
            "Les difficultés": "Le menu des commandes affiche un second curseur, qui trompait la lecture de l'écran.",
            "Les règles à revoir": "Rien.",
          };
          poserMission(nom, { ...m, faits: { ...m.faits!, etat: "close", close: ilYA(0) }, sections: { ...m.sections, compte_rendu } });
          for (const a of agents.filter((x) => x.nom === nom || x.parent === nom)) {
            dire({ event: "agent.change", params: { agent: poser(a.nom, { etat: "eteint" }) } });
          }
        }, 1500);
        return null;
      }
      case "projets.lister":
        return projets.map((p2) => {
          const { nom, dossier, missions_ouvertes, derniere_activite } = projet(p2.nom)!;
          return { nom, dossier, missions_ouvertes, derniere_activite };
        });
      case "projet.lire":
        return projet(p.nom) ?? refuser(`projet inconnu : ${p.nom}`);
      case "projet.creer": {
        const dossier = String(p.dossier);
        if (!dossier.startsWith("/")) return refuser("dossier : chemin complet d'un dossier existant attendu");
        const neuf: Projet = { nom: dossier.split("/").pop()!, dossier, missions_ouvertes: 0, derniere_activite: null, description: null, etat: "actif", liens: [], documents: [], missions: [], ou_en_est_on: null, decisions: [], artefacts: [], reste: null, git: null };
        projets = [neuf, ...projets];
        return neuf;
      }
      case "graphe.lire":
        return posees;
      case "graphe.placer":
        posees[String(p.nom)] = { x: Number(p.x), y: Number(p.y) };
        dire({ event: "graphe.change", params: { positions: posees } });
        return null;
      case "courrier.lister":
        return courrier.filter((l) => !p.agent || l.de === p.agent || l.vers === p.agent);
      case "agent.ouvrir": {
        if (p.type === "equipier") {
          const parent = agents.find((a) => a.nom === p.parent)!;
          const neuf = fiche(`${parent.nom}.${p.role}-1`, { type: "equipier", parent: parent.nom, projet: parent.projet, etat: "demarre", depuis: ilYA(0), jauge: null });
          agents = [...agents, neuf];
          const m = missions[parent.nom];
          poserMission(parent.nom, { ...m, faits: { ...m.faits!, equipiers: [...m.faits!.equipiers, { nom: neuf.nom, role: String(p.role), etat: "allume" }] } });
          return neuf;
        }
        if (p.type === "principal") {
          const neuf = fiche(reglages.principal?.nom || "principal", { type: "principal", dossier: reglages.principal?.dossier || "/home/exemple/Berlioz", etat: "demarre", depuis: ilYA(0), jauge: null });
          agents = [neuf, ...agents];
          return neuf;
        }
        const nomProjet = p.projet ? String(p.projet) : null;
        const nom = `${nomProjet ?? "travail"}-${agents.length}`;
        const neuf = fiche(nom, { projet: nomProjet, mission: dossierMission(nom), etat: "demarre", depuis: ilYA(0), jauge: null });
        agents = [...agents, neuf];
        poserMission(nom, mission(nom, nomProjet, 0, {}));
        return neuf;
      }
      case "agent.eteindre":
        return poser(p.nom, { etat: "eteint" });
      case "agent.rallumer":
        return poser(p.nom, { etat: "libre" });
      case "notes.lister":
        return notes;
      case "notes.ajouter":
        return poserNotes([...notes, { id: String(Date.now()), texte: String(p.texte), fait: false, creee: ilYA(0) }]);
      case "notes.cocher":
        return poserNotes(notes.map((n) => (n.id === p.id ? { ...n, fait: !n.fait } : n)));
      case "notes.retirer":
        return poserNotes(notes.filter((n) => n.id !== p.id));
      case "reglages.lire":
        return reglages;
      case "reglages.ecrire":
        if (p.dossier_projets && !String(p.dossier_projets).startsWith("/")) return refuser("dossier_projets : chemin complet d'un dossier existant attendu");
        if (/[^a-z0-9_-]/.test((p.principal as Reglages["principal"])?.nom ?? "")) return refuser("principal.nom : minuscules, chiffres et tirets attendus");
        reglages = { ...reglages, ...p };
        dire({ event: "reglages.change", params: { reglages } });
        return reglages;
      case "automatisations.lister":
        return automatisations;
      case "automatisations.interpreter":
        return comprendre(String(p.phrase));
      case "automatisations.creer": {
        const { nom, ...a } = p as unknown as Automatisation & { nom: string };
        return poserAutomatisations([...automatisations, { ...a, en_clair: enClair(a), slug: `${nom}-${automatisations.length}`, active: true, prochain: dans(1, 8, 30), passages: [], en_cours: false }]);
      }
      case "automatisations.modifier":
        return poserAutomatisations(automatisations.map((a) => (a.slug === p.slug ? { ...a, ...p, en_clair: enClair({ ...a, ...p }), prochain: (p.active ?? a.active) ? (a.prochain ?? dans(1, 8, 30)) : null } : a)));
      case "automatisations.supprimer":
        return poserAutomatisations(automatisations.filter((a) => a.slug !== p.slug));
      case "automatisations.lancer":
        return poserAutomatisations(automatisations.map((a) => (a.slug === p.slug ? { ...a, passages: [...a.passages, { heure: ilYA(0), prevu: null, reussi: true, pourquoi: null, agent: "agent" in a.cible ? a.cible.agent : "ridkod-2" }] } : a)));
      case "aujourdhui.lire":
        return aujourdhui;
      case "agenda.connecter":
        if (!/^https:/.test(String(p.adresse))) return refuser("adresse : elle doit commencer par https://");
        return poserJour({ agenda: AUJOURDHUI().agenda });
      case "emails.connecter":
        if (p.mot_de_passe === "faux") return refuser("identifiant ou mot de passe refusé (il faut un mot de passe d'application)");
        return poserJour({ emails: { ...AUJOURDHUI().emails, compte: String(p.identifiant) } as Aujourdhui["emails"] });
      case "agenda.deconnecter":
        return poserJour({ agenda: { connecte: false } });
      case "emails.deconnecter":
        return poserJour({ emails: { connecte: false } });
      case "artefact.image":
        return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 35, type: "image/gif", base64: IMAGE };
      case "dossiers.lister": {
        const chemin = String(p.chemin ?? "/home/exemple");
        const sous: Record<string, string[]> = { "/home/exemple": ["Documents", "Images", "projets"], "/home/exemple/projets": ["berlioz", "carnet", "clairiere", "memoire", "ridkod"] };
        if (!chemin.startsWith("/home/exemple")) return refuser("chemin : dossier existant attendu");
        return { chemin, parent: chemin === "/home/exemple" ? null : chemin.slice(0, chemin.lastIndexOf("/")), dossiers: sous[chemin] ?? [] };
      }
      case "fichier.lire":
        if (/\/\.[^/]+$/.test(String(p.chemin))) return refuser("Berlioz n'ouvre pas ce fichier.");
        return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 1240, tronque: false, texte: "# Un document d'exemple\n\nBerlioz montre le texte tel quel, sans rien y changer.\n\n- Une première ligne\n- Une deuxième\n" };
      case "capot.lire":
        return capot(String(p.agent));
      case "service.etat":
        return { version: "0", dossier: "/home/exemple/Berlioz", harnais: [{ nom: "claude-code", version: cas === "sans-claude" ? null : "2.1.358" }] };
      case "terminal.attacher":
        return { tampon: ecran(Number(p.colonnes)) };
      case "terminal.frappe":
        dire({ event: "terminal.sortie", params: { nom: p.nom, donnees: p.donnees === "\x7f" ? "\b \b" : p.donnees } });
        return null;
      default:
        return null;
    }
  }
  function send(texte: string) {
    const { id, method, params } = JSON.parse(texte);
    setTimeout(() => {
      try {
        dire({ id, ok: true, result: repondre(method, params) });
      } catch (e) {
        dire({ id, ok: false, error: (e as Error).message });
      }
    }, 60);
  }
  setTimeout(() => prise.onopen?.(), 30);
  return prise;
}
