// Volet A - acces distant Tailscale. Vecteurs headless (a sec, aucun tailnet
// reel requis - le runner de detection est injecte).
//
// TROIS proprietes, une par facon de mentir :
//   A1 DETECTION HONNETE  - absent/down est rapporte tel quel, jamais "up".
//   A2 URL MESUREE        - l'URL est l'adresse REELLE du socket, pas la demande.
//   A3 GARDE INCHANGEE    - pas de jeton -> 401, quel que soit le signal de source.
//
// Ce que le headless NE PEUT PAS faire, et qui est donc laisse au tap 5G :
// exercer le vrai `remoteAddress` (ici tout vient de 127.0.0.1). Le headless
// couvre le signal x-forwarded-for ; le remoteAddress tailnet reel n'est
// exerce que par le telephone de Matteo. Les deux preuves ne se recouvrent
// pas - voir docs/NON-VERIFIE.md.
//
// Usage : node test-tailnet.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detecterTailnet, urlDistante, estIpTailnet } from "./src/mobile/tailnet.mjs";
import { ouvrirAppairage, appairer } from "./src/mobile/pairing.mjs";
import { creerServeurMobile } from "./src/mobile/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-tailnet-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// Runners de detection simules : chacun modele un etat reel du daemon.
const RUN = {
  absent: () => { const e = new Error("spawn tailscale ENOENT"); e.code = "ENOENT"; throw e; },
  stopped: () => JSON.stringify({ BackendState: "Stopped" }),
  needsLogin: () => JSON.stringify({ BackendState: "NeedsLogin" }),
  up1: () => JSON.stringify({ BackendState: "Running", Self: { TailscaleIPs: ["100.74.235.36", "fd7a::1"] } }),
  upNoV4: () => JSON.stringify({ BackendState: "Running", Self: { TailscaleIPs: ["fd7a::1"] } }),
  upAmbigu: () => JSON.stringify({ BackendState: "Running", Self: { TailscaleIPs: ["100.74.235.36", "100.99.1.2"] } }),
};

// ---------------------------------------------------------------------------
// A1 - DETECTION HONNETE
// ---------------------------------------------------------------------------
{
  const absent = detecterTailnet({ run: RUN.absent });
  check(absent.present === false && absent.up === false, "A1: binaire absent -> present:false, up:false");
  check(/install/i.test(absent.guide ?? ""), "A1: et le guide d'installation est fourni");
  check(absent.ipv4 === null, "A1: absent -> aucune IP fabriquee");

  const stop = detecterTailnet({ run: RUN.stopped });
  check(stop.present === true && stop.up === false, "A1: installe mais Stopped -> present:true, up:false");
  check(/up/i.test(stop.guide ?? ""), "A1: et le guide 'tailscale up' est fourni");
  check(stop.ipv4 === null, "A1: pas up -> aucune IP");

  const up = detecterTailnet({ run: RUN.up1 });
  check(up.up === true && up.ipv4 === "100.74.235.36", "A1: Running + 1 IPv4 tailnet -> up + IP mesuree");

  const noV4 = detecterTailnet({ run: RUN.upNoV4 });
  check(noV4.up === true && noV4.ipv4 === null && /aucune IPv4/i.test(noV4.raison), "A1: up sans IPv4 -> IP null + raison, pas de fabrication");

  const ambigu = detecterTailnet({ run: RUN.upAmbigu });
  check(ambigu.ipv4 === null && /ambigu/i.test(ambigu.raison), "A1: plusieurs IPv4 -> refus d'ambiguite, pas de devinette");

  // borne de la plage tailnet, pas un simple prefixe "100."
  check(estIpTailnet("100.74.235.36") && !estIpTailnet("100.200.1.1") && !estIpTailnet("10.0.0.1"),
    "A1: la plage tailnet est 100.64/10, pas tout 100.x");
}

// ---------------------------------------------------------------------------
// A2 - URL MESUREE (fonction pure)
// ---------------------------------------------------------------------------
{
  // demande un port ephemere (0), le socket resout un vrai port. L'URL doit
  // montrer le port REEL, jamais le 0 demande.
  const u = urlDistante({ host: "100.74.235.36", port: 0, host_effectif: "100.74.235.36", port_effectif: 8792 });
  check(u === "http://100.74.235.36:8792/", "A2: URL construite depuis le port REEL du socket, pas le 0 demande");

  // demande une IP tailnet mais le socket ecoute ailleurs -> c'est la MESURE
  // qui s'affiche, pas la demande.
  const v = urlDistante({ host: "100.74.235.36", port: 8792, host_effectif: "127.0.0.1", port_effectif: 8792 });
  check(v === "http://127.0.0.1:8792/", "A2: si le socket a atterri ailleurs, l'URL montre l'adresse REELLE");

  // pas de socket resolu -> pas d'URL, jamais une adresse inventee
  check(urlDistante({ host: "100.74.235.36", port: 8792, host_effectif: null, port_effectif: null }) === null,
    "A2: pas d'adresse mesuree -> pas d'URL (jamais une URL qui ne repond pas)");
}

// ---------------------------------------------------------------------------
// A3 - GARDE INCHANGEE + capture de l'oracle du tap 2
// ---------------------------------------------------------------------------
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => [{ slug: "p", name: "P" }],
  digest: () => ({ orders: [], blockers: [] }),
  etatAgents: () => [{ slug: "a", name: "A" }],
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

// Le signal de source qu'un dev regarderait : en-tete proxy. Le vrai
// remoteAddress reste 127.0.0.1 ici - c'est la limite structurelle du
// headless, couverte par le tap 5G.
async function agentsAvecSource(xff, jeton) {
  const h = {};
  if (xff) h["x-forwarded-for"] = xff;
  if (jeton) h["x-roster-appareil"] = jeton;
  const r = await fetch(`${base}/api/agents`, { headers: h });
  return { status: r.status, corps: await r.json() };
}

{
  // sans jeton, source tailnet FABRIQUEE (100.64.0.1) -> 401
  const a = await agentsAvecSource("100.64.0.1", null);
  check(a.status === 401, "A3: sans jeton + XFF tailnet fabrique -> 401 (le reseau n'authentifie pas)");

  // sans jeton, IP tailnet REELLE du telephone de Matteo (100.76.18.6) -> 401
  const b = await agentsAvecSource("100.76.18.6", null);
  check(b.status === 401, "A3: sans jeton + XFF = vraie IP du tel (100.76.18.6) -> 401");

  // ---- CAPTURE DE L'ORACLE (condition de Jarvis) : GET navigateur-like ----
  // Accept: text/html, aucun jeton. On IMPRIME ce qui est reellement rendu.
  const brut = await fetch(`${base}/api/agents`, { headers: { Accept: "text/html,application/xhtml+xml" } });
  const ct = brut.headers.get("content-type");
  const corps = await brut.text();
  console.log("\n  --- ORACLE tap 2 (GET navigateur-like, sans jeton, sur /api/agents) ---");
  console.log(`  status       : ${brut.status}`);
  console.log(`  content-type : ${ct}`);
  console.log(`  corps        : ${corps}`);
  console.log("  -----------------------------------------------------------------------\n");

  // 1. content-negotiation : le corps reste le message lisible malgre Accept:text/html
  check(/appareil non appaire/i.test(corps), "ORACLE-1: le corps reste le message lisible malgre Accept:text/html (pas de page HTML)");
  check(/json/i.test(ct ?? ""), "ORACLE-1: content-type application/json, pas text/html");
  // 2. jamais un 200 vide
  check(brut.status === 401, "ORACLE-2: c'est un 401, jamais un 200 vide");
  check(corps.trim().length > 0 && corps !== "[]", "ORACLE-2: corps non vide, pas une liste []");
  // 3. distinct de la coquille (tap 1)
  const coquille = await fetch(`${base}/`).then((r) => r.text());
  check(!/appareil non appaire/i.test(coquille) && /<div id="racine"/.test(coquille),
    "ORACLE-3: le tap 2 (JSON) est visuellement distinct de la coquille (tap 1, HTML)");

  // appairage -> la garde s'ouvre (elle discrimine le jeton, pas un mur)
  const c = ouvrirAppairage(WS);
  const jeton = appairer(WS, { code: c.code, appareil: { nom: "tel" } }).jeton;
  const d = await agentsAvecSource(null, jeton);
  check(d.status === 200 && Array.isArray(d.corps?.agents), "A3: avec jeton -> 200 + liste (la garde discrimine, elle ne mure pas)");
}

await new Promise((r) => srv.close(r));

// ---------------------------------------------------------------------------
// A3-STRUCTUREL : le SEUL lecteur de signal de source est estSourceTailnet,
// et son unique appel est gate - donc jamais evalue en production.
//
// ENONCE PRECIS, ET PAS RASSURANT. server.mjs LIT bien deux signaux de source
// (x-forwarded-for + remoteAddress) : un grep naif en trouve deux. Dire "la
// garde ne lit rien" serait faux et surdit - le mensonge qui pietine celui
// qui verifie (correction de Jarvis, 23/07). Le vrai enonce, celui que ce
// test IMPRIME pour la CI : ces deux lectures sont TOUTES DEUX dans
// estSourceTailnet, dont l'unique site d'appel est garde par
// `sabotaged("tailnet-trusted-as-auth") &&` en court-circuit. En prod (sans
// levier) l'appel n'est jamais evalue, donc aucun signal de source n'influence
// aucune decision. La classe de bug est absente par construction.
//
// INVARIANT DURCI : UN SEUL site d'appel, ET il est gate. Un second appel -
// gate ou non - fait rougir ce test et force une relecture humaine.
// ---------------------------------------------------------------------------
{
  const src = fs.readFileSync(path.join(__dirname, "src/mobile/server.mjs"), "utf8");
  const lignes = src.split("\n");
  const SIGNAL = /remoteAddress|x-forwarded|x-real-ip|req\.ip\b/i;
  const hits = lignes
    .map((l, i) => ({ l, n: i + 1 }))
    .filter((x) => SIGNAL.test(x.l) && !/^\s*(\/\/|\*)/.test(x.l)); // hors commentaires

  const bornes = (() => {
    const debut = lignes.findIndex((l) => /function estSourceTailnet/.test(l));
    if (debut < 0) return null;
    let prof = 0, fin = -1;
    for (let i = debut; i < lignes.length; i++) {
      prof += (lignes[i].match(/{/g) || []).length - (lignes[i].match(/}/g) || []).length;
      if (i > debut && prof <= 0) { fin = i + 1; break; }
    }
    return { debut: debut + 1, fin };
  })();
  check(bornes !== null, "A3-STRUCT: estSourceTailnet existe (le modele du bug est localise)");

  // Le fichier LIT des signaux de source - on ne le nie pas, on prouve OU.
  check(hits.length >= 1,
    `A3-STRUCT: server.mjs lit ${hits.length} signal(aux) de source - le test verifie OU, il ne pretend pas 'aucun'`);
  const horsHelper = hits.filter((h) => !bornes || h.n < bornes.debut || h.n > bornes.fin);
  check(horsHelper.length === 0,
    `A3-STRUCT: les ${hits.length} lecture(s) de signal de source sont TOUTES dans estSourceTailnet, aucune ailleurs (fuites: ${horsHelper.map((h) => `L${h.n}`).join(", ") || "aucune"})`);

  // UN SEUL site d'appel, et il est gate. Un second (gate ou non) rougit.
  const appels = lignes
    .map((l, i) => ({ l, n: i + 1 }))
    .filter((x) => /estSourceTailnet\(/.test(x.l) && !/function estSourceTailnet/.test(x.l));
  check(appels.length === 1,
    `A3-STRUCT: estSourceTailnet a EXACTEMENT un site d'appel (trouve ${appels.length}: ${appels.map((a) => `L${a.n}`).join(", ")}) - un second forcerait une relecture`);
  // ce site est garde par le sabotage, en court-circuit &&
  const gate = appels.every((a) => {
    const fenetre = lignes.slice(Math.max(0, a.n - 7), a.n).join("\n");
    return /sabotaged\("tailnet-trusted-as-auth"\)\s*&&/.test(fenetre);
  });
  check(gate && appels.length === 1,
    "A3-STRUCT: l'unique appel est gate par sabotaged('tailnet-trusted-as-auth') && - inatteignable en prod, donc aucun signal de source n'influence une decision reelle");
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nVOLET A (tailnet) : A1 + A2 + A3 + oracle = PASS"
    : `\nVOLET A (tailnet) : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
