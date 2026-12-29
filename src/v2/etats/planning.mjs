// Les états du planning (voir accueil.mjs pour la forme d'un état).
import { jouer, nePlusRelire, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
const ancre = "planning";
const attendre = (selecteur) => (page) => page.locator(selecteur).first().waitFor();
const fiche = async (page) => {
  await page.locator('[data-planning="shop-5"] button').first().click();
  await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
};
/** Neuf missions de plus que les données d'exemple : quatorze. */
const quatorze = () => ({
  agents: (l, fiche, g) => [...l, ...Array.from({ length: 9 }, (_, i) => fiche(`website-${i + 3}`, { mission: `/example/missions/website-${i + 3}`, projet: "website", etat: i % 3 ? "travaille" : "libre", depuis: g.il_y_a(20 + i) }))],
  missions: (m, neuve) => {
    for (let i = 3; i < 12; i++)
      m[`website-${i}`] = neuve(`website-${i}`, "website", 60, {
        objectif: "One page of the website.",
        taches: [
          { etat: "fait", texte: "Read the current page" },
          { etat: i % 3 ? "en-cours" : "a-faire", texte: ["Opening hours page", "Contact page", "Workshops page"][i % 3] },
          { etat: "a-faire", texte: "Check on a phone" },
        ],
      });
    return m;
  },
});

export const titre = "Planning";
export const etats = [
  { nom: "rempli", variantes: [SOMBRE, PETIT], ancre, voir: '[data-planning="shop-5"] [data-colonne="en-cours"] .v2-carte-tache', montre: "Une ligne par mission ouverte, les tâches rangées par état. Les tâches faites sont seulement comptées. L'ordre est celui de l'accueil : ce qui demande un geste d'abord.", vrai: "Un clic sur « Schedule »." },
  { nom: "aucune-mission", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal"), missions: () => ({}) }), voir: ".v2-planning .v2-vide", montre: "Aucune mission ouverte : une phrase dit comment en ouvrir une. Pas de bouton.", vrai: "Aucun agent de travail." },
  { nom: "une-mission", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-5")) }), voir: '[data-planning="shop-5"]', montre: "Une seule mission.", vrai: "Un seul agent de travail." },
  { nom: "sans-tache", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "work-3") }), voir: "text=No tasks yet", montre: "Une mission dont l'agent n'a encore écrit aucune tâche.", vrai: "Un agent neuf, avant la fin de son premier tour." },
  { nom: "t-attend", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "website-2") }), voir: '[data-colonne="t-attend"] .v2-carte-tache', montre: "Une mission qui t'attend : la tâche marquée est en orange.", vrai: "L'agent a marqué une tâche « Waiting for you »." },
  { nom: "t-attend-question", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "website-2"), missions: (m) => { m["website-2"].sections.taches = m["website-2"].sections.taches.filter((t) => t.etat !== "t-attend"); return m; } }), voir: '[data-colonne="t-attend"] .v2-carte-tache', montre: "La même, sans tâche marquée : c'est la question de l'agent qui s'affiche.", vrai: "L'agent pose une question sans l'écrire dans ses tâches." },
  { nom: "interrompue-et-eteinte", ancre, depart: () => ({ agents: (l) => l.filter((a) => ["main-agent", "report-1", "app-1"].includes(a.nom)).map((a) => (a.nom === "app-1" ? { ...a, etat: "eteint", jauge: null } : a)) }), voir: '[data-planning="app-1"] [data-etat="eteint"]', montre: "Une mission interrompue, et une mission ouverte dont l'agent est éteint. Seuls ces deux états sont écrits sous le nom ; les autres ne se lisent pas ici.", vrai: "Un programme disparu ; « Turn off » sur un agent de travail." },
  { nom: "beaucoup-de-taches", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "shop-5"), missions: (m) => { m["shop-5"].sections.taches.push(...["Discount code", "Address abroad", "Receipt by email", "Return of an item", "Cart kept from one visit to the next", "Copy in Spanish"].map((texte) => ({ etat: "a-faire", texte }))); return m; } }), voir: "text=3 more", montre: "Neuf tâches à faire : six montrées, puis « 3 more », qui ouvre l'onglet Mission.", vrai: "Une mission découpée fin." },
  { nom: "beaucoup-de-missions", ancre, depart: quatorze, voir: '[data-planning="website-2"]', montre: "Quatorze missions, le haut.", vrai: "Beaucoup d'agents ouverts." },
  { nom: "beaucoup-de-missions-bas", ancre, depart: quatorze, poser: async (p) => { await attendre('[data-planning="website-3"]')(p); await p.locator(".v2-planning").hover(); await p.mouse.wheel(0, 9000); }, voir: '[data-planning="website-3"]', montre: "Les mêmes, descendues : les titres des colonnes restent en haut.", vrai: "La molette." },
  { nom: "longs", variantes: [PETIT], ancre, cas: "noms-longs", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-edinburgh-1")), missions: (m) => { const t = m["shop-edinburgh-1"].sections.taches; t[2].texte = "Cart page: the total, the delivery costs, the discount code and the delay, all visible without scrolling on a small phone"; t[3].texte = "Rework `src/checkout/delivery-address-and-billing-address.ts`, which mixes up both addresses"; return m; } }), voir: '[data-colonne="en-cours"] .v2-carte-tache', montre: "Un nom d'agent long et des tâches longues : rien n'est coupé, la ligne grandit.", vrai: "Un agent qui écrit des tâches en deux phrases." },
  { nom: "avec-fiche", variantes: [PETIT], ancre, poser: fiche, voir: '[data-fiche="shop-5"]', montre: "Une fiche ouverte à côté : le nom de l'agent passe au-dessus de ses colonnes. En 1024, les colonnes s'empilent.", vrai: "Un clic sur un agent, ou sur une tâche (la fiche s'ouvre alors sur Mission)." },
  { nom: "fiche-illisible", ancre, depart: () => ({ refus: { "mission.lire": "Berlioz can't read this right now. Try again in a few minutes." } }), voir: "text=Unreadable file", montre: "Les fiches de mission ne se lisent pas : chaque agent garde sa ligne, et la question qui t'attend reste.", vrai: "Le service refuse de rendre les fiches." },
  { nom: "fiche-pas-relue", ancre, poser: async (p) => { await attendre('[data-planning="shop-5"]')(p); await nePlusRelire("mission.lire", "mission.change", { agent: "shop-5" })(p); }, voir: "text=No longer updating", montre: "La fiche de shop-5 était lue, sa relecture échoue : ses tâches restent, et la ligne dit de quelle heure elles datent.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
  { nom: "service-coupe", ancre, avant: service("absent"), poser: async (p) => { await attendre(".v2-planning-ligne")(p); await jouer("couper")(p); }, voir: "[data-coupure]", montre: "Le service ne répond plus : le planning reste, en gris.", vrai: "Le service s'arrête." },
];
export const manques = [
  "Ce que veut la mission : ni son objectif ni son projet, seulement le nom de l'agent.",
  "Mission en clôture : rien ne la distingue.",
  "Ce que fait l'agent (travaille, attend un ordre, attend un autre agent) : seuls « Interrupted » et « Off » sont écrits.",
  "Les tâches faites : un compte, sur lequel on ne peut pas cliquer.",
  "L'agent dont la fiche est ouverte à côté : rien ne marque sa ligne.",
  "Agent permanent (`sans_fin`) : rien ne le distingue.",
];
