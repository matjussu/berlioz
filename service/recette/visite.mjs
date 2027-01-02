// Recette de la visite : la vraie coque sur le vrai service, chaque ecran ouvert d'un vrai clic et photographie, et les
// boutons qui reglent une erreur presses pour de vrai. Un seul agent (modele haiku, un tour), environ une minute.
//
//   RECETTE_X=<dossier> node service/recette/visite.mjs            (RECETTE_X : voir ecran.mjs)
//   RECETTE_SANS_AGENT=1                                           a blanc : sans agent, et sans les gestes qui en veulent un
//   RECETTE_CAPTURES=<dossier>                                     ou vont les photos, sinon dans le dossier de la recette
//
// L'agenda est servi par cette machine, et son adresse va dans un trousseau d'essai (gnome-keyring), dans une session a
// part : ni les comptes, ni le trousseau, ni le bureau de l'utilisateur ne sont touches.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { branchees, capturer, envX, fermer, lancer, ouvrirEcran, toutArreter, vues, xdo } from "./ecran.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, poserLanceur, preparerDossier } from "./outils.mjs";
import { ici, journal, poserReperes, repere, toucher } from "./reperes.mjs";

const RACINE = lieu("recette-visite");
const DOSSIER = path.join(RACINE, "berlioz");

// Le bus et le trousseau d'essai. Eux seuls recoivent un autre dossier personnel : un agent qui l'aurait ne trouverait
// plus son compte, et Claude Code pourrait y poser une mise a jour.
if (process.env.RECETTE_A_PART !== "1") {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of ["run", "maison"]) fs.mkdirSync(path.join(RACINE, d), { recursive: true, mode: 0o700 });
  const env = { ...process.env, RECETTE_A_PART: "1", XDG_RUNTIME_DIR: path.join(RACINE, "run"), HOME: path.join(RACINE, "maison"), XDG_DATA_HOME: path.join(RACINE, "maison"), VRAI_HOME: process.env.HOME, VRAI_RUN: process.env.XDG_RUNTIME_DIR ?? "" };
  for (const n of ["DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete env[n];
  const r = spawnSync("dbus-run-session", ["--", "sh", "-c",
    'printf essai | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; unset XDG_DATA_HOME; HOME="$VRAI_HOME" XDG_RUNTIME_DIR="$VRAI_RUN" exec "$0" "$1"', process.execPath, fileURLToPath(import.meta.url)], { env, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const SANS_AGENT = process.env.RECETTE_SANS_AGENT === "1";
const CAPTURES = path.resolve(process.env.RECETTE_CAPTURES || path.join(RACINE, "captures"));
const COQUE = fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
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

const ECRANS = ["accueil", "planning", "graphe", "projets", "reglages"];
const ligne = (nom) => `li[data-agent="${nom}"]`;
const REPERES = {
  ...Object.fromEntries(ECRANS.flatMap((p) => [[`vers-${p}`, `nav [data-page="${p}"]`], [p, `main[data-surface="${p}"]`]])),
  "vers-projet": `button[data-projet="${PROJET}"]`, projet: `main[data-surface="projet"][data-projet="${PROJET}"]`,
  ...Object.fromEntries(["general", "automatisations", "comptes"].flatMap((o) => [[`vers-${o}`, `button[data-onglet="${o}"]`], [o, `button[data-onglet="${o}"][aria-current="page"]`]])),
  ...Object.fromEntries(["terminal", "mission", "courrier", "capot"].flatMap((o) => [[`vers-${o}`, `#onglet-${o}`], [o, `#onglet-${o}[aria-selected="true"]`]])),
  principal: `${ligne(PRINCIPAL)} > button`, travail: `[data-planning="${TRAVAIL}"] .v2-planning-agent`,
  fiche: ".v2-fiche", fermer: ".v2-fiche [data-fermer]", eteindre: '.v2-gestes [data-action="basculer"]', rallumer: `${ligne(PRINCIPAL)} [data-action="rallumer"]`,
  theme: '[data-action="basculer-theme"]', sombre: '[data-action="basculer-theme"][data-mode="sombre"]',
  note: '[aria-label="Notes"] [data-note]', "notes-absentes": '[aria-label="Notes"] .v2-notes-absentes', "reparer-notes": '[aria-label="Notes"] [data-action="reparer"]', demandee: '[aria-label="Notes"] [data-reparation]',
  abimes: "[data-abimes]", "voir-fichier": '[data-abimes] [data-action="voir-fichier"]', lecture: "dialog[data-lecture]",
  relire: '[data-action="reessayer"]',
};
const SUIVIS = {
  ligne: [ligne(PRINCIPAL), "data-etat", "data-courant"], eteindre: ['.v2-gestes [data-action="basculer"]'],
  lecture: ["dialog[data-lecture] pre"], agenda: [".v2-jour-erreur"], notes: ['[aria-label="Notes"]'],
};

const deux = (n) => String(n).padStart(2, "0");
const jour = new Date();
const enIcs = `${jour.getFullYear()}${deux(jour.getMonth() + 1)}${deux(jour.getDate())}`;
const ev = (titre, debut, fin) => ["BEGIN:VEVENT", `UID:${titre}`, `SUMMARY:${titre}`, `DTSTART:${enIcs}T${debut}00`, `DTEND:${enIcs}T${fin}00`, "END:VEVENT"];
const ICS = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//essai", ...ev("Dentiste", "0930", "1000"), ...ev("Point hebdomadaire", "1400", "1500"), ...ev("Dernier train", "2300", "2359"), "END:VCALENDAR", ""].join("\r\n");

// Un agent de travail eteint et sa mission, tels que Berlioz les range : de quoi remplir le planning, le projet et
// l'onglet « Mission » (l'agent principal n'en a pas) sans allumer un deuxieme agent.
function poserTravail(projet) {
  const quand = new Date(Date.now() - 3 * 3600_000).toISOString();
  const poser = (nom, faits, md) => {
    const mission = path.join(projet, ".berlioz", "missions", nom);
    fs.mkdirSync(mission, { recursive: true });
    fs.writeFileSync(path.join(mission, "mission.md"), md);
    fs.writeFileSync(path.join(mission, "faits.json"), JSON.stringify({ projet: PROJET, agent: TRAVAIL, ouverte: quand, ouverte_par: "utilisateur", dossier: projet, etat: "ouverte", equipiers: [], coupures: [], close: null, ...faits }));
    return mission;
  };
  const mission = poser(`${quand.slice(0, 10)}-${TRAVAIL}`, { titre: "Refaire la page d'accueil du site" }, `# Mission

## Objectif
Refaire la page d'accueil du site

## Tâches
- [x] Relever les textes actuels
- [x] Choisir les images
- [~] Écrire la nouvelle page
- [?] Garder ou non le formulaire de contact
- [ ] Vérifier sur un téléphone

## Attente
Attente : une réponse de l'utilisateur : « On garde le formulaire de contact ? »

## Journal
- 02/01 09h10 : textes relevés, quatre pages sur cinq encore utiles.

## Compte rendu
`);
  const fiche = {
    nom: TRAVAIL, nom_affiche: TRAVAIL, type: "travail", harnais: "claude-code", dossier: projet, projet: PROJET, mission, parent: null,
    session: null, cree: quand, etat: "eteint", depuis: quand, question: null, attend: null, interruption: null, origine: "berlioz",
  };
  fs.mkdirSync(path.join(DOSSIER, "agents", TRAVAIL), { recursive: true });
  fs.writeFileSync(path.join(DOSSIER, "agents", TRAVAIL, "agent.json"), JSON.stringify(fiche));
}

async function jouer() {
  const projet = path.join(RACINE, "projets", PROJET);
  for (const d of [DOSSIER, CAPTURES]) fs.mkdirSync(d, { recursive: true });
  for (const d of [projet, path.join(RACINE, "principal")]) preparerDossier(d);
  fs.writeFileSync(path.join(projet, "README.md"), "# Site\n\nLe site de l'association.\n");
  const git = (...a) => execFileSync("git", ["-c", "user.name=essai", "-c", "user.email=essai@exemple.invalid", ...a], { cwd: projet });
  git("init", "-q"); git("add", "README.md"); git("commit", "-q", "-m", "premier commit");
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets"), principal: { nom: PRINCIPAL, dossier: path.join(RACINE, "principal") } }));
  poserTravail(projet);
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
  const calendrier = http.createServer((q, r) => (calendrier.repond ? r.writeHead(calendrier.repond).end() : r.writeHead(200, { "content-type": "text/calendar" }).end(ICS)));
  await new Promise((ok) => calendrier.listen(0, "127.0.0.1", ok));
  const agenda = await f.demander("agenda.connecter", { adresse: `http://127.0.0.1:${calendrier.address().port}/agenda.ics` });
  verifier(agenda.evenements.length === 3 && fs.readdirSync(path.join(RACINE, "maison", "keyrings")).length > 0, "agenda d'essai branché, son adresse dans le trousseau d'essai");
  if (!SANS_AGENT) {
    await f.demander("agent.ouvrir", { type: "principal" });
    await f.attacher(PRINCIPAL);
    verifier(await b.attendrePret(f, PRINCIPAL), "un vrai agent principal allumé", PRINCIPAL);
  }

  let ouverte;
  const envCoque = { ...envX, BERLIOZ_DOSSIER: DOSSIER, XDG_DATA_HOME: path.join(RACINE, "xdg", "data"), XDG_CACHE_HOME: path.join(RACINE, "xdg", "cache"),
    BERLIOZ_COMMANDE: poserLanceur(path.join(RACINE, "pose"), { BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: PORT, BERLIOZ_FENETRE: PAGE }) };
  const ouvrir = async () => {
    ouverte = Date.now();
    lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", COQUE], envCoque, "coque");
    return attendre(() => vues("Berlioz").length === 1 && branchees() >= 1, 15_000);
  };
  const erreurs = () => journal(f, "erreur", ouverte);
  let dites = 0;
  const sansErreur = (quoi) => { const e = erreurs(); verifier(e.length === dites, `aucune erreur dans la page, ${quoi}`, e.slice(dites).join(" ; ")); dites = e.length; };
  const aller = async (vers, la) => await toucher(f, vers, ouverte) && await repere(f, la, ouverte);
  const photo = async (nom) => {
    xdo("mousemove", "--window", vues("Berlioz")[0], "4", "816"); // hors de tout bouton : pas de bulle d'aide
    await dors(1500);
    capturer(CAPTURES, nom);
  };
  let rang = 0;
  const voir = async (vers, la, nom, suite = "") => {
    verifier(await aller(vers, la), `${nom}${suite} : ouvert d'un clic`);
    await photo(`${deux(++rang)}-${nom}${suite}`);
    sansErreur(nom);
  };
  const fermerFiche = async () => verifier(await toucher(f, "fermer", ouverte) && await attendre(() => !ici(f, "fiche", ouverte), 3000), "fiche fermée");

  console.log("\n2. Chaque écran, d'un clic");
  verifier(await ouvrir() && await repere(f, "accueil", ouverte), "fenêtre ouverte sur l'accueil");
  verifier(await repere(f, "note", ouverte), "la note est là");
  await photo(`${deux(++rang)}-accueil`);
  sansErreur("accueil");
  const ficheDe = async (qui, onglets, suite = "") => {
    verifier(!ici(f, "fiche", ouverte) && await aller(qui, "fiche"), `fiche ${qui}${suite} : ouverte d'un clic`);
    for (const o of onglets) await voir(`vers-${o}`, o, `fiche-${qui}-${o}`, suite);
  };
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
  verifier(await toucher(f, "theme", ouverte) && await attendre(() => !ici(f, "sombre", ouverte), 3000), "et revient en clair");
  if (SANS_AGENT) await aller("vers-accueil", "accueil");

  console.log("\n3. Un agenda en erreur, et « Retry »");
  const dernier = (cle) => journal(f, "suivi", ouverte, cle).at(-1) ?? "";
  calendrier.repond = 503;
  await f.demander("aujourdhui.relire", { quoi: "agenda" });
  verifier(await repere(f, "relire", ouverte), "l'erreur est dite, avec son bouton", dernier("agenda"));
  await photo(`${deux(++rang)}-agenda-en-erreur`);
  await toucher(f, "relire", ouverte);
  await dors(1500);
  verifier(await repere(f, "relire", ouverte), "« Retry » pendant la panne : l'erreur reste", dernier("agenda"));
  calendrier.repond = null;
  verifier(await toucher(f, "relire", ouverte) && await attendre(() => dernier("agenda") === "", 8000), "« Retry » une fois revenu : l'erreur part");
  sansErreur("agenda");

  if (SANS_AGENT) console.log("\n4. Éteindre, rallumer : pas joués, sans agent");
  else {
    console.log("\n4. Éteindre l'agent principal depuis sa fiche, le rallumer depuis sa ligne");
    const pid = pidAgent(PRINCIPAL);
    verifier(await aller("principal", "fiche") && await toucher(f, "eteindre", ouverte) && await attendre(() => dernier("eteindre") === "Turn off?", 3000), "« Turn off » demande d'abord confirmation");
    await photo(`${deux(++rang)}-eteindre-confirmer`);
    await toucher(f, "eteindre", ouverte);
    verifier(await attendre(() => !vit(pid) && f.etats(PRINCIPAL).at(-1) === "eteint", 20_000), "l'agent s'est éteint pour de vrai", `programme ${pid}`);
    await fermerFiche();
    verifier(await repere(f, "rallumer", ouverte), "sa ligne propose « Turn on »");
    await photo(`${deux(++rang)}-principal-eteint`);
    const avant = b.signaux(PRINCIPAL).length;
    await toucher(f, "rallumer", ouverte);
    await dors(300);
    capturer(CAPTURES, `${deux(++rang)}-principal-demarre`);
    verifier(await b.attendrePret(f, PRINCIPAL, avant) && vit(pidAgent(PRINCIPAL)) && pidAgent(PRINCIPAL) !== pid, "il est revenu pour de vrai", `programme ${pidAgent(PRINCIPAL)}`);
    await attendre(() => dernier("ligne").endsWith("/arrive"), 10_000);
    await dors(1500);
    const etats = journal(f, "suivi", ouverte, "ligne").filter(Boolean);
    verifier(["eteint/extinction", "eteint/eteint", "demarre/demarre"].every((e) => etats.includes(e)) && etats.some((e) => e.endsWith("/arrive")), "sa ligne est passée par ses états", etats.join(" puis "));
    sansErreur("éteindre et rallumer");

  }

  console.log("\n5. Des notes abîmées, et « Ask … to repair it »");
  const abimees = lire(NOTES).replace(/\]\s*$/, "");
  fs.writeFileSync(NOTES, abimees);
  await f.demander("notes.lister").catch(() => {});
  // Constate, pas exige : le 02/01/2027, une fenetre deja ouverte garde ses anciennes notes et ne dit rien.
  console.log(`     fenêtre déjà ouverte : ${await repere(f, "reparer-notes", ouverte, 3000) ? "elle le dit" : "elle montre encore les anciennes notes, sans rien dire"}`);
  verifier(await fermer() && await ouvrir(), "fenêtre rouverte");
  dites = 0;
  verifier(await repere(f, "reparer-notes", ouverte), "le bloc des notes le dit", dernier("notes"));
  await photo(`${deux(++rang)}-notes-abimees`);
  if (SANS_AGENT) {
    console.log("     demande pas jouée, sans agent");
    fs.writeFileSync(NOTES, JSON.stringify(notes, null, 2));
  } else {
    const debut = b.signaux(PRINCIPAL).length;
    const suite = () => b.signaux(PRINCIPAL).slice(debut);
    await toucher(f, "reparer-notes", ouverte);
    const partie = await attendre(() => suite().some((s) => s.signal === "message" && s.auteur === "utilisateur"), 10_000);
    if (verifier(partie, "la demande arrive au principal")) {
      verifier(await repere(f, "demandee", ouverte), "la page dit qu'elle est partie", dernier("notes"));
      await photo(`${deux(++rang)}-notes-demandees`);
      const fini = await attendre(() => suite().find((s) => ["fin-de-tour", "tour-coupe", "demande"].includes(s.signal)), 90_000);
      verifier(fini?.signal === "fin-de-tour", "il finit sans demander de permission", (fini?.question ?? fini?.reponse ?? "rien").slice(0, 200));
      verifier(await repere(f, "note", ouverte) && JSON.stringify(json(NOTES)) === JSON.stringify(notes), "les notes reviennent dans la fenêtre, sans redémarrage", dernier("notes"));
      verifier(fs.existsSync(`${NOTES}.copie`) && lire(`${NOTES}.copie`) === abimees, "l'original abîmé est gardé à côté");
      await photo(`${deux(++rang)}-notes-reparees`);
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
  dites = 0;
  verifier(await ouvrir() && await repere(f, "abimes", ouverte), "trouvée au démarrage, le bandeau le dit");
  await photo(`${deux(++rang)}-automatisation-abimee`);
  verifier(await aller("voir-fichier", "lecture"), "« Show the file » ouvre le lecteur");
  verifier(await attendre(() => dernier("lecture") === contenu.slice(0, 400), 5000), "avec le contenu du fichier", dernier("lecture").replace(/\s+/g, " ").slice(0, 120));
  await photo(`${deux(++rang)}-lecteur`);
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
