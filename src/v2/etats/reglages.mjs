// Les états des réglages, onglet par onglet (voir accueil.mjs pour la forme d'un état).
// Aucune adresse secrète ni mot de passe à l'image : les champs masqués restent vides.
import { jouer, nePlusRelire, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
const ancre = "reglages", auto = "reglages/automatisations", comptes = "reglages/comptes";
const attendre = (selecteur) => (page) => page.locator(selecteur).first().waitFor();
const clic = (selecteur) => (page) => page.locator(selecteur).first().click();
const ecrire = (selecteur, texte) => (page) => page.locator(selecteur).first().fill(texte);
const ensuite = (...gestes) => async (page) => {
  for (const g of gestes) await g(page);
};
const descendre = async (page) => {
  await page.locator('[data-surface="reglages"]').hover();
  await page.mouse.wheel(0, 9000);
};
const PHRASE = '[data-champ="phrase"]';
const phrase = (texte) => ensuite(attendre("[data-automatisation]"), ecrire(PHRASE, texte), clic('button:text-is("Continuer")'));
const UNE = '[data-automatisation="dependances"]';
const lien = (nom, url) => ensuite(ecrire(".v2-champs--lien label:nth-of-type(1) input", nom), ecrire(".v2-champs--lien label:nth-of-type(2) input", url));
const AJOUTER_LIEN = clic('.v2-champs--lien button[type="submit"]');
const EMAILS = '[data-connecter="emails"]';
const boite = ensuite(ecrire(`${EMAILS} [name="hote"]`, "imap.exemple.fr"), ecrire(`${EMAILS} [name="identifiant"]`, "toi@exemple.fr"));
/** Le champ masqué se remplit pour envoyer ; la fenêtre le vide aussitôt. */
const envoyerBoite = ensuite(boite, ecrire(`${EMAILS} [name="mot_de_passe"]`, "faux"), clic(`${EMAILS} button[type="submit"]`));
const secretsVides = async (page) => {
  const pleins = await page.locator('input[type="password"]').evaluateAll((l) => l.filter((i) => i.value).length);
  if (pleins) throw new Error("un champ masqué est rempli à l'image");
};
const RIEN = () => ({ jour: () => ({ agenda: { connecte: false }, emails: { connecte: false } }) });

export const titre = "Réglages";
export const etats = [
  { famille: "Général" },
  { nom: "general", variantes: [SOMBRE, PETIT], ancre, voir: "[data-lien]", montre: "Le dossier des projets, l'agent principal, les liens de l'accueil, l'apparence. Chaque réglage s'enregistre à part.", vrai: "Un clic sur « Réglages »." },
  { nom: "sans-principal", cas: "sans-principal", ancre, voir: "[data-creer-principal]", montre: "Pas d'agent principal : le formulaire de création est déjà là, sans clic.", vrai: "Premier lancement, ou agent principal jamais créé." },
  { nom: "principal-refuse", cas: "sans-principal", ancre, poser: ensuite(ecrire('[data-creer-principal] [data-champ="nom"] input', "Mon Assistant"), clic('[data-creer-principal] button[type="submit"]')), voir: "[data-creer-principal] .v2-refus", montre: "Création refusée : la raison sous les champs.", vrai: "Un nom avec une majuscule ou une espace." },
  { nom: "dossier-parcourir", ancre, poser: ensuite(clic('[data-action="parcourir"]'), attendre("[data-dossier]")), voir: "[data-dossier]", montre: "Choisir le dossier des projets en parcourant l'ordinateur.", vrai: "« Parcourir »." },
  { nom: "dossier-refuse", ancre, poser: ensuite(ecrire('[data-champ="dossier"] input', "projets"), clic('button:text-is("Enregistrer")')), voir: ".v2-refus", montre: "Le dossier est refusé : la raison, sous le champ.", vrai: "Un chemin qui n'existe pas, ou incomplet." },
  { nom: "liens-aucun", ancre, depart: () => ({ liens: [] }), voir: "text=Aucun lien.", montre: "Aucun lien.", vrai: "Premier lancement, ou tous retirés." },
  { nom: "liens-beaucoup", ancre, depart: () => ({ liens: (l) => [...l, { nom: "Statistiques de la boutique et de ses deux vitrines", url: "https://exemple.invalid/statistiques/boutique/vitrines?periode=mois&detail=complet" }, ...["Transporteur", "Banque", "Imprimeur"].map((nom) => ({ nom, url: `https://exemple.invalid/${nom.toLowerCase()}` }))] }), poser: ensuite(attendre("[data-lien]"), descendre), voir: '[data-lien="Imprimeur"]', montre: "Huit liens, dont un très long. On les range avec les flèches.", vrai: "Des liens ajoutés au fil du temps." },
  { nom: "lien-refuse", ancre, poser: ensuite(attendre("[data-lien]"), lien("Carnet", "javascript:alert(1)"), AJOUTER_LIEN), voir: ".v2-champs--lien .v2-refus", montre: "Une adresse refusée : le texte reste dans le champ.", vrai: "Autre chose qu'une adresse web." },
  { nom: "indisponibles", ancre, depart: () => ({ refus: { "reglages.lire": "berlioz.json est illisible" } }), voir: '.v2-vide[role="alert"]', montre: "Les réglages ne se lisent pas. Reste l'apparence, qui appartient à la fenêtre. La raison n'est pas dite.", vrai: "Le fichier des réglages est abîmé." },
  { nom: "claude-trop-ancien", cas: "claude-ancien", ancre, voir: '[data-harnais="ancien"]', montre: "Claude Code est trop ancien : le bandeau de l'accueil suit sur cet écran. Rien ici ne montre la version.", vrai: "Une version d'avant la 2.1.232." },

  { famille: "Automatisations" },
  { nom: "automatisations", variantes: [SOMBRE, PETIT], ancre: auto, voir: '[data-dernier="abandonne"]', montre: "Trois automatisations : une qui marche, une dont le dernier passage a échoué (la raison est écrite), une en pause.", vrai: "L'onglet Automatisations." },
  { nom: "automatisations-aucune", ancre: auto, depart: () => ({ automatisations: () => [] }), voir: "text=Aucune pour l'instant.", montre: "Aucune : le champ montre une phrase en exemple.", vrai: "Avant la première." },
  { nom: "automatisations-beaucoup", ancre: auto, depart: () => ({ automatisations: (l, g) => [...l, ...[["8h30", 1060], ["10h", 1150], ["14h", 1390], ["18h", 190]].map(([h, dans], i) => ({ ...l[0], slug: `releve-${i}`, phrase: `tous les jours à ${h}, demande à l'agent principal un relevé des commandes en attente et de celles qui ont été expédiées depuis la veille`, en_clair: `Tous les jours à ${h}, écrire à principal : « Fais-moi le relevé des commandes en attente et expédiées. »`, prochain: g.il_y_a(-dans), passages: [{ ...l[0].passages[0], heure: g.il_y_a(1440 - dans), prevu: g.il_y_a(1440 - dans) }] }))] }), poser: ensuite(attendre("[data-automatisation]"), descendre), voir: '[data-automatisation="releve-3"]', montre: "Sept, descendues : chacune prend la même place, qu'elle aille bien ou non.", vrai: "Quelques semaines d'usage." },
  { nom: "automatisation-en-cours", ancre: auto, depart: () => ({ automatisations: (l, g) => l.map((a, i) => (i ? a : { ...a, en_cours: true, passages: [{ heure: g.il_y_a(1), prevu: g.il_y_a(1), reussi: null, pourquoi: null, agent: null }] })) }), voir: '[data-dernier="en-cours"]', montre: "La première passe en ce moment : « Dernier » dit « en cours », « lancer maintenant » attend.", vrai: "Son heure vient d'arriver, l'agent n'a pas encore reçu le texte." },
  { nom: "automatisations-illisibles", ancre: auto, depart: () => ({ refus: { "automatisations.lister": "lecture impossible" } }), voir: '[role="alert"]', montre: "La liste ne se lit pas : la raison seule. On ne peut rien créer non plus.", vrai: "Le service refuse de la rendre." },
  { nom: "automatisations-pas-relues", ancre: auto, poser: ensuite(attendre("[data-automatisation]"), nePlusRelire("automatisations.lister", "automatisations.change")), voir: "text=Ne se relit plus", montre: "La liste était lue, sa relecture échoue : elle reste, et dit de quelle heure elle date.", vrai: "Le service a rendu la première lecture, et refuse la suivante." },

  { famille: "Nouvelle automatisation" },
  { nom: "phrase-ecrite", ancre: auto, poser: ensuite(attendre("[data-automatisation]"), ecrire(PHRASE, "Tous les jours à 18h, demande à l'agent principal le résumé de la veille")), voir: 'button:text-is("Continuer"):enabled', montre: "Une phrase écrite : « Continuer » s'allume. (Vide : image des automatisations.)", vrai: "On tape une phrase." },
  { nom: "phrase-lue", ancre: auto, depart: () => ({ muets: ["automatisations.interpreter"] }), poser: phrase("Tous les jours à 18h, demande à l'agent principal le résumé de la veille"), voir: 'button:text-is("Berlioz lit…")', montre: "Berlioz lit la phrase : le champ et le bouton attendent.", vrai: "Le temps que Claude Code la traduise, quelques secondes au moins." },
  { nom: "phrase-comprise", variantes: [SOMBRE], ancre: auto, poser: phrase("Tous les jours à 18h, demande à l'agent principal le résumé de la veille"), voir: '[data-action="confirmer"]', montre: "Ce que Berlioz a compris, à confirmer ou à corriger. Rien n'est encore créé.", vrai: "Une phrase complète." },
  { nom: "phrase-corrigee", ancre: auto, poser: ensuite(phrase("Tous les jours à 18h, demande à l'agent principal le résumé de la veille"), clic('[data-action="corriger"]')), voir: "[data-compris] [data-correction]", montre: "Corriger : quand, à qui, quel texte.", vrai: "« Corriger »." },
  { nom: "phrase-incomplete", ancre: auto, poser: phrase("Demande-moi le résumé de la veille"), voir: "[data-manque]", montre: "Une phrase qui ne dit ni quand ni à qui : Berlioz le dit et ouvre la correction, sans rien choisir à ta place.", vrai: "Une phrase trop courte." },
  { nom: "phrase-refusee", ancre: auto, depart: () => ({ refus: { "automatisations.interpreter": "aucun harnais ne sait traduire une phrase" } }), poser: phrase("Tous les jours à 18h, demande à l'agent principal le résumé de la veille"), voir: ".v2-refus", montre: "La phrase n'a pas pu être lue : la raison, et la phrase reste.", vrai: "Claude Code est absent, ou n'a pas répondu à temps." },

  { famille: "Modifier et supprimer" },
  { nom: "modifier", ancre: auto, poser: ensuite(attendre(UNE), clic(`${UNE} [data-action="modifier"]`), (p) => p.locator(UNE).getByRole("button", { name: "Annuler" }).scrollIntoViewIfNeeded()), voir: `${UNE} [data-correction]`, montre: "Le même formulaire que « Corriger », à la place des passages.", vrai: "« modifier »." },
  { nom: "supprimer", ancre: auto, poser: ensuite(attendre(UNE), clic(`${UNE} [data-action="supprimer"]`)), voir: '[data-action="supprimer-oui"]', montre: "La demande de confirmation, sur la ligne des gestes. « non » a le clavier.", vrai: "« supprimer »." },

  { famille: "Comptes" },
  { nom: "comptes-rien", variantes: [SOMBRE, PETIT], ancre: comptes, depart: RIEN, voir: EMAILS, montre: "Rien de branché : les deux formulaires sont ouverts.", vrai: "Premier lancement." },
  { nom: "comptes-remplis", ancre: comptes, depart: RIEN, poser: boite, controler: secretsVides, voir: EMAILS, montre: "La boîte remplie, sauf le mot de passe, laissé vide pour l'image.", vrai: "On remplit les champs." },
  { nom: "comptes-essai", ancre: comptes, depart: () => ({ jour: () => ({ agenda: { connecte: false }, emails: { connecte: false } }), muets: ["emails.connecter"] }), poser: envoyerBoite, controler: secretsVides, voir: 'button:text-is("Essai en cours…")', montre: "Berlioz essaie de se connecter. Le mot de passe a déjà quitté le champ.", vrai: "Juste après « Connecter »." },
  { nom: "comptes-refuse", ancre: comptes, depart: RIEN, poser: ensuite(envoyerBoite, attendre(`${EMAILS} .v2-refus`)), controler: secretsVides, voir: `${EMAILS} .v2-refus`, montre: "Refusé : la raison. Le mot de passe est à retaper, le reste est gardé.", vrai: "Un mauvais mot de passe, ou le mot de passe habituel au lieu d'un mot de passe d'application." },
  { nom: "comptes-connectes", ancre: comptes, voir: '[data-branchement="emails"][data-connecte="true"]', montre: "Les deux branchés, avec l'heure de la dernière lecture.", vrai: "Après deux connexions réussies." },
  { nom: "comptes-erreur", ancre: comptes, depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, lu: new Date(Date.now() - 190 * 60000).toISOString(), erreur: "le calendrier ne répond pas pour l'instant (délai dépassé)" } }) }), voir: '[data-action="reconnecter"]', montre: "L'agenda ne se relit plus : la dernière lecture a son heure, « reconnecter » apparaît.", vrai: "Une panne de l'agenda, ou une adresse secrète renouvelée." },
  { nom: "comptes-reconnecter", ancre: comptes, depart: () => ({ jour: (j) => ({ ...j, agenda: { ...j.agenda, lu: new Date(Date.now() - 190 * 60000).toISOString(), erreur: "le calendrier ne répond pas pour l'instant (délai dépassé)" } }) }), poser: clic('[data-action="reconnecter"]'), voir: '[data-connecter="agenda"]', montre: "Reconnecter : le formulaire se rouvre, vide. Aucun bouton ne le referme.", vrai: "« reconnecter »." },
  { nom: "comptes-deconnecter", ancre: comptes, poser: clic('[data-branchement="emails"] [data-action="deconnecter"]'), voir: '[data-action="deconnecter-oui"]', montre: "La demande de confirmation.", vrai: "« déconnecter »." },
  { nom: "comptes-illisibles", ancre: comptes, depart: () => ({ refus: { "aujourdhui.lire": "lecture impossible" } }), voir: '.v2-refus[role="alert"]', montre: "Les branchements ne se lisent pas : la raison, sans formulaire.", vrai: "Le service refuse de les rendre." },

  { famille: "Quand le service ne répond plus" },
  { nom: "service-coupe", ancre, avant: service("absent"), poser: ensuite(attendre("[data-lien]"), jouer("couper")), voir: "[data-coupure]", montre: "Les réglages restent, en gris.", vrai: "Le service s'arrête." },
];

export const manques = [
  "La version de Berlioz et celle de Claude Code : le service les donne, on ne les lit nulle part tant que tout va bien.",
  "Les passages d'avant : le service les garde, seul le dernier est montré.",
  "Refermer « reconnecter » : seule la touche Échap le fait, aucun bouton.",
  "Changer l'adresse d'un compte qui marche : il faut le déconnecter d'abord.",
  "Changer un lien : il faut le retirer, puis l'ajouter à nouveau.",
  "Pourquoi les réglages ne se lisent pas : l'onglet Général dit seulement qu'ils ne sont pas disponibles.",
];
