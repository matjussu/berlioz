// Un tour coupe par Claude : limite d'usage, puis fournisseur injoignable. De vrais Claude Code, un faux fournisseur
// local, un faux jeton : rien n'est depense, et le compte de l'utilisateur n'est ni lu ni employe.
//
//   node service/recette/panne.mjs       (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-panne");
const DOSSIER = path.join(RACINE, "berlioz");
const FOURNISSEUR = PORT + 100;
const b = banc({ dossier: DOSSIER, port: PORT, permission: "manual" });
const { verifier, signaux } = b;

// `mode` : bon, limite (jusqu'a `retour`, en secondes), ferme (la prise n'ecoute plus).
const faux = { mode: "bon", retour: 0, serveur: null };
function repondre(q, r) {
  q.resume().on("end", () => {
    if (!q.url.includes("/messages")) return r.writeHead(404).end("{}");
    if (faux.mode === "limite" && Date.now() / 1000 < faux.retour) {
      const h = "anthropic-ratelimit-unified";
      r.writeHead(429, {
        "content-type": "application/json", "x-should-retry": "false", [`${h}-status`]: "rejected", [`${h}-reset`]: String(faux.retour), [`${h}-representative-claim`]: "five_hour",
        [`${h}-5h-status`]: "rejected", [`${h}-5h-reset`]: String(faux.retour), [`${h}-5h-utilization`]: "1.0", [`${h}-overage-status`]: "rejected", [`${h}-overage-disabled-reason`]: "out_of_credits",
      });
      return r.end(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "This request would exceed your account's rate limit." } }));
    }
    r.writeHead(200, { "content-type": "text/event-stream" });
    const dire = (type, x) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
    dire("message_start", { message: { id: `msg_${Date.now()}`, type: "message", role: "assistant", model: "claude-haiku-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    dire("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    dire("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Bien reçu." } });
    dire("content_block_stop", { index: 0 });
    dire("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 3 } });
    dire("message_stop", {});
    r.end();
  });
}
const ouvrirFournisseur = () => new Promise((ok) => { faux.serveur = http.createServer(repondre).listen(FOURNISSEUR, "127.0.0.1", ok); });
const fermerFournisseur = () => { faux.serveur.closeAllConnections(); return new Promise((ok) => faux.serveur.close(ok)); };

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  const projets = ["un", "deux", "trois", "quatre"].map(nommer);
  const [maison, config] = ["maison", "config"].map((d) => path.join(RACINE, d));
  for (const d of [maison, config, DOSSIER]) fs.mkdirSync(d, { recursive: true });
  for (const p of projets) preparerDossier(path.join(RACINE, "projets", p));
  const confiance = Object.fromEntries(projets.map((p) => [fs.realpathSync(path.join(RACINE, "projets", p)), { hasTrustDialogAccepted: true }]));
  fs.writeFileSync(path.join(config, ".claude.json"), JSON.stringify({ hasCompletedOnboarding: true, theme: "dark", projects: confiance }));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  const env = {
    HOME: maison, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-essai-faux", ANTHROPIC_BASE_URL: `http://127.0.0.1:${FOURNISSEUR}`,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_MAX_RETRIES: "1",
    BERLIOZ_SABOTAGE: "minute-breve", // une minute d'essai dure deux secondes : 10, 30 et 90 s au lieu de 5, 15 et 45 min
  };
  console.log(`     HOME=${env.HOME} CLAUDE_CONFIG_DIR=${env.CLAUDE_CONFIG_DIR} PATH=${process.env.PATH}`);
  await ouvrirFournisseur();
  b.lancerService(env);
  const f = await b.ouvrirFenetre();
  const noms = [];
  for (const projet of projets) {
    const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet });
    await f.attacher(nom);
    verifier(await b.attendrePret(f, nom), "un vrai agent allumé", nom);
    noms.push(nom);
  }
  const [un, deux, trois, quatre] = noms;
  const fiche = async (nom) => (await f.demander("agents.lister")).find((a) => a.nom === nom);
  const faits = async (nom) => (await f.demander("mission.lire", { agent: nom })).faits;
  const dire = (nom, texte) => f.demander("agent.ecrire", { nom, texte });
  const temoin = await b.dire(f, un, "Bonjour.");
  verifier(temoin === "Bien reçu.", "témoin : le faux fournisseur répond, un tour se finit", temoin);

  console.log("\n1. La limite d'usage");
  faux.mode = "limite";
  faux.retour = Math.ceil(Date.now() / 1000) + 45;
  f.evenements.length = 0;
  for (const nom of [un, deux, trois]) await dire(nom, "Travaille.");
  for (const nom of [un, deux, trois]) {
    verifier(await attendre(() => f.evenements.some((e) => e.event === "alerte" && e.params.type === "interrompu" && e.params.agent.nom === nom), 20_000), `${nom} : alerte`);
  }
  verifier(![un, deux, trois].some((nom) => f.etats(nom).includes("libre")), "jamais « Ready »", f.etats(un).join(", "));
  // Les deux fiches d'un tour coupe, dans l'ordre ou la fenetre les recoit.
  const deuxFiches = (nom) => JSON.stringify(f.fiches(nom).filter((x) => x.interruption).slice(0, 2).map((x) => x.interruption.expliquee)) === "[false,true]";
  verifier([un, deux, trois].every(deuxFiches), "deux fiches chacun : provisoire, puis complète");
  const vues = await Promise.all([un, deux, trois].map(fiche));
  for (const { etat, interruption: i } of vues) verifier(etat === "interrompu" && i.cause === "limite-usage" && Date.parse(i.retour) === faux.retour * 1000, "la raison, et l'heure de retour exacte", JSON.stringify(i));
  const prevues = vues.map((v) => Date.parse(v.interruption.reprise_prevue)).sort();
  verifier(prevues[0] === faux.retour * 1000 + 60_000 && prevues[1] - prevues[0] >= 20_000 && prevues[2] - prevues[1] >= 20_000, "trois reprises prévues, l'une après l'autre", prevues.map((p) => new Date(p).toLocaleTimeString("fr")).join(", "));
  verifier(await attendre(() => f.ecran(un).includes("Stopandwaitforlimittoreset"), 5000), "Claude Code tient son menu à la place de la saisie");
  const c = (await faits(un)).coupures;
  verifier(c.length === 1 && c[0].cause === "limite-usage" && c[0].reprise === null, "la coupure est aux faits de la mission", JSON.stringify(c));
  await f.demander("agent.eteindre", { nom: trois });
  verifier((await fiche(trois)).etat === "eteint", "le troisième, éteint par l'utilisateur entre-temps");

  console.log("\n2. Le retour de la limite");
  faux.mode = "limite";
  const n = signaux().length;
  const relances = () => signaux().slice(n).filter((s) => s.signal === "message" && s.auteur === "berlioz" && s.debut.includes("La limite d'usage"));
  verifier(await attendre(() => relances().length >= 2, prevues[2] - Date.now() + 30_000), "les deux autres sont relancés seuls", relances().map((s) => `${s.agent} ${s.heure.slice(11, 19)}`).join(", "));
  const [r1, r2] = relances().map((s) => Date.parse(s.heure));
  verifier(r1 >= prevues[0] && r1 < prevues[0] + 10_000 && r2 - r1 >= 15_000, "à l'heure prévue, pas dans la même seconde", `${(r2 - r1) / 1000} s d'écart`);
  verifier(await attendre(() => [un, deux].every((x) => f.etats(x).at(-1) === "libre"), 20_000), "ils finissent leur tour", f.etats(un).join(", "));
  await dors(25_000);
  verifier(relances().length === 2 && !signaux(trois).slice(-1).some((s) => s.signal === "message"), "une seule relance chacun, aucune pour l'agent éteint", (await fiche(trois)).etat);
  const fin = await faits(un);
  verifier(fin.etat === "ouverte" && fin.coupures.length === 1 && fin.coupures[0].reprise, "la reprise est aux faits", JSON.stringify(fin.coupures));

  console.log("\n3. L'utilisateur n'attend pas");
  faux.retour = Math.ceil(Date.now() / 1000) + 3600;
  f.ecrans[un] = "";
  await dire(un, "Encore.");
  verifier(await f.attendreEtat(un, "interrompu", 20_000), "coupé de nouveau");
  await attendre(() => f.ecran(un).includes("Stopandwaitforlimittoreset"), 5000);
  faux.mode = "bon";
  f.evenements.length = 0;
  await dire(un, "Reprends maintenant.");
  verifier(await f.attendreEtat(un, "libre", 20_000), "son message ferme le menu et part", f.etats(un).join(", "));
  verifier((await fiche(un)).interruption === null, "plus aucune reprise prévue");

  console.log("\n4. Une panne qui passe");
  await fermerFournisseur();
  f.evenements.length = 0;
  const alertes = (nom) => f.evenements.filter((e) => e.event === "alerte" && e.params.type === "interrompu" && e.params.agent.nom === nom).length;
  const essais = (nom) => signaux(nom).filter((s) => s.signal === "message" && s.auteur === "berlioz" && s.debut.includes("Une erreur de Claude"));
  for (const nom of [quatre, deux]) await dire(nom, "Travaille.");
  for (const nom of [quatre, deux]) verifier(await attendre(() => alertes(nom) === 1, 30_000), `${nom} : interrompu, une alerte`);
  const pannes = (await Promise.all([quatre, deux].map(fiche))).map((x) => x.interruption);
  for (const i of pannes) verifier(i.cause === "fournisseur" && i.erreur && i.retour === null && i.essai === 1 && i.essais === 3, "sa raison, essai 1 sur 3", JSON.stringify(i));
  verifier([quatre, deux].every(deuxFiches), "deux fiches chacun : provisoire, puis complète");
  const [p1, p2] = pannes.map((i) => Date.parse(i.reprise_prevue));
  verifier(p1 - Date.parse(pannes[0].quand) >= 10_000 && p1 - Date.parse(pannes[0].quand) < 12_000 && Math.abs(p2 - p1) >= 20_000, "à l'heure dite, pas ensemble", `${(p2 - p1) / 1000} s d'écart`);
  const essai = (nom) => f.fiches(nom).at(-1)?.interruption?.essai;
  verifier(await attendre(() => essais(quatre).length === 1 && essai(quatre) === 2, 40_000), "le premier essai rate, le deuxième est prévu", JSON.stringify(f.fiches(quatre).at(-1).interruption));
  await ouvrirFournisseur();
  verifier(await attendre(() => [quatre, deux].every((x) => f.etats(x).at(-1) === "libre"), 90_000), "Claude revient : ils repartent seuls et finissent", f.etats(quatre).join(", "));
  verifier(alertes(quatre) === 1 && alertes(deux) === 1, "toujours une alerte chacun");
  const lignes = (await faits(quatre)).coupures;
  verifier(lignes.length === 1 && lignes[0].cause === "fournisseur" && Date.parse(lignes[0].reprise) > Date.parse(lignes[0].heure) + 20_000, "aux faits : une coupure, et la reprise qui a pris", JSON.stringify(lignes));

  console.log("\n5. Une panne qui dure");
  await fermerFournisseur();
  f.evenements.length = 0;
  const deja = essais(quatre).length;
  await dire(quatre, "Travaille encore.");
  verifier(await attendre(() => alertes(quatre) === 2, 150_000), "une alerte à la coupure, une au renoncement", `${alertes(quatre)} alertes`);
  const renonce = (await fiche(quatre)).interruption;
  verifier(essais(quatre).length - deja === 3 && /stopped trying/.test(renonce.erreur) && renonce.reprise_prevue === null && renonce.essai === null && renonce.essais === 3, "trois essais, puis il le dit", JSON.stringify(renonce));
  verifier(!f.etats(quatre).includes("libre"), "jamais « Ready »", f.etats(quatre).join(", "));
  verifier((await faits(quatre)).coupures.length === 2, "une seule coupure de plus aux faits");
  await ouvrirFournisseur();
  await dors(12_000);
  verifier((await fiche(quatre)).etat === "interrompu", "il attend l'utilisateur, même si Claude est revenu");
  await f.demander("agent.rallumer", { nom: quatre });
  verifier(await f.attendreEtat(quatre, "libre", 30_000), "« Turn on » le relance, il finit");
  verifier((await faits(quatre)).coupures.at(-1).reprise, "la reprise est notée");
  await fermerFournisseur();
}

await b.jouer(jouer, 560_000);
