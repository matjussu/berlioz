// VECTEUR test-poste-wiring (Lot 1a). Le POSTE est reellement CABLE dans la
// session : pre-approuve, monte, surface. Trois proprietes pures (sur les
// fonctions exportees d'agent-child), une par levier :
//   - poste-non-preapprouve : outilsPreApprouves n'inclut plus les outils poste
//   - poste-non-monte       : buildSessionOptions ne met plus "poste" dans mcpServers
//   - poste-non-surface     : le prompt systeme ne surface plus le poste
// Normalement les trois passent ; sous chaque levier, la ligne correspondante
// ROUGIT. Exerce par trois CASES de test-falsification.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { outilsPreApprouves, buildSessionOptions, surfacePoste } from "./src/agent-child.mjs";
import { OUTILS_POSTE } from "./src/poste/serveur.mjs";
import { capacitesPoste } from "./src/poste/capacites.mjs";

// --- pre-approbation (falsifie par poste-non-preapprouve) ---
{
  const set = outilsPreApprouves(["Read"]);
  for (const nom of OUTILS_POSTE) {
    assert.ok(set.has(nom), `pre-approuve : ${nom} attendu dans l'allowlist (falsifie par poste-non-preapprouve)`);
  }
  console.log("OK preapprouve");
}

// --- montage + surfacage (falsifies par poste-non-monte / poste-non-surface) ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-wiring-"));
  try {
    const opt = buildSessionOptions({
      agentDir: dir,
      mySlug: "cobaye-poste-test",
      peerLine: "(aucun pair)",
      tools: ["Read"],
      busServer: { name: "roster-bus" },
      preToolUseGate: async () => ({ continue: true }),
      rappelHook: null,
      buildEnv: () => ({}),
      onStderr: () => {},
      resumeSessionId: null,
    });
    assert.ok(opt.mcpServers && opt.mcpServers.poste,
      "poste monte dans mcpServers (falsifie par poste-non-monte)");
    const append = opt.systemPrompt?.append ?? "";
    assert.ok(/poste_capacites/.test(append),
      "le poste est surface dans le prompt systeme (falsifie par poste-non-surface)");

    // Carte des chemins (Lot 1b) injectee dans le prompt quand elle est fournie.
    const opt2 = buildSessionOptions({
      agentDir: dir, mySlug: "cobaye-poste-test", peerLine: "(aucun pair)",
      carteChemins: "CARTE-DES-CHEMINS-TEMOIN", tools: ["Read"],
      busServer: { name: "roster-bus" }, preToolUseGate: async () => ({ continue: true }),
      rappelHook: null, buildEnv: () => ({}), onStderr: () => {}, resumeSessionId: null,
    });
    assert.ok(/CARTE-DES-CHEMINS-TEMOIN/.test(opt2.systemPrompt?.append ?? ""),
      "la carte des chemins est injectee dans le prompt quand fournie (Lot 1b)");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("OK montage + surface");
}

// --- surface poste calculee depuis capacitesPoste (portage macOS v1, lot 3) ---
// Temoin : 0 palier dispo -> la phrase ne nomme AUCUN palier (donc pas "Windows"
// sur un Mac v1) ; un palier dispo -> il est nomme. Plus de "bureau Windows" en dur.
{
  const zero = surfacePoste(capacitesPoste({})); // tous indisponibles
  assert.ok(/poste_capacites/.test(zero), "la surface introduit toujours poste_capacites");
  assert.ok(!/Windows/.test(zero), `0 palier dispo : la surface ne contient pas 'Windows' (recu: ${zero})`);
  assert.ok(/aucun palier n'est actif/.test(zero), "0 palier dispo : la phrase le dit");

  const nav = surfacePoste(capacitesPoste({ navigateur: { ok: true } }));
  assert.ok(/Chrome connecte/.test(nav), `palier navigateur dispo : nomme (recu: ${nav})`);
  assert.ok(/disponible/.test(nav), "palier navigateur dispo : marque disponible");

  // Temoin de non-regression PC : un palier reellement dispo reste nomme.
  const web = surfacePoste(capacitesPoste({ web: { ok: true } }));
  assert.ok(/web public/.test(web), "palier web dispo : nomme (le PC continue de nommer ses paliers)");
  console.log("OK surface poste calculee (macOS)");
}

console.log("\ntest-poste-wiring : TOUT VERT");
