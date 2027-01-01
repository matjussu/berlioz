// DONNÉES D'EXEMPLE, pour dessiner la fenêtre sans le service (?exemple) et pour les images
// du README (images.mjs). Tout est inventé et rien ne prouve rien. Un inconnu les lira : ni
// nom de personne, ni adresse, ni chemin d'une vraie machine.

import type { Prise } from "../client";
import { aQui, quand } from "../horaire";
import type { Abime, Agenda, Aujourdhui, Automatisation, Capot, Cible, Compris, Emails, Examen, FicheAgent, Geste, Horaire, Interruption, Jauge, Lien, LigneCourrier, Mission, MissionProjet, Note, Projet, Reglages, Sections } from "../types";

const JAUGE: Jauge = {
  contexte_pct: 17,
  modele: "Opus 5.6",
  effort: "high",
  quota: { cinq_heures_pct: 23, semaine_pct: 41 },
};

const ilYA = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const L = "lecture", E = "ecriture", C = "commit", D = "delegation";
const gestes = (...l: [number, Geste["sens"]][]): Geste[] => l.map(([min, sens]) => ({ heure: ilYA(min), sens }));

/** « main » est réservé entre agents : le principal s'affiche ainsi, et s'appelle autrement (contrat, section 4). */
const PRINCIPAL = "main-agent";

function fiche(nom: string, plus: Partial<FicheAgent>): FicheAgent {
  return {
    nom,
    nom_affiche: nom,
    type: "travail",
    dossier: "/home/example",
    projet: null,
    mission: null,
    parent: null,
    etat: "libre",
    depuis: ilYA(3),
    question: null,
    attend: null,
    interruption: null,
    jauge: JAUGE,
    activite: [],
    ...plus,
  };
}

const dossierMission = (nom: string) => `/example/missions/${nom}`;
const AGENTS = (): FicheAgent[] => FICHES().map((a) => ({ ...a, mission: a.type === "travail" ? dossierMission(a.nom) : null }));
const QUESTION = "Shall I put the new home page online, or do you want to read it first?";
const FICHES = (): FicheAgent[] => [
  fiche("app-1", { projet: "app", etat: "travaille", depuis: ilYA(12), jauge: { ...JAUGE, contexte_pct: 61 }, activite: gestes([9.4, L], [9.2, L], [8.9, L], [7.6, E], [7.1, E], [6.8, C], [5, L], [4.6, L], [3.1, E], [2.2, E], [1.4, L], [0.6, C]) }),
  fiche("shop-5", { projet: "shop", etat: "travaille", attend: "shop-5.reviewer-1", depuis: ilYA(4), jauge: { ...JAUGE, contexte_pct: 38 }, activite: gestes([4, L], [3.8, L], [3.5, L], [2.9, D], [1.6, E], [1.2, E], [0.8, E]) }),
  fiche(PRINCIPAL, { nom_affiche: "main", type: "principal", depuis: ilYA(26) }),
  fiche("shop-5.designer-1", { type: "equipier", parent: "shop-5", projet: "shop", depuis: ilYA(8), activite: gestes([9.8, L], [9.1, E], [8.7, E], [8.2, C]) }),
  fiche("shop-5.reviewer-1", { type: "equipier", parent: "shop-5", projet: "shop", etat: "travaille", depuis: ilYA(2), activite: gestes([1.9, L], [1.7, L], [1.3, L], [0.9, L], [0.4, L]) }),
  fiche("website-2", { projet: "website", etat: "t-attend", depuis: ilYA(41), activite: [], question: QUESTION }),
  fiche("work-3", { depuis: ilYA(95) }),
  fiche("shop-4", { projet: "shop", etat: "eteint", depuis: ilYA(3180), jauge: null }),
  fiche("report-1", { interruption: { cause: "programme-arrete", quand: ilYA(18), en_tour: true, ordinateur_redemarre: false, code: null, signal: null, erreur: null, detail: null, retour: null, reprise_prevue: null }, projet: "report", etat: "interrompu", depuis: ilYA(18) }),
];

/** Le cas `persistants` : deux agents que l'utilisateur garde, l'un allumé, l'autre éteint. */
const PERSISTANTS = (): FicheAgent[] => [
  fiche("communication", { nom_affiche: "Communication", type: "persistant", dossier: "/home/example/agents/communication", etat: "travaille", depuis: ilYA(6), activite: gestes([5.8, L], [5.1, L], [4.2, E], [2.4, L], [1.1, E]) }),
  fiche("production", { nom_affiche: "Production", type: "persistant", dossier: "/home/example/agents/production", depuis: ilYA(52), activite: [] }),
  fiche("personal", { nom_affiche: "Personal", type: "persistant", dossier: "/home/example/Berlioz/persistants/personal", etat: "eteint", depuis: ilYA(1500), jauge: null }),
];
const COURRIER_PERSISTANTS = (): LigneCourrier[] => [
  { heure: ilYA(55), de: "communication", vers: "production", ...ecrit("Is the new home page live? I'd like to announce it this afternoon."), refuse: false, remis: true },
  { heure: ilYA(53), de: "production", vers: "communication", ...ecrit("Not yet, website-2 is waiting for an answer. I'll write to you as soon as it is."), refuse: false, remis: true },
  { heure: ilYA(6), de: "shop-5", vers: "communication", ...ecrit("The checkout now takes three steps. Screenshots are in the project."), refuse: false, remis: true },
];

const EXAMEN = (dossier: string): Examen => ({
  dossier,
  refus: null,
  agents: [],
  confiance: null,
  sessions: [],
  regles: [{ chemin: "/home/example/.claude/CLAUDE.md", type: "User" }, { chemin: `${dossier}/CLAUDE.md`, type: "Project" }],
  reglages: ["/home/example/.claude/settings.json", `${dossier}/.claude/settings.json`],
  mcp: ["calendar", "documents", "messages"].map((nom, i) => ({ nom, origine: i < 2 ? "utilisateur" : "dossier" })),
  greffons: ["design-tools@example", "writing-helper@example"],
});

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
      dossier: projet ? `/home/example/projects/${projet}` : "/home/example/Berlioz/missions",
      etat: "ouverte",
      equipiers: equipiers.map(([nom, role, etat]) => ({ nom, role, etat })),
      coupures: [],
      close: null,
    },
    sections: { objectif: "", taches: [], attente: null, journal: [], compte_rendu: {}, ...s },
  };
}

const close = (m: Mission, min: number): Mission => ({ ...m, faits: { ...m.faits!, etat: "close", close: ilYA(min) } });
const MISSIONS = (): Record<string, Mission> => ({
  "shop-5": mission("shop-5", "shop", 320, {
    objectif: "Rebuild the shop checkout: three steps instead of six, and a clear price from the cart on.",
    taches: [
      { etat: "fait", texte: "Find out where customers give up" },
      { etat: "fait", texte: "Mockup in three steps" },
      { etat: "en-cours", texte: "Cart page" },
      { etat: "a-faire", texte: "Address and delivery" },
      { etat: "a-faire", texte: "Payment" },
      { etat: "a-faire", texte: "Tests on a phone" },
    ],
    journal: [
      `${heureLocale(140)}: two cart mockups shown side by side.`,
      `${heureLocale(120)}: decision, delivery costs show in the cart.`,
      `${heureLocale(115)}: decision, no account needed to buy.`,
    ],
    attente: { type: "agent", question: null, agent: "reviewer-1" },
  }, [["shop-5.designer-1", "cart mockup", "allume"], ["shop-5.reviewer-1", "review the cart page", "allume"], ["shop-5.timing-1", "time how long pages take to load", "rendu"]]),
  "app-1": mission("app-1", "app", 75, {
    objectif: "Never lose what someone typed when the network drops.",
    taches: [
      { etat: "fait", texte: "Reproduce the loss" },
      { etat: "en-cours", texte: "Keep the text waiting in `pending-queue.ts`" },
      { etat: "a-faire", texte: "Try again on a slow phone" },
    ],
    journal: [`${heureLocale(40)}: the queue is emptied before the server answers.`],
  }),
  "website-2": mission("website-2", "website", 190, {
    objectif: "Put the new home page online.",
    taches: [
      { etat: "fait", texte: "Write the copy" },
      { etat: "fait", texte: "Check the layout on a small screen" },
      { etat: "t-attend", texte: "Read the home page" },
      { etat: "a-faire", texte: "Go live" },
    ],
    attente: { type: "reponse", question: QUESTION },
  }),
  "report-1": mission("report-1", "report", 60, {
    objectif: "Write the outline of the annual report.",
    taches: [{ etat: "a-faire", texte: "Outline of the report" }],
  }),
  "work-3": mission("work-3", null, 95, {}),
  "shop-4": close(mission("shop-4", "shop", 4320, {
    objectif: "The catalog can be filtered by price and by availability.",
    taches: [{ etat: "fait", texte: "Filter by price" }, { etat: "fait", texte: "Filter by availability" }],
    compte_rendu: {
      "Ce que tu voulais": "Find an item without going through the whole catalog.",
      "Ce qui est fait": "- Both filters work together\n- A chosen filter stays when you go back",
      "Ce qui reste": "- Rebuild the checkout\n- Sort by newest",
      "Les difficultés": "None.",
      "Les règles à revoir": "Nothing.",
    },
  }), 3180),
});

const passee = (agent: string, titre: string, ouverte: number, close: number): MissionProjet => ({
  titre, agent, etat: "close", ouverte: ilYA(ouverte), close: ilYA(close), fiche: `${dossierMission(agent)}/mission.md`,
});
const J = 1440;
const jourDate = (jours: number) => ilYA(jours * J).slice(0, 10);
const PROJETS = (): Projet[] => {
  const p = (nom: string, plus: Partial<Projet>): Projet => ({
    nom, dossier: `/home/example/projects/${nom}`, missions_ouvertes: 0, derniere_activite: null, description: null, etat: "actif",
    liens: [], documents: [{ nom: "README.md", chemin: `/home/example/projects/${nom}/README.md` }], missions: [], ou_en_est_on: null, decisions: [], artefacts: [], reste: null, git: null, ...plus,
  });
  return [
    p("shop", {
      derniere_activite: ilYA(2),
      ou_en_est_on: { texte: "Checkout goes from six steps to three. The cart is in progress, then come the address and the payment.", heure: ilYA(130) },
      decisions: [
        { date: jourDate(0), texte: "Delivery costs show in the cart." },
        { date: jourDate(0), texte: "No account needed to buy." },
        { date: jourDate(3), texte: "The catalog is filtered, not browsed." },
        { date: null, texte: "All prices include taxes." },
      ],
      artefacts: [["Checkout flow.md", "texte"], ["cart-mockup.html", "page"], ["home.png", "image"], ["test screenshots", "dossier"]].map(([nom, type]) => ({ nom, type, chemin: `/home/example/projects/shop/.berlioz/artefacts/${nom}` })),
      description: "The online shop: catalog, cart, payment.",
      liens: [{ nom: "GitHub repository", url: "https://github.com" }, { nom: "Mockups", url: "https://example.invalid/mockups" }],
      documents: ["README.md", "CLAUDE.md", "docs/DELIVERY.md", "docs/.draft.md"].map((d) => ({ nom: d.split("/").pop()!, chemin: `/home/example/projects/shop/${d}` })),
      missions: [
        passee("shop-3", "Make the catalog photos lighter", 40 * J, 19 * J),
        passee("shop-2", "Rebuild the item page", 110 * J, 105 * J),
        passee("shop-1", "Create the project", 160 * J, 160 * J - 45),
      ],
      reste: { agent: "shop-4", lignes: ["Rebuild the checkout", "Sort the catalog by newest", "Tell people when an item is back", "Read the home page on a small screen"] },
      git: {
        commits: ["Cart: show delivery costs right away", "Checkout: three steps instead of six", "Catalog: filter by price and availability", "Lighter photos"].map((sujet, i) => ({ sha: `c08ec4${i}`, heure: ilYA(200 + i * 900), auteur: "Example", sujet })),
        langages: [{ nom: "TypeScript", pct: 68 }, { nom: "CSS", pct: 21 }, { nom: "HTML", pct: 9 }, { nom: "Shell", pct: 2 }],
      },
    }),
    p("website", { derniere_activite: ilYA(41) }),
    p("app", { derniere_activite: ilYA(75) }),
    p("report", { derniere_activite: ilYA(1100) }),
    p("technical-documentation-of-every-single-shop", {}),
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
const enClair = (a: { horaire: Horaire; cible: Cible; texte: string }) => `${quand(a.horaire)}, ${"agent" in a.cible ? `write to ${a.cible.agent === PRINCIPAL ? "main" : a.cible.agent}` : `open ${aQui(a.cible)} and write to it`}: “${a.texte}”`;
const AUTOMATISATIONS = (): Automatisation[] => ([
  { slug: "morning-summary", phrase: "every weekday at 08:30, ask the main agent for a summary of the day before", horaire: { type: "weekly", jours: SEMAINE, heure: "08:30" }, cible: { agent: PRINCIPAL }, texte: "Give me a summary of the day before.", active: true, prochain: dans(1, 8, 30), passages: [-1, 0].map((j) => ({ heure: dans(j, 8, 30), prevu: dans(j, 8, 30), reussi: true, pourquoi: null, agent: PRINCIPAL })), en_cours: false },
  { slug: "dependencies", phrase: "every Monday at 09:00, launch an agent on app to check the dependencies", horaire: { type: "weekly", jours: ["lun"], heure: "09:00" }, cible: { nouvel_agent: { projet: "app" } }, texte: "Check the dependencies of the project and tell me which ones are behind.", active: true, prochain: dans(6, 9, 0), passages: [{ heure: dans(-1, 9, 0), prevu: dans(-1, 9, 0), reussi: false, pourquoi: "The text was not delivered. The agent was asking a question.", agent: null }], en_cours: false },
  { slug: "backup", phrase: "every 2 hours, ask report-1 to save its work", horaire: { type: "interval", minutes: 120 }, cible: { agent: "report-1" }, texte: "Save the work in progress.", active: false, prochain: null, passages: [], en_cours: false },
] as Omit<Automatisation, "en_clair">[]).map((a) => ({ ...a, en_clair: enClair(a) }));
/** Une lecture très grossière, pour dessiner : le vrai fait lire la phrase par Claude Code. */
const comprendre = (phrase: string): Compris => {
  const heure = /(\d{1,2}):(\d{2})/.exec(phrase);
  const horaire = heure ? { heure: `${heure[1].padStart(2, "0")}:${heure[2]}` } : null;
  const lu = {
    horaire: horaire && ((/weekday/.test(phrase) ? { type: "weekly", jours: SEMAINE, ...horaire } : { type: "daily", ...horaire }) as Horaire),
    cible: /main/.test(phrase) ? { agent: PRINCIPAL } : null,
    texte: "Give me a summary of the day before.",
  };
  return {
    nom: "example",
    phrase,
    ...lu,
    en_clair: lu.horaire && lu.cible && enClair({ ...lu, horaire: lu.horaire, cible: lu.cible }),
    problemes: [...(lu.horaire ? [] : ["When should it run? Choose a day and a time."]), ...(lu.cible ? [] : ["Who should get it? Choose an agent or a project."])],
  };
};

const AUJOURDHUI = (): Aujourdhui => ({
  agenda: {
    connecte: true,
    lu: ilYA(4),
    erreur: null,
    erreur_code: null,
    evenements: [
      { debut: dans(0, 0, 0), fin: dans(1, 0, 0), titre: "Sales week", lieu: null, journee: true },
      { debut: ilYA(110), fin: ilYA(50), titre: "Photo selection", lieu: "Studio", journee: false },
      { debut: ilYA(20), fin: ilYA(-40), titre: "Weekly meeting", lieu: null, journee: false },
      { debut: ilYA(-190), fin: ilYA(-250), titre: "Review of the annual report with the whole team", lieu: "Main room", journee: false },
    ],
  },
  emails: {
    connecte: true,
    lu: ilYA(2),
    erreur: null,
    erreur_code: null,
    compte: "you@example.invalid",
    non_lus: 5,
    derniers: [["Carrier", "Twenty parcels picked up this morning"], ["Accounting", "Figures of the month, to review"], ["Printer", "The boxes are ready"], ["Web host", "Your December invoice is available in your account"]].map(([de, objet], i) => ({ de, objet, heure: ilYA(25 + i * 110), lu: i > 1 })),
  },
});
/** Un carré orange, pour voir une image s'ouvrir. */
const IMAGE = "R0lGODdhAQABAIAAAP9KAAAAACwAAAAAAQABAAACAkQBADs=";

const MAQUETTES = `Both mockups are ready, screenshots in artefacts/. Before you choose, here is what changes from one to the other.

The first one shows the total, delivery included, from the very first screen. It is longer: on a small phone you scroll once before the button. The second one keeps the total for the end, and takes one more click.

What I would like you to look at, in this order:
- the total on a small phone, with a discount code and two items;
- an address outside the country, where delivery can't be computed;
- going back from payment to the cart: nothing typed should be lost.

I prefer the first one. People leave when a price changes at the last step, and here it never does.

I did not touch the old payment page: removing it also changes the emails, and that is another mission. Tell me which one you keep, and I will draw the error states.`;
/** Plus long que ce que le service garde. */
const RELECTURE = `I read the cart page again, file by file. Everything I noticed is below, the most serious first.\n\n${Array.from({ length: 220 }, (_, i) => `${i + 1}. The line ${40 + i * 3} computes the total again, it could read it from the cart.`).join("\n")}`;
/** Un message tel que le service le garde : 16 000 caractères, et son début sur une ligne. */
const ecrit = (texte: string): Pick<LigneCourrier, "debut" | "texte" | "coupe"> => {
  const ligne = texte.replace(/\s+/g, " ").trim();
  return { debut: ligne.length > 200 ? `${ligne.slice(0, 199)}…` : ligne, texte: texte.slice(0, 16_000), ...(texte.length > 16_000 && { coupe: true }) };
};
/** Les deux premières lignes datent d'avant `texte`. */
const COURRIER = (): LigneCourrier[] => [
  { heure: ilYA(318), de: "berlioz", vers: PRINCIPAL, debut: "Mission opened: shop-5 on shop. Goal: rebuild the checkout.", refuse: false, remis: true },
  { heure: ilYA(130), de: "shop-5", vers: "shop-5.designer-1", debut: "Draw two cart mockups, side by side. Send me a screenshot of each.", refuse: false, remis: true },
  { heure: ilYA(96), de: "shop-5.designer-1", vers: "shop-5", ...ecrit(MAQUETTES), refuse: false, remis: true },
  { heure: ilYA(90), de: "shop-5.designer-1", vers: PRINCIPAL, ...ecrit("The cart mockups are ready."), refuse: true, remis: false },
  { heure: ilYA(34), de: "berlioz", vers: "shop-5.designer-1", ...ecrit("Your agent changed its goal. Read its mission file again before you go on."), refuse: false, remis: false },
  { heure: ilYA(21), de: "shop-5.reviewer-1", vers: "shop-5", ...ecrit(RELECTURE), refuse: false, remis: true },
  { heure: ilYA(12), de: "shop-5", vers: PRINCIPAL, ...ecrit("Rule to file: a price always shows with its delivery costs."), refuse: false, remis: true },
];

const G = "\x1b[38;5;246m";
const N = "\x1b[0m";
const DEMANDE = "❯ look at the two cart mockups and tell me what you think";
const ecran = (colonnes: number) =>
  [
    `\x1b[48;5;237m${DEMANDE}${" ".repeat(Math.max(0, colonnes - DEMANDE.length))}${N}`,
    "",
    "● I'll look at the screenshots of both mockups, then I'll answer.",
    `  ${G}Read 3 files (ctrl+o to expand)${N}`,
    "",
    "● Three points:",
    "",
    "  1. \x1b[1mKeep the first one\x1b[0m: the total is visible without scrolling.",
    "  2. \x1b[1mShow delivery costs in the cart\x1b[0m: that is where customers give up.",
    "  3. \x1b[1mDrop the mandatory account\x1b[0m: an address is enough to deliver.",
    "",
    "● Review requested from reviewer-1. The delivery address comes next.",
    "",
    `${G}✻ Worked for 41s${N}`,
    "",
    `${G}${"─".repeat(colonnes)}${N}`,
    "❯\u00a0",
    `${G}${"─".repeat(colonnes)}${N}`,
    `  \x1b[33m⏵⏵ auto mode on${N} ${G}(shift+tab to cycle)${N}`,
  ].join("\r\n") + "\x1b[2A\r\x1b[2C";

/** work-3 n'a encore rien reçu : sa liste n'est pas complète. */
const capot = (nom: string): Capot => {
  const consigne = `You are “${nom}”, a Berlioz agent. Your mission is what the user asks for in their first message. Keep your mission file up to date from the first turn, and before the end of every turn: the goal in one sentence, the tasks, the log, one line per decision or difficulty.`;
  const neuf = nom === "work-3";
  return {
    constate: !neuf,
    harnais: { nom: "claude-code", version: "2.1.358" },
    lance: ilYA(320),
    commande: ["/usr/local/bin/claude", "--name", nom, "--settings", `/home/example/Berlioz/agents/${nom}/reglages.json`, "--append-system-prompt", consigne],
    consigne,
    reglages: { fichier: `/home/example/Berlioz/agents/${nom}/reglages.json`, signaux: ["SessionStart", "PreToolUse", "Stop"], permissions: ["Edit(mission.md)", "Bash(berlioz teammate *)"] },
    fichiers: [
      { chemin: "/home/example/.claude/CLAUDE.md", type: "User", taille: 4300 },
      { chemin: "/home/example/projects/shop/CLAUDE.md", type: "Project", taille: 31000 },
      ...(neuf ? [] : [{ chemin: "/home/example/.claude/projects/shop/memory/MEMORY.md", type: "AutoMem", taille: 18200 }]),
    ],
    mcp: neuf ? null : [["github", 14], ["notion", 22], ["calendar", 9], ["pdf-reader", 1]].map(([n, o]) => ({ nom: String(n), etat: "branche" as const, outils: Number(o) })).concat([{ nom: "dictation", etat: "en-echec" as never, outils: 0 }]),
    skills: neuf ? null : ["code-review", "commit", "deploy", "journal", "proofreading", "release-notes", "spreadsheet", "tests", "translation", "word-document"],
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
  examen?: (e: Examen, gestes: typeof GESTES) => Examen;
  avertissement?: string;
  capot?: (c: Capot) => Capot;
  /** L'écran du terminal, à la place de celui d'exemple. */
  terminal?: (colonnes: number) => string;
  /** Posé par un scénario : reçoit ce que le terminal envoie à l'agent. */
  frappes?: string[];
  /** Pareil pour les images collées, en base64. */
  images?: string[];
  reglages?: (r: Reglages) => Reglages;
  /** Les fichiers que le service dit abîmés. */
  abimes?: Abime[];
  /** Ce que contient un fichier abîmé. */
  abime?: string;
  /** Faux : `aujourdhui.relire` échoue comme la lecture d'avant. */
  relu?: boolean;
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
/** Un tour coupé il y a dix-huit minutes, avec les phrases du vrai service (contrat, section 4). */
const PHRASES = {
  "limite-usage": ["Usage limit reached.", "You've hit your session limit"],
  fournisseur: ["Claude can't be reached, or is having problems.", "API Error: 529 Overloaded. This is a server-side issue, usually temporary. Try again in a moment."],
  memoire: ["The computer ran out of memory and stopped this agent. Close something, then turn it on again.", null],
} as const;
const arret = (cause: keyof typeof PHRASES, plus: Partial<Interruption> = {}): Interruption => ({
  cause, quand: ilYA(18), en_tour: true, ordinateur_redemarre: false, code: null, signal: null,
  erreur: PHRASES[cause][0], detail: PHRASES[cause][1], retour: null, reprise_prevue: null, essai: null, essais: null, expliquee: true, ...plus,
});
const GESTES = { arret, lire: L, ecrire: E, commit: C, deleguer: D, il_y_a: ilYA, suite: gestes } as const;

export function priseExemple(): Prise {
  const depart: Depart = ((window as unknown as { berliozDepart?: Depart }).berliozDepart ??= {});
  // `?exemple=neuf` : un premier lancement. `sans-claude`, `claude-ancien` : le même, sans harnais qui
  // convienne. `sans-principal` : des agents, mais pas encore de principal, et rien de connecté.
  // `persistants` : trois agents que l'utilisateur garde, à côté des autres.
  // `noms-longs` : un agent de seize caractères, et donc un équipier de vingt-sept.
  const cas = new URLSearchParams(window.location.search).get("exemple");
  const neuve = cas === "neuf" || cas === "sans-claude" || cas === "claude-ancien";
  const nommer = <T,>(x: T): T =>
    cas === "noms-longs" ? JSON.parse(JSON.stringify(x).replace(/shop-5/g, "shop-edinburgh-1").replace(/"shop"/g, '"shop-edinburgh"')) : x;
  let claude = cas === "sans-claude" ? null : cas === "claude-ancien" ? "2.1.198" : "2.1.358";
  const sansPrincipal = neuve || cas === "sans-principal";
  let agents = neuve ? [] : nommer(AGENTS()).filter((a) => !sansPrincipal || a.type !== "principal");
  if (cas === "persistants") agents = [...agents, ...PERSISTANTS()];
  if (depart.agents) agents = depart.agents(agents, fiche, GESTES);
  let missions = nommer(MISSIONS());
  if (depart.missions) missions = depart.missions(missions, mission, GESTES);
  let courrier = nommer(COURRIER());
  if (cas === "persistants") courrier = [...courrier, ...COURRIER_PERSISTANTS()].sort((a, b) => a.heure.localeCompare(b.heure));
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
    dossier_projets: "/home/example/projects",
    principal: sansPrincipal ? null : { nom: "main", dossier: "/home/example/Berlioz" },
    liens: [
      { nom: "GitHub", url: "https://github.com" },
      { nom: "Vercel", url: "https://vercel.com" },
      { nom: "Claude", url: "https://claude.ai" },
      { nom: "Documentation", url: "https://example.invalid/an/address/long/enough/to/be/cut/on/the/screen?and=the&rest=too" },
    ],
    projets: [],
    reprise_limite: true,
  };
  /** Les reprises prévues, pour les rendre quand le réglage est remis. */
  const prevues = new Map<string, Interruption>();
  if (depart.liens) reglages.liens = typeof depart.liens === "function" ? depart.liens(reglages.liens) : depart.liens;
  if (depart.reglages) reglages = depart.reglages(reglages);
  /** Un projet, avec les missions que les agents d'exemple portent en ce moment. */
  const projet = (nom: unknown): Projet | undefined => {
    const p = projets.find((x) => x.nom === nom);
    if (!p) return undefined;
    const vivantes = Object.values(missions).flatMap(({ faits: f, sections }): MissionProjet[] =>
      f && f.projet === nom ? [{ titre: sections.objectif || null, agent: f.agent, etat: f.etat, ouverte: f.ouverte, close: f.close, fiche: `${dossierMission(f.agent)}/mission.md` }] : [],
    );
    const toutes = [...vivantes, ...p.missions];
    return { ...p, missions: toutes, missions_ouvertes: toutes.filter((m) => m.etat !== "close").length };
  };
  const posees: Record<string, { x: number; y: number }> = { ...depart.cartes };
  // Un faux message, pour voir passer un carré : `berliozExemple.message(de, vers)`.
  const message = (de: string, vers: string, refuse = false, remis = !refuse) => {
    const ligne = { heure: ilYA(0), de, vers, ...ecrit("An example message."), refuse, remis };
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
  const boucler = (nom: string, avec: string, reponses: number) => alerter(nom, "boucle", { avec: agents.find((a) => a.nom === avec), reponses });
  /** Un événement nu, pour faire relire l'écran : `annoncer("mission.change", { agent: "shop-5" })`. Avec
   *  `berliozDepart.refus = { "mission.lire": "…" }` posé juste avant, la relecture échoue. */
  const annoncer = (event: string, params: object = {}) => dire({ event, params });
  (window as unknown as { berliozExemple: unknown }).berliozExemple = { arret, il_y_a: ilYA, annoncer, message, poserJour, poserClaude: (v: string | null) => (claude = v), poserAgent, couper, boucler, rendre: () => (depart.coupe = false), alerter };
  let notes: Note[] = neuve ? [] : [
    { id: "1", texte: "Read the copy of the home page", fait: false, creee: ilYA(300) },
    { id: "2", texte: "Order boxes", fait: false, creee: ilYA(200) },
    { id: "3", texte: "Send the invoices of the month", fait: true, creee: ilYA(100) },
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
            "Ce qui est fait": "- The mockup in three steps\n- The cart page, with delivery costs",
            "Ce qui reste": "- Address and delivery\n- Payment",
            "Les difficultés": "The total changed afterwards: the costs came in too late.",
            "Les règles à revoir": "Nothing.",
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
        return projet(p.nom) ?? refuser(`Berlioz has no project called ${p.nom}. Add its folder first.`);
      case "projet.creer": {
        const dossier = String(p.dossier);
        if (!dossier.startsWith("/")) return refuser("Berlioz can't find this folder. Choose one that exists, with its full path.");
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
          const nom_affiche = reglages.principal?.nom || "main";
          const id = nom_affiche.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
          const neuf = fiche(id === "main" ? PRINCIPAL : id, { nom_affiche, type: "principal", dossier: reglages.principal?.dossier || `/home/example/Berlioz/persistants/${id}`, etat: "demarre", depuis: ilYA(0), jauge: null });
          agents = [neuf, ...agents];
          return neuf;
        }
        if (p.type === "persistant") {
          const nom_affiche = String(p.nom_affiche);
          if (nom_affiche.length > 40) return refuser("This name is too long. Keep it under 41 characters.");
          if (agents.some((a) => a.nom_affiche.toLowerCase() === nom_affiche.toLowerCase())) return refuser(`Another agent is already called ${nom_affiche}. Choose another name.`);
          const id = nom_affiche.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          const neuf = fiche(id, { nom_affiche, type: "persistant", dossier: String(p.dossier ?? `/home/example/Berlioz/persistants/${id}`), etat: "demarre", depuis: ilYA(0), jauge: null });
          agents = [...agents, neuf];
          return { ...neuf, avertissement: depart.avertissement ?? null };
        }
        const nomProjet = p.projet ? String(p.projet) : null;
        const nom = `${nomProjet ?? "work"}-${agents.length}`;
        const neuf = fiche(nom, { projet: nomProjet, mission: dossierMission(nom), etat: "demarre", depuis: ilYA(0), jauge: null });
        agents = [...agents, neuf];
        poserMission(nom, mission(nom, nomProjet, 0, {}));
        return neuf;
      }
      case "dossier.examiner": {
        const chemin = String(p.chemin);
        if (!chemin.startsWith("/home/example")) return refuser("Berlioz can't find this folder. Choose another one.");
        const la = agents.filter((a) => a.dossier === chemin);
        const garde = la.find((a) => a.type === "persistant" || a.type === "principal");
        const examen = { ...EXAMEN(chemin), agents: la, refus: garde ? `${garde.nom_affiche} already works in this folder. Choose another folder, or use that agent.` : null };
        return depart.examen ? depart.examen(examen, GESTES) : examen;
      }
      case "agent.nommer": {
        const voulu = String(p.nom_affiche ?? p.nom);
        if (voulu.length > 40) return refuser("This name is too long. Keep it under 41 characters.");
        if (agents.some((a) => a.nom !== p.nom && a.nom_affiche.toLowerCase() === voulu.toLowerCase())) return refuser(`Another agent is already called ${voulu}. Choose another name.`);
        agents = agents.map((a) => (a.nom === p.nom ? { ...a, nom_affiche: voulu } : a));
        return agents.find((a) => a.nom === p.nom);
      }
      case "agent.retirer":
        agents = agents.filter((a) => a.nom !== p.nom);
        dire({ event: "agent.retire", params: { nom: p.nom } });
        return null;
      case "agent.eteindre":
        prevues.delete(String(p.nom));
        return poser(p.nom, { etat: "eteint", interruption: null });
      case "agent.rallumer": {
        // Interrompu, il reprend son tour : il démarre puis travaille, sans passer par « libre ».
        const suite = agents.find((a) => a.nom === p.nom)?.etat === "interrompu" ? "travaille" : "libre";
        setTimeout(() => poserAgent(String(p.nom), { etat: suite }), 1500);
        return poser(p.nom, { etat: "demarre", interruption: null });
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
        if (p.dossier_projets && !String(p.dossier_projets).startsWith("/")) return refuser(`Berlioz can't find the folder ${p.dossier_projets}. Choose one that exists, with its full path.`);
        if (((p.principal as Reglages["principal"])?.nom ?? "").length > 40) return refuser("This name is too long. Keep it under 41 characters.");
        reglages = { ...reglages, ...p };
        // Comme le vrai : les heures de reprise partent ou reviennent, une fiche à la fois.
        if ("reprise_limite" in p)
          agents = agents.map((a) => {
            const i = a.interruption;
            if (!i || !(i.reprise_prevue || prevues.has(a.nom))) return a;
            if (i.reprise_prevue) prevues.set(a.nom, i);
            const { reprise_prevue, essai, essais } = prevues.get(a.nom)!;
            const suite = { ...a, interruption: { ...i, ...(reglages.reprise_limite ? { reprise_prevue, essai, essais } : { reprise_prevue: null, essai: null, essais: null }) } };
            dire({ event: "agent.change", params: { agent: suite } });
            return suite;
          });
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
        return poserAutomatisations(automatisations.map((a) => (a.slug === p.slug ? { ...a, passages: [...a.passages, { heure: ilYA(0), prevu: null, reussi: true, pourquoi: null, agent: "agent" in a.cible ? a.cible.agent : "app-2" }] } : a)));
      case "aujourdhui.lire":
        return aujourdhui;
      case "agenda.demander": {
        const chef = agents.find((a) => a.type === "principal");
        if (!chef) return refuser("There is no main agent yet. Create it first: it adds events to your calendar with its own access.");
        if (chef.etat === "eteint") return refuser(`${chef.nom_affiche} is off. Turn it on first.`);
        poserAgent(chef.nom, { etat: "travaille" });
        return { agent: chef.nom };
      }
      case "aujourdhui.relire": {
        const quoi = p.quoi as "agenda" | "emails";
        // `berliozDepart.relu = false` : la source ne se relit toujours pas.
        if (depart.relu !== false) poserJour({ [quoi]: AUJOURDHUI()[quoi] });
        return aujourdhui[quoi];
      }
      case "fichier.reparer": {
        const chef = agents.find((a) => a.type === "principal");
        if (!chef) return refuser("There is no main agent to ask.");
        if (chef.etat === "eteint") return refuser(`${chef.nom_affiche} is off. Turn it on first.`);
        if (chef.etat === "demarre") return refuser(`${chef.nom_affiche} isn't ready yet. Try again in a moment.`);
        poserAgent(chef.nom, { etat: "travaille" });
        return { agent: chef.nom };
      }
      case "agenda.connecter":
        if (!/^https:/.test(String(p.adresse))) return refuser("The calendar address must start with https://, because whoever reads it can read your calendar.");
        return poserJour({ agenda: AUJOURDHUI().agenda });
      case "emails.connecter":
        if (p.mot_de_passe === "wrong") return refuser("The user name or the password was refused. Use an app password, not your usual one.");
        return poserJour({ emails: { ...AUJOURDHUI().emails, compte: String(p.identifiant) } as Aujourdhui["emails"] });
      case "agenda.deconnecter":
        return poserJour({ agenda: { connecte: false } });
      case "emails.deconnecter":
        return poserJour({ emails: { connecte: false } });
      case "artefact.image":
        return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 35, type: "image/gif", base64: IMAGE };
      case "dossiers.lister": {
        const chemin = String(p.chemin ?? "/home/example");
        const sous: Record<string, string[]> = { "/home/example": ["Documents", "Pictures", "projects"], "/home/example/projects": ["app", "notebook", "report", "shop", "website"] };
        if (!chemin.startsWith("/home/example")) return refuser("Berlioz can't find this folder. Choose another one.");
        return { chemin, parent: chemin === "/home/example" ? null : chemin.slice(0, chemin.lastIndexOf("/")), dossiers: sous[chemin] ?? [] };
      }
      case "fichier.lire":
        if (/\/\.[^/]+$/.test(String(p.chemin))) return refuser("Berlioz doesn't open this file: it may hold secrets, or sit outside the project. Open it in another program.");
        if (String(p.chemin).endsWith(".json")) return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 61, tronque: false, texte: depart.abime ?? '{\n  "nom": "shop-6",\n  "type": "travail",\n  "dossier": "/home/exam' };
        return { chemin: p.chemin, nom: String(p.chemin).split("/").pop(), taille: 1240, tronque: false, texte: "# An example document\n\nBerlioz shows the text as it is, without changing anything.\n\n- A first line\n- A second one\n" };
      case "capot.lire":
        return depart.capot ? depart.capot(capot(String(p.agent))) : capot(String(p.agent));
      case "service.etat":
        return { version: "0", dossier: "/home/example/Berlioz", harnais: [{ nom: "claude-code", version: claude, minimum: "2.1.232", convient: claude === "2.1.358" }], abimes: depart.abimes ?? [] };
      case "terminal.attacher":
        return { tampon: (depart.terminal ?? ecran)(Number(p.colonnes)) };
      case "image.coller":
        depart.images?.push(String(p.base64));
        dire({ event: "terminal.sortie", params: { nom: p.nom, donnees: "[Image #1] " } });
        return { chemin: `/home/example/Berlioz/agents/${p.nom}/images/example.png` };
      case "terminal.frappe":
        depart.frappes?.push(String(p.donnees));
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
