// Recette du socle, sur de vrais Claude Code (environ une minute, modele haiku).
//
//   node service/recette/socle.mjs        (RECETTE_AFFICHAGE=classique : hors du plein ecran)
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette, sur le port 8792 (RECETTE_DOSSIER, RECETTE_PORT), sans les serveurs MCP
// ni les reglages de l'utilisateur. Leviers de falsification : BERLIOZ_SABOTAGE=reprise-neuve
// (la relance oublie la conversation) ou mort-muette (la mort d'un agent n'est pas constatee) ;
// la recette doit alors echouer.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { PORT, attendre, banc, dors, lieu, lisible, nommer, preparerDossier } from "./outils.mjs";

const DOSSIER = lieu("recette");
const MOT = `ornithorynque${Math.floor(Math.random() * 900 + 100)}`;
const b = banc({ dossier: DOSSIER, port: PORT, permission: "manual" });
const { verifier, signaux, attendrePret } = b;
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Une image PNG d'une seule couleur.
function image([r, v, b], cote = 64) {
  const bloc = (type, d) => {
    const corps = Buffer.concat([Buffer.from(type), d]);
    const [avant, apres] = [Buffer.alloc(4), Buffer.alloc(4)];
    avant.writeUInt32BE(d.length);
    apres.writeUInt32BE(zlib.crc32(corps));
    return Buffer.concat([avant, corps, apres]);
  };
  const tete = Buffer.from([0, 0, 0, cote, 0, 0, 0, cote, 8, 2, 0, 0, 0]);
  const ligne = Buffer.concat([Buffer.alloc(1), Buffer.alloc(cote * 3, Buffer.from([r, v, b]))]);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), bloc("IHDR", tete), bloc("IDAT", zlib.deflateSync(Buffer.concat(Array(cote).fill(ligne)))), bloc("IEND", Buffer.alloc(0))]);
}

async function jouer() {
  fs.rmSync(DOSSIER, { recursive: true, force: true });
  preparerDossier(path.join(DOSSIER, "projets", nommer("socle")));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ projects_folder: path.join(DOSSIER, "projets") }));

  console.log("\n1. Ouvrir un agent et lire son terminal");
  b.lancerService();
  let f = await b.ouvrirFenetre();
  const etat = await f.demander("service.etat");
  verifier(etat.harnais[0]?.version, "service.etat", JSON.stringify(etat));
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("socle") });
  await f.attacher(nom);
  verifier(await attendrePret(f, nom), "agent ouvert, démarrage signalé", nom);
  verifier(await attendre(() => f.ecran(nom).includes("❯"), 5000), "invite lue dans le terminal");
  const f2 = await b.ouvrirFenetre();
  verifier(lisible((await f2.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 })).tampon).includes("❯"), "une deuxième fenêtre reçoit le tampon");
  f2.ws.close();

  console.log("\n2. Une tâche");
  f.evenements.length = 0;
  const r1 = await b.dire(f, nom, `Retiens ce mot : ${MOT}.\nRéponds seulement « noté ».`);
  verifier(r1, "l'agent a répondu", r1);
  verifier(f.etats(nom).join() === "travaille,libre", "états", f.etats(nom).join(" puis "));
  const jauge = await attendre(() => f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.contexte_pct !== null), 5000);
  verifier(jauge?.params.modele && jauge.params.quota, "jauge", JSON.stringify(jauge?.params));

  console.log("\n3. Une permission, puis une interruption");
  f.evenements.length = 0;
  await f.demander("agent.ecrire", { nom, texte: "Lance exactement cette commande bash, puis dis OK : touch essai.txt && sleep 4", entree: true });
  await f.attendreEtat(nom, "t-attend");
  const question = f.evenements.findLast((e) => e.event === "agent.change")?.params.agent.question;
  verifier(question?.includes("touch essai.txt"), "état t-attend avec sa question", question);
  const refus = await f.demander("image.coller", { nom, base64: image([255, 0, 0]).toString("base64") }).then(() => null, (e) => e.message);
  verifier(/A question or a menu is open/.test(refus) && !fs.existsSync(path.join(DOSSIER, "agents", nom, "images")), "une image est refusée pendant la question", refus);
  await dors(700);
  const accord = Date.now();
  await f.demander("terminal.frappe", { nom, donnees: "\r" });
  await f.attendreEtat(nom, "travaille", 3000);
  verifier(f.etats(nom).at(-1) === "travaille", "permission donnée : travaille", `${Date.now() - accord} ms après la touche`);
  const outilFini = await attendre(() => signaux().find((s) => s.signal === "outil-fini"), 15_000);
  verifier(outilFini, "PostToolUse reçu", `${Date.now() - accord} ms après la touche`);
  verifier(await f.attendreEtat(nom, "libre"), "fin du tour : libre");
  await f.demander("agent.ecrire", { nom, texte: "Écris un poème de 80 vers sur la mer.", entree: true });
  await f.attendreEtat(nom, "travaille");
  await dors(4000);
  await f.demander("terminal.frappe", { nom, donnees: "\x1b" });
  verifier(await f.attendreEtat(nom, "libre", 4000), "Échap en plein tour : libre");
  await dors(1000); // colle a Echap, Ctrl+C ferait une autre touche, et le tour continuerait
  await f.demander("terminal.frappe", { nom, donnees: "\x03" }); // vide la saisie, que Claude Code peut avoir remplie

  console.log("\n3 bis. Une image collée");
  await dors(500);
  const [couleur, rvb] = [["rouge", [255, 0, 0]], ["vert", [0, 160, 0]], ["bleu", [0, 0, 255]], ["jaune", [255, 230, 0]]][Math.floor(Math.random() * 4)];
  const i = signaux().length;
  const { chemin } = await f.demander("image.coller", { nom, base64: image(rvb).toString("base64") });
  verifier(fs.existsSync(chemin), "image posée dans la saisie", chemin);
  await f.demander("terminal.frappe", { nom, donnees: " De quelle couleur est cette image ? Réponds par ce mot seul." });
  await dors(300);
  await f.demander("terminal.frappe", { nom, donnees: "\r" });
  const vue = await attendre(() => signaux().slice(i).find((s) => ["fin-de-tour", "demande"].includes(s.signal)), 45_000);
  verifier(vue?.signal === "fin-de-tour" && vue.reponse.toLowerCase().includes(couleur), "l'agent la voit, sans demander la permission", `attendu ${couleur}, reçu ${vue?.reponse ?? vue?.question}`);

  console.log("\n4. Le service meurt (kill -9), puis revient");
  const avant = (await f.demander("agents.lister"))[0];
  const programme = path.join(DOSSIER, "agents", nom, "process.json");
  const ancien = JSON.parse(fs.readFileSync(programme, "utf8")).pid;
  const n = signaux().length;
  b.service.kill("SIGKILL");
  await b.service.sorti;
  b.lancerService();
  f = await b.ouvrirFenetre();
  await f.attacher(nom);
  const retour = await attendrePret(f, nom, n);
  const apres = (await f.demander("agents.lister"))[0];
  verifier(retour?.source === "resume" && apres.session === avant.session, "même session", `${avant.session} puis ${apres.session}, source ${retour?.source}`);
  verifier(!vit(ancien) && vit(JSON.parse(fs.readFileSync(programme, "utf8")).pid), "un seul programme sur la conversation");
  const r2 = await b.dire(f, nom, "Quel mot t'avais-je demandé de retenir ? Réponds par ce mot seul.");
  verifier(r2.includes(MOT), "il se souvient du tour d'avant", `attendu ${MOT}, reçu ${r2}`);

  console.log("\n5. Le programme de l'agent meurt sans prévenir");
  f.evenements.length = 0;
  process.kill(JSON.parse(fs.readFileSync(programme, "utf8")).pid, "SIGKILL");
  verifier(await f.attendreEtat(nom, "interrompu", 5000), "état interrompu");
  verifier(await attendre(() => f.evenements.some((e) => e.event === "alerte" && e.params.agent.nom === nom), 2000), "alerte reçue");
  const pourquoi = (await f.demander("agents.lister"))[0].interruption;
  verifier(pourquoi?.cause === "programme-arrete" && pourquoi.signal === 9 && Date.now() - Date.parse(pourquoi.quand) < 10_000, "la raison est dite", JSON.stringify(pourquoi));

  console.log("\n6. Rallumer, puis éteindre");
  const m = signaux().length;
  await f.demander("agent.rallumer", { nom });
  verifier(await attendrePret(f, nom, m), "rallumé");
  verifier((await f.demander("agents.lister"))[0].interruption === null, "la raison est effacée");
  f.evenements.length = 0;
  const eteint = await f.demander("agent.eteindre", { nom });
  verifier(eteint.etat === "eteint" && !f.evenements.some((e) => e.event === "alerte"), "éteint, sans alerte", eteint.etat);
  const raison = signaux().findLast((s) => s.signal === "eteint")?.raison;
  verifier(raison === "prompt_input_exit", "fermeture propre, sans forcer", raison);
  const { tampon } = await f.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 });
  verifier(lisible(tampon).includes(MOT) && !/\x1b\[\?100[0-3]h(?![^]*\x1b\[\?100[0-3]l)/.test(tampon), "éteint, sa dernière page reste lisible et ne prend pas la souris", `${tampon.length} caractères`);
}

await b.jouer(jouer);
