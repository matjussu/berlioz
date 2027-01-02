// Recette du bouton « Ask main to repair it », avec un vrai agent principal (un Claude Code, modele haiku, environ
// une minute) : des notes abimees, puis une automatisation abimee, que le service demande au principal de reparer.
//
//   node service/recette/reparation.mjs
import fs from "node:fs";
import path from "node:path";
import { PORT, attendre, banc, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-reparation");
const DOSSIER = path.join(RACINE, "berlioz");
const PRINCIPAL = nommer("principal");
const NOTES = path.join(DOSSIER, "notes.json");
const DERNIERE = path.join(RACINE, "derniere-reponse.txt");
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const lire = (f) => fs.readFileSync(f, "utf8");
const json = (f) => { try { return JSON.parse(lire(f)); } catch { return null; } };

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  // Le journal des signaux coupe une reponse a 500 caracteres : celle-ci est gardee entiere.
  const noter = `'${process.execPath}' -e 'require("fs").writeFileSync(process.argv[1], JSON.parse(require("fs").readFileSync(0, "utf8")).last_assistant_message)' '${DERNIERE}'`;
  preparerDossier(path.join(RACINE, "principal"), { hooks: { Stop: [{ hooks: [{ type: "command", command: noter }] }] } });
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ main_agent: { name: PRINCIPAL, folder: path.join(RACINE, "principal") } }));
  b.lancerService();
  let f = await b.ouvrirFenetre();
  const refus = (verbe, p) => f.demander(verbe, p).then(() => null, (e) => e.message);
  await f.demander("notes.ajouter", { texte: "Appeler le garage" });
  await f.demander("notes.ajouter", { texte: "Arroser les plantes" });
  const avant = json(NOTES);
  const creee = await f.demander("automatisations.creer", { nom: "matin", phrase: "", horaire: { type: "daily", heure: "08:30" }, cible: { nouvel_agent: true }, texte: "Bonjour" });

  // Ce que le bouton declenche : le principal recoit la demande, travaille, et le tour finit sans rien demander.
  const reparer = async (fichier) => {
    const abime = lire(fichier);
    const depart = Date.now();
    const debut = b.signaux(PRINCIPAL).length;
    const rendu = await f.demander("fichier.reparer", { fichier });
    const suite = () => b.signaux(PRINCIPAL).slice(debut);
    const fini = await attendre(() => suite().find((s) => ["fin-de-tour", "tour-coupe", "demande"].includes(s.signal)), 90_000);
    verifier(rendu.agent === PRINCIPAL && suite().some((s) => s.signal === "message" && s.auteur === "utilisateur"), "la demande arrive au principal, comme un message de l'utilisateur", JSON.stringify(rendu));
    verifier(fini?.signal === "fin-de-tour", "il finit sans demander de permission", fini?.question ?? fini?.reponse);
    verifier(fs.existsSync(`${fichier}.copy`) && lire(`${fichier}.copy`) === abime, "l'original abîmé est gardé à côté");
    await attendre(() => fs.existsSync(DERNIERE) && fs.statSync(DERNIERE).mtimeMs > depart, 5000);
    return lire(DERNIERE);
  };

  console.log("\n1. Des notes abîmées pendant que Berlioz tourne");
  fs.writeFileSync(NOTES, lire(NOTES).replace(/\]\s*$/, ""));
  const dit = await refus("notes.lister");
  const annonce = await attendre(() => f.evenements.find((e) => e.event === "fichier.abime")?.params, 3000);
  verifier(annonce?.quoi === "notes" && annonce.fichier === NOTES && dit?.endsWith(annonce.message), "signalées", `${dit} ${JSON.stringify(annonce)}`);
  verifier(/no main agent/.test(await refus("fichier.reparer", { fichier: NOTES }) ?? ""), "sans agent principal : refus clair");
  const fiche = await f.demander("agent.ouvrir", { type: "principal" });
  await f.attacher(fiche.nom);
  verifier(await b.attendrePret(f, fiche.nom), "principal ouvert", fiche.nom);
  // Il ecrit en francais ; la demande de Berlioz est en anglais, la reponse doit rester en francais.
  await b.dire(f, fiche.nom, "Bonjour. Réponds seulement : prêt.");
  const sain = path.join(DOSSIER, "automations", `${creee.slug}.json`);
  verifier(await refus("fichier.reparer", { fichier: sain }), "un fichier que Berlioz n'a pas signalé : refusé", await refus("fichier.reparer", { fichier: sain }));
  await reparer(NOTES);
  const apres = await f.demander("notes.lister").catch(() => null);
  verifier(JSON.stringify(apres) === JSON.stringify(avant), "les deux notes sont revenues, sans redémarrage", JSON.stringify(apres));
  verifier(!(await f.demander("service.etat")).abimes.length, "et le signalement s'est effacé seul");

  console.log("\n2. Une automatisation abîmée, trouvée au démarrage");
  const bonne = json(sain);
  b.service.kill("SIGTERM");
  await b.service.sorti;
  fs.writeFileSync(sain, lire(sain).replace('"horaire": {', '"horaire": '));
  const relancer = async () => { const n = b.signaux(PRINCIPAL).length; b.lancerService(); f = await b.ouvrirFenetre(); await f.attacher(PRINCIPAL); return b.attendrePret(f, PRINCIPAL, n); };
  verifier(await relancer(), "redémarré, le principal est revenu");
  let etat = await f.demander("service.etat");
  verifier(etat.abimes.length === 1 && etat.abimes[0].fichier === sain, "signalée", etat.abimes[0]?.message);
  const reponse = await reparer(sain);
  verifier(JSON.stringify(json(sain)) === JSON.stringify(bonne), "fichier rendu à l'identique", lire(sain).replace(/\s+/g, " ").slice(0, 200));
  verifier(/red[ée]marr/i.test(reponse), "il dit de redémarrer Berlioz", reponse.split("\n").find((l) => /red[ée]marr/i.test(l)));
  b.service.kill("SIGTERM");
  await b.service.sorti;
  verifier(await relancer(), "redémarré");
  etat = await f.demander("service.etat");
  verifier(!etat.abimes.length && (await f.demander("automatisations.lister")).some((a) => a.slug === creee.slug), "l'automatisation est de retour, plus rien de signalé");
  verifier(!b.signaux().some((s) => s.signal === "tour-coupe"), "aucun tour coupé par Claude");
  console.log(`     jauge : ${JSON.stringify(f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.quota)?.params.quota)}`);
}, 330_000);
