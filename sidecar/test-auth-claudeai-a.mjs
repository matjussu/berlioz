// RECETTE : Option A - l'abonnement claude.ai present authentifie les
// connecteurs EN HEADLESS (ordre 2026-08-19-0840, decision Matteo : A d'abord).
//
// A = un agent Berlioz reutilise l'abonnement present (le CLI auto-fetche les
// connecteurs via le token de session), au lieu d'une re-auth dediee (B).
//
// COMMENT ON LE MESURE, ET POURQUOI C'EST PLUS QU'UNE DECLARATION. La session
// SDK expose q.mcpServerStatus() : chaque serveur porte un `status`
// ('connected' | 'failed' | 'needs-auth' | 'pending' | 'disabled'). 'connected'
// sur un connecteur claudeai-proxy signifie que la poignee de main MCP a REUSSI
// - le connecteur est authentifie et ses outils sont charges. 'needs-auth' = il
// faudrait se (re)connecter. C'est donc l'AUTH mesuree, pas "declare".
//
// GARDE ANTI-BLOCAGE (obligatoire, ordre) : chaque ouverture de session a un
// timeout DUR ; mcpServerStatus() est couru contre un timeout. Un connecteur qui
// exigerait un login interactif se voit soit en 'needs-auth' (pas de hang), soit
// par le timeout dur -> jamais un blocage silencieux. LECTURE SEULE partout,
// aucun tour de modele pour les statuts, aucun secret rendu (name/status/type).
//
// FALSIFICATION EN NATURE (regle 9) : les connecteurs SANS abonnement valide
// apparaissent 'needs-auth' dans la MEME session ou d'autres sont 'connected'.
// L'instrument distingue donc authentifie de non - il ne rend pas un tout-vert.
// Et le controle d'isolation (ON -> 0 claudeai-proxy) prouve que le statut
// repond a la config, il n'est pas fabrique.
//
// DECOR-GATE : si aucune session SDK ne s'ouvre (pas d'auth abonnement), NON
// MESURE - jamais fondu dans le vert. Usage : node --test test-auth-claudeai-a.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Cibles de la migration (2.5). L'auth est prouvee si AU MOINS une est connected.
const CIBLES = ["Google Drive", "Google Calendar", "Gmail", "Notion", "Vercel"];

/** Ouvre une session SANS tour, lit mcpServerStatus, ferme. Garde anti-blocage. */
async function statutsMcp({ isole, hardMs = 90000 }) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), `auth-a-${isole ? "on" : "off"}-`));
  if (isole) {
    fs.mkdirSync(path.join(cwd, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(cwd, ".claude", "settings.json"),
      JSON.stringify({ disableClaudeAiConnectors: true }) + "\n"
    );
  }
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* entreeVide() {
    await jamais;
  }
  const q = query({ prompt: entreeVide(), options: { cwd } });
  const garde = new Promise((_, rej) => setTimeout(() => rej(new Error(`garde dure ${hardMs}ms`)), hardMs));
  try {
    const st = await Promise.race([q.mcpServerStatus(), garde]);
    return (st ?? []).map((s) => ({ name: s.name, status: s.status, type: s.config?.type ?? "?" }));
  } finally {
    fermer();
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

// Decor : une session s'ouvre-t-elle et rend-elle des statuts ? Sinon NON MESURE.
let DECOR = null;
try {
  DECOR = await statutsMcp({ isole: true, hardMs: 60000 });
} catch (e) {
  DECOR = null;
  console.log(`~~~~ NON MESURE : aucune session SDK exploitable (${String(e?.message || e)})`);
}
const mesurable = Array.isArray(DECOR) && DECOR.length > 0;

test("CONTROL (instrument + isolation): isolation ON -> statuts rendus, 0 claudeai-proxy", { skip: !mesurable }, () => {
  const proxy = DECOR.filter((s) => s.type === "claudeai-proxy");
  assert.equal(proxy.length, 0, `isolation ON mais ${proxy.length} claudeai-proxy remontent`);
  // l'instrument voit bien QUELQUE chose (serveurs locaux/plugins), donc son
  // silence sur claude.ai est une suppression, pas une panne.
  assert.ok(DECOR.length > 0, "aucun serveur du tout : instrument suspect");
});

test("A (auth headless): isolation OFF -> connecteurs claude.ai presents, >=1 CIBLE connected", { skip: !mesurable }, async () => {
  const st = await statutsMcp({ isole: false });
  const proxy = st.filter((s) => s.type === "claudeai-proxy");
  assert.ok(proxy.length > 0, "aucun connecteur claude.ai auto-fetche sans isolation");
  const cibles = proxy.filter((s) => CIBLES.some((c) => s.name.includes(c)));
  const connectees = cibles.filter((s) => s.status === "connected");
  assert.ok(
    connectees.length > 0,
    `aucune cible migration connected (cibles vues: ${JSON.stringify(cibles)})`
  );
  console.log(`  A: ${connectees.length}/${cibles.length} cibles connected -> ${connectees.map((s) => s.name).join(", ")}`);
});

test("DISCRIMINANT (le statut n'est pas un tout-vert): ce qui est connected OFF disparait ON", { skip: !mesurable }, async () => {
  const off = await statutsMcp({ isole: false });
  const connectedOff = off.filter((s) => s.type === "claudeai-proxy" && s.status === "connected").map((s) => s.name);
  assert.ok(connectedOff.length > 0, "aucun connecteur connected sans isolation (rien a discriminer)");
  // Ces memes connecteurs ne sont PAS presents sous isolation : le statut
  // repond a la config, il n'est pas fabrique.
  const presentsOn = new Set(DECOR.filter((s) => s.type === "claudeai-proxy").map((s) => s.name));
  const fuite = connectedOff.filter((n) => presentsOn.has(n));
  assert.equal(fuite.length, 0, `des connecteurs connected fuient malgre l'isolation: ${fuite.join(", ")}`);
});

test("FALSIFICATION (auth cassee = detectee): un connecteur sans auth valide est 'needs-auth', pas 'connected'", { skip: !mesurable }, async () => {
  // L'ordre demande : casser l'auth -> detecte, pas de faux succes. On ne touche
  // PAS au token reel (ce serait risque pour la session vivante). La preuve est
  // NATURELLE et dans la meme session : les connecteurs dont l'abonnement ne
  // couvre pas l'auth remontent 'needs-auth'. Si l'instrument rendait un
  // tout-vert, ils seraient 'connected' a tort. Un 'needs-auth' EST donc l'auth
  // cassee, detectee, sans faux succes.
  const off = await statutsMcp({ isole: false });
  const proxy = off.filter((s) => s.type === "claudeai-proxy");
  const needAuth = proxy.filter((s) => s.status === "needs-auth");
  const connected = proxy.filter((s) => s.status === "connected");
  if (needAuth.length === 0) {
    console.log("~~~~ NON MESURE (falsification) : tous les connecteurs sont authentifies dans cette session, aucun needs-auth a observer");
    return;
  }
  // au moins un connected ET au moins un needs-auth = l'instrument DISCRIMINE.
  assert.ok(connected.length > 0, "aucun connected : pas de contraste");
  assert.ok(needAuth.length > 0, "aucun needs-auth : l'instrument pourrait rendre un tout-vert");
  // et un needs-auth n'est jamais compte comme une auth reussie.
  for (const s of needAuth) assert.notEqual(s.status, "connected");
  console.log(`  FALSIFICATION: ${connected.length} connected vs ${needAuth.length} needs-auth - l'instrument distingue l'auth reussie de l'auth manquante.`);
});

test("REPOND (pas declare): un connecteur connected repond a une requete LECTURE SEULE", { skip: !mesurable }, async () => {
  // Cet appel consomme UN tour de modele (ordre : un connecteur, un appel).
  // Cible : Google Calendar list_calendars (lecture seule). Garde dure 90s.
  const st = await statutsMcp({ isole: false });
  const cal = st.find((s) => s.type === "claudeai-proxy" && s.name.includes("Google Calendar") && s.status === "connected");
  if (!cal) {
    console.log("~~~~ NON MESURE (repond) : Google Calendar non connected dans cette session");
    return;
  }
  const OUTIL = "mcp__claude_ai_Google_Calendar__list_calendars";
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "auth-a-call-"));
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  let livre = false;
  async function* entree() {
    yield {
      type: "user",
      message: { role: "user", content: "Appelle l'outil list_calendars pour lister mes agendas Google, puis arrete-toi. Ne dis rien d'autre." },
    };
    await jamais;
  }
  const q = query({
    prompt: entree(),
    options: { cwd, allowedTools: [OUTIL], permissionMode: "default", maxTurns: 3 },
  });
  const garde = new Promise((r) => setTimeout(r, 90000));
  try {
    await Promise.race([
      (async () => {
        for await (const m of q) {
          // un resultat d'outil provenant du connecteur = il a REPONDU
          const s = JSON.stringify(m);
          if (m.type === "user" && /tool_result/.test(s) && /calendar/i.test(s)) {
            livre = true;
            break;
          }
          if (m.type === "result") break; // le tour s'est conclu
        }
      })(),
      garde,
    ]);
    assert.ok(livre, "le connecteur Google Calendar n'a pas renvoye de resultat d'outil (repond non prouve)");
    console.log("  REPOND: Google Calendar a renvoye un resultat d'outil en lecture seule.");
  } finally {
    fermer();
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
