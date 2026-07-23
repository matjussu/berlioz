// VECTEUR E2E DES 4 GESTES MOBILES - le cablage route -> verbe -> VRAI MOTEUR.
//
// Ce que ce vecteur prouve, et le danger qu'il ferme : aujourd'hui les 4 gestes
// (eteindre/rallumer/confort/approbation) sont prouves par DOUBLURES. Un seul
// (rallumer) a ete exerce jusqu'au vrai moteur, a la MAIN (recette 5G). Le
// danger nomme le 22/07 : un cablage inverse (eteindreAgent -> startAgent)
// passerait TOUTES les garanties actuelles, parce que "l'agent s'eteint" etait
// une doublure. Ici : VRAI supervisor subprocess, VRAIE route HTTP, effet
// SYSTEME observe (process/fichier/hub reels). JAMAIS de doublure du superviseur.
//
// COUVERTURE (split assume, cf order lot 2) :
//   - confort + approbation : effet-systeme reel SANS agent-child SDK
//     (majAgent ecrit agent.json ; hub.request/decide sont fichier/bus). ->
//     TOUJOURS mesures, meme headless. La routine attrape leur inversion.
//   - rallumer + eteindre, WIRING (route->verbe, reponse SYNCHRONE depuis un
//     baseline stopped) : deterministe, headless, non-doublure. Attrape
//     l'INVERSION (croise). LIMITE (registre) : n'attrape PAS un no-op (un
//     eteindre-no-op depuis stopped rend "stopped", identique au correct) ; le
//     no-op est couvert par l'effet-process en test:full.
//   - rallumer + eteindre, EFFET-PROCESS (child reel ne/tue, filiation /proc,
//     kill ESRCH) : DECOR-GATE. Depend de l'auth SDK abonnement (le child fait
//     process.exit(1) si sa session echoue). Absent -> NON MESURE (3e etat
//     FORT, jamais fondu dans le vert, jamais compte pass).
//
// FALSIFICATION : aucune ne depend du decor. Sabotages d'inversion (dans
// supervisor.mjs, mecanisme beni ROSTER_SABOTAGE, passes au supervisor) :
//   geste-eteindre-rallumer-croises  -> rallumer ET eteindre rougissent (wiring)
//   geste-confort-noop               -> confort rougit (agent.json inchange)
//   geste-approbation-hors-hub       -> approbation rougit (approval_id non resolu)
//
// Usage : node test-gestes-e2e.mjs
//   ROSTER_SABOTAGE=geste-eteindre-rallumer-croises node test-gestes-e2e.mjs
//   ROSTER_SABOTAGE=geste-confort-noop node test-gestes-e2e.mjs
//   ROSTER_SABOTAGE=geste-approbation-hors-hub node test-gestes-e2e.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { sabotaged, announceSabotage } from "./src/sabotage.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-gestes-"));
// Marque FORCEE : on la connait, donc on peut compter les orphelins de CE run
// a coup sur (pas un grep sur un nom, cf feedback_process_cleanup). La meme
// marque descend dans l'environnement de chaque child (et petit-enfant).
const MARQUE = `gestes-e2e-${process.pid}`;

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

let pass = 0, fail = 0;
const nonMesure = [];
const check = (ok, label) => { console.log(`${ok ? "OK  " : "FAIL"} ${label}`); ok ? pass++ : fail++; };
const noteNonMesure = (label) => { console.log(`~~~~ NON MESURE : ${label}`); nonMesure.push(label); };

// ---- VRAI supervisor subprocess (jamais doublé). Le sabotage lui est passé.
const proc = spawn("node", [SUP], {
  stdio: ["pipe", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ROSTER_MARQUE_FORCEE: MARQUE,
    ROSTER_SABOTAGE: process.env.ROSTER_SABOTAGE ?? "",
  },
});
const send = makeWriter(proc.stdin);
const pending = new Map();
let nextId = 1;
let onEvent = () => {};
readJsonLines(proc.stdout, (msg) => {
  if (typeof msg.id === "number") {
    const p = pending.get(msg.id);
    if (p) { pending.delete(msg.id); msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message)); }
    return;
  }
  onEvent(msg);
});
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  send({ id, method, params });
});
const attendre = (pred, ms = 10000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("timeout event")), ms);
  const prev = onEvent;
  onEvent = (m) => { prev(m); if (pred(m)) { clearTimeout(t); onEvent = prev; resolve(m); } };
});
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- HTTP réel vers la route mobile (comme le téléphone).
let BASE = null, JETON = null;
const post = async (chemin, corps) => {
  const r = await fetch(`${BASE}${chemin}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(JETON ? { "x-roster-appareil": JETON } : {}) },
    body: JSON.stringify(corps ?? {}),
  });
  let body = null;
  try { body = await r.json(); } catch { /* pas de corps */ }
  return { statut: r.status, body };
};

const lireAgentJson = (slug) =>
  JSON.parse(fs.readFileSync(path.join(WS, "agents", slug, "agent.json"), "utf8"));
const lireAudit = () => {
  const p = path.join(WS, "services", "hub", "audit.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const environDe = (pid) => {
  try {
    return fs.readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").reduce((acc, kv) => {
      const i = kv.indexOf("="); if (i > 0) acc[kv.slice(0, i)] = kv.slice(i + 1); return acc;
    }, {});
  } catch { return null; }
};
const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const trouverOrphelins = () => {
  const out = [];
  for (const nom of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(nom)) continue;
    const env = environDe(nom);
    if (env && env.ROSTER_MARQUE === MARQUE) out.push(Number(nom));
  }
  return out;
};

async function main() {
  await attendre((m) => m.event === "supervisor.ready");

  // ---- Appairage réel + octroi AGIR (chemin de prod).
  await rpc("agent.create", { slug: "demo", name: "Demo" });
  await rpc("mobile.start", { port: 0, host: "127.0.0.1" });
  const st = await rpc("mobile.status");
  BASE = `http://127.0.0.1:${st.port_effectif}`;
  const ouv = await rpc("mobile.appairage.ouvrir");
  const app = await post("/api/appairage", { code: ouv.code, nom: "acteur" });
  JETON = app.body?.jeton;
  check(app.statut === 200 && Boolean(JETON), `SETUP: appairage réel -> jeton (statut ${app.statut})`);
  const etatApp = await rpc("mobile.appairage.etat");
  const dev = (etatApp.appareils ?? []).find((a) => a.nom === "acteur");
  await rpc("mobile.agir.accorder", { id: dev.id });

  // =====================================================================
  // GESTE 3 - CONFORT (effet-système réel, SANS décor : agent.json disque)
  // =====================================================================
  {
    const avant = lireAgentJson("demo").model ?? null;
    const CIBLE = "claude-sonnet-5";
    const r = await post("/api/agent/confort", { agent: "demo", model: CIBLE });
    const apres = lireAgentJson("demo").model ?? null;
    check(
      r.statut === 200 && apres === CIBLE && avant !== CIBLE,
      `CONFORT: /api/agent/confort écrit RÉELLEMENT agent.json (disque: ${avant} -> ${apres}, attendu ${CIBLE})`
    );
  }

  // =====================================================================
  // GESTE 4 - APPROBATION (effet-système réel, SANS décor : hub réel)
  // Seed via la VRAIE hub.request (RPC approval.request = même méthode que le
  // child), puis décision via la VRAIE route mobile -> hub.decide. On vérifie
  // que l'audit "decided" résout EXACTEMENT l'approval_id seedé (même hub).
  // =====================================================================
  {
    const req = await rpc("approval.seed", {
      agent: "demo", tool: "Bash", target: "ls -la", title: "test appro", risk: "low",
    });
    const id = req.approval_id;
    const r = await post("/api/approbation", { approval_id: id, decision: "approved" });
    const pendingApres = await rpc("approval.list", { status: "pending" });
    const encorePending = (pendingApres ?? []).some((e) => e.approval_id === id);
    const decidePourCetId = lireAudit().some(
      (e) => e.event === "decided" && e.approval_id === id && e.by === "mobile"
    );
    check(
      r.statut === 200 && decidePourCetId && !encorePending,
      `APPROBATION: la route résout RÉELLEMENT ${id?.slice(0, 8)} dans le hub (audit "decided" by:mobile=${decidePourCetId}, encore pending=${encorePending})`
    );
  }

  // =====================================================================
  // GESTE 2 - RALLUMER, WIRING (réponse synchrone depuis baseline stopped)
  // =====================================================================
  {
    await rpc("agent.create", { slug: "demo-r", name: "R" }); // frais = stopped
    const r = await post("/api/agent/rallumer", { agent: "demo-r" });
    const s = r.body?.status;
    // Tuer TOUT DE SUITE le child éventuellement forké (on a lu la réponse
    // synchrone ; on ne le laisse pas établir une session SDK réseau en
    // routine). agent.stop = arrêt direct, non sabotable.
    await rpc("agent.stop", { agent: "demo-r" }).catch(() => {});
    check(
      r.statut === 200 && s !== "stopped" && r.body?.pid != null,
      `RALLUMER wiring: la route atteint startAgent (réponse synchrone status=${s}, pid=${r.body?.pid}) [croisé -> stopped]`
    );
  }

  // =====================================================================
  // GESTE 1 - ETEINDRE, WIRING - 5x pour prouver la STABILITÉ (non racy)
  // baseline stopped (agent frais) -> normal rend "stopped", croisé rend
  // "starting" (fork synchrone). On lit la RÉPONSE, jamais un état qui bascule.
  // =====================================================================
  {
    let stables = 0;
    const N = 5;
    for (let i = 1; i <= N; i++) {
      await rpc("agent.create", { slug: `demo-e${i}`, name: `E${i}` }); // frais = stopped
      const r = await post("/api/agent/eteindre", { agent: `demo-e${i}` });
      if (r.statut === 200 && r.body?.status === "stopped") stables++;
      // Croisé : eteindre a forké un child - on le tue tout de suite (pas de
      // session réseau en routine). Normal : agent déjà stopped, no-op.
      await rpc("agent.stop", { agent: `demo-e${i}` }).catch(() => {});
    }
    check(stables === N, `ETEINDRE wiring: ${stables}/${N} runs rendent "stopped" (STABLE, non racy) [croisé -> "starting" les 5 fois]`);
  }

  // =====================================================================
  // RALLUMER + ETEINDRE, EFFET-PROCESS (décor-gate : vrai child SDK)
  //
  // GATE DE TIER : cette partie ATTEND qu'un vrai child persiste (session SDK
  // = réseau/quota). Elle n'appartient PAS au gate routine headless. On ne
  // l'exerce que si ROSTER_GESTES_EFFET_PROCESS=1 (positionné par test:full).
  // Sans le flag (test:sec), on la SAUTE explicitement - couverte en test:full.
  // =====================================================================
  if (process.env.ROSTER_GESTES_EFFET_PROCESS !== "1") {
    console.log("~~~~ EFFET-PROCESS rallumer/eteindre : non exercé en routine (test:sec) - couvert en test:full avec décor SDK");
  } else {
    await rpc("agent.create", { slug: "demo-sys", name: "Sys" });
    const r = await post("/api/agent/rallumer", { agent: "demo-sys" });
    const pid = r.body?.pid;
    if (r.body?.status === "stopped" || pid == null) {
      // La route n'a PAS tenté de spawn : c'est le croisé (sabotage), pas le
      // décor. Le wiring l'a déjà rougi ; on ne prétend pas "non mesuré".
      console.log("~~~~ EFFET-PROCESS : sauté (la route n'a pas spawné - croisé, déjà rougi au wiring)");
    } else {
      // DÉTECTION = le child LUI-MÊME, pas un proxy d'auth. Il persiste SSI sa
      // vraie session SDK s'établit (agent-child.mjs:386 exit(1) sur échec).
      // Détection=présent <=> child authentifié vivant ; =absent <=> child sorti.
      // Le levier force-decor-absent force la DÉTECTION à absent pour prouver
      // que la SORTIE du garde est alors NON MESURÉ, jamais un faux vert.
      let live = false;
      const detectionForceeAbsente = sabotaged("force-decor-absent");
      if (!detectionForceeAbsente) {
        for (let i = 0; i < 20 && !live; i++) { if (vivant(pid)) live = true; else await dodo(200); }
      }
      if (!live) {
        noteNonMesure("effet-process rallumer/eteindre : le child n'a pas persisté (décor auth SDK absent)");
        if (detectionForceeAbsente) {
          // GARDE : forcer la détection à absent DOIT produire NON MESURÉ
          // (ci-dessus), jamais un vert. Prouve que le garde-fou ne laisse pas
          // fuiter un faux vert quand le décor manque.
          check(
            nonMesure.some((x) => /effet-process/.test(x)),
            "GARDE force-decor-absent: détection absente -> NON MESURÉ émis, JAMAIS compté vert"
          );
          // Ici l'auth EST présente (c'est la détection qu'on a forcée) : le
          // child tourne pour de vrai, on le tue pour ne pas laisser d'orphelin.
          await rpc("agent.stop", { agent: "demo-sys" }).catch(() => {});
        }
      } else {
        const env = environDe(pid);
        check(
          env?.ROSTER_SUPERVISOR_PID === String(proc.pid) && env?.ROSTER_MARQUE === MARQUE,
          `RALLUMER effet-process: child ${pid} est un VRAI enfant du superviseur (filiation /proc: sup=${env?.ROSTER_SUPERVISOR_PID}==${proc.pid}, marque ok)`
        );
        // eteindre effet-process : le process disparaît RÉELLEMENT. Mesuré
        // APRÈS disparition (poll jusqu'à ESRCH), pas à un instant fixe.
        await post("/api/agent/eteindre", { agent: "demo-sys" });
        let mort = false;
        for (let i = 0; i < 40 && !mort; i++) { if (!vivant(pid)) mort = true; else await dodo(200); }
        check(mort, `ETEINDRE effet-process: le process ${pid} a RÉELLEMENT disparu (kill -> ESRCH, mesuré après teardown)`);
      }
    }
  }

  // ---- CLEANUP : VRAI arrêt ordonné (SIGTERM -> sortieOrdonnee ->
  // stopAllAgents réape la flotte) + vérif ZÉRO orphelin. On déclenche le
  // chemin de PROD, on ne fait pas le ménage à sa place.
  try { await rpc("mobile.stop"); } catch {}
  proc.kill("SIGTERM"); // déclenche l'arrêt ordonné (les gestes ont pu spawner)
  await new Promise((resolve) => {
    const t = setTimeout(() => { try { proc.kill("SIGKILL"); } catch {} resolve(); }, 8000);
    proc.on("exit", () => { clearTimeout(t); resolve(); });
  });
  // Le reaping de la flotte est ASYNC (SIGTERM laissés partir). On MESURE APRÈS
  // qu'il soit fini : poll jusqu'à zéro OU timeout - pas un instant fixe (leçon
  // du teardown mesuré à 4s ce matin). S'ils restent après le délai, c'est un
  // VRAI leak.
  let orphelins = trouverOrphelins();
  for (let i = 0; i < 30 && orphelins.length; i++) { await dodo(200); orphelins = trouverOrphelins(); }
  check(orphelins.length === 0, `CLEANUP: zéro orphelin ROSTER_MARQUE après reaping ordonné (restants: ${orphelins.join(",") || "aucun"})`);
}

main()
  .catch((e) => { console.error("ERREUR HARNAIS:", e?.stack || e); fail++; })
  .finally(() => {
    // Filet : tuer d'éventuels survivants de CE run avant de rendre la main.
    for (const pid of trouverOrphelins()) { try { process.kill(pid, "SIGKILL"); } catch {} }
    try { fs.rmSync(WS, { recursive: true, force: true }); } catch {}
    console.log("");
    if (nonMesure.length) console.log(`NON MESURE (décor absent) : ${nonMesure.length} assertion(s) - voir ci-dessus, JAMAIS compté vert.`);
    if (fail === 0) {
      console.log(`GESTES E2E : PASS (${pass} mesurés OK${nonMesure.length ? `, ${nonMesure.length} non mesuré` : ""})`);
      process.exit(0);
    } else {
      console.log(`GESTES E2E : ${fail} ECHEC(S) sur ${pass + fail} mesurés`);
      process.exit(1);
    }
  });
