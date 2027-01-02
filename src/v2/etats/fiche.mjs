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
const collerImage = (taille) => async (page) => {
  await auClavier(page);
  await page.evaluate((n) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(n)], "image.png", { type: "image/png" }));
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
  }, taille);
};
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
  await bouton(/^Teammates ·/)(page);
  await page.getByLabel("Role of the teammate").fill(role);
};
const allumer = bouton("Add a teammate");

/** Un message de la liste, déplié ou non, sous les yeux. */
const MAQUETTES = '[data-courrier]:has-text("Both mockups")', RELECTURE = '[data-courrier]:has-text("I read the cart page")';
const deplier = (message) => (page) => page.locator(`${message} button`).click();
/** Un objectif de 80 mots, une entrée de journal de 110. */
const LONGUE = () => ({ missions: (m) => { const s = m["shop-5"].sections;
    s.objectif = "Rebuild the shop checkout so that nobody has to guess what they will pay: the total, the delivery costs, the discount and the delay all show on the first screen, on a phone as well as on a desktop. Keep the payment provider as it is, keep every address already saved, and leave the emails alone. Done means: the three steps work end to end on a small phone, going back never loses what was typed, and the old pages still answer for anyone who kept a link.";
    s.journal[1] = `${s.journal[1].split(": ")[0]}: compared three ways of computing delivery. On the server at each change: always right, but 200 ms of waiting at every keystroke. In the page from a table: instant, but wrong for two countries out of eleven. In the page first, then corrected by the server: instant and right, but the total can move under the eyes. Chose the first one, with a wait of 300 ms after the last keystroke, because a total that moves is exactly what made people leave. To look at again if the price service gets slower than 500 ms.`;
    return m; } });

export const titre = "Fiche d'agent";
export const note = "L'écran de terminal est un décor, le même pour tous les agents.";
export const etats = [
  { famille: "Terminal" },
  { nom: "terminal", variantes: [SOMBRE, PETIT], poser: sur("shop-5"), voir: ".v2-attend", montre: "La fiche telle qu'elle s'ouvre : le clavier est dans le terminal, le curseur est plein. Sous le nom, l'agent que celui-ci attend.", vrai: "Un clic sur un agent." },
  { nom: "terminal-clavier-dehors", poser: sur("shop-5", null, async (p) => { await auClavier(p); await p.keyboard.press("F6"); }), voir: '[role="tab"]:focus', montre: "Le clavier est sorti du terminal : curseur creux, onglet entouré.", vrai: "F6." },
  { nom: "terminal-permission", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "website-2" ? { ...a, question: "Permission needed: Bash (pnpm build)" } : a)), terminal: (n) => ["● I'll build the page before I show it to you.", "", `\x1b[38;5;111m${"─".repeat(n)}\x1b[0m`, " \x1b[1mBash command\x1b[0m", "", "   pnpm build", "   \x1b[38;5;246mBuild the website\x1b[0m", "", " Do you want to proceed?", " \x1b[38;5;111m❯ 1. Yes\x1b[0m", "   2. Yes, and don't ask again for pnpm build", "   3. No, and tell Claude what to do differently", "", " \x1b[38;5;246mEsc to cancel\x1b[0m"].join("\r\n") }), poser: sur("website-2"), voir: '[data-fiche="website-2"] .rk-fiche-tete [data-etat="t-attend"]', montre: "Une permission demandée. La fiche dit « Waiting for you » ; la question elle-même n'est que dans le terminal. (Écran de Claude Code imité.)", vrai: "Claude Code demande s'il peut lancer une commande." },
  { nom: "demarre", depart: () => ({ agents: (l, fiche, g) => [...l, fiche("website-3", { projet: "website", etat: "demarre", depuis: g.il_y_a(0), jauge: null })], terminal: () => "" }), poser: sur("website-3"), voir: '[data-fiche="website-3"] [data-etat="demarre"]', montre: "L'agent s'allume : terminal vide, contexte et modèle pas encore connus.", vrai: "Les premières secondes après l'ouverture." },
  { nom: "demarre-bloque", depart: () => ({ agents: (l, fiche, g) => [...l, fiche("website-3", { projet: "website", etat: "t-attend", question: "Answer in the terminal", depuis: g.il_y_a(0), jauge: null })], terminal: (n) => [`\x1b[38;5;179m${"─".repeat(n)}\x1b[0m`, " \x1b[1mAccessing workspace:\x1b[0m", "", " /home/example/projects/website", "", " Quick safety check: Is this a project you created or one you trust?", "", " \x1b[38;5;111m❯ 1. Yes, I trust this folder\x1b[0m", "   2. No, exit", "", " \x1b[38;5;246mEnter to confirm · Esc to cancel\x1b[0m"].join("\r\n") }), poser: sur("website-3"), voir: '[data-fiche="website-3"] [data-etat="t-attend"]', montre: "Une question l'arrête avant même qu'il commence. (Écran de Claude Code imité.)", vrai: "Cinq secondes sans signe : la confiance dans le dossier, le plus souvent." },
  { nom: "interrompu", poser: sur("report-1"), voir: ".v2-avis", montre: "Mission interrompue : une phrase dit pourquoi, « Turn on » devient plein, le terminal garde son dernier écran.", vrai: "Son programme a disparu sans se fermer." },
  { nom: "limite-reprise-prevue", variantes: [SOMBRE, PETIT], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { retour: g.il_y_a(-84), reprise_prevue: g.il_y_a(-85) }) } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "Coupé par la limite d'usage, relancé tout seul : l'heure, ce que Claude Code a écrit, « Turn on » qui n'appelle pas, et « Turn off » pour qu'il ne reparte pas.", vrai: "La limite d'usage coupe son tour." },
  { nom: "limite-sans-reprise", variantes: [SOMBRE], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { erreur: "Usage limit reached.", detail: "You've hit your session limit" }) } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "Il ne repartira pas seul : avis orange, « Turn on » plein.", vrai: "Claude Code ne donne pas l'heure du retour." },
  { nom: "panne-essai-prevu", variantes: [SOMBRE, PETIT], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur", { reprise_prevue: g.il_y_a(-3), essai: 2, essais: 3 }) } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "Une panne de Claude, un essai prévu : son numéro, son heure, et ce que Claude Code a écrit.", vrai: "Claude ne répond pas." },
  { nom: "limite-principal-eteindre", variantes: [], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.type === "principal" ? { ...a, etat: "interrompu", interruption: g.arret("limite-usage", { retour: g.il_y_a(-84), reprise_prevue: g.il_y_a(-85) }) } : a)) }), poser: sur("main-agent", null, clic('[data-action="eteindre"]')), voir: "[aria-label^='Cancel, leave']", montre: "L'agent principal coupé par sa limite : l'éteindre demande confirmation, comme d'habitude.", vrai: "« Turn off » sur l'agent principal qui attend sa limite." },
  { nom: "panne-renoncement", variantes: [SOMBRE, PETIT], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur", { erreur: "Claude still can't be reached after 3 tries, so Berlioz stopped trying.", essais: 3 }) } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "Après le troisième essai : avis orange, « Turn on » plein.", vrai: "Trois essais ratés." },
  { nom: "coupe-par-une-panne", variantes: [SOMBRE, PETIT], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur") } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "La phrase du service, puis ce que Claude Code a écrit.", vrai: "Claude ne répond pas." },
  { nom: "memoire-epuisee", variantes: [], depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("memoire") } : a)) }), poser: sur("report-1"), voir: ".v2-avis", montre: "Le programme est mort faute de mémoire.", vrai: "Le système l'a tué." },
  { nom: "relance-demarre", poser: sur("report-1", null, async (p) => { await clic('[data-action="basculer"]')(p); await p.locator('[data-fiche] [data-etat="demarre"]').waitFor(); }), voir: '[data-fiche="report-1"] .rk-fiche-tete [data-etat="demarre"]', montre: "Le même, juste après « Turn on » : il démarre.", vrai: "« Turn on »." },
  { nom: "relance-travaille", poser: sur("report-1", null, async (p) => { await clic('[data-action="basculer"]')(p); await p.locator('[data-fiche] [data-etat="travaille"]').first().waitFor(); }), voir: '[data-fiche="report-1"] .rk-fiche-tete [data-etat="travaille"]', montre: "Puis il travaille : il a repris son tour tout seul, sans passer par « Ready ».", vrai: "Quelques secondes plus tard." },
  { nom: "eteint", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "report-1" ? { ...a, etat: "eteint", jauge: null } : a)) }), ancre: "planning", poser: async (p) => { await p.locator('[data-planning="report-1"] button').first().click(); await p.locator('[data-fiche="report-1"] .xterm-rows').waitFor(); }, voir: '[data-fiche="report-1"] [data-etat="eteint"]', montre: "Un agent éteint dont la mission reste ouverte. On n'y vient plus par l'accueil, mais par le planning ou la page du projet.", vrai: "« Turn off »." },
  { nom: "eteindre-en-cours", depart: () => ({ muets: ["agent.eteindre"] }), poser: sur("shop-5", null, clic('[data-action="basculer"]')), voir: '[data-action="basculer"]:disabled', montre: "« Turn off » grisé, le temps de la réponse. L'état reste « Working ».", vrai: "Juste après « Turn off »." },
  { nom: "service-coupe", avant: service("absent"), poser: sur("shop-5", null, async (p) => { await auClavier(p); await jouer("couper")(p); }), voir: "[data-coupure]", montre: "Le service ne répond plus : tout passe en gris, le terminal garde son dernier écran.", vrai: "Le service s'arrête pendant que la fiche est ouverte." },

  { famille: "En-tête, selon l'agent" },
  { nom: "principal", depart: () => ({ missions: (m, neuve) => ({ ...m, "work-3": neuve("work-3", null, 95, {}) }) }), poser: sur("main-agent"), voir: "[data-ouverte]", montre: "L'agent principal : la bande laisse la place aux missions ouvertes, trois montrées. Pas d'onglet Mission, pas d'équipiers.", vrai: "Un clic sur l'agent principal." },
  { nom: "principal-missions-depliees", poser: sur("main-agent", null, bouton(/ more$/)), voir: '.v2-replier[aria-expanded="true"]', montre: "Toutes les missions : le terminal rétrécit.", vrai: "« 2 more »." },
  { nom: "principal-sans-mission", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal"), missions: () => ({}) }), poser: sur("main-agent"), voir: ".v2-ouvertes", montre: "Aucune mission ouverte.", vrai: "Aucun agent de travail." },
  { nom: "principal-eteindre", poser: sur("main-agent", null, clic('[data-action="basculer"]')), voir: "[aria-label^='Cancel, leave']", montre: "Éteindre l'agent principal demande confirmation. Les autres agents s'éteignent d'un clic.", vrai: "« Turn off » sur l'agent principal." },
  { nom: "equipier", poser: sur("shop-5.reviewer-1"), voir: '[data-cases="2"]', montre: "Un équipier : son agent sous son nom, son rôle dans la bande. Trois onglets, pas de Mission.", vrai: "Un clic sur un équipier." },
  { nom: "equipier-nom-long", variantes: [PETIT], cas: "noms-longs", poser: sur("shop-edinburgh-1.designer-1"), voir: ".v2-nom", montre: "Un nom de vingt-sept caractères.", vrai: "Un projet au nom long." },
  { nom: "sans-projet", poser: sur("work-3"), voir: '[data-fiche="work-3"] .v2-bande', montre: "Un agent sans projet qui n'a encore rien reçu : la bande est vide.", vrai: "« Launch an agent » depuis l'accueil." },
  { nom: "deux-taches-en-cours", depart: () => ({ missions: (m) => { m["shop-5"].sections.taches[3].etat = "en-cours"; return m; } }), poser: sur("shop-5"), voir: "text=In progress · 2", montre: "Deux tâches en cours : la bande donne la première et le compte.", vrai: "L'agent en mène deux de front." },

  { famille: "Équipiers", renvoi: "le bouton « Teammates » ouvre un panneau dans l'en-tête" },
  { nom: "equipiers-aucun", poser: sur("website-2", null, bouton(/^Teammates ·/)), voir: ".v2-allumer", montre: "Aucun équipier : seulement le champ pour en allumer un.", vrai: "« Teammates · 0 »." },
  { nom: "equipiers-plusieurs", poser: sur("shop-5", null, equipier("tester")), voir: ".v2-equipiers .v2-equipier", montre: "Deux équipiers, et un troisième dont on tape le rôle.", vrai: "« Teammates · 2 »." },
  { nom: "equipiers-allumage", depart: () => ({ muets: ["agent.ouvrir"] }), poser: sur("shop-5", null, ensuite(equipier("tester"), allumer)), voir: "text=Turning on…", montre: "« Turning on… ».", vrai: "Juste après « Add a teammate »." },
  { nom: "equipiers-refus", depart: () => ({ refus: { "agent.ouvrir": "Berlioz can't make a name from this role. Use one or two words, with letters or digits." } }), poser: sur("shop-5", null, ensuite(equipier("???"), allumer)), voir: '.v2-bandeau[role="alert"]', montre: "Le refus : un bandeau en haut de la fenêtre, loin du champ.", vrai: "Un rôle sans lettre ni chiffre." },

  { famille: "Pied : contexte et modèle", renvoi: "contexte bas : « terminal »" },
  { nom: "contexte-presque-plein", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "app-1" ? { ...a, jauge: { ...a.jauge, contexte_pct: 96 } } : a)) }), poser: sur("app-1"), voir: '[data-chiffre="contexte"]', montre: "96 % : le dessin ne change pas à l'approche de la limite.", vrai: "Une longue mission." },
  { nom: "modele-changer", poser: sur("shop-5", null, async (p) => { await p.getByRole("button", { name: "change the model" }).click(); await p.waitForTimeout(600); }), voir: ".v2-pied", montre: "« change » tape /model dans le terminal. Le vrai Claude Code y ouvre son sélecteur, pas le faux.", vrai: "« change »." },
  { nom: "modele-pas-parti", depart: () => ({ refus: { "terminal.frappe": "shop-5 is off. Turn it on first." } }), poser: sur("shop-5", null, async (p) => { await p.getByRole("button", { name: "change the model" }).click(); }), voir: ".v2-avis", montre: "La commande n'est pas partie : une phrase le dit sous le terminal.", vrai: "Une question est ouverte dans le terminal, ou une ligne y est déjà commencée." },
  { nom: "image-en-cours", depart: () => ({ muets: ["image.coller"] }), poser: sur("shop-5", null, collerImage(10)), voir: ".v2-terminal-colle", montre: "Une image collée part vers le service. Entrée attend qu'elle soit posée.", vrai: "Ctrl+V sur une image lourde : quelques secondes." },
  { nom: "image-refusee", depart: () => ({ refus: { "image.coller": "A question or a menu is open in the terminal of shop-5. Answer it or close it, then paste the image again." } }), poser: sur("shop-5", null, collerImage(10)), voir: ".v2-avis", montre: "Le service n'a pas pris l'image : sa phrase, telle quelle, sous le terminal.", vrai: "Une question est ouverte, l'agent est éteint, ou le format n'est pas pris." },
  { nom: "image-trop-lourde", poser: sur("shop-5", null, collerImage(11 << 20)), voir: ".v2-avis", montre: "L'image dépasse 10 Mo : elle n'est pas envoyée.", vrai: "Une très grande capture." },

  { famille: "Mission" },
  { nom: "mission", variantes: [SOMBRE, PETIT], poser: sur("shop-5", "Mission"), voir: "[data-tache]", montre: "La fiche de mission. Chaque bloc dit qui l'écrit. Sous l'objectif, l'heure d'ouverture et le dossier.", vrai: "L'onglet Mission." },
  { nom: "mission-bas", poser: sur("shop-5", "Mission", descendre), voir: "text=Empty while the mission is open", montre: "La même, descendue : équipiers, journal, courrier, compte rendu à venir.", vrai: "La molette." },
  { nom: "mission-coupures", variantes: [SOMBRE, PETIT], depart: () => ({ missions: (m, _, { il_y_a }) => { m["shop-5"].faits.coupures = [{ heure: il_y_a(1500), reprise: il_y_a(1497) }, { heure: il_y_a(110), reprise: il_y_a(107), cause: "service" }, { heure: il_y_a(95), reprise: il_y_a(80), cause: "limite-usage" }, { heure: il_y_a(70), reprise: null, cause: "fournisseur" }, { heure: null, reprise: il_y_a(60) }, { heure: null, reprise: null }]; return m; } }), poser: sur("shop-5", "Mission", (p) => p.locator(".v2-coupures").evaluate((e) => { const p = e.closest(".v2-panneau"); p.scrollTop += e.closest("section").previousElementSibling.getBoundingClientRect().top - p.getBoundingClientRect().top; })), voir: ".v2-coupures", montre: "Ses tours coupés, sous le journal, chacun avec sa cause : ce que Berlioz sait, sans inventer une heure.", vrai: "Le service s'est arrêté pendant un tour, ou Claude l'a coupé." },
  { nom: "mission-vide", poser: sur("work-3", "Mission"), voir: "text=The agent will write it from your first message.", montre: "Rien d'écrit encore.", vrai: "Un agent neuf, avant son premier message." },
  { nom: "mission-longue", variantes: [PETIT], depart: LONGUE, poser: sur("shop-5", "Mission"), voir: ".v2-faits", montre: "Un objectif de 80 mots : il s'affiche entier et pousse le reste vers le bas.", vrai: "Un agent qui détaille ce que « fini » veut dire." },
  { nom: "mission-longue-journal", depart: LONGUE, poser: sur("shop-5", "Mission", async (p) => { await p.getByRole("region", { name: "Log" }).evaluate((e) => { const p = e.closest(".v2-panneau"); p.scrollTop += e.getBoundingClientRect().top - p.getBoundingClientRect().top; }); }), voir: '[aria-label="Log"] li', montre: "La même, descendue au journal : une entrée de 110 mots s'affiche entière, d'un seul bloc.", vrai: "La molette." },
  { nom: "mission-journal-sans-heure", depart: () => ({ missions: (m) => { m["shop-5"].sections.journal = m["shop-5"].sections.journal.map((l, i) => l.replace(/^\S+ \S+:/, i ? "2026-12-29:" : "2026-12-28:")); return m; } }), poser: sur("shop-5", "Mission", descendre), voir: ".v2-datees", montre: "Un journal où aucune ligne ne porte d'heure : chacune dit son jour, aujourd'hui compris.", vrai: "Un agent qui ne connaît pas l'heure." },
  { nom: "mission-question", variantes: [SOMBRE], poser: sur("website-2", "Mission"), voir: '[data-tache="t-attend"]', montre: "Un agent qui t'attend : l'en-tête et l'accueil le disent, l'onglet ne le redit pas. Sa tâche garde sa marque.", vrai: "Il finit son tour sur une question." },

  { famille: "Un agent que l'on garde" },
  { nom: "persistant", cas: "persistants", variantes: [SOMBRE, PETIT], poser: sur("communication"), voir: '[data-action="retirer"]', montre: "Ni mission, ni onglet Mission : son dossier à la place.", vrai: "Un clic sur un agent permanent." },
  { nom: "persistant-eteint", cas: "persistants", poser: sur("personal"), voir: '[data-fiche="personal"] [data-etat="eteint"]', montre: "Le même, éteint : le terminal garde son dernier écran.", vrai: "Un clic sur un agent permanent éteint." },
  { nom: "persistant-messages", cas: "persistants", poser: sur("communication", "Messages"), voir: ".v2-courrier", montre: "Ses échanges avec un autre agent permanent et avec un agent de travail.", vrai: "L'onglet Messages." },
  { nom: "retirer-demande", cas: "persistants", variantes: [SOMBRE, PETIT], poser: sur("communication", null, clic('[data-action="retirer"]')), voir: '[data-action="confirmer-retrait"]', montre: "La confirmation : son dossier n'est pas touché.", vrai: "« Remove »." },
  { nom: "renommer", variantes: [SOMBRE, PETIT], poser: sur("shop-5", null, clic('[data-action="renommer"]')), voir: "[data-renommer]", montre: "Changer le nom, à sa place.", vrai: "« rename », à côté du nom." },
  { nom: "renommer-refuse", poser: sur("shop-5", null, async (p) => { await clic('[data-action="renommer"]')(p); await p.keyboard.type("app-1"); await p.keyboard.press("Enter"); }), voir: "[data-renommer] .v2-refus", montre: "Un nom déjà pris.", vrai: "Le nom d'un autre agent." },

  { famille: "Terminer la mission" },
  { nom: "terminer-demande", poser: sur("shop-5", "Mission", clic('[data-action="terminer"]')), voir: '[data-action="confirmer-fin"]', montre: "La demande de confirmation, en bas de la fiche.", vrai: "« Finish the mission »." },
  { nom: "terminer-en-cours", variantes: [SOMBRE, PETIT], depart: () => ({ missions: (m) => { m["shop-5"].faits.etat = "en-cloture"; return m; } }), poser: sur("shop-5", "Mission"), voir: 'p.v2-terminer[role="status"]', montre: "L'agent écrit son compte rendu : l'en-tête et la ligne de l'accueil disent « Finishing ».", vrai: "Juste après la confirmation." },
  { nom: "terminer-incomplet", poser: sur("shop-5", "Mission", (p) => p.evaluate(() => window.berliozExemple.alerter("shop-5", "compte-rendu-incomplet", { manque: ["What is left", "Difficulties"] }))), voir: '.v2-bandeau[role="alert"]', montre: "Le compte rendu est incomplet : un bandeau dit ce qui manque, et la mission reste ouverte.", vrai: "L'agent finit son tour sans avoir tout rempli." },
  { nom: "terminee", ancre: "projets/shop", poser: async (p) => { await clic('[data-passee="shop-4"]')(p); await p.locator(".v2-rendu").waitFor(); await descendre(p); }, voir: ".v2-rendu", montre: "Mission terminée : le compte rendu en cinq parties. L'agent est éteint, plus rien ne le rallume.", vrai: "Une mission passée, depuis la page de son projet." },
  { nom: "terminee-sans-rien", ancre: "projets/shop", depart: () => ({ missions: (m) => { Object.assign(m["shop-4"].sections, { objectif: "", taches: [], compte_rendu: {} }); return m; } }), poser: clic('[data-passee="shop-4"]'), voir: "text=No report written.", montre: "Mission terminée où l'agent n'a rien écrit : ni objectif, ni compte rendu.", vrai: "Un agent arrêté avant d'avoir rempli sa fiche." },

  { famille: "Messages" },
  { nom: "courrier", variantes: [SOMBRE], poser: sur("shop-5.designer-1", "Messages"), voir: "[data-refuse]", montre: "Un message reçu, un envoyé, un refusé par Berlioz, un qui n'est pas arrivé.", vrai: "Un équipier qui a voulu écrire à un autre que son agent." },
  { nom: "courrier-vide", poser: sur("work-3", "Messages"), voir: "text=No messages yet.", montre: "Aucun message.", vrai: "Un agent neuf." },
  { nom: "courrier-long", depart: () => ({ courrier: (l, g) => Array.from({ length: 24 }, (_, i) => ({ ...l[1 + (i % 2)], heure: g.il_y_a(300 - i * 11) })) }), poser: sur("shop-5", "Messages"), voir: ".v2-courrier", montre: "Vingt-quatre messages : le dernier est en bas, la liste s'ouvre dessus.", vrai: "Un agent et ses équipiers qui se parlent beaucoup." },
  { nom: "courrier-replie", variantes: [SOMBRE, PETIT], poser: sur("shop-5", "Messages"), voir: `${MAQUETTES} button`, montre: "Deux messages longs : quatre lignes chacun, puis « show all ». Les courts n'ont pas de bouton.", vrai: "Un agent écrit un long compte rendu à un autre." },
  { nom: "courrier-deplie", variantes: [SOMBRE, PETIT], poser: sur("shop-5", "Messages", deplier(MAQUETTES)), voir: `${MAQUETTES} [aria-expanded="true"]`, montre: "Le même, entier : ses paragraphes et sa liste, puis « show less ».", vrai: "« show all »." },
  { nom: "courrier-tres-long", variantes: [PETIT], depart: () => ({ courrier: (l) => l.map((m) => {
    if (!m.texte?.startsWith("Both mockups")) return m;
    // Sept fois le même compte rendu : 7 000 caractères, le plus long vu en vrai.
    return { ...m, texte: Array.from({ length: 7 }, (_, i) => m.texte.replace(/^Both mockups are ready/, i ? `Part ${i + 1}. The mockups are ready` : "$&")).join("\n\n").slice(0, 7000) };
  }) }), poser: sur("shop-5", "Messages", deplier(MAQUETTES)), voir: `${MAQUETTES}:has([aria-expanded="true"])`, montre: "Un message de 7 000 caractères, déplié : il garde son haut en place et se lit à la molette. « show less » reste au bas de la vue tant que le message n'est pas fini.", vrai: "« show all » sur un très long compte rendu." },
  { nom: "courrier-coupe", variantes: [SOMBRE, PETIT], poser: sur("shop-5", "Messages", ensuite(deplier(RELECTURE), async (p) => { await descendre(p); await p.waitForTimeout(300); })), voir: ".v2-courrier-coupe", montre: "La fin d'un message de plus de 16 000 caractères : Berlioz dit qu'il n'a pas gardé la suite.", vrai: "Un agent colle un très long texte, qu'on déplie." },
  { nom: "courrier-vieille-ligne", variantes: [SOMBRE, PETIT], depart: () => ({ courrier: (l) => l.map(({ texte, coupe, ...vieille }) => vieille) }), poser: sur("shop-5", "Messages"), voir: ".v2-courrier", montre: "Des messages d'avant : seulement leurs 200 premiers caractères, sur une ligne, finis par « … ».", vrai: "Un message vu avant la mise à jour du service." },
  { nom: "courrier-entre-deux", ancre: "graphe", poser: async (p) => { await p.locator('[data-trait="shop-5>shop-5.designer-1"]').focus(); await p.keyboard.press("Enter"); }, voir: ".v2-filtre", montre: "Seulement l'échange entre deux agents.", vrai: "Un clic sur un trait du graphe." },
  { nom: "courrier-indisponible", depart: () => ({ refus: { "courrier.lister": "Berlioz can't read this right now. Try again in a few minutes." } }), poser: sur("shop-5", "Messages"), voir: "text=Messages aren't available.", montre: "Le courrier ne se lit pas.", vrai: "Le service n'a pas pu le rendre." },

  { famille: "Under the hood" },
  { nom: "capot", variantes: [SOMBRE, PETIT], poser: sur("shop-5", "Under the hood"), voir: '[data-serveur="en-echec"]', montre: "Ce que l'agent a chargé : règles, branchements (dont un en échec), savoir-faire.", vrai: "L'onglet Sous le capot." },
  { nom: "capot-bas", poser: sur("shop-5", "Under the hood", descendre), voir: "text=Start command", montre: "Le même, descendu : savoir-faire et moteur.", vrai: "La molette." },
  { nom: "capot-avant-premier-message", poser: sur("work-3", "Under the hood"), voir: ".v2-capot-attente", montre: "La liste n'est pas complète, et une phrase le dit.", vrai: "Un agent qui n'a encore rien reçu." },
  { nom: "capot-longs-noms", variantes: [PETIT], depart: () => ({ capot: (c) => ({ ...c, mcp: ["artifacts-and-documents", "browser-automation", "pdf", "calendar"].map((nom) => ({ nom, etat: "branche", outils: 12 })) }) }), poser: sur("shop-5", "Under the hood"), voir: '[data-serveur]', montre: "Chaque connexion prend la largeur de son nom.", vrai: "Des serveurs MCP aux noms longs." },
  { nom: "capot-rien", depart: () => ({ capot: (c) => ({ ...c, fichiers: [], mcp: [], skills: [] }) }), poser: sur("shop-5", "Under the hood"), voir: "text=No rules file.", montre: "Ni règles, ni branchement, ni savoir-faire.", vrai: "Un Claude Code tout neuf, dans un dossier sans CLAUDE.md." },
  { nom: "capot-consigne", poser: sur("shop-5", "Under the hood", clic(".v2-repli summary")), voir: ".v2-capot-texte", montre: "La consigne de Berlioz, dépliée.", vrai: "« open »." },
  { nom: "capot-fichier", poser: sur("shop-5", "Under the hood", ensuite(clic('[aria-label^="Open "]:not([aria-label="Open missions"])'), (p) => p.locator("[data-lecture] pre:not(:empty)").waitFor())), voir: "[data-lecture]", montre: "Un fichier de règles, ouvert en lecture.", vrai: "« open »." },

  { famille: "Quand la fiche de mission ne se lit pas" },
  { nom: "mission-illisible", depart: () => ({ refus: { "mission.lire": "Berlioz can't read this right now. Try again in a few minutes." } }), poser: sur("shop-5", "Mission"), voir: "text=The mission file can't be read.", montre: "La bande et l'onglet le disent.", vrai: "Le service refuse de rendre la fiche." },
  { nom: "mission-pas-relue", poser: sur("shop-5", "Mission", nePlusRelire("mission.lire", "mission.change", { agent: "shop-5" })), voir: "text=No longer updating", montre: "La fiche était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date. La bande le dit aussi.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
  { nom: "principal-pas-relu", poser: sur("main-agent", null, nePlusRelire("mission.lire", "mission.change", { agent: "website-2" })), voir: "text=No longer updating", montre: "La même panne chez l'agent principal, sur une seule mission.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
  { nom: "capot-pas-relu", poser: sur("shop-5", "Under the hood", async (p) => { await p.locator("[data-serveur]").first().waitFor(); await nePlusRelire("capot.lire", "mission.change", { agent: "shop-5" })(p); }), voir: "text=No longer updating", montre: "La même panne, onglet Sous le capot.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
];

export const manques = [
  "La question qui t'attend : elle se lit dans le terminal, et sur l'accueil quand aucune fiche n'est ouverte.",
  "Agent en train de s'éteindre : pas d'état, seul le bouton grisé.",
  "Contexte presque plein : aucun signal.",
  "Agent ouvert hors de Berlioz (`origine: externe`, sans terminal au contrat) : la fiche ne le prévoit pas.",
];
