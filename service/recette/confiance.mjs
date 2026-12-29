// Quatre agents ouverts et acceptes au meme instant, tous tues, tous repris : Claude Code perd parfois un des
// accords, et repose alors sa question a la reprise. Tout le monde doit repartir quand meme.
//
//   node service/recette/confiance.mjs [tours]     (defaut 1 ; RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
//   BERLIOZ_SABOTAGE=confiance-muette : Berlioz ne repond plus a la question. L'agent reste bloque, et doit se voir.
//
// La perte est un hasard (2 fois sur 11 le 29/12/2026). Chaque tour en porte donc une certaine : un agent deplace
// vers un dossier que Claude Code n'a jamais vu. Ce que Claude Code a note se lit dans son fichier, sans y ecrire.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const TOURS = Number(process.argv[2] || 1);
const RACINE = lieu("recette-confiance");
const DOSSIER = path.join(RACINE, "berlioz");
const MUETTE = (process.env.BERLIOZ_SABOTAGE ?? "").includes("confiance-muette");
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const reglages = path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), ".claude.json");
const acceptes = (dossiers) => { const { projects } = JSON.parse(fs.readFileSync(reglages, "utf8")); return dossiers.filter((d) => projects?.[d]?.hasTrustDialogAccepted === true); };
const fiche = (nom) => path.join(DOSSIER, "agents", nom, "agent.json");
const tuer = async (noms) => {
  const pids = [b.service.pid, ...noms.map((n) => JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", n, "programme.json"), "utf8")).pid)];
  for (const pid of pids) process.kill(pid, "SIGKILL");
  await b.service.sorti;
};

await b.jouer(async () => {
  let perdus = 0;
  for (let tour = 1; tour <= TOURS; tour++) {
    console.log(`\nTour ${tour}`);
    fs.rmSync(RACINE, { recursive: true, force: true });
    fs.mkdirSync(DOSSIER, { recursive: true });
    fs.mkdirSync(path.join(RACINE, "projets"));
    fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
    // Des dossiers neufs a chaque tour : Claude Code se souvient des anciens.
    const marque = Date.now().toString(36);
    const projets = [0, 1, 2, 3].map((i) => nommer(`c${marque}-${i}`));
    const dossiers = projets.map((p) => path.join(RACINE, "projets", p));
    for (const d of dossiers) preparerDossier(d);
    b.lancerService();
    let f = await b.ouvrirFenetre();
    const noms = await Promise.all(projets.map(async (projet) => { const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet }); await f.attacher(nom); return nom; }));
    verifier(await attendre(() => noms.every((n) => f.ecran(n).includes("Trustthisfolder")), 20_000), "quatre questions à l'écran");
    await dors(500);
    verifier(noms.every((n) => !b.signaux(n).some((s) => s.signal === "confiance-rendue")), "à l'ouverture, Berlioz n'y répond pas");
    for (const touche of ["\x1b[B", "\r"]) { await Promise.all(noms.map((nom) => f.demander("terminal.frappe", { nom, donnees: touche }))); await dors(300); }
    verifier(await attendre(() => noms.every((n) => b.signaux(n).some((s) => s.signal === "allume")), 15_000), "quatre accords au même instant, quatre agents prêts");
    await dors(4000);
    const gardes = acceptes(dossiers);
    perdus += 4 - gardes.length;
    console.log(`     accords gardés par Claude Code : ${gardes.length} sur 4`);
    await tuer(noms);

    // Un accord perdu a coup sur : meme agent, dossier jamais vu, conversation oubliee.
    const deplace = `${dossiers[0]}-ailleurs`;
    fs.cpSync(dossiers[0], deplace, { recursive: true });
    fs.writeFileSync(fiche(noms[0]), JSON.stringify({ ...JSON.parse(fs.readFileSync(fiche(noms[0]), "utf8")), dossier: deplace, session: randomUUID() }));
    const attendus = [deplace, ...dossiers.slice(1)].filter((d) => !gardes.includes(d)).length;
    const avant = Object.fromEntries(noms.map((n) => [n, b.signaux(n).length]));
    b.lancerService();
    f = await b.ouvrirFenetre();
    const repris = (n) => b.signaux(n).slice(avant[n]).some((s) => s.signal === "allume");
    const tous = await attendre(() => noms.every(repris), MUETTE ? 25_000 : 40_000);
    if (MUETTE) {
      const a = (await f.demander("agents.lister")).find((x) => x.nom === noms[0]);
      verifier(!tous && a.etat === "t-attend" && /confiance/.test(a.question), "sabotage : l'agent bloqué se voit", `${a.etat} : ${a.question}`);
      verifier(f.evenements.some((e) => e.event === "alerte" && e.params.type === "bloque-au-depart" && e.params.agent.nom === noms[0]), "et son alerte part aux fenêtres");
    }
    verifier(tous, "les quatre sont repartis", noms.filter((n) => !repris(n)).join(" ") || "tous");
    const rendues = b.signaux().filter((s) => s.signal === "confiance-rendue").length;
    verifier(rendues === attendus, "Berlioz a répondu une fois par accord perdu, et pas plus", `${rendues} pour ${attendus}`);
    b.service.kill("SIGTERM");
    await b.service.sorti;
  }
  console.log(`\naccords perdus par Claude Code lui-même : ${perdus} sur ${4 * TOURS}`);
}, 60_000 + 75_000 * TOURS);
