// Recette de la visite a plusieurs : un agent principal, deux agents de travail dans deux projets, un equipier que l'un
// d'eux allume lui-meme, et des emails. Ce que la vraie fenetre affiche est compare a ce que le service repond au meme
// moment. Quatre agents (modele haiku), deux a trois minutes.
//
//   RECETTE_X=<dossier> node service/recette/visite-equipe.mjs     (RECETTE_X : voir ecran.mjs)
//   RECETTE_SANS_AGENT=1        a blanc : les memes agents, poses eteints sur le disque, avec des messages ecrits d'avance
//   RECETTE_CAPTURES=<dossier>  ou vont les photos, sinon dans le dossier de la recette
//   RECETTE_SABOTAGE=annonces   la page n'entend plus les annonces du service : la recette doit rougir
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMPTE, MOT_DE_PASSE, serveurImap } from "./boite.mjs";
import { fermer, ouvrirEcran, toutArreter } from "./ecran.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";
import { poserReperes } from "./reperes.mjs";
import { COMMUNS, TACHES, aPart, poserAgent, poserMission, poserProjet, servirAgenda, versProjet, visiteur } from "./visiteur.mjs";

const RACINE = lieu("recette-visite-equipe");
aPart(RACINE, import.meta.url);

const SANS_AGENT = process.env.RECETTE_SANS_AGENT === "1";
const SABOTAGE = process.env.RECETTE_SABOTAGE || "";
if (!["", "annonces"].includes(SABOTAGE)) throw new Error("RECETTE_SABOTAGE : annonces");
const DOSSIER = path.join(RACINE, "berlioz");
const CAPTURES = path.resolve(process.env.RECETTE_CAPTURES || path.join(RACINE, "captures"));
const PAGE = path.join(RACINE, "page");
const FENETRE = process.env.BERLIOZ_WINDOW || fileURLToPath(new URL("../../dist-v2", import.meta.url));
const [PROJET, AUTRE] = ["site", "poeme"].map(nommer);
const [P, A, B] = [nommer("principal"), `${PROJET}-1`, `${AUTRE}-1`];
const E = `${A}.relecteur-1`;
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

const ligne = (nom) => `li[data-agent="${nom}"]`;
const REPERES = {
  ...COMMUNS, ...versProjet(PROJET),
  principal: `${ligne(P)} > .rk-flotte-id`, travail: `${ligne(A)} > .rk-flotte-id`, equipier: `${ligne(E)} > .rk-flotte-id`,
  plier: `${ligne(A)} [data-action="plier"]`, resume: `li[data-resume="${A}"]:not([data-pli])`,
  "du-planning": `[data-planning="${A}"] .v2-planning-agent`, carte: `[data-carte="${E}"]`, trait: `[data-trait="${A}>${E}"]`,
  filtre: ".v2-filtre",
};
const SUIVIS = {
  agents: { tous: "li[data-agent]", champs: ["@data-agent", ".rk-flotte-nom", ".v2-ligne-etat"] },
  replies: { tous: "li[data-resume]:not([data-pli])", champs: ["@data-resume", ".v2-resume > span:last-child"] },
  nombre: ["header div:last-child > span > span:first-child"],
  courrier: { tous: "[data-courrier]", champs: [".v2-courrier-tete", ".v2-courrier-texte"] },
  entete: [".v2-fiche h2"], filtre: [".v2-filtre > span"],
  cartes: { tous: "[data-carte]", champs: ["@data-carte", ".rk-graphe-nom", ".v2-puce"] }, traits: { tous: "[data-trait]", champs: ["@data-trait"] },
  planning: { tous: "[data-planning]", champs: ["@data-planning", ".v2-planning-nom", ...["a-faire", "en-cours", "t-attend"].map((c) => `#[data-colonne="${c}"] .v2-carte-tache`), '[data-colonne="fait"]'] },
  projets: { tous: ".v2-projets [data-projet]", champs: ["@data-projet", ".v2-projet-ouvertes"] },
  ouvertes: { tous: "[data-mission]", champs: ["@data-mission", ".v2-mission-titre span"] }, passees: { tous: "[data-passee]", champs: ["@data-passee", ".v2-passee-titre"] },
  "non-lus": ["[data-non-lus]"], emails: { tous: "[data-email]", champs: ["@data-email", ".rk-mail-de", "@data-lu"] }, agenda: { tous: "[data-creneau]", champs: ["@data-creneau"] },
};

const court = (t) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
const rang = (...champs) => champs.join(" ~ ");
const MOTS = { demarre: "Starting", travaille: "Working", "t-attend": "Waiting for you", libre: "Ready", eteint: "Off", interrompu: "Interrupted" };
const allume = (a) => !["eteint", "interrompu"].includes(a.etat);
const nomCourt = (a) => court(a.parent ? a.nom.slice(a.parent.length + 1) : a.nom_affiche || a.nom);
// Sourd aux annonces : la page garde ce qu'elle a lu en s'ouvrant.
const SOURDE = `{ const Avant = window.WebSocket; window.WebSocket = class extends Avant { constructor(...a) { super(...a); this.addEventListener("message", (m) => { if (/"event":"(aujourdhui|agent|courrier|mission)\\.(change|nouveau)"/.test(m.data)) m.stopImmediatePropagation(); }); } }; }`;

async function jouer() {
  const projets = [PROJET, AUTRE].map((p) => path.join(RACINE, "projets", p));
  for (const d of [DOSSIER, CAPTURES]) fs.mkdirSync(d, { recursive: true });
  preparerDossier(path.join(RACINE, "principal"));
  projets.forEach(poserProjet);
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ projects_folder: path.join(RACINE, "projets"), main_agent: { name: P, folder: path.join(RACINE, "principal") } }));
  // Une mission finie, d'un agent qui n'est plus la : la page du projet a un passe.
  poserMission(projets[0], { agent: `${PROJET}-0`, titre: "Mettre les horaires à jour", taches: ["[x] Relever les horaires"], close: true });
  if (SANS_AGENT) {
    const equipiers = [{ nom: E, role: "relecteur", etat: "allume" }];
    const [un, deux] = [poserMission(projets[0], { agent: A, titre: "Relire le README du site", taches: TACHES, equipiers }), poserMission(projets[1], { agent: B, titre: "Écrire un poème", taches: TACHES.slice(1) })];
    poserAgent(DOSSIER, { nom: P, type: "principal", dossier: path.join(RACINE, "principal"), cree: un.quand });
    poserAgent(DOSSIER, { nom: A, type: "travail", dossier: projets[0], projet: PROJET, mission: un.mission, cree: un.quand });
    poserAgent(DOSSIER, { nom: B, type: "travail", dossier: projets[1], projet: AUTRE, mission: deux.mission, cree: deux.quand });
    poserAgent(DOSSIER, { nom: E, type: "equipier", dossier: projets[0], projet: PROJET, parent: A, cree: un.quand });
    const echange = [[P, A, "Sur quoi travailles-tu ?"], [A, P, "Je relis le README du site."], [A, E, "Peux-tu relire README.md ?"], [E, A, "Relu : la deuxième phrase manque d'un verbe."]];
    fs.writeFileSync(path.join(DOSSIER, "messages.jsonl"), echange.map(([de, vers, texte]) => `${JSON.stringify({ time: new Date().toISOString(), from: de, to: vers, start: texte, text: texte, refused: false, delivered: true })}\n`).join(""));
  }
  fs.cpSync(fs.realpathSync(FENETRE), PAGE, { recursive: true });
  poserReperes(PAGE, REPERES, SUIVIS, SABOTAGE ? SOURDE : "");

  console.log("\n1. L'écran virtuel, l'agenda et les emails");
  await ouvrirEcran(verifier);
  b.lancerService({ BERLIOZ_WINDOW: PAGE });
  const f = await b.ouvrirFenetre();
  for (const dossier of projets) await f.demander("projet.creer", { dossier });
  await f.demander("notes.ajouter", { texte: "Appeler le garage" });
  const [calendrier, boite] = [await servirAgenda(), serveurImap()];
  await new Promise((ok) => boite.listen(0, "127.0.0.1", ok));
  await f.demander("agenda.connecter", { adresse: `http://127.0.0.1:${calendrier.address().port}/agenda.ics` });
  const emails = await f.demander("emails.connecter", { hote: "127.0.0.1", port: boite.address().port, identifiant: COMPTE, mot_de_passe: MOT_DE_PASSE });
  verifier(emails.non_lus === 5 && fs.readdirSync(path.join(RACINE, "maison", "keyrings")).length > 0, "agenda et emails d'essai branchés, leurs secrets dans le trousseau d'essai");

  const v = visiteur({ banc: b, dossier: DOSSIER, racine: RACINE, page: PAGE, captures: CAPTURES, fenetre: () => f });
  const { aller, touche, la, photo, voir, fermerFiche, ficheDe, sansErreur, dernier } = v;

  // Ce que la page montre est-il ce que le service repond ? Un etat peut changer entre les deux lectures : elles se
  // refont jusqu'a se rejoindre, cinq secondes au plus. Deux vides ne prouvent rien.
  const pareil = async (quoi, cle, attendu) => {
    let dit, vu;
    for (const limite = Date.now() + 5000; Date.now() < limite; await dors(200)) {
      dit = [await attendu()].flat().sort();
      vu = dernier(cle).split(" | ").filter(Boolean).sort();
      if (dit.length && JSON.stringify(dit) === JSON.stringify(vu)) return verifier(true, `${quoi} : la fenêtre dit comme le service`, dit.join(" | ").slice(0, 400));
    }
    return verifier(false, `${quoi} : la fenêtre dit comme le service`, `\n             fenêtre : ${vu.join(" | ") || "rien"}\n             service : ${dit.join(" | ") || "rien"}`);
  };
  const agents = () => f.demander("agents.lister");
  const missionsOuvertes = async () => (await Promise.all((await agents()).filter((a) => a.mission).map(async (a) => ({ a, m: await f.demander("mission.lire", { agent: a.nom }) })))).filter(({ m }) => m.faits.etat !== "close");
  const accueil = async (plies = false) => {
    await pareil("les agents de l'accueil", "agents", async () => (await agents()).filter((a) => (a.type === "principal" || allume(a) || a.etat === "interrompu") && !(plies && a.parent)).map((a) => rang(a.nom, nomCourt(a), MOTS[a.etat])));
    await pareil("le nombre d'agents allumés", "nombre", async () => String((await agents()).filter(allume).length));
  };
  const jour = async () => {
    const lire = () => f.demander("aujourdhui.lire");
    await pareil("les emails", "emails", async () => (await lire()).emails.derniers.map((m) => rang(court(m.objet), court(m.de), m.lu ? "" : "-")));
    await pareil("les non lus", "non-lus", async () => ` · ${(await lire()).emails.non_lus} unread`);
    await pareil("l'agenda", "agenda", async () => (await lire()).agenda.evenements.map((e) => court(e.titre)));
  };
  const courrier = (nom) => pareil(`les messages de ${nom}`, "courrier", async () => {
    const noms = Object.fromEntries((await agents()).map((a) => [a.nom, a.nom_affiche || a.nom]));
    const dire = (n) => (n === "berlioz" ? "Berlioz" : noms[n] ?? n);
    return (await f.demander("courrier.lister", { agent: nom })).map((l) => rang(court(`${dire(l.de)} →to ${dire(l.vers)}${l.refuse ? "Refused by Berlioz" : l.remis ? "" : "Not delivered"}`), court(l.texte)));
  });
  const graphe = async () => {
    await pareil("les cartes du graphe", "cartes", async () => (await agents()).filter(allume).map((a) => rang(a.nom, nomCourt(a), MOTS[a.etat])));
    await pareil("les traits du graphe", "traits", async () => {
      const la = new Map((await agents()).filter(allume).map((a) => [a.nom, a]));
      const paires = new Set([...la.values()].flatMap((a) => (a.parent ? [`${a.parent}>${a.nom}`] : a.type === "travail" ? [`${P}>${a.nom}`] : [])));
      for (const { de, vers, remis } of await f.demander("courrier.lister")) if (remis && la.has(de) && la.has(vers) && !paires.has(`${de}>${vers}`) && !paires.has(`${vers}>${de}`)) paires.add([de, vers].sort().join(">"));
      return [...paires];
    });
  };
  const planning = () => pareil("le planning", "planning", async () => (await missionsOuvertes()).map(({ a, m }) => {
    const n = (etat) => m.sections.taches.filter((t) => t.etat === etat).length;
    return rang(a.nom, court(a.nom_affiche || a.nom), Math.min(6, n("a-faire")), Math.min(6, n("en-cours")), n("t-attend") || (a.etat === "t-attend" && a.question ? 1 : 0), n("fait") ? `${n("fait")} done` : "");
  }));

  verifier(await v.ouvrir() && await la("accueil"), "fenêtre ouverte sur l'accueil");
  if (!SANS_AGENT) {
    console.log("\n2. Trois agents au travail, et l'équipier que l'un d'eux allume");
    await Promise.all([{ type: "principal" }, { type: "travail", projet: PROJET }, { type: "travail", projet: AUTRE }].map(async (p) => {
      const { nom } = await f.demander("agent.ouvrir", p);
      await f.attacher(nom);
      verifier([P, A, B].includes(nom) && await b.attendrePret(f, nom), "ouvert", nom);
    }));
    await accueil();
    const dire = (nom, texte) => f.demander("agent.ecrire", { nom, texte, entree: true });
    await Promise.all([
      dire(A, "Mission : relire README.md. Écris d'abord dans ta fiche l'objectif et trois tâches : faire relire README.md par un équipier, corriger README.md, vérifier sur un téléphone. Puis allume toi-même un équipier de rôle « relecteur », demande-lui par SendMessage de relire README.md et de te répondre en deux phrases, et attends sa réponse. "
        + "Ensuite corrige README.md et coche ces deux tâches. La troisième reste à faire : je m'en charge. Laisse ton équipier allumé, je veux lui parler."),
      dire(B, "Mission : écrire un poème. Écris d'abord dans ta fiche l'objectif et trois tâches : écrire, relire, choisir le titre. Puis écris douze vers sur la mer dans poeme.md, relis-les, et coche ces deux tâches. Le titre, c'est moi qui le choisis : marque cette tâche comme m'attendant, et finis ton tour en me demandant lequel de deux titres je préfère."),
      dire(P, `Demande à ${A} puis à ${B}, par SendMessage, sur quoi ils travaillent, en une phrase. Attends leurs réponses, puis résume-les-moi en une phrase.`),
    ]);
    verifier(await attendre(() => [P, A, B].every((n) => f.etats(n).includes("travaille")), 15_000), "les trois travaillent");
    await accueil();
    v.prendre("accueil-au-travail");
    verifier(await attendre(() => f.evenements.some((e) => e.event === "agent.change" && e.params.agent.nom === E), 90_000), "l'agent de travail a allumé son équipier", E);
    verifier(await la("equipier", 15_000), "l'équipier est rangé sous son agent");
    await accueil();
    await photo("equipier-deplie");
    await voir("vers-graphe", "graphe", "graphe-au-travail");
    await graphe();
    await aller("vers-accueil", "accueil");

    let depuis = null;
    for (const limite = Date.now() + 150_000; Date.now() < limite; await dors(500)) {
      if ((await agents()).some((a) => ["travaille", "demarre"].includes(a.etat))) depuis = null;
      else if (Date.now() - (depuis ??= Date.now()) > 5000) break;
    }
    verifier(depuis, "tous au repos");
    const courriers = await f.demander("courrier.lister");
    verifier([[P, A], [A, P], [P, B], [B, P], [A, E], [E, A]].every(([de, vers]) => courriers.some((l) => l.de === de && l.vers === vers && l.remis)), "chacun a écrit et reçu une réponse", `${courriers.length} messages`);
  }

  console.log("\n3. L'accueil, son agenda et ses emails");
  await accueil();
  await jour();
  await photo("accueil");
  boite.marquerLu();
  verifier((await f.demander("aujourdhui.relire", { quoi: "emails" })).non_lus === 4, "un email est lu ailleurs");
  await jour();
  await photo("accueil-un-email-lu");
  sansErreur("accueil");
  if (!SANS_AGENT) {
    verifier(await touche("plier") && await la("resume"), "« − » range l'équipier");
    await accueil(true);
    await pareil("la ligne repliée", "replies", () => rang(A, "1 teammate"));
    await photo("equipier-replie");
    verifier(await touche("plier") && await la("equipier"), "« + » le ressort");
    await accueil();
    await photo("equipier-ressorti");
    sansErreur("replier");
  }

  console.log("\n4. Les fiches et leurs messages");
  await ficheDe("principal", ["courrier"]);
  await courrier(P);
  await fermerFiche();
  if (SANS_AGENT) await aller("vers-planning", "planning");
  await ficheDe(SANS_AGENT ? "du-planning" : "travail", ["terminal", "mission", "courrier", "capot"]);
  await aller("vers-courrier", "courrier");
  await courrier(A);
  if (!SANS_AGENT) {
    await fermerFiche();
    await ficheDe("equipier", ["terminal", "courrier", "capot"]);
    await aller("vers-courrier", "courrier");
    await courrier(E);
  }
  await fermerFiche();

  console.log("\n5. Le graphe");
  await voir("vers-graphe", "graphe", "graphe");
  if (!SANS_AGENT) {
    await graphe();
    verifier(await aller("trait", "filtre"), "un clic sur un trait ouvre l'échange de ses deux agents", dernier("filtre"));
    await pareil("l'échange du trait", "courrier", async () => (await f.demander("courrier.lister", { agent: E })).filter((l) => [l.de, l.vers].includes(A)).map((l) => rang(court(`${l.de} →to ${l.vers}${l.refuse ? "Refused by Berlioz" : l.remis ? "" : "Not delivered"}`), court(l.texte))));
    await photo("graphe-echange");
    await fermerFiche();
    verifier(await aller("carte", "fiche"), "un clic sur la carte de l'équipier ouvre sa fiche", dernier("entete"));
    await photo("graphe-fiche-equipier");
    await fermerFiche();
    sansErreur("graphe, fiches");
  }

  console.log("\n6. Le planning et les projets");
  await voir("vers-planning", "planning", "planning");
  await planning();
  await voir("vers-projets", "projets", "projets");
  await pareil("les projets", "projets", async () => (await f.demander("projets.lister")).map((p) => rang(p.nom, p.missions_ouvertes ? `${p.missions_ouvertes} open mission${p.missions_ouvertes > 1 ? "s" : ""}` : "No open mission")));
  await voir("vers-projet", "projet", "projet");
  const missions = async (close) => (await f.demander("projet.lire", { nom: PROJET })).missions.filter((m) => (m.etat === "close") === close).map((m) => rang(m.agent, court(m.titre)));
  await pareil("ses missions ouvertes", "ouvertes", () => missions(false));
  await pareil("ses missions passées", "passees", () => missions(true));

  verifier(await fermer(), "fenêtre fermée");
  console.log(`\n     jauge : ${JSON.stringify(f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.quota)?.params.quota)}`);
  for (const quoi of ["agenda", "emails"]) await f.demander(`${quoi}.deconnecter`);
  calendrier.close();
  boite.close();
  f.ws.close();
  console.log(`     ${fs.readdirSync(CAPTURES).length} captures dans ${CAPTURES}`);
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    await toutArreter(verifier);
  }
}, 480_000);
