// SONDE - PHASE 1 du correctif de l'instrument du pont D3.
//
// LE DEFAUT A REPARER (mesure du 24/07) : le pont lit la dimension MCP dans
// `system/init.mcp_servers`. C'est un CLICHE pris a l'emission de l'init, or
// les connecteurs se branchent en asynchrone. Sur 3 montages sans isolation :
// l'init a montre 14 serveurs (tous pending/needs-auth) une fois, et 0 deux
// fois, alors que 8 etaient reellement connectes dans les trois cas. L'init
// n'a JAMAIS montre un seul serveur `connected`. Le pont peut donc afficher
// "0 herite" - rassurer - pendant que huit serveurs tournent.
//
// CE QUE CETTE SONDE CHERCHE, dans cet ordre :
//   1. `mcpServerStatus()` (SDK) donne-t-il un etat SETTLED, et quand ?
//      Notee cassee le 23/07 ("ProcessTransport is not ready for writing").
//      Si elle marche une fois la session ouverte, le probleme de
//      stabilisation disparait : on lit l'etat au lieu de l'attendre.
//   2. Le message `system/status` (posterieur a l'init) porte-t-il un etat MCP ?
//      Gratuit a verifier.
//   3. SI aucune source settled : combien de temps la stabilisation prend-elle
//      REELLEMENT ? La borne d'une fenetre d'observation doit etre mesuree,
//      pas devinee - sinon c'est un chiffre magique de plus.
//
// Aucune ligne de production ici : phase 1 = sonde + conception.
//
// Usage :
//   node probe-pont-instrument.mjs            (1 montage sans isolation)
//   node probe-pont-instrument.mjs 3          (3 montages)
//   node probe-pont-instrument.mjs 1 isole    (montage isole, pour comparer)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createSdkMcpServer, tool, query } from "@anthropic-ai/claude-agent-sdk";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";

const TOURS = Number(process.argv[2] ?? 1);
const ISOLE = process.argv[3] === "isole";
const FENETRE_MS = Number(process.env.ROSTER_SONDE_FENETRE_MS ?? 20000);
const PAS_MS = 1000;

const busServer = createSdkMcpServer({
  name: "roster-bus",
  version: "0.1.0",
  tools: [
    tool("bus_publish", "sonde", { to: z.string() }, async () => ({
      content: [{ type: "text", text: "ok" }],
    })),
  ],
});

async function* unSeulTour() {
  yield {
    type: "user",
    message: { role: "user", content: [{ type: "text", text: "ping" }] },
    parent_tool_use_id: null,
    session_id: "",
  };
  await new Promise(() => {});
}

const TERMINAUX = new Set(["connected", "failed", "needs-auth", "disabled"]);
const resume = (liste) => {
  const par = {};
  for (const s of liste) par[s.status] = (par[s.status] ?? 0) + 1;
  return Object.entries(par)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
};

async function unMontage(index) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pont-instrument-${index}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "# sonde instrument\n");
  if (ISOLE) garantirIsolationMcp(dir);
  const journal = path.join(dir, "debug.log");

  const ac = new AbortController();
  const stream = query({
    prompt: unSeulTour(),
    options: {
      ...buildSessionOptions({
        agentDir: dir,
        mySlug: "sonde",
        peerLine: "aucun",
        tools: ["Read"],
        busServer,
        preToolUseGate: async () => ({ continue: true }),
        buildEnv: () => {
          const e = { ...process.env };
          delete e.ANTHROPIC_API_KEY;
          delete e.ANTHROPIC_AUTH_TOKEN;
          delete e.ANTHROPIC_BASE_URL;
          return e;
        },
        onStderr: () => {},
      }),
      debug: true,
      debugFile: journal,
      abortController: ac,
    },
  });

  const essai = async (quand) => {
    const t0 = Date.now();
    try {
      const r = await stream.mcpServerStatus();
      return { quand, ok: true, ms: Date.now() - t0, liste: r };
    } catch (e) {
      return { quand, ok: false, ms: Date.now() - t0, erreur: String(e?.message || e) };
    }
  };

  // 1. AVANT tout message : c'est ici que le 23/07 a vu le transport pas pret.
  const avantInit = await essai("avant system/init");

  let init = null;
  const posterieurs = [];
  const releves = [];
  const stop = setTimeout(() => ac.abort(), FENETRE_MS + 10000);

  // ON NE SORT PAS DE LA BOUCLE A LA FIN DU TOUR. Sortir fermerait le flux,
  // donc le canal de controle - et les appels suivants echoueraient sur
  // "ProcessTransport is not ready for writing". C'est TRES probablement ce
  // qu'avait vu la note du 23/07 : l'API n'est pas cassee, elle est appelee sur
  // une session finie. Un agent Roster, lui, tient sa session ouverte.
  const boucle = (async () => {
    for await (const msg of stream) {
      if (msg.type === "system" && msg.subtype === "init") {
        init = msg;
        continue;
      }
      if (msg.type === "system") posterieurs.push(msg);
    }
  })();

  // attend l'init pour demarrer le releve (borne : la fenetre elle-meme)
  const limiteInit = Date.now() + FENETRE_MS;
  while (!init && Date.now() < limiteInit) await new Promise((r) => setTimeout(r, 50));
  const tInit = Date.now();

  // PIEGE MESURE AU 1er RUN, ET C'EST LE COEUR DU LOT : "tous les serveurs
  // listes sont dans un etat terminal" est un critere FAUX. Au montage 2, a
  // init+0ms, la liste ne contenait QUE roster-bus (connected) - les
  // connecteurs ambiants n'y etaient pas ENCORE INSCRITS - et le critere s'est
  // declare satisfait en 1 ms, alors que le journal du CLI a compte 8
  // connexions ambiantes ensuite. C'est exactement la forme degeneree que le
  // lot doit interdire : une mesure portant sur une liste incomplete passe au
  // vert. On ne conclut donc PAS ici ; on releve toute la trajectoire (la
  // liste GROSSIT), et on regarde apres coup quand elle cesse de bouger.
  while (Date.now() - tInit < FENETRE_MS) {
    releves.push(await essai(`init+${Date.now() - tInit}ms`));
    await new Promise((r) => setTimeout(r, PAS_MS));
  }
  // "stabilise" = la composition ET les statuts n'ont plus bouge ensuite.
  let stabiliseA = null;
  const ok = releves.filter((r) => r.ok);
  const signature = (r) =>
    r.liste
      .map((s) => `${s.name}:${s.status}`)
      .sort()
      .join("|");
  if (ok.length) {
    const finale = signature(ok[ok.length - 1]);
    const premier = ok.find(
      (r, i) => signature(r) === finale && ok.slice(i).every((x) => signature(x) === finale)
    );
    if (premier) stabiliseA = Number(premier.quand.match(/\+(\d+)ms/)?.[1] ?? 0);
  }

  clearTimeout(stop);
  ac.abort();
  try {
    await stream.return?.();
  } catch {
    /* deja coupe */
  }
  await boucle.catch(() => {});
  await new Promise((r) => setTimeout(r, 300));

  const log = (() => {
    try {
      return fs.readFileSync(journal, "utf8").split("\n");
    } catch {
      return [];
    }
  })();
  const connectesJournal = log.filter((l) =>
    /MCP server "[^"]+": Successfully connected/.test(l)
  ).length;

  console.log(`\n================ MONTAGE ${index + 1}${ISOLE ? " (ISOLE)" : " (sans isolation)"} ================`);
  console.log(
    `1. mcpServerStatus() AVANT init : ${avantInit.ok ? `OK (${avantInit.liste.length} serveurs)` : `ECHEC -> ${avantInit.erreur}`}`
  );
  console.log(`2. system/init.mcp_servers      : ${init ? `${init.mcp_servers?.length ?? 0} [${resume(init.mcp_servers ?? [])}]` : "PAS D'INIT"}`);
  console.log(`3. releves mcpServerStatus() apres init :`);
  for (const r of releves)
    console.log(
      `     ${r.quand.padEnd(18)} ${r.ok ? `${String(r.liste.length).padStart(2)} serveurs  ${resume(r.liste)}` : `ECHEC -> ${r.erreur}`}`
    );
  console.log(`4. stabilisation (tous terminaux) : ${stabiliseA === null ? `NON ATTEINTE en ${FENETRE_MS} ms` : `${stabiliseA} ms apres l'init`}`);
  console.log(`5. journal CLI, Successfully connected : ${connectesJournal}`);
  console.log(`6. messages system posterieurs : ${posterieurs.map((m) => m.subtype).join(", ") || "(aucun)"}`);
  for (const p of posterieurs) {
    const cles = Object.keys(p).filter((k) => !["type", "subtype", "session_id", "uuid"].includes(k));
    console.log(`     ${p.subtype} -> cles: ${cles.join(", ") || "(aucune)"}`);
    if (cles.some((k) => /mcp/i.test(k))) console.log(`     ${p.subtype} PORTE UN ETAT MCP : ${JSON.stringify(p).slice(0, 300)}`);
    if (p.subtype === "status") console.log(`     contenu brut : ${JSON.stringify(p).slice(0, 400)}`);
  }

  fs.rmSync(dir, { recursive: true, force: true });
  return { avantInit, init, releves, stabiliseA, connectesJournal };
}

const tout = [];
for (let i = 0; i < TOURS; i++) tout.push(await unMontage(i));

console.log("\n================ SYNTHESE ================");
const okApres = tout.filter((t) => t.releves.some((r) => r.ok)).length;
console.log(`mcpServerStatus() utilisable APRES init : ${okApres}/${tout.length} montages`);
console.log(`mcpServerStatus() utilisable AVANT init : ${tout.filter((t) => t.avantInit.ok).length}/${tout.length} montages`);
const stab = tout.map((t) => t.stabiliseA).filter((s) => s !== null);
console.log(
  stab.length
    ? `stabilisation observee : ${stab.join(", ")} ms (max ${Math.max(...stab)} ms)`
    : "stabilisation JAMAIS atteinte dans la fenetre - la borne devra le dire"
);
for (const t of tout) {
  const initAmbiant = (t.init?.mcp_servers ?? []).filter((s) => !s.name.startsWith("roster-bus"));
  const dernier = [...t.releves].reverse().find((r) => r.ok);
  const finAmbiant = (dernier?.liste ?? []).filter((s) => !s.name.startsWith("roster-bus"));
  console.log(
    `  init disait ${initAmbiant.length} ambiant(s) [${resume(initAmbiant)}] ; ` +
      `l'etat final en voit ${finAmbiant.length} [${resume(finAmbiant)}] ; ` +
      `journal : ${t.connectesJournal} connectes`
  );
}
