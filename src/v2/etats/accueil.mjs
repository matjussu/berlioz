// Les états de l'accueil, dans l'ordre où on les montre. `montre` : ce qu'on voit. `vrai` : comment
// l'état se produit avec le vrai service. `voir` : ce qui doit être à l'écran, sinon l'image est refusée.
// `depart` est joué dans la page : il ne peut rien citer d'autre que ses arguments (exemple/service.ts).
import { jouer, nePlusRelire, ouvrir, service } from "../photo.mjs";

/** Chaque état se prend en clair et en sombre, aux deux largeurs. */
export const partout = ["sombre", "1024x720", "1024x720-sombre"];
// Sans agents, le bouton de thème occupe le coin où la souris attend d'habitude.
const EN_BAS = [720, 899];
const descendre = async (page) => {
  await page.locator(".v2-lignes").hover();
  await page.mouse.wheel(0, 5000);
};
const creer = async (page, nom) => {
  await page.locator('[data-action="creer-principal"]').click();
  await page.locator('[data-champ="nom"] input').waitFor();
  if (nom) {
    await page.locator('[data-champ="nom"] input').fill(nom);
    await page.locator('[data-action="dossier-existant"]').click();
    await page.locator('[data-champ="dossier"] input').fill("/home/example/agents/assistant");
  }
};
const lancer = async (page) => {
  await page.locator('[data-agent="shop-5"]').waitFor();
  await page.locator('[data-action="ouvrir-agent"]').click();
};
const garder = async (page) => {
  await lancer(page);
  await page.locator('[data-action="lancer-persistant"]').click();
  await page.locator('[data-champ="nom"] input').fill("Research");
};
/** « Check this folder » sur un dossier qui existe. */
const examiner = async (page, dossier = "/home/example/agents/research") => {
  await garder(page);
  await page.locator('[data-action="dossier-existant"]').click();
  await page.locator('[data-champ="dossier"] input').fill(dossier);
  await page.locator('[data-creer] button[type="submit"]').click();
  await page.locator("[data-examen]").waitFor();
};

export const titre = "Accueil";
const demander = async (p) => {
  await p.locator("[data-email]").first().waitFor();
  await p.locator('[data-action="nouvel-evenement"]').click();
  await p.keyboard.type("Dentist, Friday at 15:00");
};
export const etats = [
  { famille: "Premier lancement" },
  { nom: "premier-lancement", cas: "neuf", voir: "[data-sans-principal]", montre: "Aucun agent, pas d'agent principal, rien de branché, aucune note.", vrai: "Berlioz s'ouvre pour la première fois." },
  { nom: "creer-principal-vide", cas: "neuf", poser: (p) => creer(p), voir: '[data-creer="principal"]', montre: "Le formulaire de l'agent principal, vide.", vrai: "« Create the main agent »." },
  { nom: "creer-principal-rempli", cas: "neuf", poser: (p) => creer(p, "assistant"), voir: '[data-creer="principal"]', montre: "Le même, pour reprendre un agent sur son dossier.", vrai: "« Existing folder »." },
  { nom: "creer-principal-examen", cas: "neuf", poser: async (p) => { await creer(p, "assistant"); await p.locator('[data-creer] button[type="submit"]').click(); }, voir: '[data-examen="libre"]', montre: "Ce que l'agent repris va charger, avant de l'ouvrir.", vrai: "« Check this folder »." },
  { nom: "creer-principal-refus", cas: "neuf", poser: async (p) => { await creer(p); await p.locator('[data-champ="nom"] input').fill("The one who follows all of my missions for me"); await p.locator('[data-creer="principal"] button[type="submit"]').click(); }, voir: ".v2-refus", montre: "Le même, refusé.", vrai: "Un nom de plus de quarante caractères." },

  { famille: "L'agent principal seul" },
  { nom: "principal-seul", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal") }), voir: '[data-agent="main-agent"]', montre: "L'agent principal, au repos, et personne d'autre.", vrai: "Le matin, avant d'ouvrir un agent." },

  { famille: "Accueil rempli" },
  { nom: "trois-agents", depart: () => ({ agents: (l) => l.filter((a) => ["main-agent", "website-2", "app-1"].includes(a.nom)) }), voir: '[data-agent="website-2"]', montre: "Trois agents, un par groupe : le ciel garde sa grande taille.", vrai: "Jusqu'à trois lignes dans la liste, équipiers compris, et une fenêtre d'au moins 780 px de haut." },
  { nom: "quatre-agents", depart: () => ({ agents: (l) => l.filter((a) => ["main-agent", "website-2", "app-1", "work-3"].includes(a.nom)) }), voir: '[data-agent="website-2"]', montre: "Quatre lignes : le ciel garde la taille qu'il avait, ici la grande.", vrai: "Entre trois et cinq lignes, il ne change pas : un équipier qui s'allume et s'éteint ne fait pas battre l'écran." },
  { nom: "rempli", voir: '[data-agent="website-2"]', montre: "Une journée de travail : ce qui attend un geste, ce qui travaille, ce qui est prêt. Sept agents allumés, le ciel est un bandeau.", vrai: "Six agents et deux équipiers ouverts, agenda et emails branchés." },
  { nom: "rempli-bas-de-liste", hauteur: 720, poser: descendre, voir: '[data-agent="shop-5.reviewer-1"]', montre: "Le même, dans une fenêtre de 720 px de haut, la liste descendue.", vrai: "La molette sur la liste." },
  { nom: "ciel-aube", heure: new Date("2026-12-29T07:20:00+01:00"), voir: '[data-ciel="aube"]', montre: "Le ciel de l'aube.", vrai: "De 6 h à 9 h." },
  { nom: "ciel-crepuscule", heure: new Date("2026-12-29T19:10:00+01:00"), voir: '[data-ciel="crepuscule"]', montre: "Le ciel du crépuscule.", vrai: "De 18 h à 21 h." },
  { nom: "ciel-nuit", heure: new Date("2026-12-29T23:40:00+01:00"), voir: '[data-ciel="nuit"]', montre: "Le ciel de nuit.", vrai: "De 21 h à 6 h." },

  { famille: "Les états d'un agent" },
  { nom: "agent-demarre", depart: () => ({ agents: (l, fiche, g) => [l.find((a) => a.type === "principal"), fiche("website-3", { projet: "website", etat: "demarre", depuis: g.il_y_a(0), jauge: null })] }), voir: '[data-agent="website-3"][data-etat="demarre"]', montre: "« Starting » : il s'allume.", vrai: "Les premières secondes après l'ouverture ou le rallumage." },
  { nom: "agent-demarre-bloque", depart: () => ({ agents: (l, fiche, g) => [l.find((a) => a.type === "principal"), fiche("website-3", { projet: "website", etat: "t-attend", question: "Answer in the terminal", depuis: g.il_y_a(0), jauge: null })] }), voir: '[data-agent="website-3"] .v2-ligne-question', montre: "Il n'a pas fini de s'allumer : une question l'arrête dans son terminal.", vrai: "Cinq secondes sans signe : Claude Code demande souvent s'il peut faire confiance au dossier." },
  { nom: "agent-attend-un-ordre", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "work-3") }), voir: '[data-agent="work-3"][data-etat="libre"]', montre: "« Ready », sur un agent sans projet.", vrai: "Il a fini son tour, ou n'a encore rien reçu." },
  { nom: "agent-travaille", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "app-1") }), voir: '[data-agent="app-1"][data-etat="travaille"]', montre: "« Working » : ses gestes des dix dernières minutes. En haut il écrit, en bas il lit, en orange il enregistre un commit.", vrai: "Il a reçu un message." },
  { nom: "agent-t-attend-question", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "website-2") }), voir: '[data-agent="website-2"] .v2-ligne-question', montre: "« Waiting for you », avec sa question.", vrai: "Il finit son tour sur une question." },
  { nom: "agent-t-attend-permission", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "website-2").map((a) => (a.nom === "website-2" ? { ...a, question: "Permission needed: Bash (npm install --save-dev vitest @testing-library/react @testing-library/user-event jsdom eslint prettier typescript)" } : a)) }), voir: '[data-agent="website-2"] .v2-ligne-question', montre: "« Waiting for you » pour une permission, texte trop long pour la ligne : coupé, entier au survol.", vrai: "Claude Code demande s'il peut lancer une commande." },
  { nom: "agent-attend-un-autre", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || (a.nom.startsWith("shop-5") && !/designer/.test(a.nom))) }), voir: '[data-agent="shop-5"][data-etat="travaille"]', montre: "shop-5 attend son équipier reviewer-1. La ligne dit seulement « Working ».", vrai: "Il finit son tour en écrivant qu'il attend un autre agent." },
  { nom: "agent-interrompu", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "report-1") }), voir: '[data-agent="report-1"] [data-action="rallumer"]', montre: "« Interrupted », avec « Turn on » et ce que le service sait de l'arrêt.", vrai: "Son programme s'est arrêté seul, au milieu de son travail." },
  { nom: "agent-interrompu-hier", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || a.nom === "report-1").map((a) => (a.nom === "report-1" ? { ...a, interruption: { ...a.interruption, cause: "pas-repris", quand: g.il_y_a(940), ordinateur_redemarre: true, erreur: "The folder /home/example/projects/report is gone. Put it back, then try again." } } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "Arrêté hier, l'ordinateur a redémarré depuis, et le service n'a pas pu le reprendre : il dit pourquoi.", vrai: "Le service redémarre et le dossier du projet a disparu." },
  { nom: "agent-interrompu-sans-raison", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || a.nom === "report-1").map((a) => (a.nom === "report-1" ? { ...a, interruption: { ...a.interruption, cause: "pas-repris", quand: null, en_tour: null, ordinateur_redemarre: null } } : a)) }), voir: '[data-agent="report-1"] [data-action="rallumer"]', montre: "Le service ne sait rien de l'arrêt : ni phrase, ni durée.", vrai: "Le service a été tué sans pouvoir noter l'heure." },
  { nom: "agent-rallumage", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "report-1"), muets: ["agent.rallumer"] }), poser: (p) => p.locator('[data-action="rallumer"]').click(), voir: '[data-action="rallumer"]:disabled', montre: "« Turning on… » : le bouton attend la réponse.", vrai: "Juste après « Turn on »." },
  { nom: "principal-eteint", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "work-3").map((a) => (a.type === "principal" ? { ...a, etat: "eteint" } : a)) }), voir: '[data-agent="main-agent"][data-etat="eteint"]', montre: "L'agent principal éteint. C'est le seul qui reste affiché éteint, et sa ligne n'a pas de « Turn on ».", vrai: "« Turn off » dans sa fiche." },
  { nom: "nom-libre", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "work-3").map((a) => (a.nom === "work-3" ? { ...a, nom: "community-manager", nom_affiche: "Community Manager" } : a)) }), voir: '[data-agent="community-manager"]', montre: "Un nom écrit par l'utilisateur, avec une majuscule et une espace.", vrai: "Le service l'accepte ; aucun bouton ne le propose encore." },

  { famille: "Un tour coupé par Claude" },
  { nom: "limite-reprise-prevue", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { retour: g.il_y_a(-84), reprise_prevue: g.il_y_a(-85) }) } : a)) }), voir: '[data-agent="report-1"] [data-pause]', montre: "« Usage limit », sans orange : la raison, l'heure à laquelle Berlioz le relancera, et « Turn on » pour ne pas attendre. Il reste avec ceux qui travaillent.", vrai: "La limite d'usage coupe son tour, et Claude Code dit quand elle revient." },
  { nom: "limite-demain", variantes: ["1024x720"], depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { retour: g.il_y_a(-1100), reprise_prevue: g.il_y_a(-1101) }) } : a)) }), voir: '[data-agent="report-1"] [data-pause]', montre: "Le même, relancé demain : le jour s'écrit.", vrai: "Une limite qui revient après minuit." },
  { nom: "limite-sans-reprise", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { erreur: "Usage limit reached. Claude Code doesn't say when it resets, so this agent won't start again by itself." }) } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "Il ne repartira pas seul : contour orange, dans le groupe de ce qui attend un geste.", vrai: "Claude Code ne donne pas l'heure du retour." },
  { nom: "limite-reglage-coupe", variantes: [], depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { retour: g.il_y_a(-84) }) } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "Le même : l'utilisateur a coupé la relance dans les réglages.", vrai: "« Start again by itself » est coupé." },
  { nom: "panne-essai-prevu", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur", { reprise_prevue: g.il_y_a(-3), essai: 2, essais: 3 }) } : a)) }), voir: '[data-agent="report-1"] [data-pause]', montre: "« Claude error », sans orange : le numéro de l'essai et son heure. Il reste avec ceux qui travaillent.", vrai: "Claude ne répond pas ; Berlioz réessaie trois fois." },
  { nom: "panne-renoncement", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur", { erreur: "Claude still can't be reached after 3 tries, so Berlioz stopped trying. Turn this agent on again once Claude is back." }) } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "Après le troisième essai : contour orange, avec ce qui attend un geste.", vrai: "Trois essais ratés." },
  { nom: "coupe-par-une-panne", depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("fournisseur") } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "« Claude error » : la phrase du service. Le détail est dans la fiche.", vrai: "Claude demande de se reconnecter, ou a un souci de compte : aucun essai n'y changerait rien." },
  { nom: "memoire-epuisee", variantes: ["1024x720"], depart: () => ({ agents: (l, _, g) => l.filter((a) => a.type === "principal" || ["report-1", "app-1", "website-2"].includes(a.nom)).map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("memoire") } : a)) }), voir: '[data-agent="report-1"] .v2-ligne-raison', montre: "« Interrupted » : son programme est mort, et le service sait pourquoi.", vrai: "Le système a tué le programme, faute de mémoire." },
  { nom: "limite-fiche-ouverte", depart: () => ({ agents: (l, _, g) => l.map((a) => (a.nom === "report-1" ? { ...a, interruption: g.arret("limite-usage", { retour: g.il_y_a(-84), reprise_prevue: g.il_y_a(-85) }) } : a)) }), poser: (p) => ouvrir(p, "shop-5"), voir: '[data-agent="report-1"] .v2-ligne-reprise', montre: "La liste resserrée par une fiche : la phrase s'efface, l'heure de reprise reste.", vrai: "Un clic sur un autre agent." },

  { famille: "Fichiers abîmés" },
  { nom: "fichier-abime", depart: () => ({ abimes: [{ quoi: "agent", nom: "shop-6", fichier: "/home/example/Berlioz/agents/shop-6/agent.json", message: "The agent shop-6 is missing from the list because its file is damaged. Nothing else is lost. Ask an agent to repair /home/example/Berlioz/agents/shop-6/agent.json, then restart Berlioz." }] }), voir: '[data-abimes="1"]', montre: "La phrase du service, avec le fichier et quoi faire. Elle reste tant que Berlioz n'a pas redémarré, sans bouton pour la fermer.", vrai: "Berlioz n'arrive pas à lire un de ses fichiers." },
  { nom: "fichiers-abimes", depart: () => ({ abimes: [["agent", "shop-6", "agents/shop-6/agent.json", "The agent shop-6 is missing from the list"], ["mission", "app-1", "missions/app-1/faits.json", "Berlioz can't follow the mission of app-1"], ["automatisation", "morning-report", "automatisations/morning-report.json", "The automation morning-report won't run"]].map(([quoi, nom, f, effet]) => ({ quoi, nom, fichier: `/home/example/Berlioz/${f}`, message: `${effet} because its file is damaged. Nothing else is lost. Ask an agent to repair /home/example/Berlioz/${f}, then restart Berlioz.` })) }), voir: '[data-abimes="3"]', montre: "Plusieurs : une ligne, et leurs noms.", vrai: "Plusieurs fichiers illisibles." },
  { nom: "fichiers-abimes-ouvert", depart: () => ({ abimes: [["agent", "shop-6", "agents/shop-6/agent.json", "The agent shop-6 is missing from the list"], ["mission", "app-1", "missions/app-1/faits.json", "Berlioz can't follow the mission of app-1"], ["automatisation", "morning-report", "automatisations/morning-report.json", "The automation morning-report won't run"]].map(([quoi, nom, f, effet]) => ({ quoi, nom, fichier: `/home/example/Berlioz/${f}`, message: `${effet} because its file is damaged. Nothing else is lost. Ask an agent to repair /home/example/Berlioz/${f}, then restart Berlioz.` })) }), poser: (p) => p.locator("[data-abimes] button").click(), voir: "[data-abimes] li", montre: "Chacun avec sa phrase.", vrai: "« what to do »." },

  { famille: "Un agent et ses équipiers" },
  { nom: "equipiers", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-5")) }), voir: '[data-agent="shop-5.reviewer-1"]', montre: "shop-5 et ses deux équipiers, rangés sous lui.", vrai: "Il en allume, ou tu en allumes depuis sa fiche." },
  { nom: "equipier-t-attend", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-5") || a.nom === "work-3").map((a) => (a.nom === "shop-5.designer-1" ? { ...a, etat: "t-attend", question: "Permission needed: Write (mockups/cart-2.html)" } : a)) }), voir: '[data-agent="shop-5.designer-1"] .v2-ligne-question', montre: "Un équipier t'attend : il fait monter la ligne de son agent au-dessus des autres.", vrai: "Un équipier demande une permission." },
  { nom: "equipiers-agent-interrompu", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-5")).map((a) => (a.nom === "shop-5" ? { ...a, etat: "interrompu", attend: null } : a)) }), voir: '[data-agent="shop-5"] [data-action="rallumer"]', montre: "L'agent s'est arrêté net, ses équipiers restent allumés.", vrai: "Son programme a disparu ; il les retrouve quand on le rallume." },

  { famille: "Beaucoup d'agents" },
  ...["haut", "bas"].map((bout) => ({
    nom: `beaucoup-${bout}`,
    depart: () => ({
      agents: (l, fiche, g) => {
        const { lire: L, ecrire: E, commit: C } = g;
        const plus = [["catalog-1", "catalog", "travaille"], ["payment-2", "payment", "travaille"], ["delivery-1", "delivery", "libre"], ["translation-4", "translation", "travaille"], ["photos-1", "photos", "t-attend"], ["newsletter-2", "newsletter", "libre"], ["statistics-1", "statistics", "travaille"]];
        return [...l, ...plus.map(([nom, projet, etat], i) => fiche(nom, { projet, etat, depuis: g.il_y_a(6 + i * 9), question: etat === "t-attend" ? "Which photo goes on the cover: the studio or the shop window?" : null, activite: etat === "travaille" ? g.suite([8 - i * 0.4, L], [6 - i * 0.3, L], [4 - i * 0.2, E], [2, i % 2 ? C : E], [0.5, E]) : [] }))];
      },
    }),
    ...(bout === "bas" ? { poser: descendre, voir: '[data-agent="shop-5.reviewer-1"]' } : { voir: '[data-agent="photos-1"]' }),
    montre: bout === "bas" ? "Les mêmes, la liste descendue jusqu'au bout." : "Quinze lignes : treize agents et deux équipiers. La liste défile, le ciel ne bouge pas.",
    vrai: bout === "bas" ? "La molette sur la liste." : "Beaucoup de missions ouvertes à la fois.",
  })),

  { famille: "Aujourd'hui : agenda et emails", renvoi: "les deux remplis : « rempli »" },
  { nom: "jour-rien-de-branche", depart: () => ({ jour: () => ({ agenda: { connecte: false }, emails: { connecte: false } }) }), voir: '[data-action="connecter"]', montre: "Ni agenda ni emails : deux liens « connect ».", vrai: "Tant qu'on n'a rien branché dans Réglages, Comptes." },
  { nom: "jour-agenda-seul", depart: () => ({ jour: (j) => ({ ...j, emails: { connecte: false } }) }), voir: "[data-creneau]", montre: "L'agenda branché, pas les emails.", vrai: "Un seul compte connecté." },
  { nom: "jour-emails-seuls", depart: () => ({ jour: (j) => ({ ...j, agenda: { connecte: false } }) }), voir: "[data-email]", montre: "Les emails branchés, pas l'agenda.", vrai: "Un seul compte connecté." },
  { nom: "jour-vide", depart: () => ({ jour: (j) => ({ agenda: { ...j.agenda, evenements: [] }, emails: { ...j.emails, non_lus: 0, derniers: j.emails.derniers.map((m) => ({ ...m, lu: true })) } }) }), voir: '[data-non-lus="0"]', montre: "Rien à l'agenda, tous les emails lus.", vrai: "Une journée calme." },
  { nom: "jour-boite-vide", depart: () => ({ jour: (j) => ({ agenda: { ...j.agenda, evenements: [] }, emails: { ...j.emails, non_lus: 0, derniers: [] } }) }), voir: "text=No emails.", montre: "Rien à l'agenda, et une boîte sans aucun email.", vrai: "Une boîte neuve ou entièrement rangée." },
  { nom: "jour-charge", depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, evenements: [...j.agenda.evenements, ...["Call with the printer", "Payment test", "Photo sorting", "Delivery check-in", "Review of the week", "Getting ready for the sales"].map((titre, i) => ({ titre, lieu: null, journee: false, debut: new Date(Date.now() + (260 + i * 30) * 60000).toISOString(), fin: new Date(Date.now() + (285 + i * 30) * 60000).toISOString() }))] } }) }), voir: "[data-creneau]", montre: "Dix rendez-vous dans la journée : trois visibles, la liste s'ouvre sur celui en cours et défile.", vrai: "Une journée pleine." },
  { nom: "jour-lecture-en-cours", depart: () => ({ jour: () => ({ agenda: { connecte: true, lu: null, erreur: null, evenements: [] }, emails: { connecte: true, lu: null, erreur: null, compte: null, non_lus: null, derniers: [] } }) }), voir: "text=Reading…", montre: "Branchés, pas encore lus.", vrai: "Les premières secondes après le démarrage du service." },
  { nom: "jour-erreur-apres-lecture", depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, lu: new Date(Date.now() - 95 * 60000).toISOString(), erreur: "The calendar isn't answering right now (it took too long). Try again in a few minutes." } }) }), voir: ".v2-jour-erreur", montre: "L'agenda ne se relit plus : l'erreur, et la dernière lecture en dessous.", vrai: "Une coupure d'internet après une première lecture." },
  { nom: "jour-erreur-jamais-lu", depart: () => ({ jour: (j) => ({ ...j, emails: { connecte: true, lu: null, erreur: "The user name or the password was refused. Use an app password, not your usual one.", compte: null, non_lus: null, derniers: [] } }) }), voir: ".v2-jour-erreur", montre: "La boîte refuse le mot de passe : l'erreur seule.", vrai: "Le mot de passe a été changé, et le service a redémarré." },
  { nom: "evenement-saisie", poser: (p) => demander(p), voir: '[aria-label="Today"] .v2-composeur', montre: "L'événement s'écrit en une phrase.", vrai: "Le « + » d'Aujourd'hui." },
  { nom: "evenement-demande", poser: async (p) => { await demander(p); await p.keyboard.press("Enter"); }, voir: "[data-demande]", montre: "La demande est partie à l'agent principal. La fenêtre dit « Asked », pas « added » : Berlioz ne vérifie pas que l'événement existe.", vrai: "« Ask »." },
  { nom: "evenement-refuse", depart: () => ({ refus: { "agenda.demander": "main is off. Turn it on first." } }), poser: async (p) => { await demander(p); await p.keyboard.press("Enter"); }, voir: '[aria-label="Today"] [role="alert"]', montre: "La demande n'est pas partie : la raison se lit, et le texte reste.", vrai: "L'agent principal est éteint, pas encore prêt, ou n'existe pas." },

  { famille: "Notes", renvoi: "trois notes : « rempli »" },
  { nom: "notes-aucune", depart: () => ({ notes: [] }), voir: "text=No notes", montre: "Aucune note.", vrai: "Toutes retirées, ou jamais une seule écrite." },
  { nom: "notes-beaucoup", depart: () => ({ notes: (l) => [...l, ...["Choose the photos of the home page with the studio, then ask the printer for a lighter version before the end of the month", "Call the carrier back", "Check how many boxes are left", "Read the terms of sale", "Change the bulb in the shop window", "Sort the returns", "Prepare the labels", "Write the January newsletter", "Tidy up the samples"].map((texte, i) => ({ id: `n${i}`, texte, fait: false, creee: new Date(Date.now() - i * 60000).toISOString() }))] }), voir: '[data-note="n0"]', montre: "Douze notes, dont une longue, coupée. Trois visibles, la liste défile.", vrai: "On en ajoute sans en retirer." },
  { nom: "notes-saisie", poser: async (p) => { await p.getByRole("button", { name: "New note" }).click(); await p.getByLabel("Text of the note").fill("Call the carrier back"); }, voir: ".v2-composeur", montre: "Une note en train de s'écrire.", vrai: "Le « + » de la carte." },
  { nom: "notes-indisponibles", depart: () => ({ refus: { "notes.lister": "notes.json is damaged: it isn't valid JSON. Fix it, or put back a copy." } }), voir: "text=Notes aren't available.", montre: "Les notes ne se lisent pas.", vrai: "Le service n'a pas pu rendre la liste." },

  { famille: "Liens", renvoi: "quatre liens : « rempli »" },
  { nom: "liens-aucun", depart: () => ({ liens: [] }), voir: '[data-action="ouvrir-agent"]', montre: "Aucun lien : la barre garde « + Link » et « Launch an agent ».", vrai: "Tous retirés dans les Réglages." },
  { nom: "liens-trop", depart: () => ({ liens: (l) => [...l, ...["Online shop", "Statistics", "Carrier", "Bank", "Printer", "Web host", "Accounting", "Photos", "Suppliers"].map((nom, i) => ({ nom, url: `https://example.invalid/${i}` }))] }), voir: '[aria-label="See the other links"]', montre: "Treize liens : une flèche mène à la suite.", vrai: "On en ajoute dans les Réglages." },
  { nom: "liens-trop-suite", depart: () => ({ liens: (l) => [...l, ...["Online shop", "Statistics", "Carrier", "Bank", "Printer", "Web host", "Accounting", "Photos", "Suppliers"].map((nom, i) => ({ nom, url: `https://example.invalid/${i}` }))] }), poser: (p) => p.locator('[aria-label="See the other links"]').click(), voir: '[aria-label="See the previous links"]', montre: "Les mêmes, après la flèche.", vrai: "Un clic sur la flèche." },

  { famille: "Jauges d'usage", renvoi: "remplies : « rempli »" },
  { nom: "jauges-presque-pleines", depart: () => ({ agents: (l) => l.map((a) => (a.jauge ? { ...a, jauge: { ...a.jauge, quota: { cinq_heures_pct: 97, semaine_pct: 88 } } } : a)) }), voir: "header .v2-jauge", montre: "97 % et 88 % : le dessin ne change pas à l'approche de la limite.", vrai: "Une grosse journée." },
  { nom: "jauges-indisponibles", depart: () => ({ agents: (l) => l.map((a) => ({ ...a, jauge: null })) }), voir: '[data-agent="main-agent"]', montre: "Aucune jauge : elles disparaissent de la barre.", vrai: "Aucun agent n'a encore parlé, ou l'abonnement ne donne pas de quota." },

  { famille: "Ouvrir un agent" },
  { nom: "lancer-choix", poser: lancer, voir: '[data-lancer="choix"]', montre: "Deux choix, au-dessus de la liste : pour une mission, ou un agent que l'on garde.", vrai: "« Launch an agent »." },
  { nom: "lancer-persistant", poser: garder, voir: '[data-creer="persistant"]', montre: "Un agent que l'on garde : son nom, et un dossier neuf.", vrai: "« A permanent agent », puis un nom." },
  { nom: "dossier-libre", poser: examiner, voir: '[data-examen="libre"]', montre: "Un dossier existant, avant d'ouvrir : ce que l'agent va charger, et une case à cocher, parce que Berlioz ne voit pas tout.", vrai: "« Existing folder », puis « Check this folder »." },
  { nom: "dossier-session-ouverte", depart: () => ({ examen: (e, g) => ({ ...e, sessions: [{ nom: "research", depuis: g.il_y_a(95) }] }) }), poser: examiner, voir: '[data-examen="ouverte"]', montre: "Claude Code tourne déjà dans ce dossier : pas de bouton pour ouvrir, seulement « Check again ».", vrai: "L'agent est encore ouvert dans un terminal." },
  { nom: "dossier-charge", variantes: ["1024x720"], depart: () => ({ examen: (e) => ({ ...e, confiance: "/home/example/agents", agents: [{ nom: "app-1", nom_affiche: "app-1", type: "travail", etat: "libre" }], mcp: Array.from({ length: 14 }, (_, i) => ({ nom: `server-${i + 1}`, origine: "utilisateur" })), greffons: Array.from({ length: 12 }, (_, i) => `plugin-number-${i + 1}`) }) }), poser: examiner, voir: '[data-examen="libre"]', montre: "Un dossier qui charge beaucoup, dans un dépôt git, où un agent de travail est déjà.", vrai: "Un ordinateur très équipé." },
  { nom: "dossier-charge-bas", hauteur: 640, variantes: ["1024x720"], depart: () => ({ examen: (e) => ({ ...e, mcp: Array.from({ length: 14 }, (_, i) => ({ nom: `server-${i + 1}`, origine: "utilisateur" })), greffons: Array.from({ length: 40 }, (_, i) => `plugin-number-${i + 1}`) }) }), poser: async (p) => { await examiner(p); await p.locator(".v2-lancer").hover(); await p.mouse.wheel(0, 5000); await p.locator(".v2-coche input").click(); }, voir: '[data-action="ouvrir-persistant"]:enabled', montre: "Le même, descendu dans une fenêtre basse, la case cochée.", vrai: "La molette, puis un clic." },
  { nom: "dossier-pris", variantes: ["1024x720"], cas: "persistants", poser: (p) => examiner(p, "/home/example/agents/production"), voir: '[data-examen="refus"]', montre: "Un agent que l'on garde s'en sert déjà.", vrai: "Le même dossier choisi deux fois." },
  { nom: "dossier-refuse", variantes: ["1024x720"], depart: () => ({ refus: { "agent.ouvrir": "There is already something in /home/example/Berlioz/persistants/research. Choose it as an existing folder, or give this agent another name." } }), poser: async (p) => { await garder(p); await p.locator('[data-creer] button[type="submit"]').click(); }, voir: "[data-creer] .v2-refus", montre: "Le dossier neuf existe déjà.", vrai: "Un agent retiré, puis recréé sous le même nom." },
  { nom: "ouvrir-en-cours", depart: () => ({ muets: ["agent.ouvrir"] }), poser: async (p) => { await lancer(p); await p.locator('[data-action="lancer-mission"]').click(); }, voir: '[data-action="ouvrir-agent"]:disabled', montre: "« Launching… ». Il n'y a pas de formulaire : l'agent s'ouvre tout de suite, sans projet.", vrai: "« For a mission »." },
  { nom: "ouvrir-refus", depart: () => ({ refus: { "agent.ouvrir": "The folder /home/example/Berlioz/missions is gone. Put it back, then try again." } }), poser: async (p) => { await lancer(p); await p.locator('[data-action="lancer-mission"]').click(); }, voir: '.v2-bandeau[role="alert"]', montre: "Le refus, dans un bandeau en haut de la fenêtre.", vrai: "Le dossier où l'agent devait s'ouvrir a disparu." },

  { famille: "Des agents que l'on garde" },
  { nom: "persistants", cas: "persistants", voir: '[data-agent="communication"]', montre: "Trois agents que l'on garde parmi les autres. Personal est éteint : il reste, pâli, en bas du groupe de ceux qui sont prêts, avec « Turn on ».", vrai: "Des agents permanents, dont un éteint." },
  { nom: "persistants-bas", cas: "persistants", hauteur: 720, poser: descendre, voir: '[data-agent="personal"] [data-action="rallumer"]', montre: "Le même, la liste descendue.", vrai: "La molette sur la liste." },
  { nom: "persistants-peu", cas: "persistants", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.type === "persistant") }), voir: '[data-agent="personal"]', montre: "Aucune mission : seulement les agents que l'on garde.", vrai: "Un matin, avant la première mission." },
  { nom: "alerte-boucle", cas: "persistants", poser: (p) => jouer("boucler", "communication", "production", 12)(p), voir: '[data-action="lire-echange"]', montre: "Deux agents se répondent sans s'arrêter : le bandeau dit quoi faire et mène à leurs messages.", vrai: "Douze réponses de suite, sans un mot de l'utilisateur." },
  { nom: "alerte-dossier-partage", variantes: ["1024x720"], depart: () => ({ avertissement: "app-1 works in this folder too. They share its files, and whatever its settings start, such as a messaging channel, runs once for each of them." }), poser: async (p) => { await garder(p); await p.locator('[data-creer] button[type="submit"]').click(); await p.locator('[data-fiche="research"]').waitFor(); }, voir: '.v2-bandeau[role="alert"]', montre: "L'agent est ouvert, et partage son dossier avec un autre.", vrai: "Un agent de travail est déjà dans ce dossier." },

  { famille: "Bandeaux et coupures", renvoi: "service revenu : le bandeau part et l'écran redevient « rempli », sans un mot" },
  { nom: "service-coupe", avant: service("absent"), poser: jouer("couper"), voir: "[data-coupure]", montre: "Le service ne répond plus : tout passe en gris, figé à l'heure de la coupure.", vrai: "Le service s'arrête pendant que la fenêtre est ouverte." },
  { nom: "service-revenu-refuse", avant: service("refuse"), poser: jouer("couper"), voir: '[data-coupure="refuse"]', montre: "Le service est revenu, mais n'accepte plus cette fenêtre.", vrai: "Il a redémarré avec un autre jeton." },
  { nom: "claude-absent", cas: "sans-claude", voir: '[data-harnais="absent"]', montre: "Claude Code n'est pas installé.", vrai: "Premier lancement sur un ordinateur neuf." },
  { nom: "claude-trop-ancien", cas: "claude-ancien", voir: '[data-harnais="ancien"]', montre: "Claude Code est trop ancien : les deux numéros de version.", vrai: "Une version d'avant la 2.1.232." },
  { nom: "alerte-compte-rendu", poser: jouer("alerter", "app-1", "compte-rendu-incomplet", { manque: ["Ce qui reste", "Les difficultés"] }), voir: '.v2-bandeau[role="alert"]', montre: "Un agent n'a pas fini son compte rendu : sa mission reste ouverte.", vrai: "« Finish the mission », et l'agent rend un compte rendu incomplet." },
  { nom: "alerte-bloque-au-depart", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "app-1" ? { ...a, etat: "t-attend", question: "Claude Code asks if you trust this folder. Answer in the terminal", activite: [] } : a)) }), poser: jouer("alerter", "app-1", "bloque-au-depart"), voir: '.v2-bandeau[role="alert"]', montre: "Un agent repris reste bloqué au démarrage : le bandeau donne sa question.", vrai: "Le service a redémarré, et Claude Code pose une question avant de reprendre." },
  { nom: "alerte-message-non-remis", poser: jouer("alerter", "main-agent", "message-non-remis", { texte: "[Berlioz] Mission opened" }), voir: '.v2-bandeau[role="alert"]', montre: "Un message de Berlioz n'est pas arrivé.", vrai: "Dix minutes sans pouvoir écrire dans le terminal de l'agent." },
  { nom: "branchement", souris: EN_BAS, depart: () => ({ muets: ["agents.lister"] }), voir: ".v2-tardif", montre: "La fenêtre s'ouvre et attend le service.", vrai: "Le service met plus d'une seconde à répondre." },
  { nom: "injoignable-absent", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("absent"), voir: '[data-motif="absent"]', montre: "La fenêtre s'ouvre sans service : l'accueil est remplacé par cette carte.", vrai: "Le service n'est pas lancé." },
  { nom: "injoignable-refuse", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("refuse"), voir: '[data-motif="refuse"]', montre: "Le service répond, mais refuse le jeton.", vrai: "Une vieille adresse gardée en favori." },
  { nom: "injoignable-sans-jeton", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("sans-jeton"), voir: '[data-motif="sans-jeton"]', montre: "L'adresse a été ouverte sans son jeton.", vrai: "On tape l'adresse à la main." },

  { famille: "Sous une fiche ouverte" },
  { nom: "fiche-ouverte", variantes: ["sombre", "1024x720"], poser: (p) => ouvrir(p, "website-2"), voir: '[data-fiche="website-2"]', montre: "La fiche vient par-dessus l'accueil, qui ne bouge pas. L'agent ouvert est marqué. « + Launch an agent », « Reply » et « Turn on » passent dessous ; en 1024, l'état aussi.", vrai: "Un clic sur un agent." },

  { famille: "Fenêtre très large" },
  { nom: "tres-large", variantes: ["sombre"], largeur: 1920, hauteur: 1080, voir: '[data-agent="website-2"]', montre: "1920 x 1080.", vrai: "Un grand écran." },

  { famille: "Quand une lecture échoue" },
  { nom: "journee-illisible", depart: () => ({ refus: { "aujourdhui.lire": "Berlioz can't read this right now. Try again in a few minutes.", "reglages.lire": "Berlioz can't read this right now. Try again in a few minutes." } }), voir: "text=Links aren't available.", montre: "Ni la journée ni les liens ne se lisent : chaque place le dit, au lieu de rester vide.", vrai: "Le service refuse de les rendre." },
  { nom: "journee-pas-relue", poser: async (p) => { await p.locator("[data-email]").first().waitFor(); await nePlusRelire("aujourdhui.lire", "aujourdhui.change")(p); }, voir: "text=No longer updating", montre: "La journée était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },

  { famille: "Noms longs" },
  { nom: "projet-long", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "app-1" ? { ...a, nom_affiche: "Documentation and translations", projet: "technical-documentation-of-every-single-shop" } : a)) }), voir: '[data-agent="app-1"] [data-projet]', montre: "Un nom et un projet trop longs pour la place : le projet garde huit lettres, le nom cède le reste. Entiers au survol.", vrai: "Un dossier de projet au nom très long." },
  { nom: "permanent-long", cas: "persistants", depart: () => ({ agents: (l) => l.map((a) => (a.nom === "production" ? { ...a, nom_affiche: "Customer support and returns" } : a)) }), poser: descendre, voir: "text=/customer support/i", montre: "Un agent permanent au nom long : la mention passe entière sous le nom.", vrai: "Un nom choisi à la création." },
];

export const manques = [
  "Choisir un projet dans « Launch an agent » : pour un projet, on part de la page du projet.",
  "Équipiers repliés : ils sont toujours dépliés.",
  "Agent en train de s'éteindre : ni le contrat ni la fenêtre n'ont cet état. La ligne reste telle quelle, puis disparaît.",
  "Agent de travail éteint : il quitte l'accueil. Sa mission reste dans la page du projet.",
  "Attend un autre agent : le contrat donne son nom, la ligne ne le dit pas. Il se lit dans la fiche et dans le graphe.",
  "Agent ouvert hors de Berlioz (`origine: externe`) : le contrat le prévoit, rien ne le montre.",
  "Service revenu : aucun bandeau, seulement une annonce pour les lecteurs d'écran.",
];
