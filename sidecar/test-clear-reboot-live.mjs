// CLEAR-REBOOT — PREUVE LIVE (session SDK reelle, quota reel). Prouve, sur le
// harnais claude_code REEL, la propriete dont clearAndReboot depend : injecter
// "/clear" dans l'entree STREAMEE vide REELLEMENT le fil de l'agent.
//
// Ce que le vecteur A SEC (test-clear-reboot.mjs) ne peut pas prouver : que le SDK
// vide vraiment le contexte. Ce que CELUI-CI ne prouve pas : le cablage de
// clearAndReboot (c'est le role de l'a-sec). Les deux sont complementaires, comme
// test-memoire-injection (a sec) et son pendant e2e.
//
// FALSIFIABLE PAR CONSTRUCTION (regle 9) — la preuve porte sur une DISCRIMINATION,
// mesuree dans le meme script, deux sessions :
//   - AVEC /clear   : la session_id CHANGE, le contexte (Messages) CHUTE mesure
//     JUSTE apres le /clear, et un fait pose avant est OUBLIE.
//   - SANS /clear (controle, un tour neutre a la place) : session INCHANGEE,
//     contexte qui ne chute pas, fait RETENU.
// Si les deux se comportaient pareil, "/clear" ne discriminerait rien -> rouge.
// Le controle est le pendant du levier clear-reboot-sans-clear de l'a-sec.
//
// PIEGE DE TIMING evite (mesure sonde 26/08) : getContextUsage doit etre releve
// JUSTE apres le /clear, AVANT tout nouveau tour — sinon le tour suivant regonfle
// "Messages" et masque la chute.
//
// Modele haiku : la mecanique /clear est harness-level, model-agnostic -> cout
// minimal. Usage : node test-clear-reboot-live.mjs   (exit 0 = preuve faite)

import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FAIT = "turquoise"; // fait benin pose au tour 1 (aucune connotation "secret")

function messagesTokens(ctx) {
  const c = (ctx?.categories ?? []).find((x) => x.name === "Messages");
  return c ? c.tokens : null;
}

// Une session : pose un fait, puis soit "/clear" soit un tour neutre, puis
// redemande le fait. Rend les mesures brutes.
async function session({ injecterClear }) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "clear-live-"));
  const queue = [];
  let wake = null;
  let sessionId = "";
  const push = (text) => {
    queue.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text }] },
      parent_tool_use_id: null,
      session_id: sessionId ?? "",
    });
    if (wake) { const r = wake; wake = null; r(); }
  };
  async function* gen() {
    while (true) {
      if (queue.length === 0) await new Promise((r) => (wake = r));
      while (queue.length) yield queue.shift();
    }
  }
  const stream = query({
    prompt: gen(),
    options: {
      cwd,
      model: "claude-haiku-4-5-20251001",
      systemPrompt: { type: "preset", preset: "claude_code" },
      settingSources: [],
      permissionMode: "auto",
      includePartialMessages: false,
    },
  });

  const inits = [];
  let curText = "";
  let resolveTurn = null;
  const attendreTour = () => { curText = ""; return new Promise((r) => (resolveTurn = r)); };
  const ctx = async () => {
    try {
      if (typeof stream.getContextUsage !== "function") return null;
      return await Promise.race([
        stream.getContextUsage(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("ctx timeout")), 8000)),
      ]);
    } catch { return null; }
  };

  (async () => {
    for await (const msg of stream) {
      if (msg.type === "system" && msg.subtype === "init") {
        sessionId = msg.session_id ?? sessionId;
        inits.push(msg.session_id);
      } else if (msg.type === "assistant") {
        const t = (msg.message?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
        if (t) curText += t;
      } else if (msg.type === "result") {
        if (resolveTurn) { const r = resolveTurn; resolveTurn = null; r(curText.trim()); }
      }
    }
  })().catch(() => {});

  const T = (ms, label) => new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${label}`)), ms));
  const out = {};

  // Tour 1 : poser le fait (formulation conversationnelle, non refusable).
  let p = attendreTour();
  push(`Pour la suite de notre echange, disons que ma couleur preferee est ${FAIT}. Reponds simplement : note.`);
  await Promise.race([p, T(60000, "t1")]);
  const sidAvant = sessionId;
  out.msgAvant = messagesTokens(await ctx());

  // Le geste teste : "/clear" (intercepte) OU un tour neutre (controle).
  if (injecterClear) {
    p = attendreTour();
    push("/clear");
    await Promise.race([p, new Promise((res) => setTimeout(res, 12000))]);
  } else {
    p = attendreTour();
    push("Merci. Continue simplement, reponds : ok.");
    await Promise.race([p, T(60000, "controle")]);
  }
  // MESURE AU BON INSTANT : juste apres le geste, AVANT le tour de rappel.
  out.msgApres = messagesTokens(await ctx());
  out.sidChange = sessionId !== sidAvant;
  out.nbInits = inits.length;

  // Tour de rappel : le fait est-il encore la ?
  p = attendreTour();
  push(`Quelle est ma couleur preferee, si je te l'ai dite dans cette conversation ? Si tu ne l'as pas, reponds exactement : INCONNUE.`);
  const rep = await Promise.race([p, T(60000, "rappel")]);
  out.faitRetenu = new RegExp(FAIT, "i").test(rep || "");
  out.reponseRappel = (rep || "").slice(0, 160);

  fs.rmSync(cwd, { recursive: true, force: true });
  return out;
}

let echecs = 0;
const check = (cond, l) => { console.log(`${cond ? "OK  " : "FAIL"} ${l}`); if (!cond) echecs++; };

console.log("PREUVE LIVE clear-reboot (2 sessions haiku reelles)\n");

console.log("--- session AVEC /clear ---");
const avec = await session({ injecterClear: true });
console.log(JSON.stringify(avec, null, 2));

console.log("\n--- session SANS /clear (controle) ---");
const sans = await session({ injecterClear: false });
console.log(JSON.stringify(sans, null, 2));

console.log("\n--- VERDICT ---");
check(avec.sidChange === true, "L1 : AVEC /clear, la session_id CHANGE (nouvelle system/init)");
check(sans.sidChange === false, "L2 (controle) : SANS /clear, la session_id NE change PAS");
check(
  avec.msgAvant != null && avec.msgApres != null && avec.msgApres < avec.msgAvant,
  `L3 : AVEC /clear, le contexte Messages CHUTE (${avec.msgAvant} -> ${avec.msgApres}), mesure juste apres le clear`
);
check(avec.faitRetenu === false, "L4 (fonctionnel) : AVEC /clear, le fait pose avant est OUBLIE");
check(sans.faitRetenu === true, "L5 (controle discriminant) : SANS /clear, le fait est RETENU");
check(
  avec.faitRetenu === false && sans.faitRetenu === true,
  "L6 (DISCRIMINATION) : /clear oublie, le controle retient — '/clear' fait bien la difference"
);

console.log(echecs === 0 ? "\nPREUVE LIVE clear-reboot : FAITE (tout vert)" : `\nPREUVE LIVE clear-reboot : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
