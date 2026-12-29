// Recette du socle, sur de vrais Claude Code (environ une minute, modele haiku).
//
//   node service/recette/socle.mjs
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette, sur le port 8792, sans les serveurs MCP
// ni les reglages de l'utilisateur. Leviers de falsification : BERLIOZ_SABOTAGE=reprise-neuve
// (la relance oublie la conversation) ou mort-muette (la mort d'un agent n'est pas constatee) ;
// la recette doit alors echouer.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const DOSSIER = "/tmp/berlioz-essais-moteur/recette";
const PORT = 8792;
const PROGRAMME = fileURLToPath(new URL("../bin/berlioz-service.mjs", import.meta.url));
const MOT = `ornithorynque${Math.floor(Math.random() * 900 + 100)}`;
const t0 = Date.now();
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

let echecs = 0;
const verifier = (vrai, quoi, detail = "") => {
  if (!vrai) echecs++;
  console.log(`${vrai ? "OK " : "KO "} ${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s  ${quoi}${detail ? ` : ${detail}` : ""}`);
  return vrai;
};
async function attendre(f, ms = 30_000) {
  for (const t = Date.now(); Date.now() - t < ms; await dors(50)) { const v = f(); if (v) return v; }
  return null;
}

let service = null;
function lancerService() {
  service = spawn(process.execPath, [PROGRAMME], {
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: String(PORT),
      BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "manual"]),
    },
  });
  service.sorti = new Promise((ok) => service.on("exit", ok));
}

// Une fenetre : requetes, evenements recus, texte du terminal.
async function ouvrirFenetre() {
  const f = { evenements: [], ecran: "", attentes: new Map(), n: 0 };
  f.ws = await attendre(() => {
    f.essai ??= (() => {
      let jeton;
      try { jeton = JSON.parse(fs.readFileSync(path.join(DOSSIER, "service.json"), "utf8")).jeton; } catch { return null; }
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/?jeton=${jeton}`);
      ws.on("open", () => { ws.pret = true; }).on("error", () => { f.essai = null; });
      return ws;
    })();
    return f.essai?.pret && f.essai;
  }, 10_000);
  if (!f.ws) throw new Error("le service ne répond pas");
  f.ws.on("message", (m) => {
    const o = JSON.parse(m);
    if (o.event) {
      if (o.event === "terminal.sortie") f.ecran += o.params.donnees; else f.evenements.push(o);
    } else { f.attentes.get(o.id)?.(o); f.attentes.delete(o.id); }
  });
  f.demander = (method, params = {}) => new Promise((ok, non) => {
    const id = ++f.n;
    f.attentes.set(id, (r) => (r.ok ? ok(r.result) : non(new Error(`${method} : ${r.error}`))));
    f.ws.send(JSON.stringify({ id, method, params }));
  });
  f.etats = () => f.evenements.filter((e) => e.event === "agent.change").map((e) => e.params.agent.etat);
  f.attendreEtat = (etat, ms) => attendre(() => f.etats().at(-1) === etat, ms);
  return f;
}

// Le terminal deplace le curseur au lieu d'ecrire des espaces : on compare sans blancs.
const lisible = (t) => t.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?<>=]*[a-zA-Z]/g, "").replace(/\s+/g, "");
const signaux = () => fs.readdirSync(path.join(DOSSIER, "signaux")).filter((n) => /^\d/.test(n)).sort()
  .flatMap((n) => fs.readFileSync(path.join(DOSSIER, "signaux", n), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// La reponse d'un tour : le premier `fin-de-tour` arrive apres l'envoi.
async function demanderAgent(f, nom, texte) {
  const avant = signaux().length;
  f.evenements.length = 0;
  await f.demander("agent.ecrire", { nom, texte, entree: true });
  const fin = await attendre(() => signaux().slice(avant).find((s) => s.signal === "fin-de-tour"), 40_000);
  await f.attendreEtat("libre", 2000);
  return fin?.reponse ?? "";
}

// Un dossier jamais ouvert demande la confiance de l'utilisateur ; la recette repond a sa place.
async function attendrePret(f, nom, avant = 0) {
  await attendre(() => signaux().slice(avant).some((s) => s.signal === "allume") || lisible(f.ecran).includes("Trustthisfolder"), 15_000);
  if (!signaux().slice(avant).some((s) => s.signal === "allume")) {
    await dors(500);
    await f.demander("terminal.frappe", { nom, donnees: "\x1b[B" });
    await dors(300);
    await f.demander("terminal.frappe", { nom, donnees: "\r" });
  }
  return attendre(() => signaux().slice(avant).find((s) => s.signal === "allume"), 15_000);
}

async function jouer() {
  fs.rmSync(DOSSIER, { recursive: true, force: true });
  const missions = path.join(DOSSIER, "missions", ".claude");
  fs.mkdirSync(missions, { recursive: true });
  // Un agent d'essai n'a pas a apparaitre sur le telephone de l'utilisateur.
  fs.writeFileSync(path.join(missions, "settings.json"), JSON.stringify({ remoteControlAtStartup: false }));

  console.log("\n1. Ouvrir un agent et lire son terminal");
  lancerService();
  let f = await ouvrirFenetre();
  const etat = await f.demander("service.etat");
  verifier(etat.harnais[0]?.version, "service.etat", JSON.stringify(etat));
  const { nom } = await f.demander("agent.ouvrir", { type: "travail" });
  const { tampon } = await f.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 });
  f.ecran = tampon + f.ecran;
  verifier(await attendrePret(f, nom), "agent ouvert, démarrage signalé", nom);
  verifier(await attendre(() => lisible(f.ecran).includes("❯"), 5000), "invite lue dans le terminal");
  const f2 = await ouvrirFenetre();
  verifier(lisible((await f2.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 })).tampon).includes("❯"), "une deuxième fenêtre reçoit le tampon");
  f2.ws.close();

  console.log("\n2. Une tâche");
  const r1 = await demanderAgent(f, nom, `Retiens ce mot : ${MOT}.\nRéponds seulement « noté ».`);
  verifier(r1, "l'agent a répondu", r1);
  verifier(f.etats().join() === "travaille,libre", "états", f.etats().join(" puis "));
  const jauge = await attendre(() => f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.contexte_pct !== null), 5000);
  verifier(jauge?.params.modele && jauge.params.quota, "jauge", JSON.stringify(jauge?.params));

  console.log("\n3. Une permission, puis une interruption");
  f.evenements.length = 0;
  await f.demander("agent.ecrire", { nom, texte: "Lance exactement cette commande bash, puis dis OK : touch essai.txt && sleep 4", entree: true });
  await f.attendreEtat("t-attend");
  const question = f.evenements.findLast((e) => e.event === "agent.change")?.params.agent.question;
  verifier(question?.includes("touch essai.txt"), "état t-attend avec sa question", question);
  await dors(700);
  const accord = Date.now();
  await f.demander("terminal.frappe", { nom, donnees: "\r" });
  await f.attendreEtat("travaille", 3000);
  verifier(f.etats().at(-1) === "travaille", "permission donnée : travaille", `${Date.now() - accord} ms après la touche`);
  const outilFini = await attendre(() => signaux().find((s) => s.signal === "outil-fini"), 15_000);
  verifier(outilFini, "PostToolUse reçu", `${Date.now() - accord} ms après la touche`);
  verifier(await f.attendreEtat("libre"), "fin du tour : libre");
  await f.demander("agent.ecrire", { nom, texte: "Écris un poème de 80 vers sur la mer.", entree: true });
  await f.attendreEtat("travaille");
  await dors(4000);
  await f.demander("terminal.frappe", { nom, donnees: "\x1b" });
  verifier(await f.attendreEtat("libre", 4000), "Échap en plein tour : libre");
  await f.demander("terminal.frappe", { nom, donnees: "\x03" }); // vide la saisie, que Claude Code peut avoir remplie

  console.log("\n4. Le service meurt (kill -9), puis revient");
  const avant = (await f.demander("agents.lister"))[0];
  const programme = path.join(DOSSIER, "agents", nom, "programme.json");
  const ancien = JSON.parse(fs.readFileSync(programme, "utf8")).pid;
  const n = signaux().length;
  service.kill("SIGKILL");
  await service.sorti;
  lancerService();
  f = await ouvrirFenetre();
  f.ecran = (await f.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 })).tampon;
  const retour = await attendrePret(f, nom, n);
  const apres = (await f.demander("agents.lister"))[0];
  verifier(retour?.source === "resume" && apres.session === avant.session, "même session", `${avant.session} puis ${apres.session}, source ${retour?.source}`);
  verifier(!vit(ancien) && vit(JSON.parse(fs.readFileSync(programme, "utf8")).pid), "un seul programme sur la conversation");
  const r2 = await demanderAgent(f, nom, "Quel mot t'avais-je demandé de retenir ? Réponds par ce mot seul.");
  verifier(r2.includes(MOT), "il se souvient du tour d'avant", `attendu ${MOT}, reçu ${r2}`);

  console.log("\n5. Le programme de l'agent meurt sans prévenir");
  f.evenements.length = 0;
  process.kill(JSON.parse(fs.readFileSync(programme, "utf8")).pid, "SIGKILL");
  verifier(await f.attendreEtat("interrompu", 5000), "état interrompu");
  verifier(f.evenements.some((e) => e.event === "alerte" && e.params.agent.nom === nom), "alerte reçue");

  console.log("\n6. Rallumer, puis éteindre");
  const m = signaux().length;
  await f.demander("agent.rallumer", { nom });
  verifier(await attendrePret(f, nom, m), "rallumé");
  f.evenements.length = 0;
  const eteint = await f.demander("agent.eteindre", { nom });
  verifier(eteint.etat === "eteint" && !f.evenements.some((e) => e.event === "alerte"), "éteint, sans alerte", eteint.etat);
  const raison = signaux().findLast((s) => s.signal === "eteint")?.raison;
  verifier(raison === "prompt_input_exit", "fermeture propre, sans forcer", raison);
}

const garde = setTimeout(() => { console.log("KO  recette trop longue"); service?.kill("SIGTERM"); process.exit(1); }, 170_000);
try {
  await jouer();
} catch (e) {
  verifier(false, "recette interrompue", e.stack);
}
clearTimeout(garde);
service?.kill("SIGTERM");
await service?.sorti;
console.log(`\n${echecs ? `${echecs} échec(s)` : "Tout est vert"}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(echecs ? 1 : 0);
