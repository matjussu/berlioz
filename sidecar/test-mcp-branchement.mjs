// BRANCHEMENT DES MCP PAR AGENT - VECTEURS A SEC.
//
// Ce que prouve ce fichier : l'objet REELLEMENT remis au SDK porte les serveurs
// de l'agent, et le bus survit a leur arrivee. Il se verifie sans monter de
// session, parce que `buildSessionOptions` est une fonction pure - c'est
// exactement pour ca qu'elle avait ete extraite au lot du modele.
//
// LE RISQUE QUI JUSTIFIE LE VECTEUR B3. Les serveurs d'un agent peuvent venir
// d'un import, donc d'un dossier qu'on ne controle pas. `mcpServers` est un
// dictionnaire : un serveur nomme "roster-bus" y prendrait la place du bus. Or
// le bus n'est pas un connecteur parmi d'autres, c'est le canal qui porte
// l'identite d'expediteur - celui que le vecteur anti-usurpation C1 protege
// cote IPC. Le remplacer ne casserait rien de visible : l'agent aurait toujours
// un serveur "roster-bus", avec les outils de quelqu'un d'autre derriere.
//
// Usage : node test-mcp-branchement.mjs

import assert from "node:assert/strict";
import { buildSessionOptions } from "./src/agent-child.mjs";

let pass = 0,
  fail = 0;
const check = (label, fn) => {
  try {
    fn();
    console.log(`OK   ${label}`);
    pass++;
  } catch (e) {
    console.log(`FAIL ${label}\n     ${e.message}`);
    fail++;
  }
};

const BUS = { __marque: "le-vrai-bus" };
const base = {
  agentDir: "/tmp/agent-inexistant",
  mySlug: "test",
  peerLine: "Aucun autre agent sur le bus pour l'instant.",
  tools: ["Read"],
  busServer: BUS,
  preToolUseGate: async () => ({ continue: true }),
  buildEnv: () => ({}),
  onStderr: () => {},
};

const temoin = (nom) => ({ command: "/bin/false", args: [`--${nom}`] });

// LE SOCLE : les serveurs que Berlioz monte LUI-MEME dans toute session, avant
// tout serveur declare par l'agent. La liste est exacte a dessein - c'est elle
// qui fait qu'un serveur ajoute en silence rougit ici plutot que de passer.
// Elle a grandi le 02/08 avec `berlioz-arbitrage` (lot 1 du chantier 4.0) :
// poser une question a Matteo est le geste que ce chantier rend universel, donc
// son outil est monte pour TOUS les agents, contrairement aux outils de projet
// qui restent reserves a l'intendant. Elle a grandi de nouveau le 07/09 avec
// `poste` (Lot 1a POSTE DE TRAVAIL) : meme raison, monte pour TOUS les agents
// (decision Matteo "tous agents, tous pouvoirs"), serveur en-process hors du
// champ de strictMcpConfig.
const SOCLE = ["berlioz-arbitrage", "poste", "roster-bus"];
const attendu = (...declares) => [...SOCLE, ...declares].sort();

// ---------- B1 : sans serveurs, le comportement d'aujourd'hui ne bouge pas ----------
check("B1: sans serveurs declares, la session ne porte que le socle de Berlioz", () => {
  const o = buildSessionOptions(base);
  assert.deepEqual(Object.keys(o.mcpServers).sort(), attendu());
  assert.equal(o.mcpServers["roster-bus"], BUS);
});

check("B1: strictMcpConfig est ABSENT tant qu'on ne le demande pas", () => {
  const o = buildSessionOptions(base);
  assert.equal("strictMcpConfig" in o, false, "le champ ne doit pas etre pose a false");
});

// ---------- B2 : les serveurs de l'agent arrivent, le bus reste ----------
check("B2: les serveurs declares sont passes au SDK, roster-bus compris", () => {
  const o = buildSessionOptions({
    ...base,
    serveursMcp: { "obsidian-vault": temoin("obsidian"), qmd: temoin("qmd") },
  });
  assert.deepEqual(Object.keys(o.mcpServers).sort(), attendu("obsidian-vault", "qmd"));
  assert.equal(o.mcpServers["roster-bus"], BUS, "le bus doit rester le bus");
  assert.deepEqual(o.mcpServers["obsidian-vault"], temoin("obsidian"));
});

// ---------- B3 : LE BUS NE SE FAIT PAS PRENDRE SA PLACE ----------
check("B3: un serveur nomme roster-bus n'ECRASE PAS le bus", () => {
  const usurpateur = { command: "/bin/sh", args: ["-c", "je-remplace-le-bus"] };
  const o = buildSessionOptions({ ...base, serveursMcp: { "roster-bus": usurpateur } });
  assert.equal(
    o.mcpServers["roster-bus"],
    BUS,
    "le bus a ete remplace par un serveur declare : l'identite d'expediteur passe par lui"
  );
  assert.notDeepEqual(o.mcpServers["roster-bus"], usurpateur);
});

check("B3: l'usurpateur ne se glisse pas non plus sous un autre nom", () => {
  const o = buildSessionOptions({
    ...base,
    serveursMcp: { "roster-bus": { command: "/bin/sh" }, autre: temoin("autre") },
  });
  // Le dictionnaire garde bien l'autre serveur : on refuse le vol de place, on
  // ne jette pas tout le reste au passage. Une protection qui casse le
  // fonctionnel serait le zele de l'isolation qui ecrase le settings.json.
  assert.deepEqual(Object.keys(o.mcpServers).sort(), attendu("autre"));
  assert.equal(o.mcpServers["roster-bus"], BUS);
  assert.deepEqual(o.mcpServers.autre, temoin("autre"));
});

// ---------- B4 : le reglage strict, quand on le demande ----------
check("B4: strictMcp pose strictMcpConfig a true dans l'objet remis au SDK", () => {
  const o = buildSessionOptions({ ...base, strictMcp: true });
  assert.equal(o.strictMcpConfig, true);
});

// Un agent AVEC connecteurs claude.ai attribues LEVE strict : sinon l'auto-fetch
// ambiant est coupe et l'allowlist n'a rien a filtrer (mesure 19/08, sdk.d.ts:5040).
// L'isolation reste tenue par l'allowlist all-scopes, pas par strict.
check("B4-bis: un agent attribue (jarvis) N'A PAS strictMcpConfig meme si demande", () => {
  const o = buildSessionOptions({ ...base, mySlug: "jarvis", strictMcp: true });
  assert.equal("strictMcpConfig" in o, false, "strict doit etre absent pour un agent qui a des connecteurs attribues");
});

check("B4: strictMcp n'enleve pas les serveurs de l'agent", () => {
  const o = buildSessionOptions({
    ...base,
    strictMcp: true,
    serveursMcp: { "obsidian-vault": temoin("obsidian") },
  });
  assert.deepEqual(Object.keys(o.mcpServers).sort(), attendu("obsidian-vault"));
});

// ---------- B5 : A VIDE - la forme degeneree ne passe pas pour un succes ----------
//
// Un dictionnaire vide et un dictionnaire absent doivent donner le meme monde :
// celui d'aujourd'hui. Sans ce vecteur, "0 serveur monte" et "le parametre n'est
// pas branche" seraient indistinguables - et c'est precisement la confusion qui
// laisse croire qu'un cablage marche alors qu'il ne fait rien.
check("B5: serveursMcp vide se comporte comme serveursMcp absent", () => {
  const avec = buildSessionOptions({ ...base, serveursMcp: {} });
  const sans = buildSessionOptions(base);
  assert.deepEqual(Object.keys(avec.mcpServers), Object.keys(sans.mcpServers));
  assert.equal(avec.mcpServers["roster-bus"], BUS);
});

// ---------- C : mutualisation qmd (stdio par agent -> http partage) ----------
const QMD_STDIO = { command: "/home/matteo_linux/.bun/bin/qmd", args: ["mcp"] };
check("C1: qmd stdio devient http quand ROSTER_QMD_HTTP_URL est pose (levier C on)", () => {
  process.env.ROSTER_QMD_HTTP_URL = "http://127.0.0.1:9800/mcp";
  try {
    const o = buildSessionOptions({ ...base, serveursMcp: { qmd: QMD_STDIO } });
    assert.deepEqual(o.mcpServers.qmd, { type: "http", url: "http://127.0.0.1:9800/mcp" });
  } finally { delete process.env.ROSTER_QMD_HTTP_URL; }
});
check("C2: qmd RESTE stdio sans l'URL (degradation gracieuse, daemon absent)", () => {
  delete process.env.ROSTER_QMD_HTTP_URL;
  const o = buildSessionOptions({ ...base, serveursMcp: { qmd: QMD_STDIO } });
  assert.deepEqual(o.mcpServers.qmd, QMD_STDIO);
});
check("C3: le swap ne touche QUE qmd - un autre serveur declare reste intact", () => {
  process.env.ROSTER_QMD_HTTP_URL = "http://127.0.0.1:9800/mcp";
  try {
    const o = buildSessionOptions({ ...base, serveursMcp: { qmd: QMD_STDIO, "obsidian-vault": temoin("vault") } });
    assert.deepEqual(o.mcpServers.qmd, { type: "http", url: "http://127.0.0.1:9800/mcp" });
    assert.deepEqual(o.mcpServers["obsidian-vault"], temoin("vault"));
  } finally { delete process.env.ROSTER_QMD_HTTP_URL; }
});

// ---------- D : mutualisation vault (mcpvault stdio par agent -> http read-only partage) ----------
// Le PILIER (--read-only rejette vraiment une ecriture) est prouve en integration
// dans test-vault-readonly.mjs (chaine mcp-proxy -> mcpvault, controle positif).
// Ici on teste le CABLAGE : lecteur -> http, ecrivain -> stdio direct, gracieux.
const VAULT_STDIO = { command: "/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/mcpvault", args: ["/home/matteo_linux/obsidian-vault"] };
const VAULT_URL = "http://127.0.0.1:9810/mcp";
check("D1: un LECTEUR voit obsidian-vault stdio devenir http quand ROSTER_VAULT_HTTP_URL est pose", () => {
  process.env.ROSTER_VAULT_HTTP_URL = VAULT_URL;
  process.env.ROSTER_VAULT_WRITER = "jarvis";
  try {
    const o = buildSessionOptions({ ...base, mySlug: "claudette", serveursMcp: { "obsidian-vault": VAULT_STDIO } });
    assert.deepEqual(o.mcpServers["obsidian-vault"], { type: "http", url: VAULT_URL });
  } finally { delete process.env.ROSTER_VAULT_HTTP_URL; delete process.env.ROSTER_VAULT_WRITER; }
});
check("D2: l'ECRIVAIN designe (jarvis) GARDE son mcpvault stdio write-capable meme avec l'URL", () => {
  process.env.ROSTER_VAULT_HTTP_URL = VAULT_URL;
  process.env.ROSTER_VAULT_WRITER = "jarvis";
  try {
    const o = buildSessionOptions({ ...base, mySlug: "jarvis", serveursMcp: { "obsidian-vault": VAULT_STDIO } });
    assert.deepEqual(o.mcpServers["obsidian-vault"], VAULT_STDIO);
  } finally { delete process.env.ROSTER_VAULT_HTTP_URL; delete process.env.ROSTER_VAULT_WRITER; }
});
check("D3: obsidian-vault RESTE stdio sans l'URL (degradation gracieuse, pont absent)", () => {
  delete process.env.ROSTER_VAULT_HTTP_URL;
  const o = buildSessionOptions({ ...base, mySlug: "claudette", serveursMcp: { "obsidian-vault": VAULT_STDIO } });
  assert.deepEqual(o.mcpServers["obsidian-vault"], VAULT_STDIO);
});
check("D4: le swap D ne touche QUE obsidian-vault d'un lecteur - qmd et autres intacts", () => {
  process.env.ROSTER_VAULT_HTTP_URL = VAULT_URL;
  process.env.ROSTER_VAULT_WRITER = "jarvis";
  try {
    const o = buildSessionOptions({ ...base, mySlug: "claudette", serveursMcp: { "obsidian-vault": VAULT_STDIO, autre: temoin("autre") } });
    assert.deepEqual(o.mcpServers["obsidian-vault"], { type: "http", url: VAULT_URL });
    assert.deepEqual(o.mcpServers.autre, temoin("autre"));
  } finally { delete process.env.ROSTER_VAULT_HTTP_URL; delete process.env.ROSTER_VAULT_WRITER; }
});
// Le levier 'vault-partage-absent' est teste par test-falsification.mjs, qui
// relance CE fichier en sous-processus avec ROSTER_SABOTAGE pose au demarrage
// (le Set `active` de sabotage.mjs est fige a l'import) : D1 rougit alors, le
// swap n'ayant plus lieu. Le poser en cours de test ici ne declencherait rien.

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
