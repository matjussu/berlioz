// Vérifie un tour coupé par Claude (ligne, fiche, alerte, réglage) et les fichiers abîmés, sur les
// données d'exemple. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/limite.verif.mjs`.
// Falsifications : BERLIOZ_SABOTAGE=saut (la première fiche se dit complète), heure (le service ne
// donne pas la reprise), reglage (il ne renvoie pas les fiches), abime (il n'annonce pas le fichier),
// eteindre (il ne répond pas à l'extinction).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const sabotage = process.env.BERLIOZ_SABOTAGE;
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(6000);
await page.setViewportSize({ width: 1440, height: 900 });
const ligne = page.locator('[data-agent="app-1"]');
const ordre = () => page.locator("[data-agent]:not([data-sous])").evaluateAll((l) => l.map((e) => e.dataset.agent).join());
const orange = (q) => page.locator(q).evaluateAll((l) => l.filter((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopColor].includes("rgb(255, 74, 0)"); }).length);
/** Pose la fiche de `app-1` ; `minutes` : dans combien de temps Berlioz le relancera. */
const couper = (cause, plus = {}, minutes = null) =>
  page.evaluate(([cause, plus, minutes]) => {
    const { arret, il_y_a, poserAgent } = window.berliozExemple;
    window.quand ??= il_y_a(0);
    poserAgent("app-1", { etat: "interrompu", interruption: arret(cause, { quand: window.quand, ...(minutes ? { retour: il_y_a(1 - minutes), reprise_prevue: il_y_a(-minutes) } : {}), ...plus }) });
  }, [cause, plus, minutes]);
const heureLocale = (minutes) => page.evaluate((m) => { const d = new Date(Date.now() + m * 60_000); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }, minutes);
const reprend = page.evaluate.bind(page, () => { window.quand = undefined; window.berliozExemple.poserAgent("app-1", { etat: "travaille", interruption: null }); });
try {
  // Midi : l'heure de reprise reste le même jour.
  await page.clock.install({ time: new Date(2026, 11, 29, 12, 0) });
  await page.goto(`${BASE}/v2.html?exemple`);
  await ligne.waitFor();
  // Il change d'état : il se pose à la fin de son groupe, sans en sortir.
  const parmiCeuxQuiTravaillent = "website-2,report-1,shop-5,app-1,main-agent,work-3";
  const orangeAvant = await orange(".v2-puce");

  await couper("limite-usage", { expliquee: sabotage === "saut" });
  await ligne.locator('[data-etat="interrompu"]').first().waitFor();
  check((await ligne.innerText()).toLowerCase().includes("usage limit") && (await ordre()) === parmiCeuxQuiTravaillent && (await orange('[data-agent="app-1"] .v2-puce')) === 0, `entre l'arrêt et l'heure du retour, la ligne ne monte pas et ne passe pas à l'orange : ${await ordre()}`);
  const heure = await heureLocale(90);
  await couper("limite-usage", {}, sabotage === "heure" ? null : 90);
  await page.waitForTimeout(200);
  check((await ligne.locator(".v2-ligne-raison").innerText()) === `Usage limit reached. Resumes at ${heure}.`, `la ligne dit la raison et l'heure donnée par le service : ${await ligne.locator(".v2-ligne-raison").innerText()}`);
  check((await ordre()) === parmiCeuxQuiTravaillent && (await orange(".v2-puce")) === orangeAvant, "relancé tout seul, il reste avec ceux qui travaillent, sans orange en plus");
  check(await ligne.locator('[data-action="rallumer"]').isEnabled(), "« Turn on » reste là pour qui ne veut pas attendre");
  check((await page.locator("[data-annonce]").innerText()).includes("Resumes at"), "l'heure de reprise est dite aux lecteurs d'écran");

  await page.evaluate(() => window.berliozExemple.alerter("app-1", "interrompu"));
  await page.waitForTimeout(100);
  check((await page.locator("[data-arret]").count()) === 0, "à l'accueil, l'alerte ne redit pas la ligne");
  await page.locator('[data-page="planning"]').click();
  const alerte = page.locator('[data-arret="app-1"]');
  check((await alerte.innerText()).includes(`Usage limit reached. Resumes at ${heure}.`), "sur une autre page, l'alerte donne la raison et l'heure");

  // Le réglage coupé : le service renvoie les fiches sans heure.
  await page.locator('[data-page="reglages"]').click();
  const choisi = () => page.locator('[data-champ="reprise-limite"] [aria-pressed="true"]').innerText().then((t) => t.toLowerCase());
  const choisir = (mot) => page.locator('[data-champ="reprise-limite"]').getByRole("button", { name: mot, exact: true }).click();
  check((await choisi()) === "on", "la relance est en marche par défaut");
  if (sabotage === "reglage") await page.evaluate(() => (window.berliozDepart.muets = ["reglages.ecrire"]));
  await choisir("Off");
  await page.waitForTimeout(300);
  check((await choisi()) === "off" && !/Resumes/.test(await alerte.innerText()), "réglage coupé, l'heure s'en va de l'alerte");
  await page.locator('[data-page="accueil"]').click();
  check(!/Resumes/.test(await ligne.innerText()) && (await ordre()).startsWith("website-2,report-1,app-1"), `et de la ligne, qui rejoint ce qui attend un geste : ${await ordre()}`);
  check((await orange('[data-agent="app-1"] .v2-puce')) === 1, "son contour passe à l'orange");
  await page.locator('[data-page="reglages"]').click();
  await choisir("On");
  await page.locator('[data-page="accueil"]').click();
  check(/Resumes/.test(await ligne.innerText()) && (await ordre()) === parmiCeuxQuiTravaillent, "remis en marche, l'heure et la place reviennent");

  // La fiche : tout, dont ce que Claude Code a écrit.
  await ligne.locator("button").first().click();
  const avis = page.locator('[data-fiche="app-1"] .v2-avis');
  await avis.waitFor();
  check(/Resumes at/.test(await avis.innerText()) && /Claude Code says: You've hit your session limit/.test(await avis.innerText()) && (await orange('[data-fiche="app-1"] .v2-avis')) === 0, "la fiche dit l'heure et le détail, sans orange");
  check(!/session limit/.test(await ligne.innerText()), "le détail n'est pas sur la ligne");
  await page.setViewportSize({ width: 820, height: 900 });
  check((await ligne.locator(".v2-ligne-reprise").isVisible()) && !(await ligne.locator(".v2-ligne-raison").isVisible()), "fenêtre étroite : l'heure reste");
  const deborde = await ligne.evaluate((e) => { const l = e.getBoundingClientRect(); return [...e.querySelectorAll(".v2-ligne-reprise, .v2-ligne-geste, .v2-puce")].filter((x) => x.getBoundingClientRect().right > l.right || x.scrollWidth > x.clientWidth + 1).length; });
  check(deborde === 0, "et rien ne sort de la ligne");
  await page.setViewportSize({ width: 1440, height: 900 });

  await reprend();
  await avis.waitFor({ state: "detached" });
  // La souris sur la liste en retient l'ordre.
  await page.mouse.move(700, 5);
  await couper("fournisseur");
  await avis.waitFor();
  check(/can't be reached/.test(await avis.innerText()) && /529 Overloaded/.test(await avis.innerText()) && (await orange('[data-fiche="app-1"] .v2-avis')) === 1, "une panne de Claude : sa phrase, son détail, et l'avis appelle");
  check((await ligne.innerText()).toLowerCase().includes("claude error") && (await ordre()).startsWith("website-2,report-1,app-1"), "sa ligne ne se lit pas comme un programme mort, et monte");
  await reprend();
  // Les essais après une panne, puis le renoncement.
  await couper("fournisseur", { essai: 2, essais: 3 }, 3);
  await avis.waitFor();
  const essai = `Claude can't be reached, or is having problems. Try 2 of 3 at ${await heureLocale(3)}.`;
  check((await avis.innerText()).startsWith(essai) && (await orange('[data-fiche="app-1"] .v2-avis')) === 0 && (await ordre()) === parmiCeuxQuiTravaillent && (await ligne.locator(".v2-ligne-reprise").innerText()).startsWith("Try 2 of 3 at"), `panne avec un essai prévu : le numéro et l'heure, sans orange, avec ceux qui travaillent : ${await ordre()}`);
  // Éteint depuis la fiche : c'est ce qui annule sa relance.
  const gestes = () => page.locator('[data-fiche="app-1"] .v2-gestes button').allInnerTexts().then((l) => l.slice(0, 2).join().toLowerCase());
  const eteindre = page.locator('[data-fiche="app-1"] [data-action="eteindre"]');
  check((await gestes()) === "turn on,turn off" && (await orange('[data-fiche="app-1"] .v2-gestes button')) === 0, `« Turn off » suit « Turn on », sans appeler : ${await gestes()}`);
  check((await ligne.locator('[data-action="eteindre"]').count()) === 0, "et ne se met pas sur la ligne");
  if (sabotage === "eteindre") await page.evaluate(() => (window.berliozDepart.muets = ["agent.eteindre"]));
  await eteindre.click();
  await page.waitForTimeout(300);
  check((await avis.count()) === 0 && (await gestes()).startsWith("turn on,teammates") && (await page.locator('[data-fiche="app-1"] [data-etat="eteint"]').count()) === 1, `éteint, plus rien n'est prévu : ${await gestes()}`);
  check((await page.evaluate(() => document.activeElement.dataset.action)) === "basculer", "le focus passe à « Turn on »");
  const renonce = "Claude still can't be reached after 3 tries, so Berlioz stopped trying. Turn this agent on again once Claude is back.";
  await reprend();
  await couper("fournisseur", { erreur: renonce });
  await avis.waitFor();
  check((await avis.innerText()).startsWith(renonce) && (await orange('[data-fiche="app-1"] .v2-avis')) === 1 && (await ordre()).startsWith("website-2,report-1,app-1"), "après le renoncement, sa phrase, et il attend un geste");
  check((await eteindre.count()) === 1 && (await orange('[data-fiche="app-1"] .v2-gestes button')) === 1, "il s'éteint aussi, et seul « Turn on » appelle");
  // L'en-tête le plus chargé : un état long et quatre boutons.
  const avantTaille = page.viewportSize();
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.waitForTimeout(300);
  const tete = await page.locator('[data-fiche="app-1"] .rk-fiche-tete').evaluate((e) => ({ haut: Math.round(e.getBoundingClientRect().height), nom: e.querySelector(".v2-nom").scrollWidth <= e.querySelector(".v2-nom").clientWidth }));
  check(tete.haut <= 72 && tete.nom, `à 1024, il tient encore sur une ligne, le nom entier (${tete.haut} px)`);
  await page.setViewportSize(avantTaille);
  // La seconde fiche ne vient jamais : cinq secondes, puis la première vaut pour complète.
  await reprend();
  await couper("fournisseur", { expliquee: false });
  await avis.waitFor();
  const calme = await orange('[data-agent="app-1"] .v2-puce');
  await page.waitForTimeout(5300);
  check(calme === 0 && (await orange('[data-agent="app-1"] .v2-puce')) === 1, "sans la seconde fiche, la ligne attend cinq secondes puis appelle");
  await reprend();
  await couper("memoire");
  await avis.waitFor();
  check(/ran out of memory/.test(await avis.innerText()) && (await page.locator("[data-detail]").count()) === 0 && (await eteindre.count()) === 0, "mémoire épuisée : la phrase du service, sans détail, et rien à éteindre");
  await page.locator('[data-fiche="app-1"] [data-fermer]').click();
  await page.evaluate(() => window.berliozExemple.alerter("app-1", "interrompu"));
  await page.locator('[data-page="planning"]').click();
  await alerte.waitFor();
  await reprend();
  await alerte.waitFor({ state: "detached" });
  check(true, "l'agent reparti, l'alerte s'en va");

  // Les fichiers abîmés : en direct, puis à l'ouverture.
  const abime = (nom) => ({ quoi: "agent", nom, fichier: `/home/example/Berlioz/agents/${nom}/agent.json`, message: `The agent ${nom} is missing from the list because its file is damaged. Nothing else is lost. Ask an agent to repair /home/example/Berlioz/agents/${nom}/agent.json, then restart Berlioz.` });
  const annoncer = (nom) => (sabotage === "abime" ? null : page.evaluate((a) => window.berliozExemple.annoncer("fichier.abime", a), abime(nom)));
  const bandeau = page.locator("[data-abimes]");
  await page.locator('[data-page="accueil"]').click();
  await annoncer("shop-6");
  await annoncer("shop-6");
  await page.waitForTimeout(200);
  check((await bandeau.count()) === 1 && (await bandeau.innerText()) === abime("shop-6").message, "un fichier abîmé s'affiche avec la phrase du service, une seule fois");
  await annoncer("shop-7");
  await page.waitForTimeout(200);
  const hauteur = (await bandeau.count()) ? (await bandeau.boundingBox()).height : 0;
  check(hauteur > 0 && hauteur < 60 && /2 files of Berlioz are damaged: shop-6, shop-7/.test(await bandeau.innerText()), `deux tiennent sur une ligne (${hauteur} px)`);
  if (hauteur) await bandeau.getByRole("button").click();
  check((await bandeau.locator("li").allInnerTexts()).join("|") === [abime("shop-6"), abime("shop-7")].map((a) => a.message).join("|"), "et chacun se lit");
  check((await orange("[data-abimes]")) === 0, "sans orange");
  await page.addInitScript((l) => (window.berliozDepart = { abimes: l }), sabotage === "abime" ? [] : [abime("shop-6")]);
  await page.reload();
  await ligne.waitFor();
  await page.waitForTimeout(300);
  check((await bandeau.count()) === 1, "fenêtre rouverte, il est encore là");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" ; ")}`);
} finally {
  await s.close();
}
done();
