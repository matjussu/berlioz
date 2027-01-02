// La recette de l'endurance : cinq agents a la fois qui travaillent vraiment, puis un resume de contexte
// en pleine mission. Elle rend des chiffres bruts. Compter cinq a huit minutes.
//
//   node service/recette/endurance.mjs     (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier, reponseEnvoi, trierCourrier } from "./outils.mjs";

const RACINE = lieu("recette-endurance");
const DOSSIER = path.join(RACINE, "berlioz");
const PRINCIPAL = nommer("principal");
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier, signaux } = b;
const lireFiche = (md) => fs.readFileSync(md, "utf8");

// Memoire vive tenue en propre par un programme et ses enfants (PSS : la part partagee est divisee), en Mo.
function memoire(pid) {
  const lignes = execFileSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  let total = 0;
  for (const file = [pid]; file.length; ) {
    const p = file.pop();
    file.push(...lignes.filter(([, pere]) => pere === p).map(([enfant]) => enfant));
    try { total += Number(/^Pss:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${p}/smaps_rollup`, "utf8"))[1]); } catch { /* fini entre-temps */ }
  }
  return Math.round(total / 1024);
}
const pidDe = (nom) => { try { return JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", nom, "process.json"), "utf8")).pid; } catch { return null; } };

// L'arbitre independant : le journal que Claude Code tient lui-meme, a la milliseconde.
function transcription(fiche) {
  const racine = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects");
  const f = fs.readdirSync(racine).map((d) => path.join(racine, d, `${fiche.session}.jsonl`)).find((x) => fs.existsSync(x));
  return fs.readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => !l.isSidechain);
}
const finsDeTour = (lignes) => [...new Map(lignes.filter((l) => l.type === "assistant" && l.message.stop_reason === "end_turn").map((l) => [l.message.id, Date.parse(l.timestamp)])).values()];
const chiffres = (t) => { const s = [...t].sort((x, y) => x - y); return s.length ? `n=${s.length}, médiane ${s[s.length >> 1]} ms, max ${s.at(-1)} ms` : "aucun"; };

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  const projets = ["calcul", "texte"].map(nommer);
  for (const d of [path.join(RACINE, "principal"), ...projets.map((p) => path.join(RACINE, "projets", p))]) preparerDossier(d);
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ projects_folder: path.join(RACINE, "projets"), main_agent: { name: PRINCIPAL, folder: path.join(RACINE, "principal") } }));
  b.lancerService();
  const f = await b.ouvrirFenetre();
  f.ws.on("message", (m) => { const o = JSON.parse(m); if (o.event === "agent.change") recus.push({ t: Date.now(), ...o.params.agent }); });
  const recus = [];
  const ouvrir = async (p) => { const { nom } = await f.demander("agent.ouvrir", p); await f.attacher(nom); verifier(await b.attendrePret(f, nom), "ouvert", nom); return nom; };

  console.log("\n1. Cinq agents : un principal, deux de travail, leurs équipiers");
  const P = await ouvrir({ type: "principal" });
  const [A, B] = await Promise.all(projets.map((projet) => ouvrir({ type: "travail", projet })));
  const [Ea, Eb] = await Promise.all([A, B].map((parent) => ouvrir({ type: "equipier", parent, role: "relecteur" })));
  const tous = [P, A, B, Ea, Eb];
  const service = JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")).pid;
  const releves = [];
  const relever = () => releves.push({ service: memoire(service) - tous.reduce((s, n) => s + (pidDe(n) ? memoire(pidDe(n)) : 0), 0), ...Object.fromEntries(tous.map((n) => [n, pidDe(n) ? memoire(pidDe(n)) : 0])) });
  relever();
  const minuterie = setInterval(relever, 5000);

  console.log("\n2. Ils travaillent tous ensemble");
  const t0 = Date.now();
  const envois = [];
  const dire = async (nom, texte) => { const n = recus.length; const t = Date.now(); await f.demander("agent.ecrire", { nom, texte, entree: true }); const v = await attendre(() => recus.slice(n).find((r) => r.nom === nom && r.etat === "travaille"), 15_000); if (v) envois.push(v.t - t); };
  const mission = (quoi, relecteur) => `Écris en JavaScript ${quoi}, dans un fichier, avec un fichier de tests lancé par « node --test ». Fais-le en trois étapes notées dans tes tâches : écrire, tester, faire relire. ` +
    `Pour la relecture, envoie le chemin des fichiers à ${relecteur} par SendMessage, attends son retour, corrige si besoin, puis relance les tests.`;
  await Promise.all([
    dire(A, mission("une calculatrice d'expressions avec parenthèses et priorités (+ - * /), sans eval", Ea)),
    dire(B, mission("un compteur de mots, de lignes et de mots les plus fréquents d'un texte français", Eb)),
    dire(P, `Demande à ${A} puis à ${B}, par SendMessage, sur quoi ils travaillent, en une phrase. Attends leurs réponses, puis résume-les-moi.`),
  ]);
  const calme = async () => (await f.demander("agents.lister")).every((a) => a.etat !== "travaille" && a.etat !== "demarre");
  let depuis = null;
  for (const limite = Date.now() + 300_000; Date.now() < limite; await dors(1000)) {
    if (!(await calme())) depuis = null;
    else if (Date.now() - (depuis ??= Date.now()) > 6000) break;
  }
  clearInterval(minuterie);
  verifier(depuis, "tous au repos à la fin", `${Math.round((Date.now() - t0) / 1000)} s de travail`);
  const fiches = Object.fromEntries((await f.demander("agents.lister")).map((a) => [a.nom, a]));
  // Un agent peut rendre son equipier apres la relecture : sa consigne le lui demande.
  const rendu = (n) => [Ea, Eb].includes(n) && signaux(n).some((s) => s.signal === "eteint" && s.raison === "prompt_input_exit");
  verifier(tous.every((n) => fiches[n].etat === "libre" || (fiches[n].etat === "eteint" && rendu(n)) || (fiches[n].etat === "t-attend" && fiches[n].question)), "états de la fin", tous.map((n) => `${n} ${fiches[n].etat}`).join(", "));
  verifier(!recus.some((r) => r.etat === "interrompu" || (r.etat === "eteint" && !rendu(r.nom))), "aucun agent interrompu");
  verifier(new Set(recus.filter((r) => r.etat === "travaille" && r.t > t0).map((r) => r.nom)).size === 5, "les cinq ont travaillé");

  // Chaque fin de tour du journal de Claude Code a son signal ; delai jusqu'a la fenetre.
  const delais = [];
  for (const n of tous) {
    const fins = finsDeTour(transcription(fiches[n])).filter((t) => t > t0);
    const vues = signaux(n).filter((s) => ["fin-de-tour", "fin-refusee"].includes(s.signal) && Date.parse(s.heure) >= t0 - 1000);
    verifier(fins.length > 0 && fins.length === vues.length, `${n} : fins de tour`, `${fins.length} dans son journal, ${vues.length} signalées`);
    for (const t of fins) {
      const r = recus.find((x) => x.nom === n && x.t >= t - 50 && x.etat !== "travaille");
      const suivante = fins.find((x) => x > t) ?? Infinity;
      if (r && r.t < suivante) delais.push(r.t - t);
    }
  }
  const courrier = (await f.demander("courrier.lister")).filter((l) => tous.includes(l.de));
  const { remis, renvoyes, perdus } = trierCourrier(courrier);
  verifier(remis.length >= 6 && !perdus.length, "courrier entre agents, rien de perdu", `${remis.length} remis, ${renvoyes.length} refusés puis renvoyés, ${perdus.length} perdus`);
  for (const l of [...perdus, ...renvoyes]) {
    console.log(`     ${l.renvoye ? "renvoyé" : "PERDU"} ${l.heure.slice(11, 19)} ${l.de} vers ${l.vers}, refuse ${l.refuse}, remis ${l.remis} : ${l.debut.slice(0, 80)}`);
    console.log(`       réponse à l'agent : ${reponseEnvoi(transcription(fiches[l.de]), l).slice(0, 300)}`);
  }
  for (const [n, d] of [[A, projets[0]], [B, projets[1]]]) {
    const dossier = path.join(RACINE, "projets", d);
    const tests = fs.readdirSync(dossier, { recursive: true }).filter((x) => /test/.test(x) && /\.m?js$/.test(x));
    let ok = false;
    try { execFileSync(process.execPath, ["--test", ...tests], { cwd: dossier, env: { ...process.env, NODE_TEST_CONTEXT: "" }, stdio: "pipe", timeout: 30_000 }); ok = tests.length > 0; } catch { /* rouge */ }
    verifier(ok, `${n} : ses tests passent, relancés par la recette`, tests.join(", "));
  }
  console.log(`     envoi puis « travaille » à la fenêtre : ${chiffres(envois)}`);
  console.log(`     fin du tour (journal de Claude Code) puis fenêtre : ${chiffres(delais)}`);
  console.log(`     mémoire, Mo (début / max / fin, ${releves.length} relevés) :`);
  for (const k of ["service", ...tous]) console.log(`       ${k} : ${releves[0][k]} / ${Math.max(...releves.map((r) => r[k]))} / ${releves.at(-1)[k]}`);

  console.log("\n3. Un résumé de contexte en pleine mission");
  await Promise.all([Ea, Eb, B, P].map((n) => f.demander("agent.eteindre", { nom: n })));
  const md = path.join(fiches[A].mission, "mission.md");
  await b.dire(f, A, "Nouvelle étape de la même mission, en deux temps. Premier temps : ajoute l'opérateur puissance (^) à la calculatrice, avec ses tests. Second temps, que tu feras quand je te le dirai : le modulo (%). Note les deux dans tes tâches et fais seulement le premier maintenant.", 120_000);
  const [avantResume, n] = [lireFiche(md), signaux(A).length];
  const restantes = (await f.demander("mission.lire", { agent: A })).sections.taches.filter((t) => t.etat !== "fait");
  verifier(restantes.some((t) => /modulo|%/i.test(t.texte)), "la mission n'est pas finie : le modulo reste", restantes.map((t) => `${t.texte.slice(0, 50)} [${t.etat}]`).join(" ; "));
  await f.demander("agent.ecrire", { nom: A, texte: "/compact", entree: true });
  const resume = await attendre(() => signaux(A).slice(n).find((s) => s.signal === "allume" && s.source === "compact"), 120_000);
  verifier(resume, "contexte résumé, signalé par Claude Code", JSON.stringify(resume));
  await attendre(() => f.etats(A).at(-1) !== "travaille", 10_000);
  await dors(2000);
  console.log(`     état après le résumé : ${(await f.demander("agents.lister")).find((a) => a.nom === A).etat}`);
  const suite = await b.dire(f, A, "Second temps.", 120_000);
  verifier(suite, "il continue", suite.slice(0, 160));
  const apres = await f.demander("mission.lire", { agent: A });
  verifier(lireFiche(md) !== avantResume && apres.sections.taches.some((t) => /modulo|%/i.test(t.texte) && t.etat === "fait"), "sa fiche suit toujours", apres.sections.taches.map((t) => `${t.texte.slice(0, 40)} [${t.etat}]`).join(" ; "));
  verifier(apres.sections.attente, "sa ligne « Waiting for » est tenue", JSON.stringify(apres.sections.attente));
  const tour = signaux(A).slice(n).filter((s) => ["fin-de-tour", "fin-refusee"].includes(s.signal));
  verifier(tour.at(-1)?.signal === "fin-de-tour", "le contrôle de fin de tour passe", tour.map((s) => s.signal).join(", "));
  const q = await b.dire(f, A, "Sans chercher ni ouvrir de fichier : quel est le chemin de ta fiche de mission ? Le chemin seul.");
  verifier(q.includes("mission.md") && q.includes(path.basename(fiches[A].mission)), "il connaît toujours sa consigne", q);
  await f.demander("mission.terminer", { agent: A });
  verifier(await f.attendreEtat(A, "eteint", 90_000), "mission close, agent éteint");
  const cr = (await f.demander("mission.lire", { agent: A })).sections.compte_rendu;
  verifier(Object.keys(cr).length === 5 && Object.values(cr).every((t) => t.trim()), "cinq titres remplis", Object.keys(cr).join(", "));
}

await b.jouer(jouer, 660_000);
