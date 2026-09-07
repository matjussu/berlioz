// VERIF du panneau PosteJournal (Lot 4). Capture l'etat PEUPLE et l'etat VIDE du
// preview isole (verify/poste-journal-preview.html), servi par vite dev sur un
// port ISOLE (jamais 8790). Utilise le harness du verify-kit (Playwright embarque).
//
// Prerequis : vite dev deja lance sur le port passe en VK_PORT (defaut 5199).
import { launchPage, settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const PORT = process.env.VK_PORT || "5199";
const BASE = `http://localhost:${PORT}/verify/poste-journal-preview.html`;

const s = await launchPage({ device: "desktop", viewport: { width: 960, height: 720 } });

async function cap(url, out) {
  await s.page.goto(url, { waitUntil: "networkidle" });
  await settle(s.page);
  await s.page.screenshot({ path: out });
  console.log("capture:", out);
}

await cap(BASE, "verify/__captures__/poste-journal-peuple.png");
await cap(`${BASE}?etat=vide`, "verify/__captures__/poste-journal-vide.png");

console.log("erreurs console:", s.consoleErrors.length, s.consoleErrors.slice(0, 5));
await s.close();
process.exit(s.consoleErrors.length === 0 ? 0 : 1);
