// Ce que la fenetre native consomme quand rien ne bouge. Sur un ecran virtuel, sans carte graphique : tout le dessin
// est fait par le processeur. Aucun Claude Code : un programme d'essai prend sa place et ne dit que ses signaux.
//
//   (cd coque && cargo build --release) ; pnpm build
//   RECETTE_X=<dossier> node service/recette/repos.mjs
//
// RECETTE_X, RECETTE_AFFICHEUR : voir ecran.mjs. RECETTE_COQUE : une coque deja construite. RECETTE_RENDU : celui des
// recettes (rien), « aucun » reglage, « sans-dmabuf » ou « sans-composition ». RECETTE_DUREE : secondes par mesure, 30 sinon.
// RECETTE_CAS : les seuls cas a mesurer, separes par des virgules. RECETTE_STYLE : une feuille ajoutee a la page, pour chercher ce qui coute.
// Leviers de falsification, la recette doit echouer : BERLIOZ_SABOTAGE=derive (les nuages glissent par une animation
// continue) ou fige (ils ne bougent plus).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capturer, envX, lancer, ouvrirEcran, toutArreter, vues, xdo } from "./ecran.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-repos");
const DOSSIER = path.join(RACINE, "berlioz");
const PAGE = path.join(RACINE, "page");
const CAPTURES = path.join(RACINE, "captures");
const COQUE = process.env.RECETTE_COQUE || fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
const FENETRE = process.env.BERLIOZ_FENETRE || fileURLToPath(new URL("../../dist-v2", import.meta.url));
const SIGNAL = fileURLToPath(new URL("../bin/berlioz-signal.cjs", import.meta.url));
const DUREE = Number(process.env.RECETTE_DUREE || 30);
const SABOTAGE = process.env.BERLIOZ_SABOTAGE ?? "";
// En pourcents d'un coeur, la page et la fenetre ensemble.
const BORNES = { accueil: 5, travail: 15, attente: 5, fiche: 5, planning: 5, graphe: 5, projets: 5, reglages: 5, reduite: 1 };
const RENDUS = {
  "": {},
  aucun: { LIBGL_ALWAYS_SOFTWARE: undefined, WEBKIT_DISABLE_DMABUF_RENDERER: undefined },
  "sans-dmabuf": { LIBGL_ALWAYS_SOFTWARE: undefined },
  "sans-composition": { LIBGL_ALWAYS_SOFTWARE: undefined, WEBKIT_DISABLE_DMABUF_RENDERER: undefined, WEBKIT_DISABLE_COMPOSITING_MODE: "1" },
};
const CAS = process.env.RECETTE_CAS?.split(",") ?? Object.keys(BORNES);
const rendu = RENDUS[process.env.RECETTE_RENDU ?? ""];
if (!rendu) throw new Error(`RECETTE_RENDU : ${Object.keys(RENDUS).filter(Boolean).join(" ou ")}`);

const b = banc({ dossier: DOSSIER, port: PORT, permission: "manual" });
const { verifier } = b;

// Il dit qu'il a demarre, puis attend. « travaille » : un tour commence, un outil toutes les deux secondes. « demande » : il demande une permission. « fini » : il s'arrete.
const FAUX = `#!${process.execPath}
const { spawn } = require("node:child_process");
if (process.argv.includes("--version")) { console.log("2.1.358 (essai)"); process.exit(0); }
const dire = (o) => spawn(process.execPath, [${JSON.stringify(SIGNAL)}], { stdio: ["pipe", "ignore", "ignore"] }).stdin.end(JSON.stringify({ session_id: "essai", ...o }));
process.stdin.setRawMode?.(true);
process.stdout.write("\\x1b[?1049h\\x1b[HAn agent at rest.\\r\\n\\r\\n> ");
dire({ hook_event_name: "SessionStart", source: "startup" });
let outils = null, n = 0;
process.stdin.on("data", (d) => {
  const t = String(d);
  if (t.includes("travaille") && !outils) {
    dire({ hook_event_name: "UserPromptSubmit", prompt: "travaille" });
    outils = setInterval(() => { const o = { tool_name: "Read", tool_use_id: "o" + ++n, tool_input: { file_path: "a.txt" } }; dire({ hook_event_name: "PreToolUse", ...o }); setTimeout(() => dire({ hook_event_name: "PostToolUse", ...o, tool_response: {} }), 500); }, 2000);
  }
  if (t.includes("demande")) { clearInterval(outils); setTimeout(() => dire({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "ls" } }), 800); }
  if (t.includes("fini") && outils) { clearInterval(outils); outils = null; setTimeout(() => dire({ hook_event_name: "Stop", stop_hook_active: true }), 800); }
});
setInterval(() => {}, 60000);
`;

// Dans la page : un geste ou une question a la fois, jamais de minuterie, qui couterait ce qu'on mesure.
// Passe par la liaison de la page : « graphe.change » revient a toutes les fenetres, la recette comprise.
function guetteur() {
  const combien = (s) => document.querySelectorAll(s).length;
  const gestes = {
    accueil: () => `${combien("[data-agent]")} agent, ${combien(".rk-ciel")} ciel, ${document.visibilityState}`,
    ondes: () => combien(".rk-sismo-onde"),
    nuages: () => [1, 2].map((n) => { const c = getComputedStyle(document.querySelector(`.rk-ciel-nuages-${n}`)); return c.webkitMaskPositionX + c.transform; }).join("/"),
    questions: () => combien('[data-agent][data-etat="t-attend"]'),
    terminaux: () => combien(".v2-fiche .xterm-rows"),
    ici: () => document.querySelector('nav [aria-current="page"]')?.dataset.page,
    ouvrir: () => document.querySelector("[data-agent] > button").click(),
    fermer: () => document.querySelector(".v2-fiche [data-fermer]").click(),
  };
  const Vraie = window.WebSocket;
  const faits = new Set();
  window.WebSocket = class extends Vraie {
    constructor(...a) {
      super(...a);
      this.addEventListener("message", (m) => {
        const o = JSON.parse(m.data);
        for (const nom of o.event === "graphe.change" ? Object.keys(o.params.positions ?? {}) : []) {
          const [genre, n, geste] = nom.split(" ");
          if (genre !== "fais" || faits.has(n)) continue;
          faits.add(n);
          let dit;
          try { dit = (geste.startsWith("aller-") ? document.querySelector(`[data-page="${geste.slice(6)}"]`).click() : gestes[geste]()) ?? "fait"; } catch (e) { dit = `erreur ${e.message}`; }
          this.send(JSON.stringify({ id: "guetteur", method: "graphe.placer", params: { nom: `dit ${n} ${dit}`, x: 0, y: 0 } }));
        }
      });
    }
  };
}

let numero = 0;
async function page(f, geste) {
  const n = ++numero;
  await f.demander("graphe.placer", { nom: `fais ${n} ${geste}`, x: 0, y: 0 });
  const debut = `dit ${n} `;
  const lu = () => Object.keys(f.evenements.findLast((e) => e.event === "graphe.change")?.params.positions ?? {}).find((k) => k.startsWith(debut));
  return (await attendre(lu, 5000))?.slice(debut.length) ?? null;
}
const attendrePage = async (f, geste, valeur) => {
  for (let n = 0; n < 12; n++) { if (await page(f, geste) === valeur) return true; await dors(300); }
  return false;
};

// Le temps de calcul des programmes de la fenetre, lu chez le systeme : la page (WebKitWebProcess) et la coque.
const TIC = 100;
function programmes() {
  const marque = `RECETTE_ECRAN=${process.pid}`;
  return fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    try {
      if (!fs.readFileSync(`/proc/${p}/environ`, "utf8").split("\0").includes(marque)) return [];
      const stat = fs.readFileSync(`/proc/${p}/stat`, "utf8");
      const nom = stat.slice(stat.indexOf("(") + 1, stat.lastIndexOf(")"));
      const champs = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      return [{ pid: p, nom, temps: (Number(champs[11]) + Number(champs[12])) / TIC }];
    } catch { return []; }
  });
}
async function consommer() {
  const lire = () => Object.fromEntries(programmes().filter((p) => /^(WebKit|berlioz|coque)/.test(p.nom)).map((p) => [p.pid, p]));
  const avant = lire(), t = performance.now();
  await dors(DUREE * 1000);
  const apres = lire(), duree = (performance.now() - t) / 1000;
  const parts = Object.values(apres).filter((p) => avant[p.pid]).map((p) => ({ nom: p.nom, part: (100 * (p.temps - avant[p.pid].temps)) / duree }));
  const page = parts.filter((p) => p.nom.startsWith("WebKitWebProc"));
  if (!page.length) throw new Error("la page de la fenêtre n'est pas trouvée");
  return { total: parts.reduce((s, p) => s + p.part, 0), detail: parts.map((p) => `${p.nom} ${p.part.toFixed(1)}`).join(", ") };
}

async function mesurer(cas, quoi) {
  if (!CAS.includes(cas)) return;
  await dors(4000); // ce qui s'anime une fois en arrivant est fini
  if (cas !== "reduite") capturer(CAPTURES, cas);
  const { total, detail } = await consommer();
  verifier(total <= BORNES[cas], `${quoi} : ${BORNES[cas]} % d'un cœur au plus`, `${total.toFixed(1)} % (${detail})`);
}

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [DOSSIER, CAPTURES]) fs.mkdirSync(d, { recursive: true });
  const projet = nommer("repos");
  preparerDossier(path.join(RACINE, "projets", projet));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  const faux = path.join(RACINE, "claude");
  fs.writeFileSync(faux, FAUX, { mode: 0o755 });

  fs.cpSync(fs.realpathSync(FENETRE), PAGE, { recursive: true });
  const html = path.join(PAGE, "v2.html");
  fs.writeFileSync(path.join(PAGE, "guetteur.js"), `(${guetteur})();`);
  fs.writeFileSync(path.join(PAGE, "essai.css"), [
    process.env.RECETTE_STYLE ?? "",
    SABOTAGE.includes("fige") ? ".rk-ciel-couche { animation: none !important; }" : "",
    SABOTAGE.includes("derive") ? "@keyframes sabotage { to { transform: translateX(432px); } } .rk-ciel-nuages-1 { animation: sabotage 90s linear infinite !important; }" : "",
  ].join("\n"));
  fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("<head>", '<head><script src="/guetteur.js"></script>').replace("</head>", '<link rel="stylesheet" href="/essai.css"></head>'));

  await ouvrirEcran(verifier);
  b.lancerService({ BERLIOZ_CLAUDE: faux, BERLIOZ_FENETRE: PAGE, HOME: RACINE, CLAUDE_CONFIG_DIR: path.join(RACINE, "config") });
  const f = await b.ouvrirFenetre();
  const { nom } = await f.demander("agent.ouvrir", { type: "travail", projet });
  verifier(await f.attendreEtat(nom, "libre", 10_000), "un agent d'essai allumé, au repos", nom);

  const env = { ...envX, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_COMMANDE: "/bin/false", XDG_DATA_HOME: path.join(RACINE, "xdg", "data"), XDG_CACHE_HOME: path.join(RACINE, "xdg", "cache"), ...rendu };
  for (const n of Object.keys(env)) if (env[n] === undefined) delete env[n];
  lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", COQUE], env, "coque");
  verifier(await attendre(() => vues("Berlioz").length, 15_000), "la fenêtre est ouverte");
  await dors(3000);
  verifier(await attendrePage(f, "accueil", "1 agent, 1 ciel, visible"), "elle montre l'accueil et son agent");

  // Des nuages figes ne couteraient rien non plus.
  const places = [await page(f, "nuages"), await dors(4000) ?? await page(f, "nuages")].map((p) => p.split("/"));
  verifier(places[0].every((p, i) => p !== places[1][i]), "les nuages avancent", places.map((p) => p.join(" et ")).join(", puis "));
  await mesurer("accueil", "accueil, l'agent au repos");
  await f.demander("terminal.frappe", { nom, donnees: "travaille\r" });
  verifier(await f.attendreEtat(nom, "travaille", 5000) && await attendrePage(f, "ondes", "1"), "l'agent travaille, son sismographe bat");
  await mesurer("travail", "accueil, l'agent au travail");
  await f.demander("terminal.frappe", { nom, donnees: "demande\n" });
  verifier(await f.attendreEtat(nom, "t-attend", 5000) && await attendrePage(f, "questions", "1"), "l'agent attend une réponse");
  await mesurer("attente", "accueil, l'agent attend une réponse");
  await f.demander("terminal.frappe", { nom, donnees: "fini\n" });
  verifier(await f.attendreEtat(nom, "libre", 5000), "l'agent a fini");
  await page(f, "ouvrir");
  verifier(await attendrePage(f, "terminaux", "1"), "sa fiche est ouverte sur son terminal");
  await mesurer("fiche", "fiche ouverte sur un terminal au repos");
  await page(f, "fermer");
  for (const [id, titre] of [["planning", "Schedule"], ["graphe", "Graph"], ["projets", "Projects"], ["reglages", "Settings"], ["accueil", "Home"]]) {
    verifier(await page(f, `aller-${id}`) === "fait" && await attendrePage(f, "ici", id), `la page ${titre} est ouverte`);
    if (id !== "accueil") await mesurer(id, `${titre} au repos`);
  }
  xdo("windowminimize", vues("Berlioz")[0]);
  await dors(1000);
  verifier(await attendrePage(f, "accueil", "1 agent, 1 ciel, hidden"), "la fenêtre est réduite, et la page le sait");
  await mesurer("reduite", "fenêtre réduite");
  f.ws.close();
}

await b.jouer(async () => {
  try { await jouer(); } finally { await toutArreter(verifier); }
}, 120_000 + DUREE * 9000);
