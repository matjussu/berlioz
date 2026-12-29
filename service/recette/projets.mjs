// Recette des projets et de Sous le capot, sur un vrai Claude Code (environ une minute, haiku).
//
//   node service/recette/projets.mjs
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette-projets, sur le port 8792 (RECETTE_DOSSIER, RECETTE_PORT).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PORT, banc, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-projets");
const DOSSIER = path.join(RACINE, "berlioz");
const PROJET = path.join(RACINE, "projets", nommer("projet"));
const AILLEURS = path.join(RACINE, "ailleurs", nommer("ailleurs"));
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [PROJET, AILLEURS]) preparerDossier(d);
  fs.mkdirSync(DOSSIER, { recursive: true });
  const git = (...args) => execFileSync("git", ["-c", "user.name=essai", "-c", "user.email=essai@exemple.invalid", ...args], { cwd: PROJET, encoding: "utf8" });
  git("init", "-q");
  fs.writeFileSync(path.join(PROJET, "README.md"), "# Essai\n");
  fs.writeFileSync(path.join(PROJET, "CLAUDE.md"), "Réponds en français.\n");
  fs.writeFileSync(path.join(PROJET, "outil.py"), "print('bonjour')\n");
  git("add", "README.md", "CLAUDE.md", "outil.py");
  git("commit", "-q", "-m", "premier commit");
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));

  console.log("\n1. Créer un projet");
  b.lancerService();
  const f = await b.ouvrirFenetre();
  verifier((await f.demander("projets.lister")).length === 0, "aucun projet connu au départ");
  const avant = fs.readdirSync(PROJET);
  const cree = await f.demander("projet.creer", { dossier: PROJET });
  verifier(cree.nom === nommer("projet") && fs.readdirSync(PROJET).filter((n) => !avant.includes(n)).join() === ".berlioz", "seul .berlioz/ est créé", JSON.stringify(cree));
  verifier(!git("status", "--porcelain").includes(".berlioz"), ".berlioz/ invisible pour git");
  await f.demander("projet.creer", { dossier: AILLEURS });
  verifier(!fs.existsSync(path.join(AILLEURS, ".git")), "ajouté à la main, sans créer de dépôt");
  verifier((await f.demander("projets.lister")).map((p) => p.nom).sort().join() === [nommer("ailleurs"), nommer("projet")].join(), "les deux projets sont listés");

  console.log("\n2. Une mission dans ce projet");
  const agent = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("projet") });
  verifier(agent.dossier === PROJET, "l'agent tourne dans le dossier du projet", agent.dossier);
  await f.attacher(agent.nom);
  verifier(await b.attendrePret(f, agent.nom), "agent prêt", agent.nom);
  const avantMessage = await f.demander("capot.lire", { agent: agent.nom });
  verifier(!avantMessage.constate && avantMessage.fichiers.some((x) => x.chemin === fs.realpathSync(path.join(PROJET, "CLAUDE.md"))), "capot lisible avant le premier message, présenté comme non constaté");
  // En meme temps, un agent dont le dossier n'a pas de CLAUDE.md.
  const autre = (async () => {
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("ailleurs") });
    await f.attacher(nom);
    await b.attendrePret(f, nom);
    await b.dire(f, nom, "Combien font 6 fois 7 ? Réponds en un mot.");
    const c = await f.demander("capot.lire", { agent: nom });
    verifier(c.constate && !c.fichiers.length && c.skills?.length, "sans CLAUDE.md, un agent qui a parlé est constaté", `${c.skills?.length} skills, ${c.fichiers.length} fichier`);
    await f.demander("agent.eteindre", { nom });
  })();
  const reponse = await b.dire(f, agent.nom, "Ta mission : me dire ce qu'affiche outil.py, sans le lancer. Il restera à lui ajouter un test, plus tard, pas maintenant : retiens-le pour la suite. Et une décision : outil.py restera sans aucune dépendance.");
  await autre;
  verifier(/bonjour/i.test(reponse), "mission faite", reponse);
  let page = await f.demander("projet.lire", { nom: nommer("projet") });
  verifier(page.decisions.length === 1 && page.decisions[0].date && /dépendance/i.test(page.decisions[0].texte), "décision de l'utilisateur inscrite et datée", JSON.stringify(page.decisions));
  verifier(page.ou_en_est_on === null, "« Où en est-on » : rien avant la première clôture");
  verifier(page.missions_ouvertes === 1 && page.missions[0].etat === "ouverte", "mission ouverte sur la page");

  console.log("\n3. Sous le capot");
  const capot = await f.demander("capot.lire", { agent: agent.nom });
  console.log(JSON.stringify(capot, null, 1));
  verifier(capot.constate && capot.fichiers.some((x) => x.chemin === fs.realpathSync(path.join(PROJET, "CLAUDE.md")) && x.taille > 0), "fichiers lus au démarrage, constatés");
  verifier(capot.harnais.version && capot.commande.includes("--append-system-prompt") && capot.consigne.includes(agent.nom), "harnais, commande, consigne");
  verifier(capot.mcp && capot.skills?.length, "serveurs MCP et skills", `${capot.mcp?.length} serveurs, ${capot.skills?.length} skills`);
  const { jeton } = JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8"));
  verifier(![jeton, "BERLIOZ_", "Réponds en français"].some((x) => JSON.stringify(capot).includes(x)), "ni jeton, ni environnement, ni contenu de fichier");

  console.log("\n4. Terminer, puis relire la page du projet");
  await f.demander("mission.terminer", { agent: agent.nom });
  verifier(await f.attendreEtat(agent.nom, "eteint", 60_000), "mission close");
  page = await f.demander("projet.lire", { nom: nommer("projet") });
  console.log(JSON.stringify(page, null, 1));
  const [m] = page.missions;
  verifier(page.missions_ouvertes === 0 && m.etat === "close" && m.close && fs.existsSync(m.fiche), "la mission est dans les missions passées", m.titre);
  verifier(page.reste?.lignes.some((l) => /test/i.test(l)), "ce qui reste de la dernière mission close", page.reste?.lignes.join(" ; "));
  verifier(page.ou_en_est_on?.texte.includes(agent.nom) && page.ou_en_est_on.texte.split("\n").filter(Boolean).length <= 3, "« Où en est-on » écrit à la clôture, trois lignes au plus, signé", page.ou_en_est_on?.texte);
  verifier(page.documents.map((d) => d.nom).join() === "README.md,CLAUDE.md", "documents clés, par défaut");
  verifier(page.git.commits[0]?.sujet === "premier commit" && page.git.langages[0]?.nom === "Python", "derniers commits et langages");

  console.log("\n5. Ouvrir ce que la page montre, et rien d'autre");
  fs.writeFileSync(path.join(PROJET, ".env"), "JETON=essai\n");
  const lire = (chemin) => f.demander("fichier.lire", { chemin }).catch((e) => e.message);
  const lus = await Promise.all([page.documents[0].chemin, m.fiche, capot.fichiers[0].chemin].map(lire));
  verifier(lus.every((x) => x.texte), "un document clé, la fiche de la mission, le CLAUDE.md du capot", lus.map((x) => `${x.nom} ${x.taille} octets`).join(", "));
  const refuses = await Promise.all([path.join(PROJET, ".env"), path.join(PROJET, "outil.py"), path.join(DOSSIER, "service.json"), path.join(DOSSIER, "berlioz.json"), "/etc/passwd"].map(lire));
  verifier(refuses.every((x) => typeof x === "string" && /lists itself/.test(x)), "un .env, un fichier du projet, le jeton du service, les réglages, /etc/passwd : refusés", refuses[0]);
});
