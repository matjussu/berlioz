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
  await page.locator(carte("shop-5")).waitFor();
  await jouer("message", "shop-5", "shop-5.reviewer-1")(page);
  await page.clock.setFixedTime(HEURE.getTime() + ms);
  await page.waitForTimeout(300);
};
const molette = (cran, fois) => async (page) => {
  await page.locator(carte("shop-5")).hover();
  for (let i = 0; i < fois; i++) await page.mouse.wheel(0, cran);
};

export const titre = "Graphe";
export const etats = [
  { nom: "rempli", variantes: [SOMBRE, PETIT], ancre, voir: carte("shop-5"), montre: "Une carte par agent allumé, un trait plein vers celui qui l'a ouvert ou avec qui il échange. Gris : aucun message depuis une minute.", vrai: "Un clic sur « Graph »." },
  { nom: "aucun-agent", ancre, depart: () => ({ agents: () => [], missions: () => ({}) }), voir: ".v2-graphe .v2-vide", montre: "Aucun agent allumé : une phrase, pas de bouton.", vrai: "Le premier lancement, ou tout est éteint." },
  { nom: "principal-seul", ancre, depart: () => ({ agents: (l) => l.filter((a) => a.type === "principal") }), voir: carte("main-agent"), montre: "L'agent principal, seul.", vrai: "Aucun agent de travail." },
  { nom: "agent-et-equipiers", ancre, depart: () => ({ agents: (l, fiche, g) => [...l.filter((a) => a.type === "principal" || a.nom.startsWith("shop-5")).map((a) => ({ ...a, attend: null })), fiche("shop-5.tester-1", { type: "equipier", parent: "shop-5", projet: "shop", etat: "demarre", depuis: g.il_y_a(0), jauge: null })] }), voir: carte("shop-5.tester-1"), montre: "Un agent et ses trois équipiers, rangés sous lui. Le dernier démarre.", vrai: "Un agent de travail qui s'entoure." },
  { nom: "agent-qui-attend", ancre, depart: () => ({ agents: (l) => l.filter((a) => ["main-agent", "shop-5", "shop-5.reviewer-1"].includes(a.nom)) }), voir: carte("shop-5.reviewer-1"), montre: "shop-5 attend reviewer-1, mais le graphe ne le dit pas : les deux cartes disent « Working ».", vrai: "Un agent attend la réponse de son équipier." },
  { nom: "t-attend", ancre, depart: () => ({ agents: (l) => l.filter((a) => ["main-agent", "website-2", "report-1"].includes(a.nom)) }), voir: `${carte("website-2")} [data-etat="t-attend"]`, montre: "Un agent qui t'attend. report-1, dont la mission est interrompue, n'a pas de carte.", vrai: "Un agent pose une question ; un autre s'est arrêté tout seul." },
  { nom: "persistants", cas: "persistants", variantes: [SOMBRE, PETIT], ancre, voir: carte("communication"), montre: "Les agents que l'on garde, sur le rang du principal. Un trait entre deux d'entre eux, ou vers un agent de travail, seulement s'ils se sont écrit depuis 24 heures : en tirets, un carré creux à chaque bout, quand la hiérarchie est en trait plein.", vrai: "Des agents permanents allumés, dont deux se sont écrit." },
  { nom: "persistants-courrier", cas: "persistants", ancre, poser: trait("communication>production"), voir: ".v2-courrier", montre: "Leurs messages.", vrai: "Un clic sur leur trait." },
  { nom: "message-qui-passe", anime: true, ancre, poser: passer(1100), voir: "[data-carre]", montre: "Un message passe : un carré avance le long du trait, qui passe à l'encre et s'épaissit.", vrai: "Un agent écrit à un autre." },
  { nom: "message-passe", ancre, poser: passer(20_000), voir: '[data-trait="shop-5>shop-5.reviewer-1"][data-plein]', montre: "Le trait garde son encre une minute après le message.", vrai: "Dans la minute qui suit un message." },
  { nom: "courrier", ancre, poser: trait("shop-5>shop-5.designer-1"), voir: ".v2-panneau", montre: "Le courrier entre deux agents, ouvert dans la fiche de l'équipier.", vrai: "Un clic sur le trait." },
  { nom: "courrier-vide", ancre, poser: trait("main-agent>work-3"), voir: "text=No messages yet.", montre: "Les deux agents ne se sont rien écrit.", vrai: "Un clic sur le trait d'un agent neuf." },
  { nom: "quinze-agents", variantes: [PETIT], ancre, depart: () => ({ agents: (l, fiche, g) => [...l.filter((a) => !["eteint", "interrompu"].includes(a.etat)), ...["website-3", "app-2", "report-2", "workshop-1"].map((nom, i) => fiche(nom, { projet: nom.slice(0, -2), etat: i % 2 ? "travaille" : "libre", depuis: g.il_y_a(9 + i) })), ...["app-1.tester-1", "app-1.reviewer-1", "website-2.writer-1", "report-2.reviewer-1"].map((nom, i) => fiche(nom, { type: "equipier", parent: nom.split(".")[0], etat: i % 2 ? "libre" : "travaille", depuis: g.il_y_a(5 + i) }))] }), voir: carte("main-agent"), montre: "Quinze agents. Les cartes ne descendent pas sous une taille lisible : ce qui dépasse sort du cadre, sans que rien le dise.", vrai: "Une grosse journée." },
  { nom: "carte-deplacee", ancre, poser: async (p) => { const b = await p.locator(carte("work-3")).boundingBox(); await p.mouse.move(b.x + 100, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 60, b.y + 260, { steps: 6 }); await p.mouse.up(); }, voir: '[data-action="recentrer"]', montre: "Une carte déplacée à la main garde sa place. « Show all » apparaît. Elle peut en recouvrir une autre, et son trait passe derrière les cartes.", vrai: "Glisser une carte." },
  { nom: "zoom-avant", ancre, poser: molette(-100, 6), voir: '[data-action="recentrer"]', montre: "La vue rapprochée.", vrai: "La molette vers le haut." },
  { nom: "zoom-arriere", ancre, poser: molette(100, 20), voir: '[data-action="recentrer"]', montre: "La vue au plus loin.", vrai: "La molette vers le bas." },
  { nom: "avec-fiche", variantes: [SOMBRE, PETIT], ancre, poser: async (p) => { await p.locator(carte("shop-5")).click(); await p.locator('[data-fiche="shop-5"] .xterm-rows').waitFor(); }, voir: '[data-fiche="shop-5"]', montre: "La fiche vient par-dessus le graphe, qui ne bouge pas : la carte ouverte, marquée, est déjà en vue.", vrai: "Un clic sur une carte." },
  { nom: "avec-fiche-dessous", variantes: [PETIT], ancre, poser: async (p) => { await p.locator(carte("work-3")).click(); await p.locator('[data-fiche="work-3"] .xterm-rows').waitFor(); }, voir: `${carte("work-3")}[data-lue]`, montre: "La carte ouverte tombait sous la fiche : la vue a glissé, juste assez pour la montrer. Elle revient à la fermeture.", vrai: "Un clic sur une carte de droite." },
  { nom: "service-coupe", ancre, avant: service("absent"), poser: async (p) => { await p.locator(carte("shop-5")).waitFor(); await jouer("couper")(p); }, voir: "[data-coupure]", montre: "Le service ne répond plus : les cartes restent, en gris.", vrai: "Le service s'arrête." },
];
export const manques = [
  "Une mission interrompue : son agent n'a pas de carte, alors que c'est lui qui demande un geste.",
  "Un agent qui en attend un autre : ni les cartes ni le trait ne le disent.",
  "Un message refusé par Berlioz ou resté en route : rien ne se voit, seul un message arrivé fait passer un carré.",
  "Remettre les cartes à leur place : « Show all » recadre, il ne range pas.",
  "Les places des cartes qui ne se lisent pas : elles reprennent leur place d'origine, sans un mot.",
  "Agent ouvert hors de Berlioz (`origine: externe`) : rien ne le prévoit.",
];
