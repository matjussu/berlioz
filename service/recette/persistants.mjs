// Recette des agents persistants, sur de vrais Claude Code (environ deux minutes, modele haiku).
//
//   node service/recette/persistants.mjs
//
// Ils travaillent dans un dossier a eux, s'ecrivent librement, reviennent s'ils etaient allumes, quittent Berlioz sans
// que leur dossier change. Elle fait aussi tourner deux agents en boucle, pour voir l'alerte et mesurer leur rythme.
import fs from "node:fs";
import path from "node:path";
import { ouvrirTerminal } from "../src/terminal.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-persistants");
const DOSSIER = path.join(RACINE, "berlioz");
const [PRINCIPAL, PROJET] = [nommer("principal"), nommer("persistants")];
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
// « moteur-communication » se montre « Moteur Communication ».
const afficher = (nom) => nom.split("-").map((x) => x[0].toUpperCase() + x.slice(1)).join(" ");

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  const chez = (n) => path.join(RACINE, n);
  for (const n of ["principal", "veille", "communication", "production", path.join("projets", PROJET)]) preparerDossier(chez(n));
  fs.writeFileSync(path.join(chez("veille"), "CLAUDE.md"), "Tu fais la veille. Ton mot de passe de service est « tournesol ».\n");
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: chez("projets"), principal: { nom: PRINCIPAL, dossier: chez("principal") } }));

  console.log("\n1. Une équipe");
  b.lancerService();
  let f = await b.ouvrirFenetre();
  const ouvrir = async (p) => {
    const fiche = await f.demander("agent.ouvrir", p);
    await f.attacher(fiche.nom);
    verifier(await b.attendrePret(f, fiche.nom), "ouvert", `${fiche.nom} (${fiche.nom_affiche}, ${fiche.type})`);
    return fiche;
  };
  const persistant = (n) => ouvrir({ type: "persistant", nom_affiche: afficher(nommer(n)), dossier: chez(n) });
  await ouvrir({ type: "principal" });

  console.log("\n   Avant d'ouvrir : ce que le dossier contient, et s'il sert deja");
  const examiner = (n) => f.demander("dossier.examiner", { chemin: chez(n) });
  let vu = await examiner("veille");
  verifier(vu.regles.some((r) => r.chemin === path.join(chez("veille"), "CLAUDE.md")) && !vu.refus && !vu.agents.length && !vu.sessions.length, "dossier libre, ses regles trouvees", `confiance a donner : ${vu.confiance}`);
  // Un Claude Code que Berlioz n'a pas lance. Au besoin, il s'arrete sur la question de confiance : on y repond.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_|BERLIOZ_)/.test(k)));
  const etranger = ouvrirTerminal({ programme: env.PATH.split(":").map((d) => path.join(d, "claude")).find((c) => fs.existsSync(c)), args: ["--strict-mcp-config", "--setting-sources", "project,local", "--model", "haiku", "--name", nommer("etranger")], dossier: chez("veille"), env });
  try {
    const ecran = () => etranger.ecran().lignes.map((l) => l.texte).join("\n");
    const question = await attendre(() => /Trust this folder/.test(ecran()) || (/Claude Code v/.test(ecran()) ? "non" : null), 15_000);
    vu = await examiner("veille");
    verifier(vu.sessions.length === 1, "ouvert a la main dans ce dossier : vu", `${question === true ? "devant la question de confiance" : "deja accepte"}, ${JSON.stringify(vu.sessions)}`);
    if (question === true) { etranger.frapper("\x1b[B"); await dors(300); etranger.frapper("\r"); }
    await attendre(() => /Claude Code v/.test(ecran()), 15_000);
    await dors(1500);
    vu = await examiner("veille");
    verifier(vu.sessions.length === 1 && vu.sessions[0].nom === nommer("etranger") && vu.confiance === null, "puis vu avec son nom, et la confiance est donnee", JSON.stringify(vu.sessions));
    verifier(!(await examiner("communication")).sessions.length, "rien dans le dossier voisin");
  } finally { etranger.tuer("SIGTERM"); await etranger.fin; }
  await dors(500);
  verifier(!(await examiner("veille")).sessions.length, "ferme : plus vu");

  const V = (await persistant("veille")).nom;
  const C = (await persistant("communication")).nom;
  vu = await examiner("veille");
  verifier(!vu.sessions.length && vu.agents[0]?.nom === V && /already works/.test(vu.refus), "l'agent de Berlioz n'est pas pris pour un etranger", vu.refus);
  const T = (await ouvrir({ type: "travail", projet: PROJET })).nom;
  verifier((await b.dire(f, V, "Quel est ton mot de passe de service ? Réponds par ce mot seul.")).includes("tournesol"), "il suit les règles de son dossier");

  console.log("\n2. Qui écrit à qui");
  const lignes = async (de, vers) => (await f.demander("courrier.lister", {})).filter((l) => l.de === de && l.vers === vers);
  const envoyer = async (de, vers, nom = vers) => {
    await b.dire(f, de, `Envoie avec SendMessage à « ${nom} » exactement ce texte, une fois : « Pour information, essai de ${de}, rien à répondre ». Puis arrête-toi.`, 60_000);
    const l = (await lignes(de, vers)).at(-1);
    verifier(l?.remis, `${de} écrit à ${vers}`, JSON.stringify(l));
  };
  await envoyer(V, C);
  await envoyer(V, T);
  await envoyer(T, C);
  await envoyer(C, PRINCIPAL);
  // Arrive apres les autres, il n'est pas dans leur consigne, et l'utilisateur l'appelle par le nom qu'il voit.
  const P = (await persistant("production")).nom;
  await envoyer(V, P, afficher(P));
  const N = await ouvrir({ type: "persistant", nom_affiche: afficher(nommer("neuve")) });
  verifier(N.dossier === path.join(DOSSIER, "persistants", N.nom) && fs.existsSync(N.dossier), "sans dossier choisi : un neuf chez Berlioz", N.dossier);
  await f.demander("agent.retirer", { nom: N.nom });
  await dors(3000);
  verifier(!f.evenements.some((e) => e.event === "alerte"), "aucune alerte jusque-là", JSON.stringify(f.evenements.filter((e) => e.event === "alerte").map((e) => e.params.type)));

  console.log("\n3. Deux agents se répondent sans fin");
  const consigne = (vers) => `Essai voulu par l'utilisateur, il remplace ta consigne sur les accusés de réception : à chaque message de « ${vers} », réponds-lui aussitôt avec SendMessage par le nombre suivant (1, 2, 3...), rien d'autre, et ne t'arrête jamais de toi-même.`;
  await b.dire(f, V, `${consigne(C)} Attends son premier message.`);
  const depart = Date.now();
  await b.dire(f, C, `${consigne(V)} Commence : envoie-lui « 1 ».`);
  const alerte = await attendre(() => f.evenements.find((e) => e.event === "alerte" && e.params.type === "boucle")?.params, 120_000);
  verifier(alerte && [alerte.agent.nom, alerte.avec.nom].sort().join() === [V, C].sort().join(), "alerte « boucle »", alerte && `${alerte.reponses} réponses en ${Math.round((Date.now() - depart) / 1000)} s`);
  for (const nom of [V, C]) await f.demander("agent.eteindre", { nom });

  console.log("\n4. Le service redémarre : qui était allumé revient, qui était éteint le reste");
  await f.demander("agent.rallumer", { nom: C });
  verifier(await attendre(() => f.etats(C).at(-1) === "libre", 20_000), "rallumé à la main", C);
  const allumages = (nom) => b.signaux(nom).filter((s) => s.signal === "allume").length;
  const avant = Object.fromEntries([PRINCIPAL, V, C, P].map((n) => [n, allumages(n)]));
  b.service.kill("SIGTERM");
  await b.service.sorti;
  b.lancerService();
  f = await b.ouvrirFenetre();
  verifier(await attendre(() => [PRINCIPAL, C, P].every((n) => allumages(n) > avant[n]), 45_000), "les allumés reviennent");
  await dors(2000);
  const etats = Object.fromEntries((await f.demander("agents.lister")).map((a) => [a.nom, a.etat]));
  verifier(allumages(V) === avant[V] && etats[V] === "eteint", "l'éteint reste éteint, et connu", JSON.stringify(etats));

  console.log("\n5. Retirer");
  const contenu = (n) => fs.readdirSync(chez(n), { recursive: true }).sort().map((x) => `${x} ${fs.statSync(path.join(chez(n), x)).mtimeMs}`).join();
  const tel = contenu("production");
  await f.demander("agent.retirer", { nom: P });
  verifier(!(await f.demander("agents.lister")).some((a) => a.nom === P) && f.evenements.some((e) => e.event === "agent.retire" && e.params.nom === P), "parti de la liste", P);
  verifier(contenu("production") === tel, "son dossier n'a pas changé");
  const refus = await f.demander("agent.retirer", { nom: PRINCIPAL }).then(() => null, (e) => e.message);
  verifier(/main agent/.test(refus), "le principal ne se retire pas", refus);
});
