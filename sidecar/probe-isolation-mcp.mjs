// SONDE isolation MCP - outil d'exploration (pas un vecteur).
//
// Le vecteur, c'est test-isolation-mcp-e2e.mjs : il ASSERTE. Cette sonde, elle,
// MONTRE - on la lance a la main pour regarder ce que fait vraiment le CLI dans
// un decor donne, sans rien exiger. Elle a servi a trancher la question laissee
// ouverte par la phase 1 : pourquoi l'heritage ambiant paraissait intermittent.
//
// REPONSE MESUREE (24/07) : il ne l'est pas. Le CLI fait un vrai fetch reseau
// (`GET {BASE_API_URL}/v1/mcp_servers`) precede de six gardes, et il ANNONCE
// son verdict dans son journal de debug :
//
//   [claudeai-mcp] Disabled via env var              (ENABLE_CLAUDEAI_MCP_SERVERS=0|false|no|off)
//   [claudeai-mcp] Disabled via disableClaudeAiConnectors setting
//   [claudeai-mcp] Disabled in safe mode
//   [claudeai-mcp] Disabled on third-party provider
//   [claudeai-mcp] Disabled: API-key auth precedence active   (ANTHROPIC_API_KEY pose)
//   [claudeai-mcp] No access token / Missing user:mcp_servers scope
//   [claudeai-mcp] Fetch failed (401|403|429|ETIMEDOUT|...) after N attempt(s)
//   [claudeai-mcp] Fetched N servers
//
// Ce qui varie d'un montage a l'autre n'est pas cette decision : c'est la
// COURSE entre system/init et le branchement des connecteurs, declare
// asynchrone non bloquant par le CLI lui-meme. D'ou la phase 1 : 14 serveurs
// vus un jour, 0 le lendemain, avec la meme decision derriere.
//
// Usage :
//   node probe-isolation-mcp.mjs        (1 montage par bras)
//   node probe-isolation-mcp.mjs 3      (3 montages par bras)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
import { monterSession, serveursRecuperes } from "./test/montage-sonde.mjs";

const TOURS = Number(process.argv[2] ?? 1);

async function unMontage(isole, index) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `probe-iso-${isole ? "on" : "off"}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "# sonde\n");
  if (isole) garantirIsolationMcp(dir);
  try {
    return await monterSession(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const recap = { controle: [], isole: [] };
for (let i = 0; i < TOURS; i++) {
  for (const isole of [false, true]) {
    const r = await unMontage(isole, i);
    recap[isole ? "isole" : "controle"].push(r);
    console.log(
      `${isole ? "ISOLE   " : "CONTROLE"} #${i + 1} : init=${r.init ? "oui" : "NON"} ` +
        `recuperes=${serveursRecuperes(r.verdict) ?? "-"} ` +
        `transports=${r.connexionsAmbiantes.length} ` +
        `vus a l'init=${r.ambiants.length}`
    );
    for (const v of r.verdict) console.log(`         verdict CLI : ${v.trim()}`);
  }
}

const max = (bras, f) => Math.max(0, ...recap[bras].map(f));
console.log("\n--- SYNTHESE ---");
console.log(
  `controle : recuperes max=${max("controle", (r) => serveursRecuperes(r.verdict) ?? 0)}, ` +
    `transports max=${max("controle", (r) => r.connexionsAmbiantes.length)}, ` +
    `vus a l'init max=${max("controle", (r) => r.ambiants.length)}`
);
console.log(
  `isole    : recuperes max=${max("isole", (r) => serveursRecuperes(r.verdict) ?? 0)}, ` +
    `transports max=${max("isole", (r) => r.connexionsAmbiantes.length)}, ` +
    `vus a l'init max=${max("isole", (r) => r.ambiants.length)}`
);
console.log(
  "Rappel : 'vus a l'init' est une COURSE (branchement asynchrone) - c'est " +
    "'recuperes' et 'transports' qui disent ce que le CLI a decide et fait."
);
