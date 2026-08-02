// LE PLAN D'UN AGENT SUR LE PLANNING, ET SURTOUT CE QUE DIT LE VIDE.
//
// CE QUE CE VECTEUR NE MESURE PAS, et c'est deliberé : que le plan s'affiche.
// Un vecteur qui verifierait seulement ca serait **vert sur les deux
// libelles** de vide - « aucune tache annoncee » et « plan non lisible » - donc
// vert sur la confusion exacte que le lot existe pour empecher.
//
// CE QU'IL MESURE : que le vide DIT lequel des deux il est, sur les DEUX
// surfaces, et que les deux surfaces disent la meme chose du meme agent.
//
// POURQUOI LA DISTINCTION EXISTE. Le plan (les `TodoWrite`) n'a aucune
// persistance : il vit dans une Map en memoire du superviseur, il est remis a
// zero au demarrage d'un agent, et il disparait quand le superviseur redemarre
// - quatre fois le soir du 01/08. Une zone vide se lirait « cet agent n'a rien
// a faire » alors que la verite peut etre « son plan n'est plus lisible ».
//
// CE QU'ON S'INTERDIT DE DIRE : « plan disparu ». Un agent eteint qui n'a
// jamais eu de plan est dans le meme etat qu'un agent eteint qui en avait un.
// L'ecran parle donc de LISIBILITE, pas du sort du plan.
//
// LE LEVIER EST LE CAS REEL, pas un etat fabrique : on eteint l'agent. C'est ce
// qui arrive vraiment, et c'est ce qui doit faire basculer le libelle.
//
// Usage : node verify/plan-sur-planning.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";
import {
  launchPage,
  makeCheck,
  freePort,
  startPreview,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-plan-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { listProjects, ensureProject } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);
const { buildDigest, tousLesOrdres } = await import(
  path.join(RACINE, "sidecar/src/projects/aggregate.mjs")
);
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { emptyState, applyMessage, publicView } = await import(
  path.join(RACINE, "sidecar/src/observability/state.mjs")
);
const { lecturePlan } = await import(path.join(RACINE, "src/lib/plan-agent.mjs"));

// ---------------------------------------------------------------------------
// LE PREDICAT D'ABORD, a sec. S'il se trompe, les deux surfaces se tromperont
// ensemble et l'accord serait vert sur une erreur commune.
// ---------------------------------------------------------------------------
const stGarni = emptyState("dev");
applyMessage(stGarni, {
  type: "assistant",
  message: {
    content: [
      {
        type: "tool_use",
        id: "t1",
        name: "TodoWrite",
        input: {
          todos: [
            { content: "un", status: "completed", activeForm: "Fait un" },
            { content: "deux", status: "in_progress", activeForm: "Relit le manifeste" },
          ],
        },
      },
    ],
  },
});
const planReel = publicView(stGarni).plan;
check(
  planReel && planReel.total === 2,
  `L0 (instrument): le moteur produit un plan reel depuis un TodoWrite (total=${planReel?.total})`
);
check(
  lecturePlan("working", planReel).genre === "plan",
  "L1: agent en marche AVEC plan -> le plan"
);
check(
  lecturePlan("working", null).genre === "vide",
  "L2: agent en marche SANS plan -> « aucune tâche annoncée », une mesure"
);
check(
  lecturePlan("stopped", planReel).genre === "illisible",
  "L3: agent ETEINT -> « plan non lisible », meme quand un plan traine en memoire"
);
// L4 : LE POINT QUI DECIDE. Les deux vides doivent etre DISTINCTS. Un vecteur
// qui ne teste que « il y a du texte » serait vert sur deux libelles egaux.
check(
  lecturePlan("working", null).phrase !== lecturePlan("stopped", null).phrase,
  "L4: les DEUX vides ne disent pas la meme chose (c'est tout l'objet du lot)"
);
// L5 : et aucun des deux n'affirme qu'un plan a existe.
const phrases = [lecturePlan("working", null).phrase, lecturePlan("stopped", null).phrase];
check(
  !phrases.some((p) => /disparu|perdu|efface/i.test(p)),
  `L5: aucun libelle n'affirme qu'un plan a EXISTE (${phrases.join(" / ")})`
);

let bridge = null;
let srvMobile = null;
let vite = null;
let s = null;
try {
  // ---------- decor : un agent EN MARCHE avec plan, un agent ETEINT ----------
  ensureProject(WS, "plein", { name: "Projet Plein" });
  fs.mkdirSync(path.join(WS, "services", "poste", "bus"), { recursive: true });

  // UN ORDRE PAR AGENT. Le planning groupe par agent A PARTIR DES ORDRES : sans
  // ordre, aucun groupe, et le vecteur mesurerait un ecran vide en croyant
  // mesurer un libelle absent. Trouve en le lançant - la premiere version
  // expirait sur l'attente des groupes.
  for (const slug of ["vivant", "eteint"]) {
    fs.mkdirSync(path.join(WS, "agents", slug, "bus"), { recursive: true });
    poserEnveloppe(
      WS,
      enveloppe({
        id: `env-${slug}`,
        ts: new Date(Date.now() - 3600_000).toISOString(),
        from: "poste",
        to: slug,
        type: "order",
        payload: {
          order_id: `ord-${slug}`,
          title: `Un ordre pour ${slug}`,
          project: "plein",
          priority: "normal",
          deadline: null,
        },
      })
    );
  }

  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* libre */
  }
  bridge = spawn("node", [path.join(RACINE, "sidecar/src/dev-bridge.mjs")], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge : pas pret")), 15_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
  vite = await startPreview({
    command: "./node_modules/.bin/vite --port {port}",
    cwd: RACINE,
    timeoutMs: 60_000,
  });

  // ETAT DES AGENTS : un vivant porteur de plan, un eteint. On les injecte par
  // la dependance du serveur mobile, comme le superviseur le fait en prod.
  const etats = [
    { slug: "vivant", name: "Vivant", color: "#8a7f6a", status: "working", plan: planReel },
    { slug: "eteint", name: "Eteint", color: "#7a6a8a", status: "stopped", plan: planReel },
  ];
  srvMobile = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    listerOrdres: () => tousLesOrdres(WS),
    etatAgents: () => etats,
    sentinelleUrl: null,
  });
  const portMobile = await freePort(4691);
  await new Promise((r) => srvMobile.listen(portMobile, "127.0.0.1", r));
  const { code } = ouvrirAppairage(WS);
  const jeton = appairer(WS, { code, appareil: { nom: "telephone de plan" } }).jeton;

  s = await launchPage({ initStorage: { roster_jeton: jeton } });

  // ---------- LE TELEPHONE ----------
  await s.page.setViewportSize({ width: 390, height: 844 });
  await s.page.goto(`http://127.0.0.1:${portMobile}`);
  await s.page.waitForFunction(() => document.querySelector("#ouvrir-planning") !== null, {
    timeout: 30_000,
  });
  await s.page.click("#ouvrir-planning");
  // PRECONDITION : l'ecran juge s'est charge. Sans elle, une absence de
  // libelle serait indistinguable d'un ecran qui n'est pas arrive.
  await s.page.waitForFunction(
    () => document.querySelectorAll("[data-groupe-agent]").length >= 2,
    { timeout: 20_000 }
  );
  await settle(s.page);

  const lireMobile = (slug) =>
    s.page.$eval(`[data-groupe-agent="${slug}"] [data-plan]`, (e) => ({
      genre: e.getAttribute("data-plan"),
      texte: e.innerText.trim(),
    }));
  const mVivant = await lireMobile("vivant");
  const mEteint = await lireMobile("eteint");

  check(
    mVivant.genre === "plan" && /1 sur 2/.test(mVivant.texte),
    `M1: telephone, agent vivant -> son plan (${JSON.stringify(mVivant)})`
  );
  check(
    mEteint.genre === "illisible",
    `M2: telephone, agent eteint -> « non lisible » et PAS son plan perime (${JSON.stringify(mEteint)})`
  );
  // M3 : le plan de l'agent eteint ne doit apparaitre NULLE PART sur l'ecran.
  // C'est la vraie garantie : ne pas rendre un souvenir comme une mesure.
  const fuite = await s.page.evaluate(
    () => document.querySelector("[data-groupe-agent='eteint']")?.innerText ?? ""
  );
  check(
    !/Relit le manifeste/.test(fuite),
    "M3: l'etape d'une session finie ne fuit nulle part sur la ligne de l'agent eteint"
  );

  // ---------- LE BUREAU ----------
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await s.page.goto(vite.baseUrl);
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
    { timeout: 45_000 }
  );
  await s.page.click("[data-surface='barre-haute'] button:text-is('Planning')");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="planning"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s.page);

  // Le bureau tire ses agents du moteur reel : sur cet espace jetable il n'y a
  // aucun agent, donc la matrice est vide. On mesure alors ce qui est
  // mesurable ici - que la surface existe - et on dit ce qu'on ne mesure pas.
  const bureauMonte = await s.page.$('[data-surface="planning"]');
  check(bureauMonte !== null, "B1: le planning du bureau se monte");

  // LE BUREAU TIRE SES AGENTS DU MOTEUR REEL, pas de l'injection du serveur
  // mobile. Sur cet espace jetable les deux agents existent sur disque et
  // AUCUN PROCESS NE TOURNE : ils sont donc `stopped` pour de vrai, et les
  // deux lignes doivent dire « non lisible ».
  //
  // La premiere version de ce bloc annoncait « la matrice est vide » sans
  // l'avoir mesure - elle rendait deux lignes. Une affirmation dans une sortie
  // de vecteur vaut celle d'un commentaire : elle attend d'etre citee.
  const lignesBureau = await s.page.$$eval("[data-plan]", (n) =>
    n.map((e) => ({ genre: e.getAttribute("data-plan"), texte: e.innerText.trim() }))
  );
  check(
    lignesBureau.length === 2,
    `B2 (precondition): le bureau rend une ligne de plan par agent (${lignesBureau.length})`
  );
  check(
    lignesBureau.every((l) => l.genre === "illisible"),
    `B3: agents reellement eteints -> le bureau dit « non lisible » et n'invente pas de plan ` +
      `(${JSON.stringify(lignesBureau.map((l) => l.genre))})`
  );
  // B4 : LES DEUX SURFACES EMPLOIENT LA MEME PHRASE pour le meme genre. C'est
  // ce que le module partage garantit ; le verifier ici prouve qu'il est bien
  // celui que les deux chargent, et pas deux copies qui se ressemblent.
  check(
    lignesBureau.every((l) => l.texte === mEteint.texte),
    `B4: bureau et telephone disent MOT POUR MOT la meme chose du genre illisible ` +
      `(bureau=${JSON.stringify(lignesBureau[0]?.texte)}, telephone=${JSON.stringify(mEteint.texte)})`
  );
  console.log(
    "INFO B5: NON MESURE ICI - la parite sur un agent VIVANT. Le bureau lit le " +
      "moteur reel, ou aucun process ne tourne dans un espace jetable ; le " +
      "telephone recoit un etat injecte. Les deux chemins ne peuvent pas porter " +
      "le meme agent vivant dans ce harnais."
  );

  check(s.consoleErrors.length === 0, `Z: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srvMobile) await new Promise((r) => srvMobile.close(r));
  if (vite) vite.stop();
  bridge?.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
