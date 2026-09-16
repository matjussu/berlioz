// ECRIVAIN UNIQUE DU VAULT, PAR CONSTRUCTION, SANS DEMON PARTAGE
// (garantie VAULT-READONLY-LECTEUR, ordre 2026-09-16-1350, PR 4).
//
// SUCCESSEUR de VAULT-READONLY et MCP-VAULT-PARTAGE (docs/SUCCESSIONS.md). Avant,
// un agent LECTEUR etait redirige vers UN mcpvault --read-only partage derriere
// mcp-proxy (port 9810). Ce demon est retire ; le lecteur recoit desormais son
// propre mcpvault stdio --read-only, a la place du serveur qu'il a declare
// (mcp/vault-lecteur.mjs, branche dans buildSessionOptions).
//
// CE QUE CE TEST FAIT, DE BOUT EN BOUT : il demande a `buildSessionOptions` (la
// fonction qui construit l'objet remis au SDK) la config obsidian-vault d'un
// LECTEUR et celle de l'ECRIVAIN, a partir de la MEME declaration ecrivable (celle
// de l'agent jarvis en prod, ~/AgentDesk/agents/jarvis/mcp.json : mcpvault + le
// vault, sans drapeau). Il LANCE chacune telle quelle, sur un vault jetable, et
// leur parle MCP en stdio. Il ne rejoue pas la decision : il execute ce qu'elle rend.
//
//   E  TEMOIN POSITIF, l'ecrivain (jarvis) : search_notes trouve la note, write_note
//      est accepte et le fichier apparait sur le disque. Sans lui, « l'ecriture du
//      lecteur est refusee » pourrait venir d'un instrument aveugle.
//   L1 le lecteur cherche : search_notes trouve la meme note (search_notes marche) ;
//   L2 le lecteur n'a aucun outil de mutation ;
//   L3 une ecriture forcee du lecteur est refusee, 0 effet disque.
//
// FALSIFICATION : ROSTER_SABOTAGE=vault-lecteur-ecriture-ouverte -> le lecteur garde
// sa declaration ecrivable ; L2 et L3 rougissent.
//
// Usage : node sidecar/test-vault-readonly.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildSessionOptions } from "./src/agent-child.mjs";

const MCPV =
  process.env.ROSTER_VAULT_BIN || "/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/mcpvault";
const WRITE = ["write_note", "patch_note", "delete_note", "move_note", "move_file", "update_frontmatter", "manage_tags"];
const MOT = "mot-temoin-berlioz";

let pass = 0,
  fail = 0;
const check = (label, fn) =>
  Promise.resolve()
    .then(fn)
    .then(() => {
      pass++;
      console.log(`OK   ${label}`);
    })
    .catch((e) => {
      fail++;
      console.log(`FAIL ${label}\n     ${e.message}`);
    });

/** Lance une config MCP stdio telle quelle et lui parle : outils, recherche, ecriture forcee. */
function session(conf, fichierEcrit) {
  return new Promise((resolve) => {
    const p = spawn(conf.command, conf.args ?? [], { stdio: ["pipe", "pipe", "pipe"] });
    let buf = "";
    const pending = new Map();
    let nextId = 1;
    const out = { tools: [], trouve: null, writeRejected: null, writeError: null };
    const send = (method, params, notif = false) => {
      const id = notif ? undefined : nextId++;
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...(id != null ? { id } : {}), method, params }) + "\n");
      return id;
    };
    const call = (method, params) => new Promise((res) => pending.set(send(method, params), res));
    p.stdout.on("data", (d) => {
      buf += d.toString();
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.id != null && pending.has(m.id)) {
          pending.get(m.id)(m);
          pending.delete(m.id);
        }
      }
    });
    p.stderr.on("data", () => {});
    p.on("error", (e) => {
      out.fatal = e.message;
      resolve(out);
    });
    (async () => {
      try {
        await call("initialize", {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "vault-lecteur-test", version: "1" },
        });
        send("notifications/initialized", {}, true);
        const tl = await call("tools/list", {});
        out.tools = (tl.result?.tools || []).map((t) => t.name);
        const sr = await call("tools/call", { name: "search_notes", arguments: { query: MOT } });
        out.trouve = JSON.stringify(sr.result?.content ?? sr.error ?? null).includes("existante.md");
        const wr = await call("tools/call", {
          name: "write_note",
          arguments: { path: fichierEcrit, content: "# ecrit par le test\n" },
        });
        out.writeRejected = !!(wr.error || wr.result?.isError);
        out.writeError = wr.error?.message || JSON.stringify(wr.result?.content || wr.result).slice(0, 160);
      } catch (e) {
        out.fatal = e.message;
      }
      try {
        p.kill("SIGKILL");
      } catch {}
      resolve(out);
    })();
    setTimeout(() => {
      try {
        p.kill("SIGKILL");
      } catch {}
      resolve(out);
    }, 15000);
  });
}

const vault = mkdtempSync(path.join(tmpdir(), "berlioz-vault-lecteur-"));
writeFileSync(path.join(vault, "existante.md"), `# note existante\n${MOT}\n`);
process.env.ROSTER_VAULT_PATH = vault;
process.env.ROSTER_VAULT_BIN = MCPV;
process.env.ROSTER_VAULT_WRITER = "jarvis";

const DECLARE = { command: MCPV, args: [vault] }; // forme de ~/AgentDesk/agents/jarvis/mcp.json : ecrivable
const base = {
  agentDir: "/tmp/agent-inexistant",
  peerLine: "",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: async () => ({ continue: true }),
  buildEnv: () => ({}),
  onStderr: () => {},
  serveursMcp: { "obsidian-vault": DECLARE },
};
const confDe = (mySlug) => buildSessionOptions({ ...base, mySlug }).mcpServers["obsidian-vault"];
const confEcrivain = confDe("jarvis");
const confLecteur = confDe("lecteur-test");
console.log(`ROSTER_SABOTAGE=${process.env.ROSTER_SABOTAGE ?? "(aucun)"}`);
console.log(`config ecrivain : ${JSON.stringify(confEcrivain)}`);
console.log(`config lecteur  : ${JSON.stringify(confLecteur)}\n`);

try {
  await check("E  TEMOIN POSITIF : l'ecrivain (jarvis) cherche et ECRIT, le fichier apparait (instrument non aveugle)", async () => {
    const r = await session(confEcrivain, "ecrit-par-jarvis.md");
    assert.equal(r.fatal, undefined, `session ecrivain : ${r.fatal}`);
    assert.equal(r.trouve, true, "search_notes de l'ecrivain devrait trouver existante.md");
    assert.ok(r.tools.includes("write_note"), "write_note devrait etre expose a l'ecrivain");
    assert.equal(r.writeRejected, false, `l'ecriture de l'ecrivain aurait du reussir, or : ${r.writeError}`);
    assert.ok(readdirSync(vault).includes("ecrit-par-jarvis.md"), "le fichier ecrit par jarvis devrait etre sur le disque");
  });

  const lecteur = await session(confLecteur, "ecrit-par-le-lecteur.md");
  await check("L1 le lecteur cherche : search_notes trouve la note", async () => {
    assert.equal(lecteur.fatal, undefined, `session lecteur : ${lecteur.fatal}`);
    assert.equal(lecteur.trouve, true, "search_notes du lecteur devrait trouver existante.md");
  });
  await check("L2 le lecteur n'a aucun outil de mutation", async () => {
    const mut = lecteur.tools.filter((n) => WRITE.includes(n));
    assert.deepEqual(mut, [], `outils de mutation exposes au lecteur : ${mut.join(", ")}`);
  });
  await check("L3 une ecriture forcee du lecteur est refusee, 0 effet disque", async () => {
    assert.equal(lecteur.writeRejected, true, `l'ecriture du lecteur aurait du etre refusee, or : ${lecteur.writeError}`);
    assert.equal(readdirSync(vault).includes("ecrit-par-le-lecteur.md"), false, "aucun fichier ne devrait avoir ete cree par le lecteur");
  });
} finally {
  try {
    rmSync(vault, { recursive: true, force: true });
  } catch {}
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
