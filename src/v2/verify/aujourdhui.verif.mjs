// Vérifie l'agenda et les emails sur les données d'exemple, le branchement dans les réglages,
// et la lisibilité des champs : le dessin et les gestes, jamais le service. Lancer `pnpm dev:v2`
// d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/aujourdhui.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const bloc = page.getByRole("region", { name: "Aujourd'hui" });
const source = (n) => page.locator(`[data-branchement="${n}"]`);
const poser = (plus) => page.evaluate((p) => void window.berliozExemple.poserJour(p), plus);
/** Le contraste du texte (ou de sa phrase indicative) avec le fond peint derrière lui. */
const contraste = (l, pseudo) =>
  l.first().evaluate((e, ps) => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgba = (couleur) => {
      c.clearRect(0, 0, 1, 1);
      c.fillStyle = couleur;
      c.fillRect(0, 0, 1, 1);
      return [...c.getImageData(0, 0, 1, 1).data];
    };
    const lum = ([r, g, b]) => [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    let fond = e;
    while (fond && rgba(getComputedStyle(fond).backgroundColor)[3] < 255) fond = fond.parentElement;
    const [a, b] = [lum(rgba(getComputedStyle(e, ps).color)), lum(rgba(getComputedStyle(fond).backgroundColor))];
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  }, pseudo);
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.locator("[data-creneau]").first().waitFor();
  const statuts = await page.locator("[data-creneau]").evaluateAll((l) => l.map((e) => e.dataset.statut).join());
  check(statuts === "journee,passe,en-cours,a-venir", `les événements du jour : ${statuts}`);
  check(/12 rue des Lilas/.test(await bloc.innerText()), "le lieu se lit");
  check((await page.locator("[data-email]").count()) === 4 && (await page.locator("[data-non-lus]").getAttribute("data-non-lus")) === "5", "les derniers emails, et le nombre de non lus");
  await poser({ agenda: { connecte: true, lu: new Date().toISOString(), erreur: "le serveur du calendrier est injoignable", evenements: [{ debut: new Date().toISOString(), fin: new Date().toISOString(), titre: "Gardé", lieu: null, journee: false }] } });
  await bloc.getByRole("alert").waitFor();
  check(/Pas relu depuis .* : le serveur/.test(await bloc.getByRole("alert").innerText()) && (await page.locator('[data-creneau="Gardé"]').count()) === 1, "une erreur se lit, et la dernière lecture reste");

  await page.goto("http://localhost:1421/v2.html?exemple=sans-principal");
  await bloc.getByText("Agenda non connecté.").waitFor();
  await bloc.locator('[data-action="connecter"]').first().click();
  await source("agenda").waitFor();
  check((await source("agenda").getAttribute("data-connecte")) === "false", "« connecter » mène aux comptes");
  const secret = source("agenda").locator('input[name="adresse"]');
  check((await secret.getAttribute("type")) === "password" && (await source("emails").locator('input[name="mot_de_passe"]').getAttribute("type")) === "password", "l'adresse et le mot de passe sont masqués");
  await secret.fill("http://exemple.invalid/JETON-SECRET");
  await source("agenda").getByRole("button", { name: "Connecter" }).click();
  check((await secret.inputValue()) === "", "le champ se vide à l'envoi");
  await source("agenda").getByRole("alert").waitFor();
  check(/https/.test(await source("agenda").getByRole("alert").innerText()), "un refus dit pourquoi");
  await secret.fill("https://exemple.invalid/JETON-SECRET");
  await source("agenda").getByRole("button", { name: "Connecter" }).click();
  await page.locator('[data-branchement="agenda"][data-connecte="true"]').waitFor();

  const emails = source("emails");
  await emails.locator('input[name="hote"]').fill("imap.exemple.invalid");
  await emails.locator('input[name="identifiant"]').fill("moi@exemple.invalid");
  await emails.locator('input[name="mot_de_passe"]').fill("faux");
  await emails.getByRole("button", { name: "Connecter" }).click();
  await emails.getByRole("alert").waitFor();
  check((await emails.locator('input[name="hote"]').inputValue()) !== "" && (await emails.locator('input[name="mot_de_passe"]').inputValue()) === "", "après un refus, seul le mot de passe est à retaper");
  await emails.locator('input[name="mot_de_passe"]').fill("MDP-SECRET");
  await emails.getByRole("button", { name: "Connecter" }).click();
  await page.locator('[data-branchement="emails"][data-connecte="true"]').waitFor();
  check(/moi@exemple.invalid/.test(await emails.innerText()), "le compte branché se lit");
  const reste = await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + [...document.querySelectorAll("input")].map((i) => i.value).join());
  check(reste.includes("moi@exemple.invalid") && !/SECRET/.test(reste), "aucun secret ne reste dans la fenêtre");
  await emails.locator('[data-action="deconnecter"]').click();
  await emails.getByRole("button", { name: "non", exact: true }).click();
  check((await emails.getAttribute("data-connecte")) === "true", "déconnecter se confirme");
  await emails.locator('[data-action="deconnecter"]').click();
  await emails.locator('[data-action="deconnecter-oui"]').click();
  await page.locator('[data-branchement="emails"][data-connecte="false"]').waitFor();
  check(true, "et se fait");

  for (const mode of ["Clair", "Sombre"]) {
    await page.locator('[data-onglet="general"]').click();
    await page.getByRole("button", { name: mode, exact: true }).click();
    const declare = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    check(declare === (mode === "Clair" ? "light" : "dark"), `${mode} : le navigateur dessine dans le même mode (${declare})`);
    await page.locator('[data-onglet="automatisations"]').click();
    const champ = await contraste(page.locator(".v2-phrase textarea"), "::placeholder");
    const inactif = await contraste(page.getByRole("button", { name: "Continuer" }));
    await page.locator('[data-page="accueil"]').click();
    await page.locator('[data-agent="berlioz-1"] button').first().click();
    await page.locator('[data-fiche="berlioz-1"]').getByRole("tab", { name: "Mission" }).click();
    const lien = await contraste(page.locator(".v2-pied .v2-lien:disabled"));
    check(champ >= 4.5 && lien >= 4.5 && inactif >= 3, `${mode} : phrase indicative ${champ}, « détail » ${lien}, bouton inactif ${inactif}`);
    await page.locator("[data-fermer]").first().click();
    await page.locator('[data-page="reglages"]').click();
  }
  await page.locator('[data-onglet="comptes"]').click();
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 720 });
    check((await page.locator(".v2-ecran").evaluate((e) => e.scrollWidth - e.clientWidth)) === 0, `à ${largeur} px, rien ne déborde`);
  }
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
