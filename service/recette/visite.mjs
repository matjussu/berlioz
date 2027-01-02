// Recette de la visite : la vraie coque sur le vrai service, chaque ecran ouvert d'un vrai clic et photographie, et les
// boutons qui reglent une erreur presses pour de vrai. Un seul agent (modele haiku, un tour), environ une minute.
//
//   RECETTE_X=<dossier> node service/recette/visite.mjs            (RECETTE_X : voir ecran.mjs)
//   RECETTE_SANS_AGENT=1                                           a blanc : sans agent, et sans les gestes qui en veulent un
//   RECETTE_CAPTURES=<dossier>                                     ou vont les photos, sinon dans le dossier de la recette
//
// L'agenda est servi par cette machine, et son adresse va dans un trousseau d'essai (gnome-keyring), dans une session a
// part : ni les comptes, ni le trousseau, ni le bureau de l'utilisateur ne sont touches.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fermer, ouvrirEcran, toutArreter } from "./ecran.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";
import { poserReperes } from "./reperes.mjs";
import { COMMUNS, TACHES, aPart, deux, poserAgent, poserMission, poserProjet, servirAgenda, versProjet, visiteur } from "./visiteur.mjs";

const RACINE = lieu("recette-visite");
const DOSSIER = path.join(RACINE, "berlioz");

aPart(RACINE, import.meta.url);

const SANS_AGENT = process.env.RECETTE_SANS_AGENT === "1";
const CAPTURES = path.resolve(process.env.RECETTE_CAPTURES || path.join(RACINE, "captures"));
const FENETRE = process.env.BERLIOZ_FENETRE || fileURLToPath(new URL("../../dist-v2", import.meta.url));
const PAGE = path.join(RACINE, "page"); // FENETRE, et ses reperes
const PRINCIPAL = nommer("principal"), TRAVAIL = nommer("site-1"), PROJET = nommer("site");
const NOTES = path.join(DOSSIER, "notes.json");
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const lire = (f) => fs.readFileSync(f, "utf8");
const json = (f) => { try { return JSON.parse(lire(f)); } catch { return null; } };
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pidAgent = (nom) => json(path.join(DOSSIER, "agents", nom, "programme.json"))?.pid;

const ligne = (nom) => `li[data-agent="${nom}"]`;
const REPERES = {
  ...COMMUNS, ...versProjet(PROJET),
  principal: `${ligne(PRINCIPAL)} > button`, travail: `[data-planning="${TRAVAIL}"] .v2-planning-agent`,
  eteindre: '.v2-gestes [data-action="basculer"]', rallumer: `${ligne(PRINCIPAL)} [data-action="rallumer"]`,
  theme: '[data-action="basculer-theme"]', sombre: '[data-action="basculer-theme"][data-mode="sombre"]',
  note: '[aria-label="Notes"] [data-note]', "notes-absentes": '[aria-label="Notes"] .v2-notes-absentes', "reparer-notes": '[aria-label="Notes"] [data-action="reparer"]', demandee: '[aria-label="Notes"] [data-reparation]',
  abimes: "[data-abimes]", "voir-fichier": '[data-abimes] [data-action="voir-fichier"]', lecture: "dialog[data-lecture]",
  relire: '[data-action="reessayer"]',
};
const SUIVIS = {
  ligne: [ligne(PRINCIPAL), "data-etat", "data-courant"], eteindre: ['.v2-gestes [data-action="basculer"]'],
  lecture: ["dialog[data-lecture] pre"], agenda: [".v2-jour-erreur"], notes: ['[aria-label="Notes"]'],
};

const jour = new Date();

async function jouer() {
  const projet = path.join(RACINE, "projets", PROJET);
  for (const d of [DOSSIER, CAPTURES]) fs.mkdirSync(d, { recursive: true });
  preparerDossier(path.join(RACINE, "principal"));
  poserProjet(projet);
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets"), principal: { nom: PRINCIPAL, dossier: path.join(RACINE, "principal") } }));
  // De quoi remplir le planning, le projet et l'onglet « Mission », que l'agent principal n'a pas, sans allumer un deuxieme agent.
  const { mission, quand } = poserMission(projet, { agent: TRAVAIL, titre: "Refaire la page d'accueil du site", taches: TACHES });
  poserAgent(DOSSIER, { nom: TRAVAIL, type: "travail", dossier: projet, projet: PROJET, mission, cree: quand });
  fs.cpSync(fs.realpathSync(FENETRE), PAGE, { recursive: true });
  poserReperes(PAGE, REPERES, SUIVIS);

  console.log("\n1. L'écran virtuel, le service et de quoi remplir les écrans");
  await ouvrirEcran(verifier);
  const env = { BERLIOZ_FENETRE: PAGE };
  b.lancerService(env);
  let f = await b.ouvrirFenetre();
  await f.demander("projet.creer", { dossier: projet });
  await f.demander("notes.ajouter", { texte: "Appeler le garage" });
  const notes = json(NOTES);
  const heure = `${deux((jour.getHours() + 12) % 24)}:30`; // loin : elle ne part pas pendant la recette
  const auto = await f.demander("automatisations.creer", { nom: "point du matin", phrase: `Tous les jours à ${heure}, demande ce qui a changé depuis hier`, horaire: { type: "daily", heure }, cible: { nouvel_agent: { projet: PROJET } }, texte: "Dis-moi ce qui a changé depuis hier" });
  const calendrier = await servirAgenda();
  const agenda = await f.demander("agenda.connecter", { adresse: `http://127.0.0.1:${calendrier.address().port}/agenda.ics` });
  verifier(agenda.evenements.length === 3 && fs.readdirSync(path.join(RACINE, "maison", "keyrings")).length > 0, "agenda d'essai branché, son adresse dans le trousseau d'essai");
  if (!SANS_AGENT) {
    await f.demander("agent.ouvrir", { type: "principal" });
    await f.attacher(PRINCIPAL);
    verifier(await b.attendrePret(f, PRINCIPAL), "un vrai agent principal allumé", PRINCIPAL);
  }

  const v = visiteur({ banc: b, dossier: DOSSIER, racine: RACINE, page: PAGE, captures: CAPTURES, fenetre: () => f });
  const { ouvrir, erreurs, sansErreur, aller, touche, la, photo, voir, fermerFiche, ficheDe, dernier, suivis } = v;

  console.log("\n2. Chaque écran, d'un clic");
  verifier(await ouvrir() && await la("accueil"), "fenêtre ouverte sur l'accueil");
  verifier(await la("note"), "la note est là");
  await photo("accueil");
  sansErreur("accueil");
  if (!SANS_AGENT) {
    await ficheDe("principal", ["courrier", "capot", "terminal"]);
    await fermerFiche();
  }
  await voir("vers-planning", "planning", "planning");
  // L'accueil ne montre pas un agent de travail eteint : sa fiche s'ouvre d'ici.
  await ficheDe("travail", ["terminal", "mission", "courrier", "capot"]);
  await fermerFiche();
  for (const e of ["graphe", "projets"]) await voir(`vers-${e}`, e, e);
  await voir("vers-projet", "projet", "projet");
  await voir("vers-reglages", "reglages", "reglages-general");
  for (const o of ["automatisations", "comptes"]) await voir(`vers-${o}`, o, `reglages-${o}`);

  console.log("\n   En sombre");
  verifier(await aller("theme", "sombre"), "le bouton de la barre passe en sombre");
  await voir("vers-general", "general", "reglages-general", "-sombre");
  await voir("vers-accueil", "accueil", "accueil", "-sombre");
  if (SANS_AGENT) await voir("vers-planning", "planning", "planning", "-sombre");
  await ficheDe(SANS_AGENT ? "travail" : "principal", [SANS_AGENT ? "mission" : "terminal"], "-sombre");
  await fermerFiche();
  verifier(await touche("theme") && await attendre(() => !v.ici("sombre"), 3000), "et revient en clair");
  if (SANS_AGENT) await aller("vers-accueil", "accueil");

  console.log("\n3. Un agenda en erreur, et « Retry »");
  calendrier.repond = 503;
  await f.demander("aujourdhui.relire", { quoi: "agenda" });
  verifier(await la("relire"), "l'erreur est dite, avec son bouton", dernier("agenda"));
  await photo("agenda-en-erreur");
  await touche("relire");
  await dors(1500);
  verifier(await la("relire"), "« Retry » pendant la panne : l'erreur reste", dernier("agenda"));
  calendrier.repond = null;
  verifier(await touche("relire") && await attendre(() => dernier("agenda") === "", 8000), "« Retry » une fois revenu : l'erreur part");
  sansErreur("agenda");

  if (SANS_AGENT) console.log("\n4. Éteindre, rallumer : pas joués, sans agent");
  else {
    console.log("\n4. Éteindre l'agent principal depuis sa fiche, le rallumer depuis sa ligne");
    const pid = pidAgent(PRINCIPAL);
    verifier(await aller("principal", "fiche") && await touche("eteindre") && await attendre(() => dernier("eteindre") === "Turn off?", 3000), "« Turn off » demande d'abord confirmation");
    await photo("eteindre-confirmer");
    await touche("eteindre");
    verifier(await attendre(() => !vit(pid) && f.etats(PRINCIPAL).at(-1) === "eteint", 20_000), "l'agent s'est éteint pour de vrai", `programme ${pid}`);
    await fermerFiche();
    verifier(await la("rallumer"), "sa ligne propose « Turn on »");
    await photo("principal-eteint");
    const avant = b.signaux(PRINCIPAL).length;
    await touche("rallumer");
    await dors(300);
    v.prendre("principal-demarre");
    verifier(await b.attendrePret(f, PRINCIPAL, avant) && vit(pidAgent(PRINCIPAL)) && pidAgent(PRINCIPAL) !== pid, "il est revenu pour de vrai", `programme ${pidAgent(PRINCIPAL)}`);
    await attendre(() => dernier("ligne").endsWith("/arrive"), 10_000);
    await dors(1500);
    const etats = suivis("ligne").filter(Boolean);
    verifier(["eteint/extinction", "eteint/eteint", "demarre/demarre"].every((e) => etats.includes(e)) && etats.some((e) => e.endsWith("/arrive")), "sa ligne est passée par ses états", etats.join(" puis "));
    sansErreur("éteindre et rallumer");

  }

  console.log("\n5. Des notes abîmées, et « Ask … to repair it »");
  const abimees = lire(NOTES).replace(/\]\s*$/, "");
  fs.writeFileSync(NOTES, abimees);
  await f.demander("notes.lister").catch(() => {});
  // Constate, pas exige : le 02/01/2027, une fenetre deja ouverte garde ses anciennes notes et ne dit rien.
  console.log(`     fenêtre déjà ouverte : ${await la("reparer-notes", 3000) ? "elle le dit" : "elle montre encore les anciennes notes, sans rien dire"}`);
  verifier(await fermer() && await ouvrir(), "fenêtre rouverte");
  verifier(await la("reparer-notes"), "le bloc des notes le dit", dernier("notes"));
  await photo("notes-abimees");
  if (SANS_AGENT) {
    console.log("     demande pas jouée, sans agent");
    fs.writeFileSync(NOTES, JSON.stringify(notes, null, 2));
  } else {
    const debut = b.signaux(PRINCIPAL).length;
    const suite = () => b.signaux(PRINCIPAL).slice(debut);
    await touche("reparer-notes");
    const partie = await attendre(() => suite().some((s) => s.signal === "message" && s.auteur === "utilisateur"), 10_000);
    if (verifier(partie, "la demande arrive au principal")) {
      verifier(await la("demandee"), "la page dit qu'elle est partie", dernier("notes"));
      await photo("notes-demandees");
      const fini = await attendre(() => suite().find((s) => ["fin-de-tour", "tour-coupe", "demande"].includes(s.signal)), 90_000);
      verifier(fini?.signal === "fin-de-tour", "il finit sans demander de permission", (fini?.question ?? fini?.reponse ?? "rien").slice(0, 200));
      verifier(await la("note") && JSON.stringify(json(NOTES)) === JSON.stringify(notes), "les notes reviennent dans la fenêtre, sans redémarrage", dernier("notes"));
      verifier(fs.existsSync(`${NOTES}.copie`) && lire(`${NOTES}.copie`) === abimees, "l'original abîmé est gardé à côté");
      await photo("notes-reparees");
    }
    console.log(`     jauge : ${JSON.stringify(f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.quota)?.params.quota)}`);
  }
  sansErreur("notes");

  console.log("\n6. Une automatisation abîmée, trouvée au démarrage");
  verifier(await fermer(), "fenêtre fermée");
  b.service.kill("SIGTERM");
  await b.service.sorti;
  const abimee = path.join(DOSSIER, "automatisations", `${auto.slug}.json`);
  const contenu = lire(abimee).replace('"horaire": {', '"horaire": ');
  fs.writeFileSync(abimee, contenu);
  b.lancerService(env);
  f = await b.ouvrirFenetre();
  verifier(await ouvrir() && await la("abimes"), "trouvée au démarrage, le bandeau le dit");
  await photo("automatisation-abimee");
  verifier(await aller("voir-fichier", "lecture"), "« Show the file » ouvre le lecteur");
  verifier(await attendre(() => dernier("lecture") === contenu.slice(0, 4000), 5000), "avec le contenu du fichier", dernier("lecture").replace(/\s+/g, " ").slice(0, 120));
  await photo("lecteur");
  sansErreur("lecteur");
  verifier(await fermer(), "fenêtre fermée");

  console.log("\n7. Témoin : une page qui se trompe est vue");
  poserReperes(PAGE, REPERES, SUIVIS, 'setTimeout(() => { throw new Error("sabotage un"); }, 500); Promise.reject(new Error("sabotage deux")); addEventListener("load", () => { const i = new Image(); i.src = "/absente.svg"; document.body.append(i); });');
  verifier(await ouvrir() && await attendre(() => erreurs().length >= 3, 8000), "une erreur, une promesse refusée et une image absente remontent", erreurs().join(" ; "));
  verifier(await fermer(), "fenêtre fermée");
  await f.demander("agenda.deconnecter");
  calendrier.close();
  f.ws.close();
  console.log(`\n     ${fs.readdirSync(CAPTURES).length} captures dans ${CAPTURES}`);
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    await toutArreter(verifier);
  }
}, 400_000);
