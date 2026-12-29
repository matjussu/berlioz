// Les états de la fiche d'un agent, onglet par onglet (voir accueil.mjs pour la forme d'un état).
import { jouer, nePlusRelire, ouvrir, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
const sur = (nom, onglet, puis) => async (page) => {
  await ouvrir(page, nom);
  if (onglet) await page.getByRole("tab", { name: onglet }).click();
  await puis?.(page);
};
/** Le terminal attaché : il a pris le clavier. */
const auClavier = (page) => page.locator(".xterm-helper-textarea:focus").waitFor({ state: "attached" });
const clic = (selecteur) => (page) => page.locator(selecteur).first().click();
const bouton = (nom) => (page) => page.getByRole("button", { name: nom }).first().click();
const descendre = async (page) => {
  await page.locator(".v2-panneau").hover();
  await page.mouse.wheel(0, 9000);
};
const ensuite = (...gestes) => async (page) => {
  for (const g of gestes) await g(page);
};
const equipier = (role) => async (page) => {
  await bouton(/^Équipiers ·/)(page);
  await page.getByLabel("Rôle de l'équipier").fill(role);
};
const allumer = bouton("Allumer un équipier");

export const titre = "Fiche d'agent";
export const note = "L'écran de terminal est un décor, le même pour tous les agents.";
export const etats = [
  { famille: "Terminal" },
  { nom: "terminal", variantes: [SOMBRE, PETIT], poser: sur("boutique-5"), voir: ".v2-attend", montre: "La fiche telle qu'elle s'ouvre : le clavier est dans le terminal, le curseur est plein. Sous le nom, l'agent que celui-ci attend.", vrai: "Un clic sur un agent." },
  { nom: "terminal-clavier-dehors", poser: sur("boutique-5", null, async (p) => { await auClavier(p); await p.keyboard.press("F6"); }), voir: '[role="tab"]:focus', montre: "Le clavier est sorti du terminal : curseur creux, onglet entouré.", vrai: "F6." },
  { nom: "terminal-permission", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "vitrine-2" ? { ...a, question: "Permission demandée : Bash (pnpm build)" } : a)), terminal: (n) => ["● Je construis la page avant de te la montrer.", "", `\x1b[38;5;111m${"─".repeat(n)}\x1b[0m`, " \x1b[1mBash command\x1b[0m", "", "   pnpm build", "   \x1b[38;5;246mConstruire la vitrine\x1b[0m", "", " Do you want to proceed?", " \x1b[38;5;111m❯ 1. Yes\x1b[0m", "   2. Yes, and don't ask again for pnpm build", "   3. No, and tell Claude what to do differently", "", " \x1b[38;5;246mEsc to cancel\x1b[0m"].join("\r\n") }), poser: sur("vitrine-2"), voir: '[data-fiche="vitrine-2"] .rk-fiche-tete [data-etat="t-attend"]', montre: "Une permission demandée. La fiche dit « T'attend » ; la question elle-même n'est que dans le terminal. (Écran de Claude Code imité.)", vrai: "Claude Code demande s'il peut lancer une commande." },
  { nom: "demarre", depart: () => ({ agents: (l, fiche, g) => [...l, fiche("vitrine-3", { projet: "vitrine", etat: "demarre", depuis: g.il_y_a(0), jauge: null })], terminal: () => "" }), poser: sur("vitrine-3"), voir: '[data-fiche="vitrine-3"] [data-etat="demarre"]', montre: "L'agent s'allume : terminal vide, contexte et modèle pas encore connus.", vrai: "Les premières secondes après l'ouverture." },
  { nom: "demarre-bloque", depart: () => ({ agents: (l, fiche, g) => [...l, fiche("vitrine-3", { projet: "vitrine", etat: "t-attend", question: "Répondre dans le terminal", depuis: g.il_y_a(0), jauge: null })], terminal: (n) => [`\x1b[38;5;179m${"─".repeat(n)}\x1b[0m`, " \x1b[1mAccessing workspace:\x1b[0m", "", " /home/exemple/projets/vitrine", "", " Quick safety check: Is this a project you created or one you trust?", "", " \x1b[38;5;111m❯ 1. Yes, I trust this folder\x1b[0m", "   2. No, exit", "", " \x1b[38;5;246mEnter to confirm · Esc to cancel\x1b[0m"].join("\r\n") }), poser: sur("vitrine-3"), voir: '[data-fiche="vitrine-3"] [data-etat="t-attend"]', montre: "Une question l'arrête avant même qu'il commence. (Écran de Claude Code imité.)", vrai: "Cinq secondes sans signe : la confiance dans le dossier, le plus souvent." },
  { nom: "interrompu", poser: sur("rapport-1"), voir: ".v2-avis", montre: "Mission interrompue : une phrase dit pourquoi, « Rallumer » devient plein, le terminal garde son dernier écran.", vrai: "Son programme a disparu sans se fermer." },
  { nom: "relance-demarre", poser: sur("rapport-1", null, async (p) => { await clic('[data-action="basculer"]')(p); await p.locator('[data-fiche] [data-etat="demarre"]').waitFor(); }), voir: '[data-fiche="rapport-1"] .rk-fiche-tete [data-etat="demarre"]', montre: "Le même, juste après « Rallumer » : il démarre.", vrai: "« Rallumer »." },
  { nom: "relance-travaille", poser: sur("rapport-1", null, async (p) => { await clic('[data-action="basculer"]')(p); await p.locator('[data-fiche] [data-etat="travaille"]').first().waitFor(); }), voir: '[data-fiche="rapport-1"] .rk-fiche-tete [data-etat="travaille"]', montre: "Puis il travaille : il a repris son tour tout seul, sans passer par « Attend un ordre ».", vrai: "Quelques secondes plus tard." },
  { nom: "eteint", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "rapport-1" ? { ...a, etat: "eteint", jauge: null } : a)) }), ancre: "planning", poser: async (p) => { await p.locator('[data-planning="rapport-1"] button').first().click(); await p.locator('[data-fiche="rapport-1"] .xterm-rows').waitFor(); }, voir: '[data-fiche="rapport-1"] [data-etat="eteint"]', montre: "Un agent éteint dont la mission reste ouverte. On n'y vient plus par l'accueil, mais par le planning ou la page du projet.", vrai: "« Éteindre »." },
  { nom: "eteindre-en-cours", depart: () => ({ muets: ["agent.eteindre"] }), poser: sur("boutique-5", null, clic('[data-action="basculer"]')), voir: '[data-action="basculer"]:disabled', montre: "« Éteindre » grisé, le temps de la réponse. L'état reste « Travaille ».", vrai: "Juste après « Éteindre »." },
  { nom: "service-coupe", avant: service("absent"), poser: sur("boutique-5", null, async (p) => { await auClavier(p); await jouer("couper")(p); }), voir: "[data-coupure]", montre: "Le service ne répond plus : tout passe en gris, le terminal garde son dernier écran.", vrai: "Le service s'arrête pendant que la fiche est ouverte." },

  { famille: "En-tête, selon l'agent" },
  { nom: "principal", depart: () => ({ missions: (m, neuve) => ({ ...m, "travail-3": neuve("travail-3", null, 95, {}) }) }), poser: sur("principal"), voir: "[data-ouverte]", montre: "L'agent principal : la bande laisse la place aux missions ouvertes, trois montrées. Pas d'onglet Mission, pas d'équipiers.", vrai: "Un clic sur l'agent principal." },
  { nom: "principal-missions-depliees", poser: sur("principal", null, bouton(/de plus$/)), voir: '.v2-replier[aria-expanded="true"]', montre: "Toutes les missions : le terminal rétrécit.", vrai: "« 2 de plus »." },
  { nom: "principal-sans-mission", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal"), missions: () => ({}) }), poser: sur("principal"), voir: ".v2-ouvertes", montre: "Aucune mission ouverte.", vrai: "Aucun agent de travail." },
  { nom: "principal-eteindre", poser: sur("principal", null, clic('[data-action="basculer"]')), voir: "[aria-label^='Annuler, laisser']", montre: "Éteindre l'agent principal demande confirmation. Les autres agents s'éteignent d'un clic.", vrai: "« Éteindre » sur l'agent principal." },
  { nom: "equipier", poser: sur("boutique-5.relecteur-1"), voir: '[data-cases="2"]', montre: "Un équipier : son agent sous son nom, son rôle dans la bande. Trois onglets, pas de Mission.", vrai: "Un clic sur un équipier." },
  { nom: "equipier-nom-long", variantes: [PETIT], cas: "noms-longs", poser: sur("boutique-lyon-12.maquettiste-1"), voir: ".v2-nom", montre: "Un nom de trente et un caractères.", vrai: "Un projet au nom long." },
  { nom: "sans-projet", poser: sur("travail-3"), voir: '[data-fiche="travail-3"] .v2-bande', montre: "Un agent sans projet qui n'a encore rien reçu : la bande est vide.", vrai: "« Ouvrir un agent » depuis l'accueil." },
  { nom: "deux-taches-en-cours", depart: () => ({ missions: (m) => { m["boutique-5"].sections.taches[3].etat = "en-cours"; return m; } }), poser: sur("boutique-5"), voir: "text=En cours · 2", montre: "Deux tâches en cours : la bande donne la première et le compte.", vrai: "L'agent en mène deux de front." },

  { famille: "Équipiers", renvoi: "le bouton « Équipiers » ouvre un panneau dans l'en-tête" },
  { nom: "equipiers-aucun", poser: sur("vitrine-2", null, bouton(/^Équipiers ·/)), voir: ".v2-allumer", montre: "Aucun équipier : seulement le champ pour en allumer un.", vrai: "« Équipiers · 0 »." },
  { nom: "equipiers-plusieurs", poser: sur("boutique-5", null, equipier("testeur")), voir: ".v2-equipiers .v2-equipier", montre: "Deux équipiers, et un troisième dont on tape le rôle.", vrai: "« Équipiers · 2 »." },
  { nom: "equipiers-allumage", depart: () => ({ muets: ["agent.ouvrir"] }), poser: sur("boutique-5", null, ensuite(equipier("testeur"), allumer)), voir: "text=Allumage…", montre: "« Allumage… ».", vrai: "Juste après « Allumer un équipier »." },
  { nom: "equipiers-refus", depart: () => ({ refus: { "agent.ouvrir": "role : nom illisible" } }), poser: sur("boutique-5", null, ensuite(equipier("???"), allumer)), voir: '.v2-bandeau[role="alert"]', montre: "Le refus : un bandeau en haut de la fenêtre, loin du champ.", vrai: "Un rôle sans lettre ni chiffre." },

  { famille: "Pied : contexte et modèle", renvoi: "contexte bas : « terminal »" },
  { nom: "contexte-presque-plein", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "application-1" ? { ...a, jauge: { ...a.jauge, contexte_pct: 96 } } : a)) }), poser: sur("application-1"), voir: '[data-chiffre="contexte"]', montre: "96 % : le dessin ne change pas à l'approche de la limite.", vrai: "Une longue mission." },
  { nom: "modele-changer", poser: sur("boutique-5", null, async (p) => { await p.getByRole("button", { name: "changer de modèle" }).click(); await p.waitForTimeout(600); }), voir: ".v2-pied", montre: "« changer » tape /model dans le terminal. Le vrai Claude Code y ouvre son sélecteur, pas le faux.", vrai: "« changer »." },
  { nom: "modele-pas-parti", depart: () => ({ refus: { "terminal.frappe": "rien" } }), poser: sur("boutique-5", null, async (p) => { await p.getByRole("button", { name: "changer de modèle" }).click(); }), voir: ".v2-avis", montre: "La commande n'est pas partie : une phrase le dit sous le terminal.", vrai: "Une question est ouverte dans le terminal, ou une ligne y est déjà commencée." },

  { famille: "Mission" },
  { nom: "mission", variantes: [SOMBRE, PETIT], poser: sur("boutique-5", "Mission"), voir: "[data-tache]", montre: "La fiche de mission. Chaque bloc dit qui l'écrit : l'agent ou Berlioz.", vrai: "L'onglet Mission." },
  { nom: "mission-bas", poser: sur("boutique-5", "Mission", descendre), voir: ".v2-a-venir", montre: "La même, descendue : équipiers, journal, courrier, compte rendu à venir.", vrai: "La molette." },
  { nom: "mission-vide", poser: sur("travail-3", "Mission"), voir: "text=L'agent l'écrira d'après ton premier message.", montre: "Rien d'écrit encore.", vrai: "Un agent neuf, avant son premier message." },
  { nom: "mission-question", poser: sur("vitrine-2", "Mission"), voir: ".v2-question", montre: "La question qui t'attend, en tête. On la lit ici ; on y répond dans le terminal.", vrai: "Il finit son tour sur une question." },
  { nom: "mission-permanent", depart: () => ({ missions: (m) => { m["travail-3"].faits.sans_fin = true; m["travail-3"].sections.objectif = "Surveiller les avis des clients et proposer une réponse."; return m; } }), poser: sur("travail-3", "Mission", descendre), voir: "text=Cet agent est permanent", montre: "Un agent permanent : pas de compte rendu de fin.", vrai: "Un agent déclaré sans fin." },

  { famille: "Terminer la mission" },
  { nom: "terminer-demande", poser: sur("boutique-5", "Mission", clic('[data-action="terminer"]')), voir: '[data-action="confirmer-fin"]', montre: "La demande de confirmation, en bas de la fiche.", vrai: "« Terminer la mission »." },
  { nom: "terminer-en-cours", depart: () => ({ missions: (m) => { m["boutique-5"].faits.etat = "en-cloture"; return m; } }), poser: sur("boutique-5", "Mission"), voir: 'p.v2-terminer[role="status"]', montre: "L'agent écrit son compte rendu.", vrai: "Juste après la confirmation." },
  { nom: "terminer-incomplet", poser: sur("boutique-5", "Mission", (p) => p.evaluate(() => window.berliozExemple.alerter("boutique-5", "compte-rendu-incomplet", { manque: ["Ce qui reste", "Les difficultés"] }))), voir: '.v2-bandeau[role="alert"]', montre: "Le compte rendu est incomplet : un bandeau dit ce qui manque, et la mission reste ouverte.", vrai: "L'agent finit son tour sans avoir tout rempli." },
  { nom: "terminee", ancre: "projets/boutique", poser: async (p) => { await clic('[data-passee="boutique-4"]')(p); await p.locator(".v2-rendu").waitFor(); await descendre(p); }, voir: ".v2-rendu", montre: "Mission terminée : le compte rendu en cinq parties. L'agent est éteint, plus rien ne le rallume.", vrai: "Une mission passée, depuis la page de son projet." },

  { famille: "Courrier" },
  { nom: "courrier", variantes: [SOMBRE], poser: sur("boutique-5.maquettiste-1", "Courrier"), voir: "[data-refuse]", montre: "Un message reçu, un envoyé, un refusé par Berlioz, un qui n'est pas arrivé.", vrai: "Un équipier qui a voulu écrire à un autre que son agent." },
  { nom: "courrier-vide", poser: sur("travail-3", "Courrier"), voir: "text=Aucun message pour l'instant.", montre: "Aucun message.", vrai: "Un agent neuf." },
  { nom: "courrier-long", depart: () => ({ courrier: (l, g) => Array.from({ length: 24 }, (_, i) => ({ ...l[1 + (i % 2)], heure: g.il_y_a(300 - i * 11) })) }), poser: sur("boutique-5", "Courrier"), voir: ".v2-courrier", montre: "Vingt-quatre messages : le dernier est en bas, la liste s'ouvre dessus.", vrai: "Un agent et ses équipiers qui se parlent beaucoup." },
  { nom: "courrier-entre-deux", ancre: "graphe", poser: async (p) => { await p.locator('[data-trait="boutique-5>boutique-5.maquettiste-1"]').focus(); await p.keyboard.press("Enter"); }, voir: ".v2-filtre", montre: "Seulement l'échange entre deux agents.", vrai: "Un clic sur un trait du graphe." },
  { nom: "courrier-indisponible", depart: () => ({ refus: { "courrier.lister": "courrier illisible" } }), poser: sur("boutique-5", "Courrier"), voir: "text=Le courrier n'est pas disponible.", montre: "Le courrier ne se lit pas.", vrai: "Le service n'a pas pu le rendre." },

  { famille: "Sous le capot" },
  { nom: "capot", variantes: [SOMBRE, PETIT], poser: sur("boutique-5", "Sous le capot"), voir: '[data-serveur="en-echec"]', montre: "Ce que l'agent a chargé : règles, branchements (dont un en échec), savoir-faire.", vrai: "L'onglet Sous le capot." },
  { nom: "capot-bas", poser: sur("boutique-5", "Sous le capot", descendre), voir: "text=Commande de lancement", montre: "Le même, descendu : savoir-faire et moteur.", vrai: "La molette." },
  { nom: "capot-avant-premier-message", poser: sur("travail-3", "Sous le capot"), voir: ".v2-capot-attente", montre: "La liste n'est pas complète, et une phrase le dit.", vrai: "Un agent qui n'a encore rien reçu." },
  { nom: "capot-rien", depart: () => ({ capot: (c) => ({ ...c, fichiers: [], mcp: [], skills: [] }) }), poser: sur("boutique-5", "Sous le capot"), voir: "text=Aucun fichier de règles.", montre: "Ni règles, ni branchement, ni savoir-faire.", vrai: "Un Claude Code tout neuf, dans un dossier sans CLAUDE.md." },
  { nom: "capot-consigne", poser: sur("boutique-5", "Sous le capot", clic(".v2-repli summary")), voir: ".v2-capot-texte", montre: "La consigne de Berlioz, dépliée.", vrai: "« ouvrir »." },
  { nom: "capot-fichier", poser: sur("boutique-5", "Sous le capot", ensuite(clic('[aria-label^="Ouvrir "]'), (p) => p.locator("[data-lecture] pre:not(:empty)").waitFor())), voir: "[data-lecture]", montre: "Un fichier de règles, ouvert en lecture.", vrai: "« ouvrir »." },

  { famille: "Quand la fiche de mission ne se lit pas" },
  { nom: "mission-illisible", depart: () => ({ refus: { "mission.lire": "fiche absente" } }), poser: sur("boutique-5", "Mission"), voir: "text=La fiche de mission ne se lit pas.", montre: "La bande et l'onglet le disent.", vrai: "Le service refuse de rendre la fiche." },
  { nom: "mission-pas-relue", poser: sur("boutique-5", "Mission", nePlusRelire("mission.lire", "mission.change", { agent: "boutique-5" })), voir: "text=Ne se relit plus", montre: "La fiche était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date. La bande le dit aussi.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
  { nom: "principal-pas-relu", poser: sur("principal", null, nePlusRelire("mission.lire", "mission.change", { agent: "vitrine-2" })), voir: "text=Ne se relit plus", montre: "La même panne chez l'agent principal, sur une seule mission.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
  { nom: "capot-pas-relu", poser: sur("boutique-5", "Sous le capot", async (p) => { await p.locator("[data-serveur]").first().waitFor(); await nePlusRelire("capot.lire", "mission.change", { agent: "boutique-5" })(p); }), voir: "text=Ne se relit plus", montre: "La même panne, onglet Sous le capot.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
];

export const manques = [
  "L'agent dont la fiche est ouverte : rien ne le marque dans la liste de gauche.",
  "La question qui t'attend : elle se lit dans l'onglet Mission et dans le terminal, pas dans l'en-tête. Un équipier n'a pas d'onglet Mission : sa question ne se lit que dans son terminal, ou sur l'accueil quand aucune fiche n'est ouverte.",
  "Mission en clôture : seul le bas de l'onglet Mission le dit. L'en-tête garde « Travaille » et « Éteindre ».",
  "Agent en train de s'éteindre : pas d'état, seul le bouton grisé.",
  "Contexte presque plein : aucun signal.",
  "Agent ouvert hors de Berlioz (`origine: externe`, sans terminal au contrat) : la fiche ne le prévoit pas.",
  "Agent permanent (`sans_fin`) : seul le bloc du compte rendu le dit, tout en bas de l'onglet Mission.",
];
