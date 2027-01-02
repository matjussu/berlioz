// Vérifie l'agenda et les emails sur les données d'exemple, le branchement dans les réglages,
// et la lisibilité des champs : le dessin et les gestes, jamais le service. Lancer `pnpm dev:v2`
// d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/aujourdhui.verif.mjs`.
// Falsification : BERLIOZ_SABOTAGE=expediteur (l'expéditeur prend la largeur de son nom).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const bloc = page.getByRole("region", { name: "Today" });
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
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.locator("[data-creneau]").first().waitFor();
  const statuts = await page.locator("[data-creneau]").evaluateAll((l) => l.map((e) => e.dataset.statut).join());
  check(statuts === "journee,passe,en-cours,a-venir", `les événements du jour : ${statuts}`);
  check(/Studio/.test(await bloc.innerText()), "le lieu se lit");
  check((await page.locator("[data-email]").count()) === 4 && (await page.locator("[data-non-lus]").getAttribute("data-non-lus")) === "5", "les derniers emails, et le nombre de non lus");
  // Un expéditeur au long nom laisse à l'objet plus de la moitié de la place, même à la taille d'ouverture.
  if (process.env.BERLIOZ_SABOTAGE === "expediteur") await page.addStyleTag({ content: ".rk-mail-de { max-width: 90% !important; }" });
  const rang = (i) => page.locator("[data-email]").nth(i).evaluate((e) => {
    const [de, objet] = [".rk-mail-de", ".rk-mail-sujet"].map((q) => e.querySelector(q));
    return { coupe: de.scrollWidth > de.clientWidth, points: getComputedStyle(de).textOverflow, entier: de.parentElement.title, part: objet.clientWidth / de.parentElement.clientWidth };
  });
  const email = (de) => ({ de, objet: "Twenty parcels picked up this morning", heure: new Date().toISOString(), lu: false });
  await page.evaluate((derniers) => window.berliozExemple.poserJour({ emails: { connecte: true, lu: new Date().toISOString(), erreur: null, erreur_code: null, compte: "you@example.invalid", non_lus: 5, derniers } }), [email("Customer support of the online shop"), email("Ada"), email("Carrier"), email("Printer")]);
  await page.locator('[title^="Customer support"]').waitFor();
  for (const largeur of [1280, 1440]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.waitForTimeout(200);
    const [long, court] = [await rang(0), await rang(1)];
    check(long.coupe && long.points === "ellipsis" && long.entier.includes("online shop") && long.part > 0.5 && !court.coupe && court.part > long.part, `à ${largeur} px, l'objet garde ${Math.round(long.part * 100)} % de la ligne sous un long expéditeur, ${Math.round(court.part * 100)} % sous un court`);
  }
  const plus = page.locator('[data-action="nouvel-evenement"]');
  await plus.click();
  await page.keyboard.type("Dentist, Friday at 15:00");
  await page.evaluate(() => (window.berliozDepart.refus = { "agenda.demander": "main is off. Turn it on first." }));
  await page.keyboard.press("Enter");
  await bloc.getByRole("alert").waitFor();
  check(/main is off/.test(await bloc.getByRole("alert").innerText()) && (await bloc.locator("input").inputValue()) === "Dentist, Friday at 15:00", "une demande refusée dit pourquoi et garde le texte");
  await page.evaluate(() => (window.berliozDepart.refus = {}));
  await bloc.getByRole("button", { name: "Ask", exact: true }).click();
  await page.locator("[data-demande]").waitFor();
  const dit = await page.locator("[data-demande]").innerText();
  check(/^Asked main to add it\./.test(dit) && !/added/i.test(dit) && (await page.locator("[data-creneau]").count()) === 4, `« demandé », jamais « ajouté », et rien n'apparaît dans la liste : ${dit.split("\n")[0]}`);
  check(await plus.evaluate((e) => e === document.activeElement), "le focus revient au bouton");
  await bloc.getByRole("button", { name: "Close" }).click();
  await poser({ agenda: { connecte: true, lu: new Date().toISOString(), erreur: "The calendar isn't answering.", erreur_code: "injoignable", evenements: [{ debut: new Date().toISOString(), fin: new Date().toISOString(), titre: "Kept", lieu: null, journee: false }] } });
  await bloc.getByRole("alert").waitFor();
  check(/^Not updated since \d\d:\d\d\./.test(await bloc.getByRole("alert").innerText()) && (await page.locator('[data-creneau="Kept"]').count()) === 1, "une erreur se lit, et la dernière lecture reste");

  await page.goto(`${BASE}/v2.html?exemple=sans-principal`);
  await bloc.getByText("Calendar not connected.").waitFor();
  await bloc.locator('[data-action="connecter"]').first().click();
  await source("agenda").waitFor();
  check((await source("agenda").getAttribute("data-connecte")) === "false", "« connecter » mène aux comptes");
  const secret = source("agenda").locator('input[name="adresse"]');
  check((await secret.getAttribute("type")) === "password" && (await source("emails").locator('input[name="mot_de_passe"]').getAttribute("type")) === "password", "l'adresse et le mot de passe sont masqués");
  await secret.fill("http://example.invalid/JETON-SECRET");
  await source("agenda").getByRole("button", { name: "Connect" }).click();
  check((await secret.inputValue()) === "", "le champ se vide à l'envoi");
  await source("agenda").getByRole("alert").waitFor();
  check(/https/.test(await source("agenda").getByRole("alert").innerText()), "un refus dit pourquoi");
  await secret.fill("https://example.invalid/JETON-SECRET");
  await source("agenda").getByRole("button", { name: "Connect" }).click();
  await page.locator('[data-branchement="agenda"][data-connecte="true"]').waitFor();

  const emails = source("emails");
  await emails.locator('input[name="hote"]').fill("imap.example.invalid");
  await emails.locator('input[name="identifiant"]').fill("me@example.invalid");
  await emails.locator('input[name="mot_de_passe"]').fill("wrong");
  await emails.getByRole("button", { name: "Connect" }).click();
  await emails.getByRole("alert").waitFor();
  check((await emails.locator('input[name="hote"]').inputValue()) !== "" && (await emails.locator('input[name="mot_de_passe"]').inputValue()) === "", "après un refus, seul le mot de passe est à retaper");
  await emails.locator('input[name="mot_de_passe"]').fill("MDP-SECRET");
  await emails.getByRole("button", { name: "Connect" }).click();
  await page.locator('[data-branchement="emails"][data-connecte="true"]').waitFor();
  check(/me@example.invalid/.test(await emails.innerText()), "le compte branché se lit");
  const reste = await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + [...document.querySelectorAll("input")].map((i) => i.value).join());
  check(reste.includes("me@example.invalid") && !/SECRET/.test(reste), "aucun secret ne reste dans la fenêtre");
  await emails.locator('[data-action="deconnecter"]').click();
  await emails.getByRole("button", { name: "no", exact: true }).click();
  check((await emails.getAttribute("data-connecte")) === "true", "déconnecter se confirme");
  await emails.locator('[data-action="deconnecter"]').click();
  await emails.locator('[data-action="deconnecter-oui"]').click();
  await page.locator('[data-branchement="emails"][data-connecte="false"]').waitFor();
  check(true, "et se fait");

  for (const mode of ["Light", "Dark"]) {
    await page.locator('[data-onglet="general"]').click();
    await page.getByRole("button", { name: mode, exact: true }).click();
    const declare = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    check(declare === (mode === "Light" ? "light" : "dark"), `${mode} : le navigateur dessine dans le même mode (${declare})`);
    await page.locator('[data-onglet="automatisations"]').click();
    const champ = await contraste(page.locator(".v2-phrase textarea"), "::placeholder");
    const inactif = await contraste(page.getByRole("button", { name: "Continue" }));
    await page.locator('[data-page="accueil"]').click();
    await page.locator('[data-agent="shop-5"] button').first().click();
    await page.locator('[data-fiche="shop-5"]').getByRole("tab", { name: "Mission" }).click();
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
