// Les états du graphe (voir accueil.mjs pour la forme d'un état).
import { HEURE, jouer, service } from "../photo.mjs";

const SOMBRE = "sombre", PETIT = "1024x720";
const ancre = "graphe";
const carte = (nom) => `[data-carte="${nom}"]`;
const trait = (cle) => async (page) => {
  await page.locator(`[data-trait="${cle}"]`).focus();
  await page.keyboard.press("Enter");
  await page.locator("[data-fiche]").waitFor();
};
const passer = (ms) => async (page) => {
  await page.locator(carte("boutique-5")).waitFor();
  await jouer("message", "boutique-5", "boutique-5.relecteur-1")(page);
  await page.clock.setFixedTime(HEURE.getTime() + ms);
  await page.waitForTimeout(300);
};
const molette = (cran, fois) => async (page) => {
  await page.locator(carte("boutique-5")).hover();
  for (let i = 0; i < fois; i++) await page.mouse.wheel(0, cran);
};

export const titre = "Graphe";
export const etats = [
  { nom: "rempli", variantes: [SOMBRE, PETIT], ancre, voir: carte("boutique-5"), montre: "Une carte par agent allumé, un trait vers celui qui l'a ouvert ou avec qui il échange. Trait en pointillé : aucun message depuis une minute.", vrai: "Un clic sur « Graphe »." },
  { nom: "aucun-agent", ancre, depart: () => ({ agents: () => [], missions: () => ({}) }), voir: ".v2-graphe .v2-vide", montre: "Aucun agent allumé : une phrase, pas de bouton.", vrai: "Le premier lancement, ou tout est éteint." },
  { nom: "principal-seul", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal") }), voir: carte("principal"), montre: "L'agent principal, seul.", vrai: "Aucun agent de travail." },
  { nom: "agent-et-equipiers", ancre, depart: () => ({ agents: (l, fiche, g) => [...l.filter((a) => a.type === "principal" || a.nom.startsWith("boutique-5")).map((a) => ({ ...a, attend: null })), fiche("boutique-5.testeur-1", { type: "equipier", parent: "boutique-5", projet: "boutique", etat: "demarre", depuis: g.il_y_a(0), jauge: null })] }), voir: carte("boutique-5.testeur-1"), montre: "Un agent et ses trois équipiers, rangés sous lui. Le dernier démarre.", vrai: "Un agent de travail qui s'entoure." },
  { nom: "agent-qui-attend", ancre, depart: () => ({ agents: (l) => l.filter((a) => ["principal", "boutique-5", "boutique-5.relecteur-1"].includes(a.nom)) }), voir: carte("boutique-5.relecteur-1"), montre: "boutique-5 attend relecteur-1, mais le graphe ne le dit pas : les deux cartes disent « Travaille ».", vrai: "Un agent attend la réponse de son équipier." },
  { nom: "t-attend", ancre, depart: () => ({ agents: (l) => l.filter((a) => ["principal", "vitrine-2", "rapport-1"].includes(a.nom)) }), voir: `${carte("vitrine-2")} [data-etat="t-attend"]`, montre: "Un agent qui t'attend. rapport-1, dont la mission est interrompue, n'a pas de carte.", vrai: "Un agent pose une question ; un autre s'est arrêté tout seul." },
  { nom: "message-qui-passe", anime: true, ancre, poser: passer(1100), voir: "[data-carre]", montre: "Un message passe : un carré avance le long du trait, qui devient plein.", vrai: "Un agent écrit à un autre." },
  { nom: "message-passe", ancre, poser: passer(20_000), voir: '[data-trait="boutique-5>boutique-5.relecteur-1"][data-plein]', montre: "Le trait reste plein une minute après le message.", vrai: "Dans la minute qui suit un message." },
  { nom: "courrier", ancre, poser: trait("boutique-5>boutique-5.maquettiste-1"), voir: ".v2-panneau", montre: "Le courrier entre deux agents, ouvert dans la fiche de l'équipier.", vrai: "Un clic sur le trait." },
  { nom: "courrier-vide", ancre, poser: trait("principal>travail-3"), voir: "text=Aucun message pour l'instant.", montre: "Les deux agents ne se sont rien écrit.", vrai: "Un clic sur le trait d'un agent neuf." },
  { nom: "quinze-agents", variantes: [PETIT], ancre, depart: () => ({ agents: (l, fiche, g) => [...l.filter((a) => !["eteint", "interrompu"].includes(a.etat)), ...["vitrine-3", "application-2", "rapport-2", "atelier-1"].map((nom, i) => fiche(nom, { projet: nom.slice(0, -2), etat: i % 2 ? "travaille" : "libre", depuis: g.il_y_a(9 + i) })), ...["application-1.testeur-1", "application-1.relecteur-1", "vitrine-2.redacteur-1", "rapport-2.relecteur-1"].map((nom, i) => fiche(nom, { type: "equipier", parent: nom.split(".")[0], etat: i % 2 ? "libre" : "travaille", depuis: g.il_y_a(5 + i) }))] }), voir: carte("principal"), montre: "Quinze agents. Les cartes ne descendent pas sous une taille lisible : ce qui dépasse sort du cadre, sans que rien le dise.", vrai: "Une grosse journée." },
  { nom: "carte-deplacee", ancre, poser: async (p) => { const b = await p.locator(carte("travail-3")).boundingBox(); await p.mouse.move(b.x + 100, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 60, b.y + 260, { steps: 6 }); await p.mouse.up(); }, voir: '[data-action="recentrer"]', montre: "Une carte déplacée à la main garde sa place. « Tout voir » apparaît. Elle peut en recouvrir une autre, et son trait passe derrière les cartes.", vrai: "Glisser une carte." },
  { nom: "zoom-avant", ancre, poser: molette(-100, 6), voir: '[data-action="recentrer"]', montre: "La vue rapprochée.", vrai: "La molette vers le haut." },
  { nom: "zoom-arriere", ancre, poser: molette(100, 20), voir: '[data-action="recentrer"]', montre: "La vue au plus loin.", vrai: "La molette vers le bas." },
  { nom: "avec-fiche", variantes: [PETIT], ancre, poser: async (p) => { await p.locator(carte("boutique-5")).click(); await p.locator('[data-fiche="boutique-5"] .xterm-rows').waitFor(); }, voir: '[data-fiche="boutique-5"]', montre: "Une fiche ouverte à côté.", vrai: "Un clic sur une carte." },
  { nom: "service-coupe", ancre, avant: service("absent"), poser: async (p) => { await p.locator(carte("boutique-5")).waitFor(); await jouer("couper")(p); }, voir: "[data-coupure]", montre: "Le service ne répond plus : les cartes restent, en gris.", vrai: "Le service s'arrête." },
];
export const manques = [
  "Une mission interrompue : son agent n'a pas de carte, alors que c'est lui qui demande un geste.",
  "Un agent qui en attend un autre : ni les cartes ni le trait ne le disent.",
  "Un message refusé par Berlioz ou resté en route : rien ne se voit, seul un message arrivé fait passer un carré.",
  "Remettre les cartes à leur place : « Tout voir » recadre, il ne range pas.",
  "La carte de l'agent dont la fiche est ouverte : rien ne la marque.",
  "Les places des cartes qui ne se lisent pas : elles reprennent leur place d'origine, sans un mot.",
  "Agent ouvert hors de Berlioz (`origine: externe`) : rien ne le prévoit.",
];
