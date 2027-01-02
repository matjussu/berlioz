// La recette de la fenetre native, sur un ecran virtuel : rien ne s'ouvre sur le bureau. La coque lance le
// service, ouvre la page, se ferme sans rien arreter, se rouvre ; la page ne peut rien demander a la machine, sauf l'image du presse-papiers (celui de l'ecran virtuel).
//
//   (cd coque && cargo build --release) ; pnpm build
//   RECETTE_X=<dossier> BERLIOZ_FENETRE=<dist-v2> node service/recette/fenetre.mjs
//
// RECETTE_X : voir ecran.mjs.
// RECETTE_COQUE_TEMOIN : la meme coque construite avec des droits, pour montrer que l'essai sait reussir :
//   TAURI_CONFIG='{"app":{"security":{"capabilities":[{"identifier":"temoin","windows":["*"],"remote":{"urls":
//   ["http://127.0.0.1:*"]},"permissions":["core:default"]}]}}}' cargo build --release --target-dir <ailleurs>
// RECETTE_COQUE_GARDE : la meme coque, construite sur une copie ou `ouvrir_dehors` ne fait rien, pour montrer que le
//   controle du lien sait rougir.
// Les captures vont dans <RECETTE_DOSSIER>/recette-fenetre/captures : elles se regardent.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PORT, attendre, banc, dors, lieu, nommer, poserLanceur, preparerDossier } from "./outils.mjs";
import { SONDE, coller } from "./coller.mjs";
import { poserReperes, repere } from "./reperes.mjs";
import { branchees, capturer as capture, cliquer, envX, fermer as fermerFenetres, lancer, lances, ouvrirEcran, toutArreter, vues, xdo } from "./ecran.mjs";

const RACINE = lieu("recette-fenetre");
const DOSSIER = path.join(RACINE, "berlioz");
const CAPTURES = path.join(RACINE, "captures");
const COQUE = fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
const PAGE = path.join(RACINE, "page"); // FENETRE, et ses reperes
const REPERES = { lien: 'nav[aria-label="Links"] button[title^="https://github.com"]', agent: "[data-agent] > button", lue: "[data-agent][data-lue]" };
const FENETRE = process.env.BERLIOZ_FENETRE || fileURLToPath(new URL("../../dist-v2", import.meta.url));

const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const capturer = (nom) => capture(CAPTURES, nom);

// Ses propres reglages et caches : rien de la recette ne va dans le dossier personnel.
const envCoque = (plus = {}) => ({
  ...envX, PATH: `${path.join(RACINE, "bin")}:${process.env.PATH}`, BERLIOZ_DOSSIER: DOSSIER,
  BERLIOZ_COMMANDE: poserLanceur(path.join(RACINE, "pose"), {
    BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: PORT, BERLIOZ_FENETRE: PAGE,
    BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]), ...plus,
  }),
  XDG_DATA_HOME: path.join(RACINE, "xdg", "data"), XDG_CACHE_HOME: path.join(RACINE, "xdg", "cache"),
});
// `dbus-run-session` : la coque ne parle pas au bureau de l'utilisateur.
const ouvrirCoque = (plus, programme = COQUE) => lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", programme], envCoque(plus), "coque");
const geste = (nom, plus) => { const r = spawnSync(envCoque(plus).BERLIOZ_COMMANDE, [nom], { encoding: "utf8" }); return (r.stdout + r.stderr).trim(); };
const service = () => { try { return JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")); } catch { return null; } };
const pidAgent = (nom) => JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", nom, "programme.json"), "utf8")).pid;
async function fermer() {
  await fermerFenetres();
  return attendre(() => lances.every((p) => p.marque !== "coque" || p.exitCode !== null), 8000);
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [CAPTURES, DOSSIER, path.join(RACINE, "bin"), path.join(RACINE, "sonde")]) fs.mkdirSync(d, { recursive: true });
  poserReperes(FENETRE, PAGE, REPERES);
  preparerDossier(path.join(RACINE, "projets", nommer("fenetre")));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  // Le navigateur de l'utilisateur : un faux, qui note l'adresse.
  const dehors = path.join(RACINE, "dehors.txt");
  fs.writeFileSync(path.join(RACINE, "bin", "xdg-open"), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${dehors}'\n`, { mode: 0o755 });
  // Un vrai clic, la ou la page dit que la chose est, et la page confirme qu'elle l'a recu.
  const toucher = async (f, cle, depuis) => {
    const place = await repere(f, cle, depuis);
    if (!place) return null;
    cliquer(vues("Berlioz")[0], ...place);
    return await repere(f, `clic-${cle}`, depuis, 3000) && place;
  };
  // Le lien, et ce que le navigateur de l'utilisateur a recu.
  const suivreLien = async (f, depuis) => {
    fs.rmSync(dehors, { force: true });
    const place = await toucher(f, "lien", depuis);
    await attendre(() => fs.existsSync(dehors), 5000);
    return { place, recu: fs.existsSync(dehors) ? fs.readFileSync(dehors, "utf8") : "" };
  };

  console.log("\n1. L'écran virtuel voit une fenêtre témoin, et son absence");
  await ouvrirEcran(verifier);

  console.log("\n2. Service absent : la coque le lance");
  verifier(!service(), "aucun service");
  let ouverte = Date.now();
  let c = ouvrirCoque();
  verifier(await attendre(() => vues("Berlioz").length === 1, 10_000), "fenêtre ouverte");
  verifier(await attendre(() => branchees() >= 1, 25_000), "page branchée au service", `${branchees()} liaison(s) de WebKit`);
  const { pid, jeton } = service();
  const f = await b.ouvrirFenetre();
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet: nommer("fenetre") });
  await f.attacher(nom);
  verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
  const mot = await b.dire(f, nom, "Réponds seulement : bonjour depuis la fenêtre native.");
  verifier(mot, "il a répondu", mot);
  await dors(1500);
  capturer("1-accueil");
  let place = await toucher(f, "agent", ouverte);
  verifier(place && await repere(f, "lue", ouverte), "un clic sur la ligne de l'agent l'ouvre", String(place));
  await dors(2500);
  capturer("2-agent-et-terminal");

  console.log("\n3. Un lien s'ouvre dans le navigateur, pas dans la fenêtre");
  const lien = await suivreLien(f, ouverte);
  verifier(lien.place, "le clic est tombé sur le lien GitHub", String(lien.place));
  verifier(lien.recu === "https://github.com/\n", "GitHub confié au navigateur", lien.recu.trim() || "rien");
  verifier(vues("Berlioz").length === 1 && branchees() >= 1, "la fenêtre est restée sur Berlioz");

  console.log("\n4. Fermer n'arrête que la fenêtre");
  const programme = pidAgent(nom);
  verifier(await fermer(), "fenêtre fermée, coque sortie", `code ${c.exitCode}`);
  verifier(!vues("Berlioz").length && branchees() === 0, "plus de fenêtre, plus de liaison");
  await dors(2000);
  verifier(vit(pid) && vit(programme) && pidAgent(nom) === programme, "service et agent toujours là, mêmes programmes", `${pid} et ${programme}`);

  console.log("\n5. Rouvrir, puis deux fenêtres à la fois");
  ouverte = Date.now();
  c = ouvrirCoque();
  verifier(await attendre(() => branchees() >= 1, 15_000), "rouverte et branchée", `${Date.now() - ouverte} ms`);
  verifier(service().pid === pid, "même service, aucun autre lancé");
  await dors(1500);
  place = await toucher(f, "agent", ouverte);
  verifier(place && await repere(f, "lue", ouverte), "l'agent s'ouvre comme avant", String(place));
  await dors(2500);
  capturer("3-rouverte");
  ouvrirCoque();
  verifier(await attendre(() => vues("Berlioz").length === 2 && branchees() >= 2, 15_000), "deux fenêtres, deux liaisons", String(branchees()));
  verifier(await fermer(), "les deux se ferment");
  if (process.env.RECETTE_COQUE_GARDE) {
    ouverte = Date.now();
    ouvrirCoque({}, process.env.RECETTE_COQUE_GARDE);
    const garde = await suivreLien(f, ouverte);
    verifier(garde.place && !garde.recu, "témoin : une coque qui garde le lien pour elle est vue, le navigateur ne reçoit rien", `clic en ${garde.place}, reçu : ${garde.recu.trim() || "rien"}`);
    await fermer();
  } else console.log("     (pas de coque qui garde les liens : RECETTE_COQUE_GARDE)");

  console.log("\n6. La page ne peut rien demander à la machine");
  const sonde = path.join(RACINE, "sonde");
  fs.writeFileSync(path.join(sonde, "v2.html"), '<!doctype html><title>x</title><script src="/sonde.js"></script>');
  fs.writeFileSync(path.join(sonde, "sonde.js"), SONDE);
  const essayer = async (coque) => {
    for (const n of await f2.demander("notes.lister")) await f2.demander("notes.retirer", { id: n.id });
    ouvrirCoque({ BERLIOZ_FENETRE: sonde }, coque);
    let lu = null;
    for (const limite = Date.now() + 20_000; !lu && Date.now() < limite; await dors(300)) lu = (await f2.demander("notes.lister")).find((n) => n.texte.startsWith("sonde "));
    await fermer();
    return lu ? JSON.parse(lu.texte.slice(6)) : null;
  };
  f.ws.close();
  geste("stop");
  // Le service sert alors la sonde a la place de la fenetre.
  geste("start", { BERLIOZ_FENETRE: sonde });
  const f2 = await b.ouvrirFenetre();
  const lus = await essayer(COQUE);
  verifier(lus?.interne && lus.essais.length >= 8 && lus.essais.every((e) => !e.reussi), "toute autre commande est refusée", JSON.stringify(lus));
  if (process.env.RECETTE_COQUE_TEMOIN) {
    const avec = await essayer(process.env.RECETTE_COQUE_TEMOIN);
    verifier(avec?.essais.some((e) => e.reussi), "témoin : avec des droits, le même essai réussit", JSON.stringify(avec?.essais.filter((e) => e.reussi).map((e) => e.commande)));
  } else console.log("     (pas de coque témoin : RECETTE_COQUE_TEMOIN)");

  console.log("\n7. Coller une image : la coque la lit, la page l'envoie");
  await f2.attacher(nom);
  verifier(await attendre(() => f2.etats(nom).at(-1) === "libre", 20_000), "l'agent est revenu", nom);
  ouvrirCoque({ BERLIOZ_FENETRE: sonde });
  verifier(await attendre(() => branchees() >= 1, 15_000), "la page est ouverte");
  await coller({ f: f2, nom, racine: RACINE, verifier, vit: () => vues("Berlioz").length === 1 && branchees() >= 1 });
  verifier(await fermer(), "fenêtre fermée");
  f2.ws.close();
  geste("stop");

  console.log("\n8. Ce qui manque est dit");
  for (const [cas, plus] of [
    ["service-introuvable", { BERLIOZ_SERVICE: "/absent/berlioz-service.mjs" }],
    ["node-introuvable", { BERLIOZ_NODE: "/absent/node" }],
    ["claude-introuvable", { BERLIOZ_CLAUDE: "/usr/bin/false" }],
    ["fenetre-pas-construite", { BERLIOZ_FENETRE: path.join(RACINE, "plus-tard") }],
  ]) {
    // Jamais celle d'avant : une fenetre qui n'etait pas la avant d'ouvrir.
    const avant = vues("Berlioz");
    ouvrirCoque(plus);
    await attendre(() => vues("Berlioz").some((x) => !avant.includes(x)), 10_000);
    await dors(cas === "fenetre-pas-construite" ? 6000 : 3500);
    capturer(`panne-${cas}`);
    verifier(vues("Berlioz").length === 1 && branchees() === 0, cas, "à regarder dans la capture");
    if (cas !== "fenetre-pas-construite") verifier(!vit(service()?.pid), "aucun service lancé");
    else {
      fs.symlinkSync(path.resolve(FENETRE), path.join(RACINE, "plus-tard"));
      xdo("windowactivate", "--sync", vues("Berlioz")[0]);
      xdo("key", "Tab", "Return");
      verifier(await attendre(() => branchees() >= 1, 10_000), "construite entre-temps, « Réessayer » ouvre la page");
    }
    await fermer();
  }
  geste("stop");
  const traces = [b.sortie, ...lances.map((p) => p.dit), fs.readFileSync(path.join(DOSSIER, "service.log"), "utf8")].join("\n");
  verifier(jeton.length >= 32 && !traces.includes(jeton), "le jeton n'est dans aucune sortie ni dans le journal du service");
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    console.log(geste("stop"));
    await toutArreter(b.verifier);
  }
});
