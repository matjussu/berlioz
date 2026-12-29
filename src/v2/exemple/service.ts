// DONNÉES D'EXEMPLE, pour dessiner la fenêtre sans le service (?exemple). Elles
// ne prouvent rien : la jauge est relevée sur un vrai Claude Code (essai du
// 28/12/2026, statut-essai-b.json), les fiches et le terminal sont écrits à la main.

import type { Prise } from "../client";
import { LIENS_UTILES } from "@/lib/liens-utiles.mjs";
import type { FicheAgent, Geste, Jauge, LigneCourrier, Mission, Note, Sections } from "../types";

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
    jauge: JAUGE,
    activite: [],
    ...plus,
  };
}

const AGENTS = (): FicheAgent[] => FICHES().map((a) => ({ ...a, mission: a.type === "travail" ? `/exemple/${a.nom}` : null }));
const FICHES = (): FicheAgent[] => [
  fiche("ridkod-1", { projet: "ridkod", etat: "travaille", depuis: ilYA(12), jauge: { ...JAUGE, contexte_pct: 61 }, activite: gestes([9.4, L], [9.2, L], [8.9, L], [7.6, E], [7.1, E], [6.8, C], [5, L], [4.6, L], [3.1, E], [2.2, E], [1.4, L], [0.6, C]) }),
  fiche("berlioz-1", { projet: "berlioz", etat: "travaille", depuis: ilYA(4), jauge: { ...JAUGE, contexte_pct: 38 }, activite: gestes([4, L], [3.8, L], [3.5, L], [2.9, D], [1.6, E], [1.2, E], [0.8, E]) }),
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
});

const COURRIER = (): LigneCourrier[] => [
  { heure: ilYA(318), de: "berlioz", vers: "jarvis", debut: "Mission ouverte : berlioz-1 sur berlioz. Objectif : reprendre Berlioz.", refuse: false },
  { heure: ilYA(130), de: "berlioz-1", vers: "berlioz-1.claudette-1", debut: "Monte un prototype du terminal, les deux versions côte à côte. Rends-moi une capture de chaque.", refuse: false },
  { heure: ilYA(96), de: "berlioz-1.claudette-1", vers: "berlioz-1", debut: "Les deux versions tournent. Captures dans artefacts/. La molette saccade dans la seconde.", refuse: false },
  { heure: ilYA(90), de: "berlioz-1.claudette-1", vers: "jarvis", debut: "Le prototype du terminal est prêt.", refuse: true },
  { heure: ilYA(12), de: "berlioz-1", vers: "jarvis", debut: "Règle à ranger : dans le choix du modèle, on ferme par Échap, jamais par Entrée.", refuse: false },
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

export function priseExemple(): Prise {
  let agents = AGENTS();
  const missions = MISSIONS();
  const courrier = COURRIER();
  const posees: Record<string, { x: number; y: number }> = {};
  // Un faux message, pour voir passer un carré : `berliozExemple.message(de, vers)`.
  const message = (de: string, vers: string, refuse = false) => {
    const ligne = { heure: ilYA(0), de, vers, debut: "Un message d'exemple.", refuse };
    courrier.push(ligne);
    dire({ event: "courrier.nouveau", params: { ligne } });
  };
  (window as unknown as { berliozExemple: unknown }).berliozExemple = { message };
  let notes: Note[] = [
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
      case "graphe.lire":
        return posees;
      case "graphe.placer":
        posees[String(p.nom)] = { x: Number(p.x), y: Number(p.y) };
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
        const neuf = fiche(`sans-projet-${agents.length}`, { depuis: ilYA(0), jauge: null });
        agents = [...agents, neuf];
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
        return { liens: LIENS_UTILES.map(({ nom, url }) => ({ nom, url })) };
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
    setTimeout(() => dire({ id, ok: true, result: repondre(method, params) }), 60);
  }
  setTimeout(() => prise.onopen?.(), 30);
  return prise;
}
