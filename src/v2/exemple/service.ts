// DONNÉES D'EXEMPLE, pour dessiner la fenêtre sans le service (?exemple) et pour les images
// du README (images.mjs). Tout est inventé et rien ne prouve rien. Un inconnu les lira : ni
// nom de personne, ni adresse, ni chemin d'une vraie machine.

import type { Prise } from "../client";
import { aQui, quand } from "../horaire";
import type { Agenda, Aujourdhui, Automatisation, Capot, Cible, Compris, Emails, FicheAgent, Geste, Horaire, Jauge, Lien, LigneCourrier, Mission, MissionProjet, Note, Projet, Reglages, Sections } from "../types";

const JAUGE: Jauge = {
  contexte_pct: 17,
  modele: "Opus 5.6",
  effort: "high",
  quota: { cinq_heures_pct: 23, semaine_pct: 41 },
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
const QUESTION = "Je mets la nouvelle page d'accueil en ligne, ou tu veux la relire avant ?";
const FICHES = (): FicheAgent[] => [
  fiche("application-1", { projet: "application", etat: "travaille", depuis: ilYA(12), jauge: { ...JAUGE, contexte_pct: 61 }, activite: gestes([9.4, L], [9.2, L], [8.9, L], [7.6, E], [7.1, E], [6.8, C], [5, L], [4.6, L], [3.1, E], [2.2, E], [1.4, L], [0.6, C]) }),
  fiche("boutique-5", { projet: "boutique", etat: "travaille", attend: "boutique-5.relecteur-1", depuis: ilYA(4), jauge: { ...JAUGE, contexte_pct: 38 }, activite: gestes([4, L], [3.8, L], [3.5, L], [2.9, D], [1.6, E], [1.2, E], [0.8, E]) }),
  fiche("principal", { type: "principal", depuis: ilYA(26) }),
  fiche("boutique-5.maquettiste-1", { type: "equipier", parent: "boutique-5", projet: "boutique", depuis: ilYA(8), activite: gestes([9.8, L], [9.1, E], [8.7, E], [8.2, C]) }),
  fiche("boutique-5.relecteur-1", { type: "equipier", parent: "boutique-5", projet: "boutique", etat: "travaille", depuis: ilYA(2), activite: gestes([1.9, L], [1.7, L], [1.3, L], [0.9, L], [0.4, L]) }),
  fiche("vitrine-2", { projet: "vitrine", etat: "t-attend", depuis: ilYA(41), activite: [], question: QUESTION }),
  fiche("travail-3", { depuis: ilYA(95) }),
  fiche("boutique-4", { projet: "boutique", etat: "eteint", depuis: ilYA(3180), jauge: null }),
  fiche("rapport-1", { projet: "rapport", etat: "interrompu", depuis: ilYA(18) }),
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
  "boutique-5": mission("boutique-5", "boutique", 320, {
    objectif: "Refaire la commande de la boutique : trois étapes au lieu de six, et un prix clair dès le panier.",
    taches: [
      { etat: "fait", texte: "Relever où les clients abandonnent" },
      { etat: "fait", texte: "Maquette en trois étapes" },
      { etat: "en-cours", texte: "Page du panier" },
      { etat: "a-faire", texte: "Adresse et livraison" },
      { etat: "a-faire", texte: "Paiement" },
      { etat: "a-faire", texte: "Essais sur téléphone" },
    ],
    journal: [
      `${heureLocale(140)} : deux maquettes du panier montrées côte à côte.`,
      `${heureLocale(120)} : décision, les frais de livraison s'affichent dès le panier.`,
      `${heureLocale(115)} : décision, on achète sans créer de compte.`,
    ],
    attente: { type: "agent", question: null, agent: "relecteur-1" },
  }, [["boutique-5.maquettiste-1", "maquette du panier", "allume"], ["boutique-5.relecteur-1", "relire la page du panier", "allume"], ["boutique-5.mesure-1", "mesurer le temps d'affichage", "rendu"]]),
  "application-1": mission("application-1", "application", 75, {
    objectif: "Ne plus perdre une saisie quand le réseau coupe.",
    taches: [
      { etat: "fait", texte: "Reproduire la perte" },
      { etat: "en-cours", texte: "Garder la saisie en attente dans `file-attente.ts`" },
      { etat: "a-faire", texte: "Rejouer sur un téléphone lent" },
    ],
    journal: [`${heureLocale(40)} : la file est vidée avant la réponse du serveur.`],
  }),
  "vitrine-2": mission("vitrine-2", "vitrine", 190, {
    objectif: "Mettre en ligne la nouvelle page d'accueil.",
    taches: [
      { etat: "fait", texte: "Écrire les textes" },
      { etat: "fait", texte: "Vérifier l'affichage sur petit écran" },
      { etat: "t-attend", texte: "Relire la page d'accueil" },
      { etat: "a-faire", texte: "Mise en ligne" },
    ],
    attente: { type: "reponse", question: QUESTION },
  }),
  "rapport-1": mission("rapport-1", "rapport", 60, {
    objectif: "Écrire le plan du rapport annuel.",
    taches: [{ etat: "a-faire", texte: "Plan du rapport" }],
  }),
  "travail-3": mission("travail-3", null, 95, {}),
  "boutique-4": close(mission("boutique-4", "boutique", 4320, {
    objectif: "Le catalogue se filtre par prix et par disponibilité.",
    taches: [{ etat: "fait", texte: "Filtre par prix" }, { etat: "fait", texte: "Filtre par disponibilité" }],
    compte_rendu: {
      "Ce que tu voulais": "Trouver un article sans parcourir tout le catalogue.",
      "Ce qui est fait": "- Les deux filtres se combinent\n- Un filtre choisi reste après un retour en arrière",
      "Ce qui reste": "- Refaire la commande\n- Trier par nouveauté",
      "Les difficultés": "Aucune.",
      "Les règles à revoir": "Rien.",
    },
  }), 3180),
});

const passee = (agent: string, titre: string, ouverte: number, close: number): MissionProjet => ({
  titre, agent, etat: "close", ouverte: ilYA(ouverte), close: ilYA(close), sans_fin: false, fiche: `${dossierMission(agent)}/mission.md`,
});
const J = 1440;
const jourDate = (jours: number) => ilYA(jours * J).slice(0, 10);
const PROJETS = (): Projet[] => {
  const p = (nom: string, plus: Partial<Projet>): Projet => ({
    nom, dossier: `/home/exemple/projets/${nom}`, missions_ouvertes: 0, derniere_activite: null, description: null, etat: "actif",
    liens: [], documents: [{ nom: "README.md", chemin: `/home/exemple/projets/${nom}/README.md` }], missions: [], ou_en_est_on: null, decisions: [], artefacts: [], reste: null, git: null, ...plus,
  });
  return [
    p("boutique", {
      derniere_activite: ilYA(2),
      ou_en_est_on: { texte: "La commande passe de six étapes à trois. Le panier est en cours, l'adresse et le paiement suivent.", heure: ilYA(130) },
      decisions: [
        { date: jourDate(0), texte: "Les frais de livraison s'affichent dès le panier." },
        { date: jourDate(0), texte: "On achète sans créer de compte." },
        { date: jourDate(3), texte: "Le catalogue se filtre, il ne se parcourt plus." },
        { date: null, texte: "Tous les prix se lisent taxes comprises." },
      ],
      artefacts: [["Parcours de commande.md", "texte"], ["maquette-panier.html", "page"], ["accueil.png", "image"], ["captures des essais", "dossier"]].map(([nom, type]) => ({ nom, type, chemin: `/home/exemple/projets/boutique/.berlioz/artefacts/${nom}` })),
      description: "La boutique en ligne : catalogue, panier, paiement.",
      liens: [{ nom: "Dépôt GitHub", url: "https://github.com" }, { nom: "Maquettes", url: "https://exemple.invalid/maquettes" }],
      documents: ["README.md", "CLAUDE.md", "docs/LIVRAISON.md", "docs/.brouillon.md"].map((d) => ({ nom: d.split("/").pop()!, chemin: `/home/exemple/projets/boutique/${d}` })),
      missions: [
        passee("boutique-3", "Alléger les photos du catalogue", 40 * J, 19 * J),
        passee("boutique-2", "Refaire la fiche d'un article", 110 * J, 105 * J),
        passee("boutique-1", "Créer le projet", 160 * J, 160 * J - 45),
      ],
      reste: { agent: "boutique-4", lignes: ["Refaire la commande", "Trier le catalogue par nouveauté", "Prévenir quand un article revient", "Relire la page d'accueil sur un petit écran"] },
      git: {
        commits: ["Panier : les frais de livraison, dès l'ouverture", "Commande : trois étapes au lieu de six", "Catalogue : filtres par prix et disponibilité", "Photos allégées"].map((sujet, i) => ({ sha: `c08ec4${i}`, heure: ilYA(200 + i * 900), auteur: "Exemple", sujet })),
        langages: [{ nom: "TypeScript", pct: 68 }, { nom: "CSS", pct: 21 }, { nom: "HTML", pct: 9 }, { nom: "Shell", pct: 2 }],
      },
    }),
    p("vitrine", { derniere_activite: ilYA(41) }),
    p("application", { derniere_activite: ilYA(75) }),
    p("rapport", { derniere_activite: ilYA(1100) }),
    p("documentation-technique-de-toutes-les-boutiques", {}),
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
  { slug: "resume-du-matin", phrase: "tous les matins de semaine à 8h30, demande à l'agent principal le résumé de la veille", horaire: { type: "weekly", jours: SEMAINE, heure: "08:30" }, cible: { agent: "principal" }, texte: "Fais-moi le résumé de la veille.", active: true, prochain: dans(1, 8, 30), passages: [-1, 0].map((j) => ({ heure: dans(j, 8, 30), prevu: dans(j, 8, 30), reussi: true, pourquoi: null, agent: "principal" })), en_cours: false },
  { slug: "dependances", phrase: "chaque lundi à 9h, ouvre un agent sur application pour vérifier les dépendances", horaire: { type: "weekly", jours: ["lun"], heure: "09:00" }, cible: { nouvel_agent: { projet: "application" } }, texte: "Vérifie les dépendances du projet et dis-moi lesquelles sont en retard.", active: true, prochain: dans(6, 9, 0), passages: [{ heure: dans(-1, 9, 0), prevu: dans(-1, 9, 0), reussi: false, pourquoi: "texte non remis : l'agent posait une question", agent: null }], en_cours: false },
  { slug: "sauvegarde", phrase: "toutes les 2 heures, demande à rapport-1 de sauvegarder", horaire: { type: "interval", minutes: 120 }, cible: { agent: "rapport-1" }, texte: "Sauvegarde le travail en cours.", active: false, prochain: null, passages: [], en_cours: false },
] as Omit<Automatisation, "en_clair">[]).map((a) => ({ ...a, en_clair: enClair(a) }));
/** Une lecture très grossière, pour dessiner : le vrai fait lire la phrase par Claude Code. */
const comprendre = (phrase: string): Compris => {
  const heure = /(\d{1,2})\s*h\s*(\d{2})?/.exec(phrase);
  const horaire = heure ? { heure: `${heure[1].padStart(2, "0")}:${heure[2] ?? "00"}` } : null;
  const lu = {
    horaire: horaire && ((/semaine/.test(phrase) ? { type: "weekly", jours: SEMAINE, ...horaire } : { type: "daily", ...horaire }) as Horaire),
    cible: /principal/.test(phrase) ? { agent: "principal" } : null,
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
      { debut: dans(0, 0, 0), fin: dans(1, 0, 0), titre: "Semaine des soldes", lieu: null, journee: true },
      { debut: ilYA(110), fin: ilYA(50), titre: "Choix des photos", lieu: "Atelier", journee: false },
      { debut: ilYA(20), fin: ilYA(-40), titre: "Point hebdomadaire", lieu: null, journee: false },
      { debut: ilYA(-190), fin: ilYA(-250), titre: "Relecture du rapport annuel avec toute l'équipe", lieu: "Grande salle", journee: false },
    ],
  },
  emails: {
    connecte: true,
    lu: ilYA(2),
    erreur: null,
    compte: "toi@exemple.invalid",
    non_lus: 5,
    derniers: [["Transporteur", "Vingt colis enlevés ce matin"], ["Comptabilité", "Chiffres du mois, à relire"], ["Imprimeur", "Les cartons sont prêts"], ["Hébergeur", "Votre facture de décembre est disponible dans votre espace"]].map(([de, objet], i) => ({ de, objet, heure: ilYA(25 + i * 110), lu: i > 1 })),
  },
});
/** Un carré orange, pour voir une image s'ouvrir. */
const IMAGE = "R0lGODdhAQABAIAAAP9KAAAAACwAAAAAAQABAAACAkQBADs=";

const COURRIER = (): LigneCourrier[] => [
  { heure: ilYA(318), de: "berlioz", vers: "principal", debut: "Mission ouverte : boutique-5 sur boutique. Objectif : refaire la commande.", refuse: false, remis: true },
  { heure: ilYA(130), de: "boutique-5", vers: "boutique-5.maquettiste-1", debut: "Dessine deux maquettes du panier, côte à côte. Rends-moi une capture de chaque.", refuse: false, remis: true },
  { heure: ilYA(96), de: "boutique-5.maquettiste-1", vers: "boutique-5", debut: "Les deux maquettes sont prêtes, captures dans artefacts/. La seconde demande un clic de plus.", refuse: false, remis: true },
  { heure: ilYA(90), de: "boutique-5.maquettiste-1", vers: "principal", debut: "Les maquettes du panier sont prêtes.", refuse: true, remis: false },
  { heure: ilYA(34), de: "berlioz", vers: "boutique-5.maquettiste-1", debut: "Ton agent a changé d'objectif : relis sa fiche avant de continuer.", refuse: false, remis: false },
  { heure: ilYA(12), de: "boutique-5", vers: "principal", debut: "Règle à ranger : un prix s'affiche toujours avec ses frais de livraison.", refuse: false, remis: true },
];

const G = "\x1b[38;5;246m";
const N = "\x1b[0m";
const DEMANDE = "❯ regarde les deux maquettes du panier et donne-moi ton avis";
const ecran = (colonnes: number) =>
  [
    `\x1b[48;5;237m${DEMANDE}${" ".repeat(Math.max(0, colonnes - DEMANDE.length))}${N}`,
    "",
    "● Je relis les captures des deux maquettes, puis je te réponds.",
    `  ${G}Read 3 files (ctrl+o to expand)${N}`,
    "",
    "● Mon avis en trois points :",
    "",
    "  1. \x1b[1mGarder la première\x1b[0m : le total se lit sans descendre.",
    "  2. \x1b[1mMontrer la livraison dès le panier\x1b[0m : c'est là que les clients abandonnent.",
    "  3. \x1b[1mRetirer le compte obligatoire\x1b[0m, une adresse suffit pour livrer.",
    "",
    "● Relecture demandée à relecteur-1. L'adresse de livraison vient ensuite.",
    "",
    `${G}✻ Worked for 41s${N}`,
    "",
    `${G}${"─".repeat(colonnes)}${N}`,
    "❯\u00a0",
    `${G}${"─".repeat(colonnes)}${N}`,
    `  \x1b[33m⏵⏵ auto mode on${N} ${G}(shift+tab to cycle)${N}`,
  ].join("\r\n") + "\x1b[2A\r\x1b[2C";

/** travail-3 n'a encore rien reçu : sa liste n'est pas complète. */
const capot = (nom: string): Capot => {
  const consigne = `Tu es « ${nom} », un agent de travail de Berlioz. Ta mission est ce que l'utilisateur te demande dans son premier message. Tu tiens ta fiche de mission dès le premier tour et avant chaque fin de tour : l'objectif en une phrase, les tâches, le journal, une ligne par décision ou difficulté.`;
  const neuf = nom === "travail-3";
  return {
    constate: !neuf,
    harnais: { nom: "claude-code", version: "2.1.358" },
    lance: ilYA(320),
    commande: ["/usr/local/bin/claude", "--name", nom, "--settings", `/home/exemple/Berlioz/agents/${nom}/reglages.json`, "--append-system-prompt", consigne],
    consigne,
    reglages: { fichier: `/home/exemple/Berlioz/agents/${nom}/reglages.json`, signaux: ["SessionStart", "PreToolUse", "Stop"], permissions: ["Edit(mission.md)", "Bash(berlioz equipier *)"] },
    fichiers: [
      { chemin: "/home/exemple/.claude/CLAUDE.md", type: "User", taille: 4300 },
      { chemin: "/home/exemple/projets/boutique/CLAUDE.md", type: "Project", taille: 31000 },
      ...(neuf ? [] : [{ chemin: "/home/exemple/.claude/projects/boutique/memory/MEMORY.md", type: "AutoMem", taille: 18200 }]),
    ],
    mcp: neuf ? null : [["documents", 14], ["courriels", 22], ["agenda", 9], ["lecteur-pdf", 1]].map(([n, o]) => ({ nom: String(n), etat: "branche" as const, outils: Number(o) })).concat([{ nom: "dictee", etat: "en-echec" as never, outils: 0 }]),
    skills: neuf ? null : ["commit", "document-word", "feuille-de-calcul", "journal", "mise-en-ligne", "notes-de-version", "relecture", "revue-de-code", "tests", "traduction"],
  };
};

const refuser = (m: string): never => {
  throw new Error(m);
};

/** Ce que le faux service montre dès l'ouverture, au lieu de ses données : `window.berliozDepart`, posé
 *  avant la page par etats.mjs. */
type Depart = {
  agents?: (l: FicheAgent[], neuve: typeof fiche, gestes: typeof GESTES) => FicheAgent[];
  missions?: (m: Record<string, Mission>, neuve: typeof mission, gestes: typeof GESTES) => Record<string, Mission>;
  courrier?: (l: LigneCourrier[], gestes: typeof GESTES) => LigneCourrier[];
  projets?: (l: Projet[], gestes: typeof GESTES) => Projet[];
  automatisations?: (l: Automatisation[], gestes: typeof GESTES) => Automatisation[];
  compris?: (c: Compris) => Compris;
  capot?: (c: Capot) => Capot;
  /** L'écran du terminal, à la place de celui d'exemple. */
  terminal?: (colonnes: number) => string;
  reglages?: (r: Reglages) => Reglages;
  cartes?: Record<string, { x: number; y: number }>;
  notes?: Note[] | ((l: Note[]) => Note[]);
  liens?: Lien[] | ((l: Lien[]) => Lien[]);
  jour?: (j: { agenda: Agenda; emails: Emails }) => Aujourdhui;
  /** Les méthodes refusées, avec la phrase du refus. */
  refus?: Record<string, string>;
  /** Les méthodes laissées sans réponse. */
  muets?: string[];
  /** Vrai : la liaison ne se fait pas. */
  coupe?: boolean;
};
const GESTES = { lire: L, ecrire: E, commit: C, deleguer: D, il_y_a: ilYA, suite: gestes } as const;

export function priseExemple(): Prise {
  const depart: Depart = ((window as unknown as { berliozDepart?: Depart }).berliozDepart ??= {});
  // `?exemple=neuf` : un premier lancement. `sans-claude`, `claude-ancien` : le même, sans harnais qui
  // convienne. `sans-principal` : des agents, mais pas encore de principal, et rien de connecté.
  // `noms-longs` : un agent de seize caractères, et donc un équipier de vingt-huit.
  const cas = new URLSearchParams(window.location.search).get("exemple");
  const neuve = cas === "neuf" || cas === "sans-claude" || cas === "claude-ancien";
  const nommer = <T,>(x: T): T =>
    cas === "noms-longs" ? JSON.parse(JSON.stringify(x).replace(/boutique-5/g, "boutique-lyon-12").replace(/"boutique"/g, '"boutique-lyon"')) : x;
  let claude = cas === "sans-claude" ? null : cas === "claude-ancien" ? "2.1.198" : "2.1.358";
  const sansPrincipal = neuve || cas === "sans-principal";
  let agents = neuve ? [] : nommer(AGENTS()).filter((a) => !sansPrincipal || a.type !== "principal");
  if (depart.agents) agents = depart.agents(agents, fiche, GESTES);
  let missions = nommer(MISSIONS());
  if (depart.missions) missions = depart.missions(missions, mission, GESTES);
  let courrier = nommer(COURRIER());
  if (depart.courrier) courrier = depart.courrier(courrier, GESTES);
  let projets = neuve ? [] : nommer(PROJETS());
  if (depart.projets) projets = depart.projets(projets, GESTES);
  let automatisations = neuve ? [] : AUTOMATISATIONS();
  if (depart.automatisations) automatisations = depart.automatisations(automatisations, GESTES);
  const poserAutomatisations = (l: Automatisation[]) => {
    automatisations = l;
    dire({ event: "automatisations.change", params: { automatisations } });
    return null;
  };
  let aujourdhui: Aujourdhui = sansPrincipal ? { agenda: { connecte: false }, emails: { connecte: false } } : AUJOURDHUI();
  if (depart.jour) aujourdhui = depart.jour(aujourdhui);
  const poserJour = (plus: Partial<Aujourdhui>) => {
    aujourdhui = { ...aujourdhui, ...plus };
    dire({ event: "aujourdhui.change", params: aujourdhui });
    return Object.values(plus)[0];
  };
  let reglages: Reglages = {
    dossier_projets: "/home/exemple/projets",
    principal: sansPrincipal ? null : { nom: "principal", dossier: "/home/exemple/Berlioz" },
    liens: [
      { nom: "GitHub", url: "https://github.com" },
      { nom: "Vercel", url: "https://vercel.com" },
      { nom: "Claude", url: "https://claude.ai" },
      { nom: "Documentation", url: "https://exemple.invalid/une/adresse/assez/longue/pour/etre/coupee/a/l/affichage?et=la&suite=aussi" },
    ],
    projets: [],
  };
  if (depart.liens) reglages.liens = typeof depart.liens === "function" ? depart.liens(reglages.liens) : depart.liens;
  if (depart.reglages) reglages = depart.reglages(reglages);
  /** Un projet, avec les missions que les agents d'exemple portent en ce moment. */
  const projet = (nom: unknown): Projet | undefined => {
    const p = projets.find((x) => x.nom === nom);
    if (!p) return undefined;
    const vivantes = Object.values(missions).flatMap(({ faits: f, sections }): MissionProjet[] =>
      f && f.projet === nom ? [{ titre: sections.objectif || null, agent: f.agent, etat: f.etat, ouverte: f.ouverte, close: f.close, sans_fin: f.sans_fin, fiche: `${dossierMission(f.agent)}/mission.md` }] : [],
    );
    const toutes = [...vivantes, ...p.missions];
    return { ...p, missions: toutes, missions_ouvertes: toutes.filter((m) => m.etat !== "close").length };
  };
  const posees: Record<string, { x: number; y: number }> = { ...depart.cartes };
  // Un faux message, pour voir passer un carré : `berliozExemple.message(de, vers)`.
  const message = (de: string, vers: string, refuse = false, remis = !refuse) => {
    const ligne = { heure: ilYA(0), de, vers, debut: "Un message d'exemple.", refuse, remis };
    courrier.push(ligne);
    dire({ event: "courrier.nouveau", params: { ligne } });
  };
  const poserAgent = (nom: string, plus: Partial<FicheAgent>) => {
    agents = agents.map((a) => (a.nom === nom ? { ...a, ...plus, depuis: ilYA(0) } : a));
    dire({ event: "agent.change", params: { agent: agents.find((a) => a.nom === nom) } });
  };
  /** Le service s'arrête, et ne revient pas tant que `rendre` n'est pas appelé. */
  const couper = () => {
    depart.coupe = true;
    prise.onclose?.();
  };
  const alerter = (nom: string, type: string, plus: object = {}) => dire({ event: "alerte", params: { type, agent: agents.find((a) => a.nom === nom), ...plus } });
  /** Un événement nu, pour faire relire l'écran : `annoncer("mission.change", { agent: "boutique-5" })`. Avec
   *  `berliozDepart.refus = { "mission.lire": "…" }` posé juste avant, la relecture échoue. */
  const annoncer = (event: string, params: object = {}) => dire({ event, params });
  (window as unknown as { berliozExemple: unknown }).berliozExemple = { annoncer, message, poserJour, poserClaude: (v: string | null) => (claude = v), poserAgent, couper, rendre: () => (depart.coupe = false), alerter };
  let notes: Note[] = neuve ? [] : [
    { id: "1", texte: "Relire les textes de la page d'accueil", fait: false, creee: ilYA(300) },
    { id: "2", texte: "Commander des cartons", fait: false, creee: ilYA(200) },
    { id: "3", texte: "Envoyer les factures du mois", fait: true, creee: ilYA(100) },
  ];
  if (depart.notes) notes = typeof depart.notes === "function" ? depart.notes(notes) : depart.notes;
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
    const refus = depart.refus?.[method];
    if (refus) return refuser(refus);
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
            "Ce qui est fait": "- La maquette en trois étapes\n- La page du panier, frais de livraison compris",
            "Ce qui reste": "- L'adresse et la livraison\n- Le paiement",
            "Les difficultés": "Le total changeait après coup : les frais arrivaient trop tard.",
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
      case "agent.rallumer": {
        // Interrompu, il reprend son tour : il démarre puis travaille, sans passer par « libre ».
        const suite = agents.find((a) => a.nom === p.nom)?.etat === "interrompu" ? "travaille" : "libre";
        setTimeout(() => poserAgent(String(p.nom), { etat: suite }), 1500);
        return poser(p.nom, { etat: "demarre" });
      }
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
        return depart.compris ? depart.compris(comprendre(String(p.phrase))) : comprendre(String(p.phrase));
      case "automatisations.creer": {
        const { nom, ...a } = p as unknown as Automatisation & { nom: string };
        return poserAutomatisations([...automatisations, { ...a, en_clair: enClair(a), slug: `${nom}-${automatisations.length}`, active: true, prochain: dans(1, 8, 30), passages: [], en_cours: false }]);
      }
      case "automatisations.modifier":
        return poserAutomatisations(automatisations.map((a) => (a.slug === p.slug ? { ...a, ...p, en_clair: enClair({ ...a, ...p }), prochain: (p.active ?? a.active) ? (a.prochain ?? dans(1, 8, 30)) : null } : a)));
      case "automatisations.supprimer":
        return poserAutomatisations(automatisations.filter((a) => a.slug !== p.slug));
      case "automatisations.lancer":
        return poserAutomatisations(automatisations.map((a) => (a.slug === p.slug ? { ...a, passages: [...a.passages, { heure: ilYA(0), prevu: null, reussi: true, pourquoi: null, agent: "agent" in a.cible ? a.cible.agent : "application-2" }] } : a)));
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
        const sous: Record<string, string[]> = { "/home/exemple": ["Documents", "Images", "projets"], "/home/exemple/projets": ["application", "boutique", "carnet", "rapport", "vitrine"] };
        if (!chemin.startsWith("/home/exemple")) return refuser("chemin : dossier existant attendu");
        return { chemin, parent: chemin === "/home/exemple" ? null : chemin.slice(0, chemin.lastIndexOf("/")), dossiers: sous[chemin] ?? [] };
      }
      case "fichier.lire":
        if (/\/\.[^/]+$/.test(String(p.chemin))) return refuser("Berlioz n'ouvre pas ce fichier.");
        return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 1240, tronque: false, texte: "# Un document d'exemple\n\nBerlioz montre le texte tel quel, sans rien y changer.\n\n- Une première ligne\n- Une deuxième\n" };
      case "capot.lire":
        return depart.capot ? depart.capot(capot(String(p.agent))) : capot(String(p.agent));
      case "service.etat":
        return { version: "0", dossier: "/home/exemple/Berlioz", harnais: [{ nom: "claude-code", version: claude, minimum: "2.1.232", convient: claude === "2.1.358" }] };
      case "terminal.attacher":
        return { tampon: (depart.terminal ?? ecran)(Number(p.colonnes)) };
      case "terminal.frappe":
        dire({ event: "terminal.sortie", params: { nom: p.nom, donnees: p.donnees === "\x7f" ? "\b \b" : p.donnees } });
        return null;
      default:
        return null;
    }
  }
  function send(texte: string) {
    const { id, method, params } = JSON.parse(texte);
    if (depart.muets?.includes(method)) return;
    setTimeout(() => {
      try {
        dire({ id, ok: true, result: repondre(method, params) });
      } catch (e) {
        dire({ id, ok: false, error: (e as Error).message });
      }
    }, 60);
  }
  setTimeout(() => (depart.coupe ? prise.onclose?.() : prise.onopen?.()), 30);
  return prise;
}
