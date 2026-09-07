// E2E Lot 3 - pipeline navigateur DE BOUT EN BOUT avec le VRAI code client
// (src/poste/client-mcp-http.mjs) contre un VRAI Playwright MCP pilotant MON
// PROPRE Chrome Linux (/usr/bin/google-chrome), profil isole neuf. Mesure :
// navigate, snapshot (nb de refs + temps), click par ref, type + relecture,
// screenshot. La seule chose NON couverte ici est l'ATTACHEMENT par extension
// (Windows Chrome -> relais WSL), gate au Chrome de Matteo.
import { spawn } from "node:child_process";
import path from "node:path";
import { creerClientMcpHttp } from "/home/matteo_linux/projets/berlioz/sidecar/src/poste/client-mcp-http.mjs";

const PORT = 9781;
const CLI = "/home/matteo_linux/projets/berlioz/sidecar/node_modules/@playwright/mcp/cli.js";
const refsCount = (t) => (t.match(/\[ref=/g) || []).length;

const srv = spawn(process.execPath, [
  CLI, "--port", String(PORT), "--host", "127.0.0.1",
  "--browser", "chrome", "--headless", "--isolated", "--no-sandbox",
], { stdio: ["ignore", "ignore", "pipe"], detached: true });
let serr = "";
srv.stderr.on("data", (d) => (serr += String(d)));

const client = creerClientMcpHttp({ baseUrl: `http://localhost:${PORT}`, timeoutMs: 60000 });

function ms(t0) { return Date.now() - t0; }

try {
  // attendre le serveur (initialise avec retry)
  const t0 = Date.now();
  let init = { ok: false };
  while (Date.now() - t0 < 25000) {
    init = await client.initialiser();
    if (init.ok) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!init.ok) throw new Error("serveur MCP jamais pret : " + init.raison + "\n" + serr.slice(-400));
  console.log(`initialize OK (${ms(t0)} ms) serveur=${init.serverInfo?.name}`);

  // 1) navigate
  let t = Date.now();
  const nav = await client.appelOutil("browser_navigate", { url: "https://example.com" });
  console.log(`browser_navigate example.com : ok=${nav.ok} (${ms(t)} ms)` + (nav.ok ? "" : ` raison=${nav.raison}`));

  // 2) snapshot : nb de refs + temps
  t = Date.now();
  const snap = await client.appelOutil("browser_snapshot", {});
  const nRefs = snap.ok ? refsCount(snap.texte) : 0;
  console.log(`browser_snapshot : ok=${snap.ok} refs=${nRefs} taille=${snap.ok ? snap.texte.length : 0} (${ms(t)} ms)`);
  if (snap.ok) console.log("  extrait:\n    " + snap.texte.split("\n").slice(0, 6).join("\n    "));

  // 3) click : le lien "More information" (ref depuis le snapshot)
  const mRef = snap.ok ? /\[ref=([a-z0-9]+)\][^\n]*/i : null;
  const linkLine = snap.ok ? snap.texte.split("\n").find((l) => /link/i.test(l) && /\[ref=/.test(l)) : null;
  const ref = linkLine ? (linkLine.match(/\[ref=([a-z0-9]+)\]/) || [])[1] : null;
  if (ref) {
    t = Date.now();
    const clic = await client.appelOutil("browser_click", { target: ref, element: "lien More information" });
    console.log(`browser_click ref=${ref} : ok=${clic.ok} (${ms(t)} ms)` + (clic.ok ? "" : ` raison=${clic.raison}`));
  } else {
    console.log("browser_click : NON MESURE (aucun lien avec ref dans le snapshot)");
  }

  // 4) type + relecture : page avec un champ (DuckDuckGo html)
  t = Date.now();
  const nav2 = await client.appelOutil("browser_navigate", { url: "https://html.duckduckgo.com/html/" });
  console.log(`browser_navigate ddg-html : ok=${nav2.ok} (${ms(t)} ms)`);
  const snap2 = await client.appelOutil("browser_snapshot", {});
  const champLine = snap2.ok ? snap2.texte.split("\n").find((l) => /(textbox|searchbox|combobox)/i.test(l) && /\[ref=/.test(l)) : null;
  const champRef = champLine ? (champLine.match(/\[ref=([a-z0-9]+)\]/) || [])[1] : null;
  if (champRef) {
    t = Date.now();
    const typ = await client.appelOutil("browser_type", { target: champRef, text: "berlioz poste lot3", element: "champ recherche" });
    console.log(`browser_type ref=${champRef} : ok=${typ.ok} (${ms(t)} ms)`);
    const snap3 = await client.appelOutil("browser_snapshot", {});
    const relu = snap3.ok && /berlioz poste lot3/.test(snap3.texte);
    console.log(`  relecture du texte saisi dans le snapshot : ${relu ? "OUI (identique)" : "non trouvee"}`);
  } else {
    console.log(`browser_type : NON MESURE (aucun champ trouve ; snapshot ddg ok=${snap2.ok})`);
  }

  // 5) screenshot : octets renvoyes inline
  t = Date.now();
  const shot = await client.appelOutil("browser_take_screenshot", { scale: "css" });
  const octets = shot.ok && shot.image?.data ? Math.round(shot.image.data.length * 3 / 4) : 0;
  console.log(`browser_take_screenshot : ok=${shot.ok} image=${octets} octets (${ms(t)} ms) mime=${shot.image?.mimeType}`);

  console.log("\nE2E TERMINE");
} catch (e) {
  console.error("E2E ECHEC:", e.message);
} finally {
  try { process.kill(-srv.pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(-srv.pid, "SIGKILL"); } catch {} process.exit(0); }, 1000);
}
