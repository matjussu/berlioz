// Des agents ouverts et acceptes au meme instant, tous tues, tous repris : Claude Code perd parfois un des
// accords, et repose alors sa question a la reprise. Tout le monde doit repartir quand meme. Puis un agent dont la
// fiche designe un autre dossier, jamais vu : la, Berlioz ne repond pas, et l'agent bloque doit se voir.
//
//   node service/recette/confiance.mjs [tours] [agents]     (defaut 1 et 4 ; RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
//
// La perte est un hasard (2 fois sur 11 le 29/12/2026) : la derniere ligne dit combien il y en a eu, et un tour sans
// perte ne prouve rien de la reparation. Ce que Claude Code a note se lit dans son fichier, sans y ecrire.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const TOURS = Number(process.argv[2] || 1);
const N = Number(process.argv[3] || 4);
const RACINE = lieu("recette-confiance");
const DOSSIER = path.join(RACINE, "berlioz");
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
    const projets = Array.from({ length: N }, (_, i) => nommer(`c${marque}-${i}`));
    const dossiers = projets.map((p) => path.join(RACINE, "projets", p));
    for (const d of dossiers) preparerDossier(d);
    b.lancerService();
    let f = await b.ouvrirFenetre();
    const noms = await Promise.all(projets.map(async (projet) => { const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet }); await f.attacher(nom); return nom; }));
    verifier(await attendre(() => noms.every((n) => f.ecran(n).includes("Trustthisfolder")), 20_000), `${N} questions à l'écran`);
    await dors(500);
    verifier(noms.every((n) => !b.signaux(n).some((s) => s.signal === "confiance-rendue")), "à l'ouverture, Berlioz n'y répond pas");
    for (const touche of ["\x1b[B", "\r"]) { await Promise.all(noms.map((nom) => f.demander("terminal.frappe", { nom, donnees: touche }))); await dors(300); }
    verifier(await attendre(() => noms.every((n) => b.signaux(n).some((s) => s.signal === "allume")), 15_000), `${N} accords au même instant, ${N} agents prêts`);
    await dors(4000);
    const gardes = acceptes(dossiers);
    perdus += N - gardes.length;
    console.log(`     accords gardés par Claude Code : ${gardes.length} sur ${N}`);
    await tuer(noms);

    const reprendre = async () => {
      const avant = Object.fromEntries(noms.map((n) => [n, b.signaux(n).length]));
      b.lancerService();
      f = await b.ouvrirFenetre();
      return (n, signal) => b.signaux(n).slice(avant[n]).filter((s) => s.signal === signal).length;
    };
    let depuis = await reprendre();
    const tous = await attendre(() => noms.every((n) => depuis(n, "allume")), 40_000);
    verifier(tous, "tous sont repartis", noms.filter((n) => !depuis(n, "allume")).join(" ") || "tous");
    const rendues = noms.filter((n) => depuis(n, "confiance-rendue"));
    verifier(rendues.join() === noms.filter((_, i) => !gardes.includes(dossiers[i])).join() && noms.every((n) => depuis(n, "confiance-rendue") < 2),
      "Berlioz a répondu une fois par accord perdu, et pas plus", `${rendues.length} pour ${N - gardes.length}`);
    await dors(2000);
    await tuer(noms);

    const [deplace] = noms;
    const ailleurs = `${dossiers[0]}-ailleurs`;
    fs.cpSync(dossiers[0], ailleurs, { recursive: true });
    fs.writeFileSync(fiche(deplace), JSON.stringify({ ...JSON.parse(fs.readFileSync(fiche(deplace), "utf8")), dossier: ailleurs, session: randomUUID() }));
    depuis = await reprendre();
    verifier(await attendre(() => noms.slice(1).every((n) => depuis(n, "allume")), 40_000), "un agent change de dossier : les autres repartent");
    await dors(3000);
    const a = (await f.demander("agents.lister")).find((x) => x.nom === deplace);
    verifier(!depuis(deplace, "confiance-rendue") && !depuis(deplace, "allume") && !acceptes([ailleurs]).length, "lui, Berlioz ne répond pas à sa place : dossier jamais accepté");
    verifier(a.etat === "t-attend" && /trust this folder/.test(a.question ?? ""), "il se voit bloqué, avec sa cause", `${a.etat} : ${a.question}`);
    verifier(f.evenements.some((e) => e.event === "alerte" && e.params.type === "bloque-au-depart" && e.params.agent.nom === deplace), "et son alerte part aux fenêtres");
    for (const donnees of ["\x1b[B", "\r"]) { await f.demander("terminal.frappe", { nom: deplace, donnees }); await dors(300); }
    verifier(await attendre(() => depuis(deplace, "allume"), 15_000), "l'utilisateur accepte : il démarre");
    b.service.kill("SIGTERM");
    await b.service.sorti;
  }
  console.log(`\naccords perdus par Claude Code lui-même : ${perdus} sur ${N * TOURS}`);
}, 60_000 + 120_000 * TOURS);
