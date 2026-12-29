// Une fiche quittée au pire moment : son terminal vient de recevoir son tampon et ne l'a pas encore
// écrit. Cent fois, une fois sur deux en la fermant, l'autre en passant à un autre agent.
// BASE=http://localhost:1421 node src/v2/verify/terminal.verif.mjs
import { launchPage, makeCheck } from "./kit.mjs";

const BASE = process.env.BASE ?? "http://localhost:1421";
const FOIS = 100;
const { check, done } = makeCheck();
const { page, close } = await launchPage({ device: "desktop" });
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.stack ?? String(e)));

try {
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.locator('[data-agent="boutique-5"]').waitFor();
  const visees = await page.evaluate(async (fois) => {
    const vrai = window.setTimeout;
    const attendre = (ms) => new Promise((r) => vrai(r, ms));
    const jusqua = async (oui) => {
      for (let i = 0; i < 400 && !oui(); i++) await attendre(5);
      if (!oui()) throw new Error("la fiche ne suit pas");
    };
    const ouvrir = (nom) => document.querySelector(`[data-agent="${nom}"] button`).click();
    const fermer = () => document.querySelector("[data-fermer]")?.click();
    // xterm remet l'écriture à plus tard par un setTimeout sur `_innerWrite` : on quitte la fiche juste
    // après. S'il change de façon de faire, `visees` reste à zéro et le scénario échoue.
    let quitter = null;
    let visees = 0;
    window.setTimeout = (f, ...reste) => {
      if (quitter && String(f).includes("_innerWrite")) {
        queueMicrotask(quitter);
        quitter = null;
        visees++;
      }
      return vrai(f, ...reste);
    };
    for (let i = 0; i < fois; i++) {
      let parti = false;
      quitter = () => {
        if (i % 2) ouvrir("vitrine-2");
        else fermer();
        parti = true;
      };
      ouvrir("boutique-5");
      await jusqua(() => parti);
      await attendre(20);
      // Fermer une fiche rend celle qu'on lisait avant.
      await jusqua(() => !document.querySelector("[data-fiche]") || fermer());
    }
    window.setTimeout = vrai;
    await attendre(300);
    return visees;
  }, FOIS);
  check(visees === FOIS, `${visees} fiches quittées juste avant l'écriture du terminal`);
  check(erreurs.length === 0, `aucune erreur dans la page : ${erreurs.length} sur ${FOIS}`);
  if (erreurs.length) console.log(erreurs[0]);

  await page.locator('[data-agent="boutique-5"] button').first().click();
  await page.locator(".xterm-helper-textarea:focus").waitFor({ state: "attached" });
  await page.keyboard.type("bonjour");
  await page.locator(".xterm-rows", { hasText: "bonjour" }).waitFor();
  check(true, "rouverte ensuite, la fiche montre son terminal et le clavier y écrit");
} finally {
  await close();
}
done();
