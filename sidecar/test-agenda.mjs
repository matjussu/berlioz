// AGENDA GOOGLE - statut, URL de consentement, lecture + creation (lot 3).
//
// Teste ce qui est falsifiable EN LOCAL, sans Google reel : l'etat de connexion,
// la construction de l'URL de consentement, et la lecture + creation via le SEAM
// fixture (BERLIOZ_AGENDA_FIXTURE). L'OAuth reel (echange de code, appels Google)
// est valide a la RECETTE avec Matteo, hors de ce test.
//
// FALSIFIABLE (regle 9) : sous agenda-faux-connecte, "aucun token -> absent"
// rougit (A1) ; sous agenda-create-sans-effet, "cree -> apparait" rougit (A3). Cf
// test-falsification.mjs (AGENDA-FAUX-CONNECTE / AGENDA-CREATE-EFFET) + scripts
// test:agenda:falsify*.
//
// A SEC : aucune session SDK, aucun reseau. Usage : node test-agenda.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CLIENT_FAKE = path.join(__dirname, "test/agenda-client-fake.json");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-agenda-"));
// Fixture ECRIVABLE (la creation y ajoute) : copie temp de la reference commitee.
const FIXTURE = path.join(WS, "agenda-fixture.json");
fs.copyFileSync(path.join(__dirname, "test/agenda-fixture.json"), FIXTURE);

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

async function boot({ fixture = false } = {}) {
  const env = { ...process.env, ROSTER_WORKSPACE: WS, BERLIOZ_OAUTH_CLIENT: CLIENT_FAKE };
  if (fixture) env.BERLIOZ_AGENDA_FIXTURE = FIXTURE;
  const proc = spawn("node", [SUP], { stdio: ["pipe", "pipe", "inherit"], env });
  const send = makeWriter(proc.stdin);
  let id = 1;
  const pend = new Map();
  const rpc = (method, params) =>
    new Promise((res, rej) => {
      const i = id++;
      pend.set(i, { res, rej });
      send({ id: i, method, params });
    });
  await new Promise((pret) =>
    readJsonLines(proc.stdout, (m) => {
      if (typeof m.id === "number") {
        const p = pend.get(m.id);
        pend.delete(m.id);
        if (p) (m.ok ? p.res(m.result) : p.rej(new Error(m.error.message)));
      } else if (m.event === "supervisor.ready") pret();
    }),
  );
  const stop = async () => {
    proc.stdin.end();
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
  };
  return { rpc, stop };
}

// --- A1 : aucun identifiant -> etat ABSENT (non-connecte), jamais un faux contenu ---
{
  const s = await boot();
  const st = await s.rpc("agenda.status");
  check(st.etat === "absent", "A1: sans identifiant, etat = absent (non-connecte)");
  const ev = await s.rpc("agenda.events");
  check(ev.etat === "absent" && ev.events.length === 0, "A1: agenda.events rend absent + 0 event");
  await s.stop();
}

// --- A2 : URL de consentement bien formee (sans completer le flux) ---
{
  const s = await boot();
  const r = await s.rpc("agenda.connect");
  const url = r.url || "";
  check(/^https:\/\/accounts\.google\.com\/o\/oauth2\/auth\?/.test(url), "A2: agenda.connect rend une URL de consentement Google");
  check(/calendar\.events/.test(url) && /gmail\.readonly/.test(url), "A2: scope = calendar.events + gmail.readonly (lots 3+4, un seul consentement)");
  check(/code_challenge=/.test(url) && /code_challenge_method=S256/.test(url), "A2: PKCE present (S256)");
  check(/redirect_uri=http%3A%2F%2F127.0.0.1%3A\d+%2Foauth-callback/.test(url), "A2: redirect = pont 127.0.0.1:<port>/oauth-callback (fix loopback, plus de port ephemere)");
  check(/access_type=offline/.test(url) && /prompt=consent/.test(url), "A2: access_type=offline + prompt=consent (refresh_token)");
  await s.stop();
}

// --- A3 : etat CONNECTE via le seam (fixture) : lecture + creation ---
{
  const s = await boot({ fixture: true });
  const st = await s.rpc("agenda.status");
  check(st.etat === "connected", "A3: sous fixture, etat = connected");
  let ev = await s.rpc("agenda.events");
  check(ev.etat === "connected" && ev.events.length === 2, "A3: lecture des 2 events de la fixture");
  check(ev.events.some((e) => e.titre === "Point equipe"), "A3: un event attendu est present");

  const c = await s.rpc("agenda.create", { intitule: "Appel banque", date: "2026-09-08", heure: "16:00" });
  check(c && c.titre === "Appel banque", "A3: creation rend l'event cree");
  ev = await s.rpc("agenda.events");
  check(
    ev.events.length === 3 && ev.events.some((e) => e.titre === "Appel banque"),
    "A3: l'event CREE apparait ensuite (ecran = agenda)",
  );

  const vide = await s.rpc("agenda.create", { intitule: "   ", date: "2026-09-08", heure: "16:00" });
  check(vide === null, "A3: un intitule vide est refuse");
  await s.stop();
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  echecs === 0
    ? "\nAGENDA : A1-A3 = PASS (a sec, sans Google reel)"
    : `\nAGENDA : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
