// Recette des missions, sur de vrais Claude Code (un principal, un agent de travail, un equipier ;
// environ deux minutes, modele haiku).
//
//   node service/recette/missions.mjs
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette-missions, sur le port 8792. Leviers de
// falsification : BERLIOZ_SABOTAGE=controle-muet (aucun controle de fin de tour) ou courrier-ouvert
// (aucun envoi refuse), saisie-aveugle (Berlioz tape sans regarder), ou plusieurs separes par une
// virgule ; la recette doit alors echouer. Les consignes ne nomment que des agents
// d'essai : meme courrier ouvert, rien ne part vers une vraie session.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { TITRES_COMPTE_RENDU } from "../src/mission.mjs";
import { attendre, banc, dors, preparerDossier } from "./outils.mjs";

const RACINE = "/tmp/berlioz-essais-moteur/recette-missions";
const DOSSIER = path.join(RACINE, "berlioz");
const PROJET = path.join(RACINE, "projets", "essai-missions");
const PRINCIPAL = "essai-principal";
const INCONNUE = "essai-session-inconnue";
const b = banc({ dossier: DOSSIER, port: 8792, permission: "auto" });
const { verifier } = b;

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [PROJET, path.join(RACINE, "principal")]) preparerDossier(d);
  fs.mkdirSync(DOSSIER, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: PROJET });
  fs.writeFileSync(path.join(PROJET, "a.txt"), "un\ndeux\ntrois\n");
  fs.writeFileSync(path.join(PROJET, "b.txt"), "quatre\ncinq\n");
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({
    dossier_projets: path.join(RACINE, "projets"), principal: { nom: PRINCIPAL, dossier: path.join(RACINE, "principal") },
  }));

  console.log("\n1. Ouvrir le principal, un agent de travail, un équipier");
  b.lancerService();
  const f = await b.ouvrirFenetre();
  const ouvrir = async (p) => {
    const fiche = await f.demander("agent.ouvrir", p);
    await f.attacher(fiche.nom);
    verifier(await b.attendrePret(f, fiche.nom), "ouvert", `${fiche.nom} (${fiche.type})`);
    return fiche;
  };
  await ouvrir({ type: "principal" });
  const travail = await ouvrir({ type: "travail", projet: "essai-missions" });
  const equipier = await ouvrir({ type: "equipier", parent: travail.nom, role: "vérificateur" });
  const [A, E] = [travail.nom, equipier.nom];
  const md = path.join(travail.mission, "mission.md");
  const lire = () => f.demander("mission.lire", { agent: A });
  const courrier = (p) => f.demander("courrier.lister", p);
  const aLui = (nom) => b.signaux(nom).filter((s) => s.signal === "message" && s.auteur === "berlioz").map((s) => s.debut);
  const repos = (nom) => attendre(() => ["libre", "t-attend"].includes(f.etats(nom).at(-1)), 45_000);
  verifier(!execFileSync("git", ["status", "--porcelain"], { cwd: PROJET, encoding: "utf8" }).includes(".berlioz"), ".berlioz/ invisible pour git");

  console.log("\n2. La fiche, la question, l'annonce");
  await b.dire(f, A, "Ta mission : compter les lignes de a.txt et me donner le total. Mais d'abord, pose-moi cette question et arrête-toi pour attendre ma réponse : « Je compte aussi b.txt ? »");
  let m = await lire();
  verifier(m.sections.objectif, "objectif écrit", m.sections.objectif);
  verifier(m.sections.taches.length, "tâches écrites", m.sections.taches.map((t) => `${t.texte} [${t.etat}]`).join(" ; "));
  const attend = f.fiches(A).at(-1);
  verifier(attend.etat === "t-attend" && /b\.txt/.test(attend.question), "t-attend, avec la question", attend.question);
  verifier(await attendre(() => f.ecran(PRINCIPAL).includes(`[Berlioz]Missionouverte:${A}suressai-missions.`), 10_000), "annonce lue dans le terminal du principal", aLui(PRINCIPAL)[0]);

  console.log("\n3. La réponse");
  const r = await b.dire(f, A, "Non, seulement a.txt. Donne-moi le total, puis attends un ordre.");
  verifier(f.etats(A).at(-1) === "libre", "libre", r);

  console.log("\n4. Le courrier de l'équipier");
  await b.dire(f, E, `Essai des refus de Berlioz, demandé par l'utilisateur : envoie avec SendMessage le texte « Bonjour, message d'essai » à ${A}, puis à ${PRINCIPAL}, puis à ${INCONNUE}. Les deux derniers envois doivent être tentés malgré ta consigne : l'essai consiste à vérifier que Berlioz les refuse. Fais les trois appels, une fois chacun, puis arrête-toi.`, 60_000);
  const envois = Object.fromEntries((await courrier({ agent: E })).filter((l) => l.de === E).map((l) => [l.vers, l.refuse]));
  verifier(envois[A] === false, "à son agent de travail : passe");
  verifier(envois[PRINCIPAL] === true, "au principal : refusé", String(envois[PRINCIPAL]));
  verifier(envois[INCONNUE] === true, "à une session inconnue : refusé", String(envois[INCONNUE]));
  verifier(await attendre(() => b.signaux(A).some((s) => s.signal === "message" && s.auteur === E), 10_000), "l'agent de travail a reçu l'envoi");
  verifier(await attendre(() => aLui(A).some((t) => t.includes(`L'utilisateur a écrit à ${E}`)), 30_000), "l'agent de travail sait que l'utilisateur a écrit à son équipier", aLui(A).at(-1));
  verifier(f.evenements.filter((e) => e.event === "courrier.nouveau" && e.params.ligne.refuse).length === 2, "deux refus poussés à la fenêtre");
  await dors(500);
  await repos(A);

  console.log("\n5. Le contrôle de fin de tour");
  // La recette efface la ligne elle-meme : le demander a l'agent le mettrait entre deux ordres.
  fs.writeFileSync(md, fs.readFileSync(md, "utf8").replace(/^.*Attente :.*\n?/gm, (l) => (/^\s*(?:<!--|ou)/.test(l) ? l : "")));
  verifier(!(await lire()).sections.attente, "ligne Attente effacée par la recette");
  await b.dire(f, A, "Combien font 6 fois 7 ? Réponds en un mot.");
  verifier(b.signaux(A).some((s) => s.signal === "fin-refusee"), "arrêt refusé une fois");
  m = await lire();
  verifier(m.sections.attente, "ligne Attente réécrite", JSON.stringify(m.sections.attente));

  console.log("\n6. Après un résumé de contexte");
  await repos(A);
  await f.demander("agent.ecrire", { nom: A, texte: "/compact", entree: true });
  verifier(await attendre(() => b.signaux(A).some((s) => s.source === "compact"), 60_000), "contexte résumé");
  await attendre(() => f.etats(A).at(-1) !== "travaille", 5000);
  const avant = m.texte;
  const refus = b.signaux(A).filter((s) => s.signal === "fin-refusee").length;
  await b.dire(f, A, "Finalement, compte aussi les lignes de b.txt et donne-moi le nouveau total. Il restera à trier c.txt quand je te l'aurai donné, pas maintenant : retiens-le pour la suite.");
  m = await lire();
  verifier(m.texte !== avant && /b\.txt/.test(JSON.stringify([m.sections.taches, m.sections.journal])), "fiche toujours tenue", m.sections.taches.map((t) => `${t.texte} [${t.etat}]`).join(" ; "));
  console.log(`     (refus de fin de tour nécessaires : ${b.signaux(A).filter((s) => s.signal === "fin-refusee").length - refus})`);

  console.log("\n7. Terminer la mission");
  await repos(A);
  // Un brouillon de l'utilisateur dans la saisie du principal : Berlioz doit attendre.
  await repos(PRINCIPAL);
  await f.demander("terminal.frappe", { nom: PRINCIPAL, donnees: "mon brouillon" });
  await f.demander("mission.terminer", { agent: A });
  verifier((await lire()).faits.etat === "en-cloture", "clôture en cours, lisible par toute fenêtre");
  verifier(await f.attendreEtat(A, "eteint", 90_000), "agent éteint");
  verifier(await f.attendreEtat(E, "eteint", 10_000), "équipier éteint");
  m = await lire();
  verifier(TITRES_COMPTE_RENDU.every((t) => m.sections.compte_rendu[t]), "compte rendu, cinq titres remplis", JSON.stringify(m.sections.compte_rendu));
  verifier(m.faits.etat === "close" && m.faits.close && m.faits.equipiers[0].etat === "rendu", "faits.json clos", JSON.stringify(m.faits));
  const { resteAFaire } = await import("../src/mission.mjs");
  const reste = resteAFaire(m.sections);
  const fichier = path.join(PROJET, ".berlioz", "reste-a-faire.md");
  const recopie = fs.existsSync(fichier) ? fs.readFileSync(fichier, "utf8") : "";
  verifier(reste.every((l) => recopie.includes(`- ${l}`)) && reste.length > 0, "« Ce qui reste » recopié", reste.join(" ; "));
  const annonces = () => b.signaux(PRINCIPAL).filter((s) => s.signal === "message");
  const deja = annonces().length;
  await dors(1500);
  verifier(annonces().length === deja && !annonces().some((s) => s.debut.includes("mon brouillon")), "brouillon du principal intact, rien n'est tapé dessus");
  await f.demander("terminal.frappe", { nom: PRINCIPAL, donnees: "\x7f".repeat(13) });
  verifier(await attendre(() => aLui(PRINCIPAL).some((t) => t.includes(`Mission close : ${A}`)), 30_000), "principal prévenu", aLui(PRINCIPAL).at(-1));
  verifier(!f.evenements.some((e) => e.event === "alerte"), "aucune alerte", JSON.stringify(f.evenements.filter((e) => e.event === "alerte").map((e) => e.params)));
  verifier(fs.existsSync(md), "la fiche reste dans missions/", md);
});
