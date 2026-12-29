// La recette du service qui dure, lance par systemd dans une unite passagere : rien n'est installe. Le
// service et tous les agents sont tues d'un coup, comme a l'extinction du PC ; tout doit revenir.
// Sur un Mac, par launchd, avec une etiquette d'essai et rien dans ~/Library (voir mac.sh).
//
//   node service/recette/durable.mjs       (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { agentLaunchd, uniteSystemd } from "../src/session.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, poserLanceur, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-durable");
const DOSSIER = path.join(RACINE, "berlioz");
const UNITE = `berlioz-essai-${process.pid}`;
const MOT = `cerise-${process.pid % 1000}`;
const CLAUDE = ["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"];

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier, signaux } = b;
// Sur un Mac, launchd a la place de systemd, et deux agents au lieu de quatre : celui d'essai a 8 Go.
const MAC = process.platform === "darwin";
const PLIST = path.join(RACINE, "eu.berlioz.essai.service.plist");
const AGENT = "eu.berlioz.essai.service";
const domaine = `gui/${process.getuid()}`;
const launchctl = (...a) => { const r = spawnSync("launchctl", a, { encoding: "utf8" }); return r.status === 0 ? r.stdout : ""; };
const systemctl = (...a) => spawnSync("systemctl", ["--user", ...a], { encoding: "utf8" }).stdout.trim();
const etatUnite = () => (MAC ? (/^\tstate = running$/m.test(launchctl("print", `${domaine}/${AGENT}`)) ? "active" : "inactive")
  : systemctl("show", `${UNITE}.service`, "-p", "ActiveState", "--value"));
const geste = (...a) => { const r = spawnSync(path.join(RACINE, "pose", "app", "berlioz"), a, { encoding: "utf8" }); return { code: r.status, dit: (r.stdout + r.stderr).trim() }; };
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pidDe = (nom) => JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", nom, "programme.json"), "utf8")).pid;
const pidService = () => JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")).pid;
// Les programmes qui tiennent une conversation, vus par le systeme.
const programmes = (nom) => execFileSync("ps", ["-A", "-o", "pid=", "-o", "args="], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter((l) => l.includes(`--name ${nom} `)).map((l) => Number(l.trim().split(" ")[0]));

// Les reglages memes de l'unite que Berlioz poserait, moins son nom et son installation.
function lancerUnite() {
  const commande = poserLanceur(path.join(RACINE, "pose"), { BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: PORT, BERLIOZ_CLAUDE_ARGS: JSON.stringify(CLAUDE) });
  if (MAC) {
    // Le fichier meme que Berlioz poserait, sous un autre nom et hors de ~/Library/LaunchAgents.
    fs.writeFileSync(PLIST, agentLaunchd({ commande, dossier: DOSSIER }).replace("eu.berlioz.service", AGENT));
    execFileSync("plutil", ["-lint", PLIST]);
    execFileSync("launchctl", ["bootstrap", domaine, PLIST]);
    return;
  }
  const unite = uniteSystemd({ commande });
  const props = unite.split("\n").filter((l) => /^(StartLimit|Restart|KillMode|TimeoutStop|OOMPolicy)/.test(l)).flatMap((l) => ["-p", l]);
  execFileSync("systemd-run", ["--user", `--unit=${UNITE}`, "--collect", ...props, commande, "service"], { stdio: "pipe" });
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  const projets = (MAC ? ["repos", "travail"] : ["repos", "question", "travail", "permission"]).map(nommer);
  for (const p of projets) preparerDossier(path.join(RACINE, "projets", p), p === nommer("permission") ? { permissions: { ask: ["Bash(touch:*)"] } } : {});
  // Une commande coupee au milieu laisse « debut » sans « fin ».
  const travail = path.join(RACINE, "projets", nommer("travail"));
  fs.writeFileSync(path.join(travail, "etape.sh"), "echo debut >> trace.txt\nsleep 25\necho fin >> trace.txt\n");
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));

  console.log(`\n1. Le service dans une unité passagère, ${projets.length} agents`);
  lancerUnite();
  let f = await b.ouvrirFenetre();
  verifier(etatUnite() === "active", "unité active", UNITE);
  const deux = geste("start");
  verifier(deux.code === 0 && /already running/.test(deux.dit), "un deuxième démarrage ne lance rien et le dit", deux.dit);
  // Tous au meme instant : Claude Code y perd parfois un accord de confiance (voir confiance.mjs).
  const noms = await Promise.all(projets.map(async (projet) => {
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet });
    await f.attacher(nom);
    verifier(await b.attendrePret(f, nom), "ouvert", nom);
    return nom;
  }));
  const [R, Q, T, P] = ["repos", "question", "travail", "permission"].map((x) => noms[projets.indexOf(nommer(x))]);
  await Promise.all([
    b.dire(f, R, `Retiens ce mot : ${MOT}. Réponds seulement « noté ».`),
    Q && b.dire(f, Q, "Pose-moi exactement cette question et attends ma réponse : « Rouge ou bleu ? »"),
    f.demander("agent.ecrire", { nom: T, texte: "Lance la commande bash « sh etape.sh », en avant-plan (elle dure 25 secondes), puis dis-moi combien de lignes contient trace.txt.", entree: true }),
    P && f.demander("agent.ecrire", { nom: P, texte: "Lance la commande bash « touch permis.txt », puis dis « fini ».", entree: true }),
  ]);
  verifier(await attendre(() => signaux(T).some((s) => s.signal === "outil" && s.outil === "Bash"), 30_000), "le troisième est en plein travail");
  const avant = Object.fromEntries((await f.demander("agents.lister")).map((a) => [a.nom, a]));
  if (Q) verifier(avant[Q].etat === "t-attend" && /rouge/i.test(avant[Q].question), "le deuxième attend une réponse", avant[Q].question);
  if (P) verifier(await attendre(async () => (await f.demander("agents.lister")).find((a) => a.nom === P).etat === "t-attend", 20_000), "le quatrième attend une permission");

  // Echue depuis hier : elle part au retour du service, vers l'agent dont le tour aura ete coupe.
  const { slug } = await f.demander("automatisations.creer", { nom: "echue", horaire: { type: "interval", minutes: 1440 }, cible: { agent: T }, texte: "Ceci est une automatisation. Réponds seulement « passage reçu »." });

  console.log("\n2. Tout est tué d'un coup, puis le service est relancé");
  const anciens = [pidService(), ...noms.map(pidDe)];
  const n = signaux().length;
  const t = Date.now();
  if (MAC) for (const pid of anciens) process.kill(pid, "SIGKILL");
  else systemctl("kill", "--kill-whom=all", "--signal=KILL", `${UNITE}.service`);
  verifier(await attendre(() => !anciens.some(vit), 3000), "service et agents morts", anciens.join(" "));
  const fiche = path.join(DOSSIER, "automatisations", `${slug}.json`);
  fs.writeFileSync(fiche, JSON.stringify({ ...JSON.parse(fs.readFileSync(fiche, "utf8")), depuis: new Date(Date.now() - 86_460_000).toISOString() }));
  const s = await attendre(() => { try { return pidService() !== anciens[0] && vit(pidService()) && pidService(); } catch { return null; } }, 45_000);
  verifier(s, `service relancé par ${MAC ? "launchd" : "systemd"}`, `${Date.now() - t} ms, programme ${s}`);
  f.ws.close();
  f = await b.ouvrirFenetre();
  verifier(await attendre(() => noms.every((x) => signaux(x).some((y) => y.signal === "allume" && y.source === "resume")), 45_000), "tous ont repris leur conversation", `${Date.now() - t} ms`);
  await dors(1500);

  console.log("\n3. Chacun où il en était, sans doublon");
  const liste = await f.demander("agents.lister");
  const apres = Object.fromEntries(liste.map((a) => [a.nom, a]));
  verifier(liste.length === noms.length && noms.every((x) => apres[x].session === avant[x].session && apres[x].mission === avant[x].mission), "mêmes agents, mêmes conversations, mêmes missions");
  for (const x of noms) {
    const p = programmes(x);
    verifier(p.length === 1 && p[0] === pidDe(x), `${x} : un seul programme`, p.join(" "));
  }
  if (Q) verifier(apres[Q].etat === "t-attend" && apres[Q].question === avant[Q].question, "la question attend toujours", `${apres[Q].etat}, ${apres[Q].question}`);
  verifier(apres[R].etat === "libre", "l'agent au repos est libre", apres[R].etat);
  const depuis = (x) => signaux().slice(n).filter((y) => y.agent === x);
  // Tout ce que la fenetre a recu pour les deux agents coupes, du retour du service a la relance.
  for (const x of [T, P].filter(Boolean)) {
    verifier(await attendre(() => depuis(x).some((y) => y.signal === "message"), 30_000), `${x} : relancé`);
    const relance = Date.parse(depuis(x).find((y) => y.signal === "message").heure);
    const vus = f.evenements.filter((e) => e.event === "agent.change" && e.params.agent.nom === x).map((e) => e.params.agent);
    const jusque = vus.filter((a) => Date.parse(a.depuis) <= relance + 1000).map((a) => a.etat);
    verifier(jusque.includes("travaille") && !jusque.includes("libre"), `${x} : jamais libre avant sa relance`, jusque.join(", "));
  }
  const messages = () => depuis(T).filter((y) => y.signal === "message").map((y) => `${y.auteur} : ${y.debut.slice(0, 40)}`);
  verifier(await attendre(() => messages().length >= 2, 60_000) && /^berlioz : \[Berlioz\] Le service a redémarré/.test(messages()[0]) && /automatisation/.test(messages()[1]), "l'automatisation échue arrive après la relance", messages().join(" / "));
  const deBerlioz = (x) => signaux(x).filter((y) => y.signal === "message" && y.auteur === "berlioz").length;
  await Promise.all(noms.map((x) => f.attacher(x)));
  verifier(await attendre(() => deBerlioz(T) && signaux(T).at(-1).signal === "fin-de-tour", 90_000), "le troisième, coupé en plein travail, est prévenu et finit son tour", signaux(T).at(-1).reponse?.slice(0, 200));
  console.log(`     ses commandes après la coupure : ${signaux(T).slice(signaux(T).findLastIndex((y) => y.signal === "allume")).filter((y) => y.signal === "outil").map((y) => y.sens ?? y.outil).join(" ; ")}`);
  console.log(`     trace.txt : ${fs.readFileSync(path.join(travail, "trace.txt"), "utf8").trim().split("\n").join(", ")}`);
  const lu = await f.demander("mission.lire", { agent: T });
  // Tue sans prevenir, le service n'a pas pu noter l'heure de l'arret.
  verifier(lu.faits.coupures.length === 1 && lu.faits.coupures[0].heure === null && Date.parse(lu.faits.coupures[0].reprise) > t, "la coupure est aux faits de sa mission", JSON.stringify(lu.faits.coupures));
  console.log(`     ce que l'agent en dit au journal : ${JSON.stringify(lu.sections.journal).slice(0, 300)}`);
  verifier(!(await f.demander("mission.lire", { agent: R })).faits.coupures.length, "aucune aux faits de l'agent au repos");
  if (P) verifier(await attendre(() => deBerlioz(P) && signaux(P).findLastIndex((y) => y.signal === "demande") > signaux(P).findLastIndex((y) => y.signal === "message"), 60_000), "le quatrième, prévenu, redemande sa permission", signaux(P).findLast((y) => y.signal === "demande").question);
  const comptes = noms.map(deBerlioz);
  verifier(comptes.join() === (MAC ? "0,1" : "0,0,1,1"), "les coupés prévenus une seule fois, les autres jamais", comptes.join(", "));
  const [mot, couleur] = await Promise.all([b.dire(f, R, "Quel mot devais-tu retenir ? Réponds par ce mot seul."), Q && b.dire(f, Q, "Bleu. Réponds seulement : bleu, bien reçu.")]);
  verifier(mot.includes(MOT), "le premier se souvient", mot);
  if (Q) verifier(/bleu/i.test(couleur), "le deuxième reçoit la réponse à sa question", couleur);
  verifier(signaux().slice(n).filter((x) => x.signal === "allume").length === noms.length, "chacun rallumé une seule fois");

  console.log("\n4. Arrêter : dit, et pas relancé");
  const agents = noms.map(pidDe);
  const arret = geste("stop");
  verifier(arret.code === 0 && noms.every((x) => arret.dit.includes(x)), "arrêté, avec les agents fermés", arret.dit.replaceAll("\n", " / "));
  await dors(7000);
  verifier(etatUnite() !== "active" && geste("status").code === 3 && !agents.some(vit), "sept secondes plus tard, toujours arrêté", etatUnite());
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    if (MAC) launchctl("bootout", `${domaine}/${AGENT}`); else systemctl("stop", `${UNITE}.service`);
    if (MAC) await dors(2000);
    const reste = MAC ? launchctl("list").split("\n").filter((l) => l.includes(AGENT)).join() : systemctl("list-units", "--all", "--plain", "--no-legend", "berlioz-essai-*");
    verifier(!reste.includes(MAC ? AGENT : UNITE), "aucune unité ne reste", reste);
  }
});
