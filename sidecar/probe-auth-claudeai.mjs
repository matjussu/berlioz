// PROBE (exploration, ordre 0840) : l'abonnement claude.ai present suffit-il a
// authentifier les connecteurs EN HEADLESS (Option A) ?
//
// Methode : on ouvre une session SDK SANS consommer de tour (le generateur
// d'entree n'emet jamais - meme mecanique que capabilities.mjs mesurerModeles),
// dans un cwd JETABLE SANS isolation (Option A = on laisse le CLI auto-fetcher
// les connecteurs via l'abonnement). Puis on lit q.mcpServerStatus() : chaque
// serveur porte un `status` ('connected' | 'failed' | 'needs-auth' | 'pending'
// | 'disabled'). 'connected' sur un connecteur claudeai-proxy = l'abonnement l'a
// authentifie sans login (A marche). 'needs-auth' = re-auth requise (A -> B).
//
// GARDE ANTI-BLOCAGE : timeout DUR au niveau process (exit 2) + course de
// mcpServerStatus contre un timeout. Aucun hang possible. LECTURE SEULE, aucun
// tour de modele, aucun secret logge (on ne rend que name/status/type).
//
// Ce n'est PAS la recette finale : c'est la mesure qui tranche la faisabilite
// de A avant de builder plus. Usage : node probe-auth-claudeai.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HARD_MS = 45000;
const hard = setTimeout(() => {
  console.error(`\nVERDICT: TIMEOUT DUR (${HARD_MS}ms) -> A insuffisant (blocage/login interactif probable)`);
  process.exit(2);
}, HARD_MS);

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "auth-a-"));

let fermer;
const jamais = new Promise((r) => (fermer = r));
async function* entreeVide() {
  await jamais; // aucun message pousse => aucun tour consomme
}

const q = query({ prompt: entreeVide(), options: { cwd } });
try {
  const statuts = await Promise.race([
    q.mcpServerStatus(),
    new Promise((_, rej) => setTimeout(() => rej(new Error("mcpServerStatus a depasse 30s")), 30000)),
  ]);

  const rendu = (statuts ?? []).map((s) => ({ name: s.name, status: s.status, type: s.config?.type ?? "?" }));
  console.log("=== statuts MCP (name / status / type), aucun secret ===");
  console.log(JSON.stringify(rendu, null, 2));

  const claudeai = rendu.filter((s) => s.type === "claudeai-proxy");
  const connectes = claudeai.filter((s) => s.status === "connected");
  const needAuth = claudeai.filter((s) => s.status === "needs-auth");
  const failed = claudeai.filter((s) => s.status === "failed");
  console.log(
    `\nCONNECTEURS claude.ai (claudeai-proxy) : ${claudeai.length} total | ` +
      `${connectes.length} connected | ${needAuth.length} needs-auth | ${failed.length} failed`
  );

  if (claudeai.length === 0) {
    console.log("VERDICT: aucun connecteur claude.ai auto-fetche dans cette session (A tel quel non demontrable ici).");
  } else if (connectes.length > 0) {
    console.log("VERDICT: A MARCHE - l'abonnement present authentifie des connecteurs claude.ai EN HEADLESS.");
    console.log("connectes:", connectes.map((s) => s.name).join(", "));
  } else if (needAuth.length > 0) {
    console.log("VERDICT: A INSUFFISANT -> B - les connecteurs sont en needs-auth (re-auth requise headless).");
  } else {
    console.log("VERDICT: connecteurs presents mais ni connected ni needs-auth (etats: " + claudeai.map((s) => s.status).join(",") + ").");
  }
} catch (e) {
  console.error("ERREUR/timeout mcpServerStatus:", String(e?.message || e));
  console.log("VERDICT: A INSUFFISANT ou NON MESURE - mcpServerStatus n'a pas repondu proprement.");
} finally {
  fermer();
  try {
    await q.interrupt?.();
  } catch {}
  clearTimeout(hard);
  fs.rmSync(cwd, { recursive: true, force: true });
}
process.exit(0);
