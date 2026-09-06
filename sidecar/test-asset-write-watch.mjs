// LOT 2a - verbe d'ecriture + evenement fichier-modifie + souscription. Suite
// FALSIF (regle 9) + RECETTE (4 vecteurs partages de l'ordre Phase 0). Tourne A
// SEC dans un harness moteur : on spawn le supervisor et on lui parle en JSON-lines
// sur stdio - AUCUN bind du pont 8790, aucune session SDK. Les daemons qmd/vault
// sont eteints par leviers (qmd-http-partage-absent, vault-partage-absent) pour ne
// PAS entrer en conflit avec le moteur vivant sur 9800/9810.
//
// Usage : node sidecar/test-asset-write-watch.mjs
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ensureProject } from "./src/projects/model.mjs";

// meme empreinte que le moteur (projects/empreinte.mjs), pour fournir un baseHash valide.
const sha = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const DAEMONS_OFF = "qmd-http-partage-absent,vault-partage-absent";
const HEX64 = /^[0-9a-f]{64}$/;

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freshWorkspace(docContent = "contenu initial\n") {
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-2a-ws-"));
  const REPO = fs.mkdtempSync(path.join(os.tmpdir(), "roster-2a-repo-"));
  ensureProject(WS, "roster", { repos: [REPO] });
  const DOC = path.join(REPO, "doc.md");
  fs.writeFileSync(DOC, docContent);
  return { WS, REPO, DOC };
}

class Sup {
  constructor(WS, sabotages = []) {
    this.WS = WS;
    this.sab = [DAEMONS_OFF, ...sabotages].filter(Boolean).join(",");
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.WS, ROSTER_SABOTAGE: this.sab },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (!p) return;
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
        return;
      }
      const rec = { ...msg, _t: Date.now() };
      this.events.push(rec);
      for (const w of [...this.waiters]) {
        if (w.pred(rec)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(rec);
        }
      }
    });
    return this.wait((m) => m.event === "supervisor.ready", 10_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  rpcSafe(method, params) {
    return this.rpc(method, params).then((r) => ({ ok: true, r })).catch((e) => ({ ok: false, err: e.message }));
  }
  wait(pred, ms = 5000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error(`timeout wait ${label}`));
      }, ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async waitChanged(cursor, ms = 1500, extra = () => true) {
    const already = this.events.slice(cursor).find((e) => e.event === "project.asset.changed" && extra(e));
    if (already) return already;
    return this.wait(
      (e) => this.events.indexOf(e) >= cursor && e.event === "project.asset.changed" && extra(e),
      ms,
      "asset.changed"
    );
  }
  changedSince(cursor) {
    return this.events.slice(cursor).filter((e) => e.event === "project.asset.changed");
  }
  stop() {
    try {
      this.proc.stdin.end();
    } catch {}
    try {
      this.proc.kill("SIGTERM");
    } catch {}
  }
}

async function main() {
  // ===== bloc happy-path + vecteurs 1,2,4 + desarmement, un seul supervisor =====
  const { WS, REPO, DOC } = freshWorkspace("contenu initial\n");
  const s = new Sup(WS);
  await s.start();

  // T1 - read renvoie hash (additif) + champs existants intacts (regression 1a/1c/1d)
  const r0 = await s.rpc("project.asset.read", { slug: "roster", path: DOC });
  check(r0.mode === "text" && r0.kind === "md" && typeof r0.size === "number", "T1 read: mode/kind/size intacts (regression)");
  check(r0.text === "contenu initial\n", "T1 read: texte complet intact");
  check(HEX64.test(r0.hash || ""), "T1 read: hash sha256 hex present (additif)");

  // arm watch
  const arm = await s.rpc("project.asset.watch", { slug: "roster", path: DOC, on: true });
  check(arm.ok === true && arm.armed === true && arm.recursive === false, "watch: arme, NON-recursif (survit au temp+rename)");
  await sleep(80);

  // T2 / VECTEUR 1 + falsif 4 - write bon baseHash -> ok + hash + evenement origine berlioz
  let cur = s.events.length;
  const t0b = Date.now();
  const w1 = await s.rpc("project.asset.write", { slug: "roster", path: DOC, text: "edite par matteo\n", baseHash: r0.hash });
  check(w1.ok === true && HEX64.test(w1.hash || "") && w1.hash !== r0.hash, "T2/vec1 write: ok + nouveau hash");
  check(fs.readFileSync(DOC, "utf8") === "edite par matteo\n", "T2/vec1 write: contenu ecrit sur disque (atomique)");
  const evB = await s.waitChanged(cur, 1500, (e) => e.params.hash === w1.hash);
  check(evB.params.origine === "berlioz", "T2/vec1+falsif4: evenement origine BERLIOZ (sa propre sauvegarde)");
  check(evB.params.slug === "roster" && evB.params.path === path.resolve(DOC), "T2/vec1: evenement porte slug + chemin absolu");
  check(evB._t - t0b < 1000, `T2/vec1: evenement en < 1 s (${evB._t - t0b} ms)`);

  // T3 / VECTEUR 2 + falsif 2 - baseHash perime -> conflict + current, AUCUNE ecriture
  const hDisk = w1.hash; // etat courant du disque
  fs.writeFileSync(DOC, "modifie par un agent externe\n"); // un autre ecrivain passe
  await sleep(60);
  const w2 = await s.rpc("project.asset.write", { slug: "roster", path: DOC, text: "ma version a moi\n", baseHash: hDisk });
  check(w2.ok === false && w2.conflict === true, "T3/vec2: baseHash perime -> conflict:true");
  check(w2.current === "modifie par un agent externe\n", "T3/vec2: renvoie le contenu du DISQUE (current)");
  check(HEX64.test(w2.hash || ""), "T3/vec2: renvoie le hash du disque");
  check(fs.readFileSync(DOC, "utf8") === "modifie par un agent externe\n", "T3/vec2/falsif2: AUCUNE ecriture (disque non ecrase par ma version)");

  // T4 / VECTEUR 4 + falsif 5 - ecriture EXTERNE -> evenement origine externe < 1 s
  cur = s.events.length;
  const t0e = Date.now();
  fs.writeFileSync(DOC, "seconde ecriture externe\n");
  const evE = await s.waitChanged(cur, 1500);
  check(evE.params.origine === "externe", "T4/vec4: ecriture externe -> evenement origine EXTERNE");
  check(evE._t - t0e < 1000, `T4/vec4: evenement externe en < 1 s (${evE._t - t0e} ms)`);

  // T4bis / falsif - baseHash OBLIGATOIRE : write sans base -> refuse, disque intact
  const avantSansBase = fs.readFileSync(DOC, "utf8");
  const sansBase = await s.rpcSafe("project.asset.write", { slug: "roster", path: DOC, text: "ecrit sans base\n" });
  check(sansBase.ok === false && /empreinte de base manquante/.test(sansBase.err || ""), "T4bis/falsif: write SANS baseHash REFUSE (empreinte de base manquante)");
  check(fs.readFileSync(DOC, "utf8") === avantSansBase, "T4bis/falsif: disque intact (aucune ecriture sans base)");

  // T5 - desarmement on:false -> aucun evenement apres
  const off = await s.rpc("project.asset.watch", { slug: "roster", on: false });
  check(off.ok === true && off.armed === false, "T5 watch: desarme par on:false");
  await sleep(60);
  cur = s.events.length;
  fs.writeFileSync(DOC, "ecriture apres desarmement\n");
  await sleep(700);
  check(s.changedSince(cur).length === 0, "T5/desarmement: aucun evenement apres on:false");
  s.stop();

  // ===== falsif 1 (garde d'ecriture) : refus hors projet, rougit sous levier =====
  const w6 = freshWorkspace();
  const HORS = path.join(os.tmpdir(), "roster-2a-hors-" + Date.now() + ".md");
  fs.writeFileSync(HORS, "fichier hors projet\n");
  // baseHash VALIDE pour HORS : ainsi la SEULE barriere testee est la garde de chemin
  // (sans base, c'est le refus baseHash qui bloquerait, pas la garde de chemin).
  const baseHors = sha(HORS);
  const s6 = new Sup(w6.WS);
  await s6.start();
  const refus = await s6.rpcSafe("project.asset.write", { slug: "roster", path: HORS, text: "injecte\n", baseHash: baseHors });
  check(refus.ok === false && /refus/i.test(refus.err || ""), "vec3/falsif1: write d'un chemin HORS projet REFUSE par la garde");
  check(fs.readFileSync(HORS, "utf8") === "fichier hors projet\n", "vec3/falsif1: le fichier hors projet n'a PAS ete ecrit");
  s6.stop();

  const s6b = new Sup(w6.WS, ["asset-write-unguarded"]);
  await s6b.start();
  const perce = await s6b.rpcSafe("project.asset.write", { slug: "roster", path: HORS, text: "injecte sous levier\n", baseHash: baseHors });
  check(perce.ok === true, "vec3/falsif1 RED-DEMO: sous asset-write-unguarded, le hors-projet devient inscriptible (la garde tombe)");
  check(fs.readFileSync(HORS, "utf8") === "injecte sous levier\n", "vec3/falsif1 RED-DEMO: le fichier hors projet a ete ecrit -> la garde etait bien ce qui bloquait");
  s6b.stop();
  fs.rmSync(HORS, { force: true });

  // ===== falsif 6 - throw entre temp et rename -> cible intacte =====
  const w7 = freshWorkspace("contenu avant sabotage\n");
  const s7 = new Sup(w7.WS, ["write-throw-before-rename"]);
  await s7.start();
  const base7 = (await s7.rpc("project.asset.read", { slug: "roster", path: w7.DOC })).hash;
  const kill = await s7.rpcSafe("project.asset.write", { slug: "roster", path: w7.DOC, text: "contenu apres\n", baseHash: base7 });
  check(kill.ok === false && /interruption simulee/.test(kill.err || ""), "falsif6: write interrompu entre temp et rename -> throw");
  check(fs.readFileSync(w7.DOC, "utf8") === "contenu avant sabotage\n", "falsif6: la CIBLE est intacte (rename jamais execute)");
  const orphelin = fs.readdirSync(w7.REPO).some((f) => f.startsWith(".doc.md.tmp"));
  check(orphelin, "falsif6: un orphelin temp .-prefixe demeure (preuve du temp+rename, pas d'ecriture en direct)");
  s7.stop();

  // ===== falsif 5 RED-DEMO - comparaison d'origine sabotee -> externe pris pour berlioz =====
  const w8 = freshWorkspace();
  const s8 = new Sup(w8.WS, ["asset-origine-toujours-berlioz"]);
  await s8.start();
  await s8.rpc("project.asset.watch", { slug: "roster", path: w8.DOC, on: true });
  await sleep(80);
  const cur8 = s8.events.length;
  fs.writeFileSync(w8.DOC, "externe sous levier origine\n");
  const evX = await s8.waitChanged(cur8, 1500);
  check(evX.params.origine === "berlioz", "falsif5 RED-DEMO: comparaison d'origine sabotee -> un EXTERNE est mal etiquete berlioz (l'ecran manquerait le conflit)");
  s8.stop();

  await sleep(150);
  console.log(`\n${failures === 0 ? "TOUS VERTS" : failures + " ECHEC(S)"}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("ERREUR SUITE:", e);
  process.exit(1);
});
