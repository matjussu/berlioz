// Les états de l'accueil, dans l'ordre où on les montre. `montre` : ce qu'on voit. `vrai` : comment
// l'état se produit avec le vrai service. `voir` : ce qui doit être à l'écran, sinon l'image est refusée.
// `depart` est joué dans la page : il ne peut rien citer d'autre que ses arguments (exemple/service.ts).
import { jouer, nePlusRelire, ouvrir, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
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
    await page.locator('[data-champ="dossier"] input').fill("/home/exemple/Documents");
  }
};

export const titre = "Accueil";
export const etats = [
  { famille: "Premier lancement" },
  { nom: "premier-lancement", cas: "neuf", voir: "[data-sans-principal]", montre: "Aucun agent, pas d'agent principal, rien de branché, aucune note.", vrai: "Berlioz s'ouvre pour la première fois." },
  { nom: "creer-principal-vide", cas: "neuf", poser: (p) => creer(p), voir: "[data-creer-principal]", montre: "Le formulaire de l'agent principal, vide.", vrai: "« Créer l'agent principal »." },
  { nom: "creer-principal-rempli", cas: "neuf", poser: (p) => creer(p, "assistant"), voir: "[data-creer-principal]", montre: "Le même, nom et dossier remplis.", vrai: "On tape un nom et un dossier." },
  { nom: "creer-principal-refus", cas: "neuf", poser: async (p) => { await creer(p, "Mon Assistant"); await p.locator('[data-creer-principal] button[type="submit"]').click(); }, voir: ".v2-refus", montre: "Le même, refusé.", vrai: "Un nom avec une majuscule ou une espace." },

  { famille: "L'agent principal seul" },
  { nom: "principal-seul", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal") }), voir: '[data-agent="principal"]', montre: "L'agent principal, au repos, et personne d'autre.", vrai: "Le matin, avant d'ouvrir un agent." },

  { famille: "Accueil rempli" },
  { nom: "rempli", variantes: [SOMBRE, PETIT], voir: '[data-agent="vitrine-2"]', montre: "Une journée de travail : ce qui t'attend en haut, ce qui avance seul en bas.", vrai: "Six agents et deux équipiers ouverts, agenda et emails branchés." },
  { nom: "rempli-bas-de-liste", poser: descendre, voir: '[data-agent="boutique-5.relecteur-1"]', montre: "Le même, la liste descendue : les agents au travail.", vrai: "La molette sur la liste." },
  { nom: "ciel-aube", heure: new Date("2026-12-29T07:20:00+01:00"), voir: '[data-ciel="aube"]', montre: "Le ciel de l'aube.", vrai: "De 6 h à 9 h." },
  { nom: "ciel-crepuscule", heure: new Date("2026-12-29T19:10:00+01:00"), voir: '[data-ciel="crepuscule"]', montre: "Le ciel du crépuscule.", vrai: "De 18 h à 21 h." },
  { nom: "ciel-nuit", heure: new Date("2026-12-29T23:40:00+01:00"), voir: '[data-ciel="nuit"]', montre: "Le ciel de nuit.", vrai: "De 21 h à 6 h." },

  { famille: "Les états d'un agent" },
  { nom: "agent-demarre", depart: () => ({ agents: (l, fiche, g) => [l.find((a) => a.type === "principal"), fiche("vitrine-3", { projet: "vitrine", etat: "demarre", depuis: g.il_y_a(0), jauge: null })] }), voir: '[data-agent="vitrine-3"][data-etat="demarre"]', montre: "« Démarre » : il s'allume.", vrai: "Les premières secondes après l'ouverture ou le rallumage." },
  { nom: "agent-demarre-bloque", depart: () => ({ agents: (l, fiche, g) => [l.find((a) => a.type === "principal"), fiche("vitrine-3", { projet: "vitrine", etat: "t-attend", question: "Répondre dans le terminal", depuis: g.il_y_a(0), jauge: null })] }), voir: '[data-agent="vitrine-3"] .v2-ligne-question', montre: "Il n'a pas fini de s'allumer : une question l'arrête dans son terminal.", vrai: "Cinq secondes sans signe : Claude Code demande souvent s'il peut faire confiance au dossier." },
  { nom: "agent-attend-un-ordre", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "travail-3") }), voir: '[data-agent="travail-3"][data-etat="libre"]', montre: "« Attend un ordre », sur un agent sans projet.", vrai: "Il a fini son tour, ou n'a encore rien reçu." },
  { nom: "agent-travaille", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "application-1") }), voir: '[data-agent="application-1"][data-etat="travaille"]', montre: "« Travaille » : ses gestes des dix dernières minutes. En haut il écrit, en bas il lit, en orange il enregistre un commit.", vrai: "Il a reçu un message." },
  { nom: "agent-t-attend-question", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "vitrine-2") }), voir: '[data-agent="vitrine-2"] .v2-ligne-question', montre: "« T'attend », avec sa question.", vrai: "Il finit son tour sur une question." },
  { nom: "agent-t-attend-permission", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "vitrine-2").map((a) => (a.nom === "vitrine-2" ? { ...a, question: "Permission demandée : Bash (npm install --save-dev vitest @testing-library/react @testing-library/user-event jsdom eslint prettier typescript)" } : a)) }), voir: '[data-agent="vitrine-2"] .v2-ligne-question', montre: "« T'attend » pour une permission, texte trop long pour la ligne : coupé, entier au survol.", vrai: "Claude Code demande s'il peut lancer une commande." },
  { nom: "agent-attend-un-autre", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || (a.nom.startsWith("boutique-5") && !/maquettiste/.test(a.nom))) }), voir: '[data-agent="boutique-5"][data-etat="travaille"]', montre: "boutique-5 attend son équipier relecteur-1. La ligne dit seulement « Travaille ».", vrai: "Il finit son tour en écrivant qu'il attend un autre agent." },
  { nom: "agent-interrompu", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "rapport-1") }), voir: '[data-agent="rapport-1"] [data-action="rallumer"]', montre: "« Mission interrompue », avec « Rallumer ».", vrai: "Son programme a disparu sans se fermer." },
  { nom: "agent-rallumage", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "rapport-1"), muets: ["agent.rallumer"] }), poser: (p) => p.locator('[data-action="rallumer"]').click(), voir: '[data-action="rallumer"]:disabled', montre: "« Rallumage… » : le bouton attend la réponse.", vrai: "Juste après « Rallumer »." },
  { nom: "principal-eteint", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom === "travail-3").map((a) => (a.type === "principal" ? { ...a, etat: "eteint" } : a)) }), voir: '[data-agent="principal"][data-etat="eteint"]', montre: "L'agent principal éteint. C'est le seul qui reste affiché éteint, et sa ligne n'a pas de « Rallumer ».", vrai: "« Éteindre » dans sa fiche." },

  { famille: "Un agent et ses équipiers" },
  { nom: "equipiers", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("boutique-5")) }), voir: '[data-agent="boutique-5.relecteur-1"]', montre: "boutique-5 et ses deux équipiers, rangés sous lui.", vrai: "Il en allume, ou tu en allumes depuis sa fiche." },
  { nom: "equipier-t-attend", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("boutique-5") || a.nom === "travail-3").map((a) => (a.nom === "boutique-5.maquettiste-1" ? { ...a, etat: "t-attend", question: "Permission demandée : Write (maquettes/panier-2.html)" } : a)) }), voir: '[data-agent="boutique-5.maquettiste-1"] .v2-ligne-question', montre: "Un équipier t'attend : il fait monter la ligne de son agent au-dessus des autres.", vrai: "Un équipier demande une permission." },
  { nom: "equipiers-agent-interrompu", depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal" || a.nom.startsWith("boutique-5")).map((a) => (a.nom === "boutique-5" ? { ...a, etat: "interrompu", attend: null } : a)) }), voir: '[data-agent="boutique-5"] [data-action="rallumer"]', montre: "L'agent s'est arrêté net, ses équipiers restent allumés.", vrai: "Son programme a disparu ; il les retrouve quand on le rallume." },

  { famille: "Beaucoup d'agents" },
  ...["haut", "bas"].map((bout) => ({
    nom: `beaucoup-${bout}`,
    depart: () => ({
      agents: (l, fiche, g) => {
        const { lire: L, ecrire: E, commit: C } = g;
        const plus = [["catalogue-1", "catalogue", "travaille"], ["paiement-2", "paiement", "travaille"], ["livraison-1", "livraison", "libre"], ["traduction-4", "traduction", "travaille"], ["photos-1", "photos", "t-attend"], ["infolettre-2", "infolettre", "libre"], ["statistiques-1", "statistiques", "travaille"]];
        return [...l, ...plus.map(([nom, projet, etat], i) => fiche(nom, { projet, etat, depuis: g.il_y_a(6 + i * 9), question: etat === "t-attend" ? "Quelle photo en couverture : l'atelier ou la vitrine ?" : null, activite: etat === "travaille" ? g.suite([8 - i * 0.4, L], [6 - i * 0.3, L], [4 - i * 0.2, E], [2, i % 2 ? C : E], [0.5, E]) : [] }))];
      },
    }),
    ...(bout === "bas" ? { poser: descendre, voir: '[data-agent="boutique-5.relecteur-1"]' } : { voir: '[data-agent="photos-1"]' }),
    montre: bout === "bas" ? "Les mêmes, la liste descendue jusqu'au bout." : "Quinze lignes : treize agents et deux équipiers. La liste défile, le ciel ne bouge pas.",
    vrai: bout === "bas" ? "La molette sur la liste." : "Beaucoup de missions ouvertes à la fois.",
  })),

  { famille: "Aujourd'hui : agenda et emails", renvoi: "les deux remplis : « rempli »" },
  { nom: "jour-rien-de-branche", depart: () => ({ jour: () => ({ agenda: { connecte: false }, emails: { connecte: false } }) }), voir: '[data-action="connecter"]', montre: "Ni agenda ni emails : deux liens « connecter ».", vrai: "Tant qu'on n'a rien branché dans Réglages, Comptes." },
  { nom: "jour-agenda-seul", depart: () => ({ jour: (j) => ({ ...j, emails: { connecte: false } }) }), voir: "[data-creneau]", montre: "L'agenda branché, pas les emails.", vrai: "Un seul compte connecté." },
  { nom: "jour-emails-seuls", depart: () => ({ jour: (j) => ({ ...j, agenda: { connecte: false } }) }), voir: "[data-email]", montre: "Les emails branchés, pas l'agenda.", vrai: "Un seul compte connecté." },
  { nom: "jour-vide", depart: () => ({ jour: (j) => ({ agenda: { ...j.agenda, evenements: [] }, emails: { ...j.emails, non_lus: 0, derniers: j.emails.derniers.map((m) => ({ ...m, lu: true })) } }) }), voir: '[data-non-lus="0"]', montre: "Rien à l'agenda, tous les emails lus.", vrai: "Une journée calme." },
  { nom: "jour-boite-vide", depart: () => ({ jour: (j) => ({ agenda: { ...j.agenda, evenements: [] }, emails: { ...j.emails, non_lus: 0, derniers: [] } }) }), voir: "text=Aucun email.", montre: "Rien à l'agenda, et une boîte sans aucun email.", vrai: "Une boîte neuve ou entièrement rangée." },
  { nom: "jour-charge", depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, evenements: [...j.agenda.evenements, ...["Appel avec l'imprimeur", "Essai du paiement", "Tri des photos", "Point livraison", "Bilan de la semaine", "Préparation des soldes"].map((titre, i) => ({ titre, lieu: null, journee: false, debut: new Date(Date.now() + (260 + i * 30) * 60000).toISOString(), fin: new Date(Date.now() + (285 + i * 30) * 60000).toISOString() }))] } }) }), voir: "[data-creneau]", montre: "Dix rendez-vous dans la journée : cinq visibles, la liste défile.", vrai: "Une journée pleine." },
  { nom: "jour-lecture-en-cours", depart: () => ({ jour: () => ({ agenda: { connecte: true, lu: null, erreur: null, evenements: [] }, emails: { connecte: true, lu: null, erreur: null, compte: null, non_lus: null, derniers: [] } }) }), voir: "text=Lecture en cours…", montre: "Branchés, pas encore lus.", vrai: "Les premières secondes après le démarrage du service." },
  { nom: "jour-erreur-apres-lecture", depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, lu: new Date(Date.now() - 95 * 60000).toISOString(), erreur: "le calendrier ne répond pas pour l'instant (délai dépassé)" } }) }), voir: ".v2-jour-erreur", montre: "L'agenda ne se relit plus : l'erreur, et la dernière lecture en dessous.", vrai: "Une coupure d'internet après une première lecture." },
  { nom: "jour-erreur-jamais-lu", depart: () => ({ jour: (j) => ({ ...j, emails: { connecte: true, lu: null, erreur: "identifiant ou mot de passe refusé (il faut un mot de passe d'application)", compte: null, non_lus: null, derniers: [] } }) }), voir: ".v2-jour-erreur", montre: "La boîte refuse le mot de passe : l'erreur seule.", vrai: "Le mot de passe a été changé, et le service a redémarré." },

  { famille: "Notes", renvoi: "trois notes : « rempli »" },
  { nom: "notes-aucune", depart: () => ({ notes: [] }), voir: "text=Aucune note", montre: "Aucune note.", vrai: "Toutes retirées, ou jamais une seule écrite." },
  { nom: "notes-beaucoup", depart: () => ({ notes: (l) => [...l, ...["Choisir les photos de la page d'accueil avec l'atelier, puis demander une version plus claire à l'imprimeur avant la fin du mois", "Rappeler le transporteur", "Vérifier les stocks de cartons", "Relire les conditions de vente", "Changer l'ampoule de la vitrine", "Trier les retours", "Préparer les étiquettes", "Écrire la lettre de janvier", "Ranger les échantillons"].map((texte, i) => ({ id: `n${i}`, texte, fait: false, creee: new Date(Date.now() - i * 60000).toISOString() }))] }), voir: '[data-note="n0"]', montre: "Douze notes, dont une longue : coupée à deux lignes. La liste défile sur six notes et laisse du vide sous elle.", vrai: "On en ajoute sans en retirer." },
  { nom: "notes-saisie", poser: async (p) => { await p.getByRole("button", { name: "+ Nouvelle tâche" }).click(); await p.getByLabel("Intitulé de la note").fill("Rappeler le transporteur"); }, voir: ".v2-composeur", montre: "Une note en train de s'écrire.", vrai: "« + Nouvelle tâche »." },
  { nom: "notes-indisponibles", depart: () => ({ refus: { "notes.lister": "notes.json est illisible" } }), voir: "text=Notes indisponibles.", montre: "Les notes ne se lisent pas.", vrai: "Le service n'a pas pu rendre la liste." },

  { famille: "Liens", renvoi: "quatre liens : « rempli »" },
  { nom: "liens-aucun", depart: () => ({ liens: [] }), voir: '[data-action="ouvrir-agent"]', montre: "Aucun lien : la barre reste, vide, avec « Ouvrir un agent ».", vrai: "Tous retirés dans les Réglages." },
  { nom: "liens-trop", depart: () => ({ liens: (l) => [...l, ...["Boutique en ligne", "Statistiques", "Transporteur", "Banque", "Imprimeur", "Hébergeur", "Comptabilité", "Photos", "Fournisseurs"].map((nom, i) => ({ nom, url: `https://exemple.invalid/${i}` }))] }), voir: '[aria-label="Voir les autres liens"]', montre: "Treize liens : une flèche mène à la suite.", vrai: "On en ajoute dans les Réglages." },
  { nom: "liens-trop-suite", depart: () => ({ liens: (l) => [...l, ...["Boutique en ligne", "Statistiques", "Transporteur", "Banque", "Imprimeur", "Hébergeur", "Comptabilité", "Photos", "Fournisseurs"].map((nom, i) => ({ nom, url: `https://exemple.invalid/${i}` }))] }), poser: (p) => p.locator('[aria-label="Voir les autres liens"]').click(), voir: '[aria-label="Voir les liens précédents"]', montre: "Les mêmes, après la flèche.", vrai: "Un clic sur la flèche." },

  { famille: "Jauges d'usage", renvoi: "remplies : « rempli »" },
  { nom: "jauges-presque-pleines", depart: () => ({ agents: (l) => l.map((a) => (a.jauge ? { ...a, jauge: { ...a.jauge, quota: { cinq_heures_pct: 97, semaine_pct: 88 } } } : a)) }), voir: "header .v2-jauge", montre: "97 % et 88 % : le dessin ne change pas à l'approche de la limite.", vrai: "Une grosse journée." },
  { nom: "jauges-indisponibles", depart: () => ({ agents: (l) => l.map((a) => ({ ...a, jauge: null })) }), voir: '[data-agent="principal"]', montre: "Aucune jauge : elles disparaissent de la barre.", vrai: "Aucun agent n'a encore parlé, ou l'abonnement ne donne pas de quota." },

  { famille: "Ouvrir un agent" },
  { nom: "ouvrir-en-cours", depart: () => ({ muets: ["agent.ouvrir"] }), poser: (p) => p.locator('[data-action="ouvrir-agent"]').click(), voir: '[data-action="ouvrir-agent"]:disabled', montre: "« Ouverture… ». Il n'y a pas de formulaire : un clic ouvre tout de suite un agent sans projet.", vrai: "Juste après « Ouvrir un agent »." },
  { nom: "ouvrir-refus", depart: () => ({ refus: { "agent.ouvrir": "dossier absent : /home/exemple/Berlioz/missions" } }), poser: (p) => p.locator('[data-action="ouvrir-agent"]').click(), voir: '.v2-bandeau[role="alert"]', montre: "Le refus, dans un bandeau en haut de la fenêtre.", vrai: "Le dossier où l'agent devait s'ouvrir a disparu." },

  { famille: "Bandeaux et coupures", renvoi: "service revenu : le bandeau part et l'écran redevient « rempli », sans un mot" },
  { nom: "service-coupe", avant: service("absent"), poser: jouer("couper"), voir: "[data-coupure]", montre: "Le service ne répond plus : tout passe en gris, figé à l'heure de la coupure.", vrai: "Le service s'arrête pendant que la fenêtre est ouverte." },
  { nom: "service-revenu-refuse", avant: service("refuse"), poser: jouer("couper"), voir: '[data-coupure="refuse"]', montre: "Le service est revenu, mais n'accepte plus cette fenêtre.", vrai: "Il a redémarré avec un autre jeton." },
  { nom: "claude-absent", cas: "sans-claude", voir: '[data-harnais="absent"]', montre: "Claude Code n'est pas installé.", vrai: "Premier lancement sur un ordinateur neuf." },
  { nom: "claude-trop-ancien", cas: "claude-ancien", voir: '[data-harnais="ancien"]', montre: "Claude Code est trop ancien : les deux numéros de version.", vrai: "Une version d'avant la 2.1.232." },
  { nom: "alerte-compte-rendu", poser: jouer("alerter", "application-1", "compte-rendu-incomplet", { manque: ["Ce qui reste", "Les difficultés"] }), voir: '.v2-bandeau[role="alert"]', montre: "Un agent n'a pas fini son compte rendu : sa mission reste ouverte.", vrai: "« Terminer la mission », et l'agent rend un compte rendu incomplet." },
  { nom: "alerte-message-non-remis", poser: jouer("alerter", "principal", "message-non-remis", { texte: "[Berlioz] Mission ouverte" }), voir: '.v2-bandeau[role="alert"]', montre: "Un message de Berlioz n'est pas arrivé.", vrai: "Dix minutes sans pouvoir écrire dans le terminal de l'agent." },
  { nom: "branchement", souris: EN_BAS, depart: () => ({ muets: ["agents.lister"] }), voir: ".v2-tardif", montre: "La fenêtre s'ouvre et attend le service.", vrai: "Le service met plus d'une seconde à répondre." },
  { nom: "injoignable-absent", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("absent"), voir: '[data-motif="absent"]', montre: "La fenêtre s'ouvre sans service : l'accueil est remplacé par cette carte.", vrai: "Le service n'est pas lancé." },
  { nom: "injoignable-refuse", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("refuse"), voir: '[data-motif="refuse"]', montre: "Le service répond, mais refuse le jeton.", vrai: "Une vieille adresse gardée en favori." },
  { nom: "injoignable-sans-jeton", souris: EN_BAS, depart: () => ({ coupe: true }), avant: service("sans-jeton"), voir: '[data-motif="sans-jeton"]', montre: "L'adresse a été ouverte sans son jeton.", vrai: "On tape l'adresse à la main." },

  { famille: "À côté d'une fiche ouverte" },
  { nom: "fiche-ouverte", variantes: [SOMBRE, PETIT], poser: (p) => ouvrir(p, "vitrine-2"), voir: '[data-fiche="vitrine-2"]', montre: "L'accueil réduit à gauche : les cartes du ciel disparaissent, la liste se resserre.", vrai: "Un clic sur un agent." },

  { famille: "Fenêtre très large" },
  { nom: "tres-large", largeur: 1920, hauteur: 1080, voir: '[data-agent="vitrine-2"]', montre: "1920 x 1080.", vrai: "Un grand écran." },

  { famille: "Quand une lecture échoue" },
  { nom: "journee-illisible", depart: () => ({ refus: { "aujourdhui.lire": "lecture impossible", "reglages.lire": "lecture impossible" } }), voir: "text=Liens indisponibles.", montre: "Ni la journée ni les liens ne se lisent : chaque place le dit, au lieu de rester vide.", vrai: "Le service refuse de les rendre." },
  { nom: "journee-pas-relue", poser: async (p) => { await p.locator("[data-email]").first().waitFor(); await nePlusRelire("aujourdhui.lire", "aujourdhui.change")(p); }, voir: "text=Ne se relit plus", montre: "La journée était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },
];

export const manques = [
  "Formulaire « Ouvrir un agent » (vide, rempli) : il n'existe pas. Le bouton ouvre tout de suite un agent sans projet ; pour un projet, on part de la page du projet.",
  "Équipiers repliés : ils sont toujours dépliés.",
  "Agent en train de s'éteindre : ni le contrat ni la fenêtre n'ont cet état. La ligne reste telle quelle, puis disparaît.",
  "Agent éteint : seul l'agent principal reste à l'écran, sans « Rallumer » sur sa ligne.",
  "Attend un autre agent : le contrat donne son nom, la ligne ne le dit pas. Il se lit dans la fiche et dans le graphe.",
  "Mission en clôture : le contrat a cet état, seul l'onglet Mission le montre.",
  "Agent ouvert hors de Berlioz (`origine: externe`) : le contrat le prévoit, rien ne le montre.",
  "Service revenu : aucun bandeau, seulement une annonce pour les lecteurs d'écran.",
];
