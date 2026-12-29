// Les états des projets : la liste, puis la page de l'un d'eux (voir accueil.mjs pour la forme d'un état).
import { jouer, nePlusRelire, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
const ancre = "projets", page1 = "projets/boutique";
const attendre = (selecteur) => (page) => page.locator(selecteur).first().waitFor();
const clic = (selecteur) => (page) => page.locator(selecteur).first().click();
const ensuite = (...gestes) => async (page) => {
  for (const g of gestes) await g(page);
};
const descendre = async (page) => {
  await page.locator("[data-document]").first().waitFor();
  await page.locator('[data-surface="projet"]').hover();
  await page.mouse.wheel(0, 9000);
};
const deplier = (titre) => (page) => page.getByRole("button", { name: new RegExp(`^les \\d+, ${titre}`) }).click();
const AJOUTER = clic('[data-action="ajouter-projet"]');
const dossier = (chemin) => (page) => page.locator('[data-champ="dossier"] input').fill(chemin);
const VALIDER = clic('.v2-ajouter button[type="submit"]');
export const titre = "Projets";
export const etats = [
  { famille: "La liste" },
  { nom: "liste", variantes: [SOMBRE, PETIT], ancre, voir: '[data-projet="boutique"]', montre: "Un projet par ligne : son dossier, ses missions ouvertes, sa dernière activité.", vrai: "Un clic sur « Projets »." },
  { nom: "liste-vide", cas: "neuf", ancre, voir: ".v2-vide", montre: "Aucun projet : une phrase dit quoi faire.", vrai: "Berlioz vient d'être installé." },
  { nom: "liste-longue", ancre, depart: () => ({ projets: (l, g) => [...l, ...Array.from({ length: 12 }, (_, i) => ({ ...l[1], nom: `atelier-${i + 1}`, dossier: `/home/exemple/projets/atelier-${i + 1}`, derniere_activite: g.il_y_a(3000 + i * 4000) }))] }), voir: '[data-projet="atelier-3"]', montre: "Dix-sept projets : la page descend. Ni recherche, ni tri.", vrai: "Beaucoup de dossiers ajoutés." },
  { nom: "liste-illisible", ancre, depart: () => ({ refus: { "projets.lister": "le dossier des projets ne se lit pas" } }), voir: '[role="alert"]', montre: "La liste n'a pas pu être lue : la raison, et rien d'autre.", vrai: "Le service refuse de la rendre." },
  { nom: "liste-pas-relue", ancre, poser: ensuite(attendre('button[data-projet="boutique"]'), nePlusRelire("projets.lister", "projets.change")), voir: "text=Ne se relit plus", montre: "La liste était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date.", vrai: "La même panne, écran déjà ouvert." },

  { famille: "Ajouter un projet" },
  { nom: "ajouter-vide", ancre, poser: AJOUTER, voir: ".v2-ajouter", montre: "Le formulaire : un dossier à taper ou à choisir. « Ajouter » attend un dossier.", vrai: "« Ajouter un projet »." },
  { nom: "ajouter-parcourir", ancre, poser: ensuite(AJOUTER, clic('[data-action="parcourir"]'), clic('[data-dossier="projets"]'), attendre('[data-dossier="carnet"]')), voir: '[data-dossier="carnet"]', montre: "Les dossiers de l'ordinateur, sous le dossier personnel : entrer dans l'un remplit le champ.", vrai: "« Parcourir », puis un dossier." },
  { nom: "ajouter-choisi", ancre, poser: ensuite(AJOUTER, clic('[data-action="parcourir"]'), clic('[data-dossier="projets"]'), clic('[data-dossier="carnet"]'), attendre("text=Aucun sous-dossier.")), voir: "text=Aucun sous-dossier.", montre: "Un dossier choisi, prêt à être ajouté.", vrai: "On arrive au dossier voulu." },
  { nom: "ajouter-refuse", ancre, depart: () => ({ refus: { "projet.creer": "un autre projet s'appelle déjà boutique : renomme le dossier avant de l'ajouter" } }), poser: ensuite(AJOUTER, dossier("/home/exemple/Documents/boutique"), VALIDER), voir: "[data-erreur]", montre: "Refusé : la raison remplace l'aide, le chemin reste dans le champ.", vrai: "Un nom déjà pris, un dossier qui n'existe pas, un dossier caché." },
  { nom: "ajoute", ancre, poser: ensuite(AJOUTER, dossier("/home/exemple/projets/carnet"), VALIDER), voir: '[data-surface="projet"][data-projet="carnet"]', montre: "Ajouté : sa page s'ouvre aussitôt.", vrai: "« Ajouter »." },

  { famille: "La page d'un projet" },
  { nom: "page", variantes: [SOMBRE, PETIT], ancre: page1, voir: "[data-mission]", montre: "Un projet complet, le haut : où on en est, les missions ouvertes, puis deux colonnes.", vrai: "Un clic sur un projet." },
  { nom: "page-bas", variantes: [SOMBRE, PETIT], ancre: page1, poser: descendre, voir: "[data-passee]", montre: "Le même, descendu : décisions, missions passées, documents, artefacts, commits, langages.", vrai: "La molette." },
  { nom: "page-neuve", ancre: "projets/documentation-technique-de-toutes-les-boutiques", depart: () => ({ projets: (l) => l.map((p) => (p.nom.startsWith("documentation") ? { ...p, documents: [] } : p)) }), voir: "text=Ni README ni CLAUDE.md dans ce dossier.", montre: "Un projet neuf au nom long : ni mission, ni document. Les blocs vides disent comment ils se remplissent ; ceux qui n'ont rien à dire n'existent pas.", vrai: "Un dossier qu'on vient d'ajouter." },
  { nom: "page-illisible", ancre: page1, depart: () => ({ refus: { "projet.lire": "dossier absent : /home/exemple/projets/boutique" } }), voir: '[role="alert"]', montre: "Le projet ne se lit pas : la raison, sous son nom.", vrai: "Le dossier a été déplacé ou renommé." },
  { nom: "page-pas-relue", ancre: page1, poser: ensuite(attendre("[data-mission]"), nePlusRelire("projet.lire", "projets.change")), voir: "text=Ne se relit plus", montre: "La page était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date.", vrai: "La même panne, écran déjà ouvert." },

  { famille: "Missions ouvertes" },
  { nom: "missions-aucune", ancre: page1, depart: () => ({ missions: (m) => { delete m["boutique-5"]; return m; } }), voir: "text=Aucune. Ouvre un agent", montre: "Aucune mission ouverte.", vrai: "Toutes les missions du projet sont terminées." },
  { nom: "missions-plusieurs", ancre: page1, depart: () => ({ agents: (l, fiche, g) => [...l, ...["travaille", "t-attend", "interrompu", "eteint", "demarre"].map((etat, i) => fiche(`boutique-${i + 6}`, { mission: `/exemple/missions/boutique-${i + 6}`, projet: "boutique", etat, question: etat === "t-attend" ? "Je publie la page ?" : null, depuis: g.il_y_a(5 + i), jauge: null }))], missions: (m, neuve) => { ["Trier le catalogue par nouveauté", "Prévenir quand un article revient en stock, par courriel et sur la page de l'article", "Relire la page d'accueil", "Reprendre les photos", null].forEach((objectif, i) => { m[`boutique-${i + 6}`] = neuve(`boutique-${i + 6}`, "boutique", 60, objectif ? { objectif } : {}); }); return m; } }), voir: '[data-mission="boutique-9"]', montre: "Six missions, chaque état d'agent, dont une qui n'a pas encore d'objectif.", vrai: "Plusieurs agents sur le même projet." },
  { nom: "missions-sans-agent", ancre: page1, depart: () => ({ agents: (l) => l.filter((a) => !a.nom.startsWith("boutique-5")) }), voir: '[data-mission="boutique-5"]:disabled', montre: "Une mission ouverte dont Berlioz ne connaît plus l'agent : la ligne n'a pas d'état et ne se clique pas. Rien ne dit pourquoi.", vrai: "La fiche de l'agent a disparu, sa mission est restée." },

  { famille: "Reste à faire" },
  { nom: "reste-jamais", ancre: page1, depart: () => ({ projets: (l) => l.map((p) => ({ ...p, reste: null })) }), voir: "text=Se remplit quand une mission se termine.", montre: "Jamais rempli.", vrai: "Aucune mission terminée dans ce projet." },
  { nom: "reste-rien", ancre: page1, depart: () => ({ projets: (l) => l.map((p) => ({ ...p, reste: { agent: "boutique-4", lignes: [] } })) }), voir: "text=La dernière mission n'a rien laissé.", montre: "La dernière mission n'a rien laissé.", vrai: "Un compte rendu dont « Ce qui reste » est vide." },
  { nom: "reste-deplie", ancre: page1, poser: ensuite(attendre("[data-mission]"), deplier("Reste à faire")), voir: '.v2-restes li:nth-child(4)', montre: "Rempli et déplié : ce que la dernière mission a laissé. (Replié : image de la page.)", vrai: "« les 4 »." },

  { famille: "Un projet qui a vécu" },
  { nom: "longue-vie", ancre: page1, depart: () => ({ projets: (l, g) => l.map((p) => (p.nom === "boutique" ? { ...p, decisions: Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(28 - i).padStart(2, "0")}`, texte: ["Une page par article.", "Les photos sont prises en lumière du jour.", "Le stock se lit sur la page de l'article."][i % 3] })), missions: Array.from({ length: 18 }, (_, i) => ({ ...p.missions[i % 3], agent: `boutique-${i + 20}`, fiche: `/exemple/passees/${i}/mission.md`, ouverte: g.il_y_a((i + 2) * 8000), close: g.il_y_a((i + 2) * 8000 - 3000) })) } : p)) }), poser: descendre, voir: "text=les 14", montre: "Quatorze décisions, dix-neuf missions passées : trois de chaque, le reste à un clic.", vrai: "Quelques mois d'usage." },
  { nom: "longue-vie-depliee", ancre: page1, depart: () => ({ projets: (l, g) => l.map((p) => (p.nom === "boutique" ? { ...p, decisions: Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(28 - i).padStart(2, "0")}`, texte: ["Une page par article.", "Les photos sont prises en lumière du jour.", "Le stock se lit sur la page de l'article."][i % 3] })), missions: Array.from({ length: 18 }, (_, i) => ({ ...p.missions[i % 3], agent: `boutique-${i + 20}`, fiche: `/exemple/passees/${i}/mission.md`, ouverte: g.il_y_a((i + 2) * 8000), close: g.il_y_a((i + 2) * 8000 - 3000) })) } : p)) }), poser: ensuite(attendre("[data-mission]"), deplier("Décisions"), deplier("Missions passées"), async (p) => { await p.getByRole("button", { name: "replier, Décisions" }).scrollIntoViewIfNeeded(); await p.locator('[data-surface="projet"]').hover(); await p.mouse.wheel(0, 420); }), voir: "text=replier", montre: "Les mêmes, dépliées : tout sur une colonne, celle de droite reste vide à côté.", vrai: "« les 14 », « les 19 »." },

  { famille: "Dossier et documents" },
  { nom: "sans-git", ancre: page1, depart: () => ({ projets: (l) => l.map((p) => ({ ...p, git: null })) }), poser: descendre, voir: "[data-passee]", montre: "Le dossier n'est pas suivi par git : ni commits ni langages, et rien ne le dit.", vrai: "Un dossier sans dépôt." },
  { nom: "document", ancre: page1, poser: ensuite(clic('[data-document="README.md"]'), attendre("[data-lecture] pre:not(:empty)")), voir: "[data-lecture]", montre: "Un document ouvert, en lecture seule. Le texte est montré tel quel, sans mise en forme.", vrai: "Un clic sur un document clé." },
  { nom: "document-refuse", ancre: page1, poser: ensuite(attendre("[data-document]"), deplier("Documents clés"), clic('[data-document=".brouillon.md"]')), voir: '[data-lecture] [role="alert"]', montre: "Un document que Berlioz n'ouvre pas.", vrai: "Un fichier caché, ou qui contient peut-être un secret." },

  { famille: "Ouvrir un agent depuis le projet" },
  { nom: "ouverture-en-cours", ancre: page1, depart: () => ({ muets: ["agent.ouvrir"] }), poser: ensuite(attendre("[data-mission]"), clic('[data-action="ouvrir-ici"]')), voir: '[data-action="ouvrir-ici"]:disabled', montre: "Le bouton dit « Ouverture… », le temps de la réponse.", vrai: "Juste après « Ouvrir un agent »." },
  { nom: "ouverture-refusee", ancre: page1, depart: () => ({ refus: { "agent.ouvrir": "dossier absent : /home/exemple/projets/boutique" } }), poser: ensuite(attendre("[data-mission]"), clic('[data-action="ouvrir-ici"]')), voir: '[role="alert"]', montre: "Refusé : un bandeau en haut dit pourquoi.", vrai: "Le dossier du projet a disparu." },
  { nom: "agent-ouvert", variantes: [PETIT], ancre: page1, poser: ensuite(attendre("[data-mission]"), clic('[data-mission="boutique-5"]'), attendre('[data-fiche="boutique-5"] .xterm-rows')), voir: '[data-fiche="boutique-5"]', montre: "La fiche d'un agent à côté de la page : les deux colonnes n'en font plus qu'une. En 1024, le titre « Où en est-on » s'écrit lettre par lettre.", vrai: "Un clic sur une mission, ou un agent qu'on vient d'ouvrir." },

  { famille: "Quand le service ne répond plus" },
  { nom: "service-coupe", ancre: page1, avant: service("absent"), poser: ensuite(attendre("[data-mission]"), jouer("couper")), voir: "[data-coupure]", montre: "La page reste, en gris.", vrai: "Le service s'arrête." },
];

export const manques = [
  "Retirer un projet de la liste : ni le contrat ni la fenêtre ne le prévoient.",
  "Changer sa description, son état, ses liens ou ses documents clés : ils se lisent ici, et s'écrivent à la main dans son `projet.json`.",
  "Mission en clôture : la ligne d'une mission ouverte montre l'état de l'agent, pas celui de la mission.",
  "Agent permanent (`sans_fin`) : sa mission est rangée avec les autres, rien ne la distingue.",
  "Un dossier sans git : les commits et les langages manquent, sans un mot.",
  "La lecture en cours : rien n'est écrit tant que la liste ou la page n'est pas arrivée.",
  "Chercher un projet, ou changer l'ordre de la liste.",
];
