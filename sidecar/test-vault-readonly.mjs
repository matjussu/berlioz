// PILIER DU LEVIER D : le mcpvault partage etant --read-only, un agent LECTEUR
// ne PEUT PAS ecrire le vault -> l'ecrivain unique (Jarvis) tient PAR
// CONSTRUCTION. Ce test le prouve (regle 9) et sait ECHOUER : sous le levier
// `vault-partage-ecriture-ouverte`, le serveur est lance SANS --read-only, donc
// l'ecriture est ACCEPTEE et l'assertion "rejetee" rougit.
//
// Il teste la couche d'application du read-only (mcpvault lui-meme, en stdio).
// Le forwarding a travers mcp-proxy (transport HTTP du SDK Agent) a ete mesure
// separement le 20/08 - chaine complete : 11 outils (pas de mutation), write_note
// rejete via HTTP, 0 effet disque, controle positif inclus.
//
// CONTROLE POSITIF (regle "une conclusion negative exige un temoin positif") :
// AVANT de conclure au rejet, on prouve que le meme instrument VOIT une ecriture
// reussir - une session mcpvault SANS --read-only, meme vault. Sans ce temoin,
// un "rejete" pourrait n'etre qu'un instrument aveugle.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sabotaged } from "./src/sabotage.mjs";

const MCPV =
  process.env.ROSTER_VAULT_BIN || "/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/mcpvault";

// Le levier de la decision supervisor : --read-only sauf sabotage.
const readOnly = !sabotaged("vault-partage-ecriture-ouverte");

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

// Client MCP stdio minimal (raw JSON-RPC lignes) -> une session mcpvault.
function session(vault, ro) {
  return new Promise((resolve) => {
    const args = [vault, ...(ro ? ["--read-only"] : [])];
    const p = spawn(MCPV, args, { stdio: ["pipe", "pipe", "pipe"] });
    let buf = "";
    const pending = new Map();
    let nextId = 1;
    const out = { tools: [], writeRejected: null, writeError: null };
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
    (async () => {
      try {
        await call("initialize", {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "vault-ro-test", version: "1" },
        });
        send("notifications/initialized", {}, true);
        const tl = await call("tools/list", {});
        out.tools = (tl.result?.tools || []).map((t) => t.name);
        const wr = await call("tools/call", {
          name: "write_note",
          arguments: { path: "test-ecriture.md", content: "# ecrit par le test\n" },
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

const vault = mkdtempSync(path.join(tmpdir(), "berlioz-vault-ro-"));
writeFileSync(path.join(vault, "existante.md"), "# note existante\n");
const WRITE = ["write_note", "patch_note", "delete_note", "move_note", "move_file", "update_frontmatter", "manage_tags"];

try {
  // CONTROLE POSITIF : sans --read-only, l'instrument DOIT voir l'ecriture reussir.
  await check("CONTROLE POSITIF: sans --read-only, l'ecriture est acceptee (instrument non aveugle)", async () => {
    const r = await session(vault, false);
    assert.ok(r.tools.includes("write_note"), "write_note devrait etre expose sans --read-only");
    assert.equal(r.writeRejected, false, `l'ecriture aurait du reussir, or: ${r.writeError}`);
    const cree = readdirSync(vault).includes("test-ecriture.md");
    assert.ok(cree, "le fichier aurait du apparaitre sur le disque");
  });
  // nettoyer l'effet du controle positif
  try {
    rmSync(path.join(vault, "test-ecriture.md"));
  } catch {}

  // PILIER : sous read-only (etat NORMAL), l'ecriture est rejetee ET les outils de
  // mutation sont absents. Sous le levier, readOnly=false -> ces assertions rougissent.
  await check(
    `PILIER: mcpvault ${readOnly ? "--read-only" : "SANS read-only (LEVIER)"} -> aucun outil de mutation expose`,
    async () => {
      const r = await session(vault, readOnly);
      const mut = r.tools.filter((n) => WRITE.includes(n));
      assert.deepEqual(mut, [], `des outils de mutation sont exposes: ${mut.join(", ")}`);
    }
  );
  await check(
    `PILIER: mcpvault ${readOnly ? "--read-only" : "SANS read-only (LEVIER)"} -> une ecriture forcee est rejetee, 0 effet disque`,
    async () => {
      const r = await session(vault, readOnly);
      assert.equal(r.writeRejected, true, `l'ecriture aurait du etre rejetee, or: ${r.writeError}`);
      const cree = readdirSync(vault).includes("test-ecriture.md");
      assert.equal(cree, false, "aucun fichier ne devrait avoir ete cree sous read-only");
    }
  );
} finally {
  try {
    rmSync(vault, { recursive: true, force: true });
  } catch {}
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
