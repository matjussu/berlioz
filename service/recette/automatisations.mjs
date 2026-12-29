// Recette des automatisations, sur de vrais Claude Code (cinq au plus a la fois, environ deux
// minutes, modele haiku).
//
//   node service/recette/automatisations.mjs
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette-automatisations, sur le port 8792 (RECETTE_DOSSIER, RECETTE_PORT).
// Levier de falsification : BERLIOZ_SABOTAGE=echeance-gardee (une echeance partie reste due) ; la
// recette doit alors echouer sur le rattrapage unique.
import fs from "node:fs";
import path from "node:path";
import { JOURS } from "../src/horaires.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-automatisations");
const DOSSIER = path.join(RACINE, "berlioz");
const AUTOS = path.join(DOSSIER, "automatisations");
const PROJETS = [nommer("allume"), nommer("eteint"), nommer("neuf")];
const MOT = `ornithorynque${Math.floor(Math.random() * 900 + 100)}`;
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const p of PROJETS) preparerDossier(path.join(RACINE, "projets", p));
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  const messages = (nom, motif) => b.signaux(nom).filter((s) => s.signal === "message" && s.auteur === "utilisateur" && motif.test(s.debut));

  console.log("\n1. Un agent allumé, un agent éteint");
  b.lancerService();
  let f = await b.ouvrirFenetre();
  const ouvrir = async (projet) => {
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet });
    await f.attacher(nom);
    verifier(await b.attendrePret(f, nom), "prêt", nom);
    return nom;
  };
  const [A, B] = await Promise.all([ouvrir(nommer("allume")), ouvrir(nommer("eteint"))]);
  await b.dire(f, B, `Retiens ce mot : ${MOT}. Réponds « noté », puis attends un ordre.`);
  await f.demander("agent.eteindre", { nom: B });
  verifier(f.etats(B).at(-1) === "eteint", "éteint", B);

  console.log("\n2. Interpréter ne crée rien");
  // La prochaine minute qui laisse le temps de traduire et de confirmer.
  const quand = new Date(Math.ceil((Date.now() + 25_000) / 60_000) * 60_000);
  const H = `${String(quand.getHours()).padStart(2, "0")}:${String(quand.getMinutes()).padStart(2, "0")}`;
  const jour = new Intl.DateTimeFormat("fr-FR", { weekday: "long" }).format(quand);
  const t0 = Date.now();
  const phrases = [
    `tous les jours à ${H}, demande à ${A} la veille du jour, en une phrase et sans rien chercher`,
    `chaque ${jour} à ${H}, demande à ${B} quel mot il devait retenir`,
    `tous les jours à ${H}, ouvre un agent neuf sur ${nommer("neuf")} et demande-lui combien font 6 fois 7`,
    "de temps en temps, fais un point avec l'équipe",
  ];
  const lus = await Promise.all(phrases.map((phrase) => f.demander("automatisations.interpreter", { phrase })));
  console.log(`     (${((Date.now() - t0) / 1000).toFixed(1)} s pour quatre phrases)`);
  for (const l of lus) console.log(`     ${l.phrase}\n       -> ${l.en_clair ?? "(rien à confirmer)"}${l.problemes.length ? `\n       ? ${l.problemes.join(" / ")}` : ""}`);
  const [l1, l2, l3, flou] = lus;
  verifier(l1.horaire?.type === "daily" && l1.horaire.heure === H && l1.cible?.agent === A && /veille du jour/i.test(l1.texte), "vers un agent allumé, « la veille du jour » gardée");
  verifier(l2.horaire?.type === "weekly" && l2.horaire.jours.join() === JOURS[quand.getDay()] && l2.horaire.heure === H && l2.cible?.agent === B, "un jour de la semaine, vers un agent éteint");
  verifier(l3.horaire?.heure === H && l3.cible?.nouvel_agent?.projet === nommer("neuf") && !/^demande/i.test(l3.texte), "vers un agent neuf, à qui la question est posée", l3.texte);
  verifier([l1, l2, l3].every((l) => !l.problemes.length), "aucun doute inutile sur les trois phrases claires");
  verifier(flou.problemes.length && flou.problemes.every((p) => /\b(?:the|which|what|when|who|how|should)\b/i.test(p)), "une phrase floue dit ce qui manque, en anglais", flou.problemes.join(" / "));
  verifier(!(await f.demander("automatisations.lister")).length && !fs.readdirSync(AUTOS).length, "rien n'est créé");

  console.log("\n3. Confirmées, elles partent à l'heure");
  const creees = await Promise.all([l1, l2, l3].map((l) => f.demander("automatisations.creer", l)));
  const [s1, s2, s3] = creees.map((a) => a.slug);
  verifier(creees.every((a) => Date.parse(a.prochain) === quand.getTime()) && Date.now() < quand, "créées avant l'heure, prochain passage annoncé", creees.map((a) => a.slug).join(", "));
  const lire = async (slug) => (await f.demander("automatisations.lister")).find((a) => a.slug === slug);
  const passages = () => Object.fromEntries((f.evenements.findLast((e) => e.event === "automatisations.change")?.params.automatisations ?? []).map((a) => [a.slug, a.passages]));
  await attendre(() => Date.now() >= quand, 90_000);
  // Un dossier jamais ouvert demande la confiance de l'utilisateur : la recette repond a sa place.
  const neuf = await attendre(() => f.evenements.find((e) => e.event === "agent.change" && e.params.agent.projet === nommer("neuf"))?.params.agent.nom, 20_000);
  if (neuf) { await f.attacher(neuf); await b.attendrePret(f, neuf); }
  verifier(await attendre(() => [s1, s2, s3].every((s) => passages()[s]?.[0]?.reussi), 40_000), "trois passages réussis", JSON.stringify([s1, s2, s3].map((s) => passages()[s]?.[0])));
  const premiers = [s1, s2, s3].map((s) => passages()[s][0]);
  await f.demander("automatisations.supprimer", { slug: s3 }); // sinon, sous le levier, un agent neuf toutes les dix secondes
  const retards = premiers.map((p) => (Date.parse(p.heure) - quand) / 1000);
  verifier(retards.every((r) => r >= 0 && r <= 11), "à l'heure, à onze secondes près", `${retards.join(", ")} s`);
  const reponse = (nom, motif) => attendre(() => b.signaux(nom).findLast((s) => s.signal === "fin-de-tour" && motif.test(s.reponse ?? "")), 45_000);
  verifier(await attendre(() => messages(A, /veille du jour/i).length === 1, 10_000), "l'agent allumé a reçu le texte");
  verifier(await reponse(B, new RegExp(MOT)), "l'agent éteint a été rallumé avec sa conversation : il redonne le mot", MOT);
  verifier(neuf && await reponse(neuf, /42|quarante-deux/i), "l'agent neuf a répondu à son premier message", neuf);
  verifier(JSON.parse(fs.readFileSync(path.join(AUTOS, `${s1}.json`), "utf8")).passages[0].reussi, "la trace est dans le fichier de l'automatisation");

  console.log("\n4. Trois jours d'absence : un seul rattrapage");
  await f.demander("automatisations.modifier", { slug: s2, active: false });
  await attendre(() => f.etats(A).at(-1) !== "travaille", 30_000);
  b.service.kill("SIGTERM");
  await b.service.sorti;
  for (const s of [s1, s2]) {
    const a = JSON.parse(fs.readFileSync(path.join(AUTOS, `${s}.json`), "utf8"));
    fs.writeFileSync(path.join(AUTOS, `${s}.json`), JSON.stringify({ ...a, depuis: new Date(Date.now() - 3 * 86_400_000).toISOString() }));
  }
  b.lancerService();
  f = await b.ouvrirFenetre();
  verifier(await attendre(() => messages(A, /veille du jour/i).length === 2, 40_000), "le texte manqué est parti");
  const depart = Date.now();

  console.log("\n5. Un agent en « T'attend » ne reçoit rien par-dessus sa question");
  await attendre(() => f.etats(B).at(-1) === "libre", 20_000);
  await b.dire(f, B, "Pose-moi cette question, puis arrête-toi pour attendre ma réponse : « On garde ce mot ? »");
  verifier(f.etats(B).at(-1) === "t-attend", "il attend l'utilisateur", f.fiches(B).at(-1)?.question);
  const avant = messages(B, /mot/i).length;
  await f.demander("automatisations.lancer", { slug: s2 });
  verifier(await f.demander("automatisations.lancer", { slug: s2 }).then(() => false, (e) => /already running/.test(e.message)), "un deuxième passage en même temps est refusé");
  await dors(6000);
  verifier(messages(B, /mot/i).length === avant && (await lire(s2)).en_cours, "six secondes plus tard : rien d'écrit, le passage attend");
  await f.demander("agent.ecrire", { nom: B, texte: "Oui, on le garde. Attends un ordre.", entree: true });
  verifier(await attendre(() => passages()[s2]?.at(-1)?.reussi, 45_000), "question répondue : le texte part");

  await dors(Math.max(0, 25_000 - (Date.now() - depart)));
  const fin = await f.demander("automatisations.lister");
  verifier(messages(A, /veille du jour/i).length === 2 && fin.find((a) => a.slug === s1).passages.length === 2, "vingt-cinq secondes après le rattrapage : toujours un seul", `${messages(A, /veille du jour/i).length} messages en tout`);
  verifier(fin.find((a) => a.slug === s2).passages.length === 2 && fin.find((a) => a.slug === s2).passages.at(-1).prevu === null, "désactivée : seul le lancement à la main est passé");
  verifier(!fin.some((a) => a.slug === s3), "supprimée : elle ne revient pas");
});
