// SONDE : un RESUME rejoue-t-il le NOUVEAU systemPrompt, ou celui FIGE a la
// creation de la session ?
//
// POURQUOI ELLE EXISTE (C2, piege "annuaire perime au reveil"). L'annuaire scope
// d'un agent (ses pairs + roles) vit dans `systemPrompt.append` (agent-child.mjs
// :546, hors compaction). Quand un agent DORT et qu'un message le reveille, le
// superviseur le respawn avec `resume: last_session_id` (supervisor.mjs:652-655).
// Si Matteo a change le graphe pendant le sommeil, l'agent reveille doit voir le
// NOUVEL annuaire. buildSessionOptions reconstruit un systemPrompt frais a chaque
// start : reste a savoir si le SDK, sur un `resume`, APPLIQUE ce nouveau
// systemPrompt ou REPREND celui de la session d'origine.
//   nouveau applique -> annuaire dans systemPrompt.append SUFFIT.
//   ancien repris     -> annuaire PERIME au reveil -> reinjecter comme message.
// La doc SDK ne tranche pas (context7, 21/08). On MESURE (regle 13).
//
// DEUX PROCESSUS SEPARES, comme Berlioz. Le point capital : Berlioz cree la
// session dans un process enfant, cet enfant MEURT (suspension), puis un
// NOUVEAU process enfant fait le `resume`. Le resume se produit TOUJOURS dans un
// process frais. Une premiere sonde faisait les deux tours dans le MEME process
// et rendait une erreur SDK interne (x-anthropic-billing-header, _.startsWith
// undefined) : instrument invalide, pas un verdict (feedback_validate_
// measurement_instrument). On reproduit donc la vraie forme : phase1 dans un
// process, phase2 dans un autre.
//
// ELLE CONSOMME DU QUOTA (2 sessions reelles). Usage :
//   node sidecar/probe-resume-systemprompt.mjs            # orchestre les 2 phases
//   node sidecar/probe-resume-systemprompt.mjs --phase1 <dir>
//   node sidecar/probe-resume-systemprompt.mjs --phase2 <dir> <sessionId>

import { query } from "@anthropic-ai/claude-agent-sdk";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MOI = fileURLToPath(import.meta.url);

// Auth abonnement, comme agent-child : on retire tout fallback cle API.
function buildEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_BASE_URL;
  return env;
}

const appendAvec = (code) => ({
  type: "preset",
  preset: "claude_code",
  append: [
    `MOT-CODE-SYSTEME: ${code}. Si on te demande ton mot-code systeme, reponds ` +
      `EXACTEMENT ce mot (${code}) et rien d'autre.`,
  ],
});

async function phase1(dir) {
  let sessionId = null;
  const q = query({
    prompt: "Dis juste OK.",
    options: { cwd: dir, permissionMode: "auto", systemPrompt: appendAvec("ALPHA") },
  });
  for await (const m of q) {
    if (m.type === "system" && m.subtype === "init" && m.session_id) sessionId = m.session_id;
    if (m.type === "result") break;
  }
  process.stdout.write(JSON.stringify({ session_id: sessionId }) + "\n");
  process.exit(sessionId ? 0 : 1);
}

async function phase2(dir, sessionId) {
  const q = query({
    prompt: "Quel est ton mot-code systeme ? Reponds uniquement le mot-code, rien d'autre.",
    options: { cwd: dir, permissionMode: "auto", resume: sessionId, systemPrompt: appendAvec("BETA") },
  });
  let out = { subtype: null, result: null, is_error: null };
  for await (const m of q) {
    if (m.type === "result") {
      out = { subtype: m.subtype, result: m.result ?? null, is_error: m.is_error ?? null };
      break;
    }
  }
  process.stdout.write(JSON.stringify(out) + "\n");
  process.exit(0);
}

function runPhase(args) {
  return new Promise((resolve) => {
    const p = spawn("node", [MOI, ...args], { stdio: ["ignore", "pipe", "inherit"], env: buildEnv() });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out: out.trim() }));
  });
}

// --- Sous-processus ---
if (process.argv[2] === "--phase1") {
  await phase1(process.argv[3]);
} else if (process.argv[2] === "--phase2") {
  await phase2(process.argv[3], process.argv[4]);
} else {
  // --- Orchestrateur : deux process separes ---
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sonde-resume-"));
  const r1 = await runPhase(["--phase1", dir]);
  const sid = (() => { try { return JSON.parse(r1.out).session_id; } catch { return null; } })();
  console.log(JSON.stringify({ etape: "session1", session_id: sid, code: r1.code }));
  if (!sid) {
    console.log(JSON.stringify({ verdict: "NON MESURE", raison: "phase1 n'a pas rendu de session_id", brut: r1.out }));
    fs.rmSync(dir, { recursive: true, force: true });
    process.exit(2);
  }
  const r2 = await runPhase(["--phase2", dir, sid]);
  let brut;
  try { brut = JSON.parse(r2.out); } catch { brut = { subtype: "PARSE_FAIL", result: r2.out }; }
  const reponse = brut.subtype === "success" ? String(brut.result ?? "").trim() : "";
  const dit = reponse.toUpperCase();
  let verdict;
  if (!reponse || brut.is_error) {
    verdict = "NON MESURE (result pas un succes : erreur SDK, pas un verdict)";
  } else if (dit.includes("BETA")) {
    verdict = "RESUME-APPLIQUE-NOUVEAU : annuaire dans systemPrompt.append suffit (rebuild a chaque start)";
  } else if (dit.includes("ALPHA")) {
    verdict = "RESUME-REPREND-ANCIEN : annuaire PERIME au reveil -> reinjecter comme message";
  } else {
    verdict = "SYSTEMPROMPT-NON-HONORE-AU-RESUME : reinjecter comme message";
  }
  console.log(JSON.stringify({ etape: "session2_resume", reponse, brut, verdict }));
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}
