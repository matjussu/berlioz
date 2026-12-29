// La recette du service qui dure, lance par systemd dans une unite passagere : rien n'est installe. Le
// service et tous les agents sont tues d'un coup, comme a l'extinction du PC ; tout doit revenir.
//
//   node service/recette/durable.mjs       (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { uniteSystemd } from "../src/session.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-durable");
const DOSSIER = path.join(RACINE, "berlioz");
const GESTE = fileURLToPath(new URL("../bin/berlioz-service.mjs", import.meta.url));
const UNITE = `berlioz-essai-${process.pid}`;
const MOT = `cerise-${process.pid % 1000}`;
const CLAUDE = ["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"];

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier, signaux } = b;
const env = { ...process.env, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: String(PORT) };
const systemctl = (...a) => spawnSync("systemctl", ["--user", ...a], { encoding: "utf8" }).stdout.trim();
const etatUnite = () => systemctl("show", `${UNITE}.service`, "-p", "ActiveState", "--value");
const geste = (...a) => { const r = spawnSync(process.execPath, [GESTE, ...a], { env, encoding: "utf8" }); return { code: r.status, dit: (r.stdout + r.stderr).trim() }; };
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pidDe = (nom) => JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", nom, "programme.json"), "utf8")).pid;
const pidService = () => JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")).pid;
// Les programmes qui tiennent une conversation, vus par le systeme.
const programmes = (nom) => execFileSync("ps", ["-eo", "pid=,args="], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter((l) => l.includes(`--name ${nom} `)).map((l) => Number(l.trim().split(" ")[0]));

// Les reglages memes de l'unite que Berlioz poserait, moins son nom et son installation.
function lancerUnite() {
  const unite = uniteSystemd({ dossier: DOSSIER, port: PORT, env: process.env });
  const props = unite.split("\n").filter((l) => /^(StartLimit|Restart|KillMode|TimeoutStop)/.test(l)).flatMap((l) => ["-p", l]);
  const variables = [...unite.matchAll(/^Environment="(.*)"$/gm)].map(([, v]) => `--setenv=${v.replaceAll("%%", "%")}`);
  execFileSync("systemd-run", ["--user", `--unit=${UNITE}`, "--collect", ...props, ...variables, `--setenv=BERLIOZ_CLAUDE_ARGS=${JSON.stringify(CLAUDE)}`, process.execPath, GESTE], { stdio: "pipe" });
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  const projets = ["repos", "question", "travail"].map(nommer);
  for (const p of projets) preparerDossier(path.join(RACINE, "projets", p));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));

  console.log("\n1. Le service dans une unité passagère, trois agents");
  lancerUnite();
  let f = await b.ouvrirFenetre();
  verifier(etatUnite() === "active", "unité active", UNITE);
  const deux = geste("demarrer");
  verifier(deux.code === 0 && /tourne déjà/.test(deux.dit), "un deuxième démarrage ne lance rien et le dit", deux.dit);
  const [R, Q, T] = await Promise.all(projets.map(async (projet) => {
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet });
    await f.attacher(nom);
    verifier(await b.attendrePret(f, nom), "ouvert", nom);
    return nom;
  }));
  await Promise.all([
    b.dire(f, R, `Retiens ce mot : ${MOT}. Réponds seulement « noté ».`),
    b.dire(f, Q, "Pose-moi exactement cette question et attends ma réponse : « Rouge ou bleu ? »"),
    f.demander("agent.ecrire", { nom: T, texte: "Lance la commande bash « sleep 90 », en avant-plan, puis dis « fini ».", entree: true }),
  ]);
  verifier(await attendre(() => signaux(T).some((s) => s.signal === "outil" && s.outil === "Bash"), 30_000), "le troisième est en plein travail");
  const avant = Object.fromEntries((await f.demander("agents.lister")).map((a) => [a.nom, a]));
  verifier(avant[Q].etat === "t-attend" && /rouge/i.test(avant[Q].question), "le deuxième attend une réponse", avant[Q].question);

  console.log("\n2. Tout est tué d'un coup, puis systemd relance le service");
  const anciens = [pidService(), ...[R, Q, T].map(pidDe)];
  const n = signaux().length;
  const t = Date.now();
  systemctl("kill", "--kill-whom=all", "--signal=KILL", `${UNITE}.service`);
  verifier(await attendre(() => !anciens.some(vit), 3000), "service et agents morts", anciens.join(" "));
  const s = await attendre(() => { try { return pidService() !== anciens[0] && vit(pidService()) && pidService(); } catch { return null; } }, 20_000);
  verifier(s, "service relancé par systemd", `${Date.now() - t} ms, programme ${s}`);
  f.ws.close();
  f = await b.ouvrirFenetre();
  verifier(await attendre(() => [R, Q, T].every((x) => signaux(x).some((y, i, tous) => y.signal === "allume" && y.source === "resume")), 45_000), "les trois ont repris leur conversation", `${Date.now() - t} ms`);
  await dors(1500);

  console.log("\n3. Chacun où il en était, sans doublon");
  const liste = await f.demander("agents.lister");
  const apres = Object.fromEntries(liste.map((a) => [a.nom, a]));
  verifier(liste.length === 3 && [R, Q, T].every((x) => apres[x].session === avant[x].session && apres[x].mission === avant[x].mission), "mêmes agents, mêmes conversations, mêmes missions");
  for (const x of [R, Q, T]) {
    const p = programmes(x);
    verifier(p.length === 1 && p[0] === pidDe(x), `${x} : un seul programme`, p.join(" "));
  }
  verifier(apres[Q].etat === "t-attend" && apres[Q].question === avant[Q].question, "la question attend toujours", `${apres[Q].etat}, ${apres[Q].question}`);
  verifier(apres[R].etat === "libre", "l'agent au repos est libre", apres[R].etat);
  console.log(`     l'agent coupé en plein travail : ${apres[T].etat}${apres[T].question ? `, « ${apres[T].question} »` : ""}`);
  verifier(["libre", "t-attend"].includes(apres[T].etat), "l'agent coupé en plein travail ne se dit pas au travail");
  await Promise.all([R, Q, T].map((x) => f.attacher(x)));
  const [mot, couleur, reste] = await Promise.all([b.dire(f, R, "Quel mot devais-tu retenir ? Réponds par ce mot seul."), b.dire(f, Q, "Bleu. Réponds seulement : bleu, bien reçu."), b.dire(f, T, "Quelle commande t'avais-je demandé de lancer ? Cite-la, ne la relance pas.")]);
  verifier(mot.includes(MOT), "le premier se souvient", mot);
  verifier(/bleu/i.test(couleur), "le deuxième reçoit la réponse à sa question", couleur);
  verifier(/sleep 90/.test(reste), "le troisième sait ce qu'il faisait", reste);
  verifier(signaux().slice(n).filter((x) => x.signal === "allume").length === 3, "chacun rallumé une seule fois");

  console.log("\n4. Arrêter : dit, et pas relancé");
  const agents = [R, Q, T].map(pidDe);
  const arret = geste("arreter");
  verifier(arret.code === 0 && [R, Q, T].every((x) => arret.dit.includes(x)), "arrêté, avec les agents fermés", arret.dit.replaceAll("\n", " / "));
  await dors(7000);
  verifier(etatUnite() !== "active" && geste("etat").code === 3 && !agents.some(vit), "sept secondes plus tard, toujours arrêté", etatUnite());
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    systemctl("stop", `${UNITE}.service`);
    const reste = systemctl("list-units", "--all", "--plain", "--no-legend", "berlioz-essai-*");
    verifier(!reste.includes(UNITE), "aucune unité ne reste", reste);
  }
});
