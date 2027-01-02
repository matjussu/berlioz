// La ligne qui s'allume et s'éteint, les équipiers repliés, la lecture en cours, et les erreurs avec le
// bouton qui les règle, sur les données d'exemple. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/courant.verif.mjs`.
// Falsifications : BERLIOZ_SABOTAGE=allumer (le service ne répond pas au rallumage), eteindre (l'agent
// disparaît au lieu de s'éteindre), plier (la fenêtre ne garde rien), lire (la lecture ne finit jamais),
// relire (la source reste injoignable), reparer (le service ne répond pas), notes (leur fichier reste abîmé),
// annonce (le service ne dit pas qu'elles s'abîment), nom (les boutons ne passent pas à la ligne).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const sabotage = process.env.BERLIOZ_SABOTAGE;
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(6000);
await page.setViewportSize({ width: 1440, height: 900 });
const agent = (nom) => page.locator(`[data-agent="${nom}"]`);
const poser = (nom, plus) => page.evaluate(([n, p]) => window.berliozExemple.poserAgent(n, p), [nom, plus]);
const courant = (nom) => agent(nom).getAttribute("data-courant");
/** Recharge avec ce que le faux service montre dès l'ouverture. */
const ouvrir = async (depart = () => ({}), cas = "") => {
  await page.goto("about:blank");
  await page.addInitScript({ content: `window.berliozDepart = (${depart})();` });
  await page.goto(`${BASE}/v2.html?exemple${cas}`);
  await page.locator("[data-agent]").first().waitFor();
};
/** Note chaque valeur de `data-courant` que prend une ligne : une image prise au hasard en manquerait. */
const suivre = (nom) =>
  page.evaluate((n) => {
    window.vus = [];
    window.suivi?.disconnect();
    const noter = () => {
      const v = document.querySelector(`[data-agent="${n}"]`)?.dataset.courant ?? "";
      if (window.vus.at(-1) !== v) window.vus.push(v);
    };
    window.suivi = new MutationObserver(noter);
    window.suivi.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-courant"] });
    noter();
  }, nom);
const vus = () => page.evaluate(() => window.vus.join(">"));
/** Les animations en cours, par leur nom, sous `q`. Sans durée, rien ne bouge. */
const bouge = (q) => page.evaluate((x) => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getTiming().duration > 0 && a.effect.target.closest(x)).map((a) => a.animationName).join(), q);

try {
  // --- le courant ---
  await ouvrir();
  await page.waitForTimeout(300);
  check((await page.locator("[data-courant]").count()) === 0, "à l'ouverture, personne n'arrive : aucune ligne ne se remplit");
  await suivre("main-agent");
  if (sabotage === "eteindre") await page.evaluate(() => window.berliozExemple.annoncer("agent.retire", { nom: "main-agent" }));
  else await poser("main-agent", { etat: "eteint" });
  await page.waitForTimeout(200);
  check((await agent("main-agent").count()) === 1 && /turning off/i.test(await agent("main-agent").innerText()) && /v2-vide/.test(await bouge('[data-agent="main-agent"]')), `éteint, sa ligne se vide : ${await bouge('[data-agent="main-agent"]')}`);
  await agent("main-agent").locator('[data-action="rallumer"]').waitFor();
  const eteint = await agent("main-agent").evaluate((e) => ({ tics: e.querySelectorAll(".rk-sismo-tic").length, gris: getComputedStyle(e.querySelector("[data-avatar]")).filter, etat: e.querySelector(".v2-puce").innerText.toLowerCase() }));
  check(eteint.tics === 0 && eteint.gris === "grayscale(1)" && eteint.etat === "off", `éteint : ni graduation ni couleur, et « Off » (${JSON.stringify(eteint)})`);

  await page.evaluate((muet) => (window.berliozDepart.muets = muet ? ["agent.rallumer"] : []), sabotage === "allumer");
  await agent("main-agent").locator('[data-action="rallumer"]').click();
  check((await courant("main-agent")) === "demarre" && (await agent("main-agent").locator('[data-action="rallumer"]').count()) === 0 && /v2-parcourt/.test(await bouge('[data-agent="main-agent"]')), "dès l'appui, le bouton part et la ligne démarre");
  check(await agent("main-agent").locator("button").first().evaluate((e) => e === document.activeElement), "le focus passe au nom de l'agent");
  await page.waitForTimeout(3400);
  check((await vus()) === ">extinction>eteint>demarre>arrive>" && (await agent("main-agent").getAttribute("data-etat")) === "libre", `tout s'enchaîne une seule fois : ${await vus()}`);
  await poser("main-agent", { etat: "travaille" });
  await poser("main-agent", { etat: "libre" });
  await page.waitForTimeout(200);
  check((await vus()).endsWith("arrive>"), "un tour de travail ne rejoue pas l'arrivée");

  await poser("work-3", { etat: "eteint" });
  await page.waitForTimeout(150);
  const reste = (await agent("work-3").count()) === 1 && (await courant("work-3")) === "extinction";
  await agent("work-3").waitFor({ state: "detached" });
  check(reste, "un agent de travail s'éteint de même, puis quitte la liste");

  // Un refus : la ligne redevient éteinte, et le dit.
  await poser("main-agent", { etat: "eteint" });
  await agent("main-agent").locator('[data-action="rallumer"]').waitFor();
  await page.evaluate(() => (window.berliozDepart.refus = { "agent.rallumer": "The folder is gone." }));
  await agent("main-agent").locator('[data-action="rallumer"]').click();
  await page.locator('.v2-bandeau[role="alert"]').waitFor();
  check((await courant("main-agent")) === "eteint" && /folder is gone/.test(await page.locator('.v2-bandeau[role="alert"]').innerText()), "rallumage refusé : la ligne s'éteint, le bandeau dit pourquoi");

  // Il demande quelque chose avant d'être prêt.
  await poser("main-agent", { etat: "demarre" });
  await suivre("main-agent");
  await poser("main-agent", { etat: "t-attend", question: "Answer in the terminal" });
  await page.waitForTimeout(200);
  check((await vus()) === "demarre>" && (await agent("main-agent").locator('[data-action="repondre"]').count()) === 1, "« Waiting for you » arrête l'animation, sans arrivée");

  // La ligne qui s'allume ne change pas de place, souris ailleurs : un geste sur la liste en tient déjà l'ordre.
  await ouvrir();
  await page.mouse.move(700, 5);
  const ordre = () => page.locator("[data-agent]:not([data-sous])").evaluateAll((l) => l.map((e) => e.dataset.agent).join());
  for (const [nom, avant, apres] of [["main-agent", "eteint", "libre"], ["report-1", "interrompu", "interrompu"]]) {
    await poser(nom, { etat: avant });
    await page.waitForTimeout(800);
    const places = [await ordre()];
    for (const etat of ["demarre", apres]) {
      await poser(nom, { etat });
      await page.waitForTimeout(300);
      places.push(await ordre());
    }
    check(new Set(places).size === 1, `${nom} : ${avant}, puis en route, puis ${apres}, la liste ne bouge pas (${[...new Set(places)].join(" | ")})`);
  }

  // --- les équipiers ---
  await ouvrir();
  const compte = () => page.locator("header").first().innerText().then((t) => /(\d+)\s*on/i.exec(t)?.[1]);
  const allumes = await compte();
  const pli = agent("shop-5").locator('[data-action="plier"]');
  check((await pli.getAttribute("aria-label")) === "Hide the teammates of shop-5" && (await pli.getAttribute("aria-expanded")) === "true", "dépliés par défaut, avec un bouton qui dit ce qu'il fait");
  await pli.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(450);
  const resume = page.locator('[data-resume="shop-5"]');
  check((await resume.count()) === 1 && (await page.locator("[data-sous]").count()) === 0 && /2 teammates/i.test(await resume.innerText()) && /1 working/i.test(await resume.innerText()), `repliés au clavier : ${(await resume.innerText()).replace(/\s+/g, " ")}`);
  check((await pli.evaluate((e) => e === document.activeElement)) && (await pli.getAttribute("aria-label")) === "Show the teammates of shop-5" && (await pli.getAttribute("aria-expanded")) === "false", "le focus ne bouge pas, et le bouton dit l'inverse");
  check(allumes === "7" && (await compte()) === allumes, `le compte de la barre du haut ne change pas (${await compte()})`);
  if (sabotage === "plier") await page.evaluate(() => localStorage.clear());
  await page.reload();
  await agent("shop-5").waitFor();
  check((await resume.count()) === 1, "fenêtre rechargée, ils restent repliés");
  await poser("shop-5.designer-1", { etat: "t-attend", question: "Permission needed: Write (cart-2.html)" });
  await agent("shop-5.designer-1").waitFor();
  check((await agent("shop-5.designer-1").locator('[data-action="repondre"]').count()) === 1 && /1 teammate\b/i.test(await resume.innerText()) && (await agent("shop-5.reviewer-1").count()) === 0, "celui qui attend l'utilisateur reste visible, et la ligne ne compte que les autres");
  await pli.click();
  await page.waitForTimeout(450);
  check((await page.locator("[data-sous]").count()) === 2 && (await resume.count()) === 0, "dépliés de nouveau");
  for (const width of [1440, 1024, 820, 500]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const ecart = await page.evaluate(() => {
      const c = document.querySelector('[data-action="plier"]').getBoundingClientRect();
      const a = document.querySelector("[data-sous] [data-avatar]").getBoundingClientRect();
      return { milieu: Math.abs(c.top + c.height / 2 - (a.top + a.height / 2)), avant: a.left - c.right };
    });
    check(ecart.milieu <= 3 && ecart.avant >= 2, `à ${width} px, la case est au niveau du premier équipier, sans le toucher (${JSON.stringify(ecart)})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // --- la lecture en cours ---
  await ouvrir(() => ({ jour: () => ({ agenda: { connecte: true, lu: null, erreur: null, evenements: [] }, emails: { connecte: true, lu: null, erreur: null, compte: null, non_lus: null, derniers: [] } }) }));
  const lecture = page.locator('[data-en-lecture="agenda"]');
  await lecture.waitFor();
  check((await lecture.getAttribute("aria-busy")) === "true" && (await lecture.innerText()).trim() === "Reading" && /v2-curseur-1/.test(await bouge("[data-en-lecture]")), "la lecture se voit, et se dit à un lecteur d'écran");
  const arriver = (titre) => page.evaluate((t) => { const d = new Date().toISOString(); window.berliozExemple.poserJour({ agenda: { connecte: true, lu: d, erreur: null, evenements: [{ debut: d, fin: d, titre: t, lieu: null, journee: false }] } }); }, titre);
  if (sabotage !== "lire") await arriver("First");
  const devoile = await page.locator("[data-devoile]").waitFor({ timeout: 2000 }).then(() => true, () => false);
  check(devoile && (await lecture.count()) === 0, "lue, ses lignes se découvrent");
  await page.waitForTimeout(1000);
  if (sabotage !== "lire") await arriver("Second");
  if (sabotage !== "lire") await page.locator('[data-creneau="Second"]').waitFor();
  check((await page.locator("[data-devoile]").count()) === 0, "une relecture ne rejoue rien");

  // --- les erreurs de la journée ---
  await ouvrir(() => ({ jour: (j) => ({ agenda: { ...j.agenda, erreur: "The calendar isn't answering.", erreur_code: "injoignable" }, emails: { connecte: true, lu: null, erreur: "The mail server refused the sign-in.", erreur_code: "refuse", compte: null, non_lus: null, derniers: [] } }) }));
  const jour = page.getByLabel("Today", { exact: true });
  await jour.getByRole("alert").first().waitFor();
  check(/^Not updated since \d\d:\d\d\.\s+Retry$/i.test((await jour.getByRole("alert").first().innerText()).trim()) && (await page.locator("[data-creneau]").count()) > 0, `agenda injoignable : depuis quand, et un bouton (${(await jour.getByRole("alert").first().innerText()).replace(/\s+/g, " ")})`);
  if (sabotage === "relire") await page.evaluate(() => (window.berliozDepart.relu = false));
  await page.locator('[data-action="reessayer"]').click();
  await page.waitForTimeout(500);
  check((await page.locator('[data-action="reessayer"]').count()) === 0, "« Retry » relit, et l'erreur s'en va");
  check(/^Sign-in refused\./.test(await page.locator('.v2-jour-erreur:has([data-action="reconnecter"])').innerText()), "accès refusé : réessayer n'est pas proposé");
  await page.locator('[data-action="reconnecter"]').click();
  await page.locator('[data-branchement="emails"]').waitFor();
  check(true, "« Reconnect » mène aux comptes");

  // --- un fichier abîmé ---
  await ouvrir(() => ({ abimes: [{ quoi: "agent", nom: "shop-6", fichier: "/home/example/Berlioz/agents/shop-6/agent.json", message: "shop-6 is missing: its file is damaged." }] }));
  const bandeau = page.locator("[data-abimes]");
  await poser("main-agent", { etat: "eteint" });
  await bandeau.locator('[data-action="reparer"]').click();
  await bandeau.locator('[data-action="allumer-principal"]').waitFor();
  check(/main is off\./.test(await bandeau.innerText()), "agent principal éteint : le refus prend la place du bouton, et l'allume");
  await bandeau.locator('[data-action="allumer-principal"]').click();
  await agent("main-agent").and(page.locator('[data-etat="libre"]')).waitFor();
  if (sabotage === "reparer") await page.evaluate(() => (window.berliozDepart.muets = ["fichier.reparer"]));
  await bandeau.locator('[data-action="reparer"]').click();
  await page.waitForTimeout(300);
  check(/Asked main to repair it\./.test(await bandeau.innerText()) && !/repaired/i.test(await bandeau.innerText()), "allumé, la demande part : « asked », jamais « repaired »");
  await bandeau.locator('[data-action="voir-fichier"]').click();
  await page.getByText('"nom": "shop-6"').waitFor();
  check(true, "« Show the file » le montre tel quel");
  const voir = async (plus) => {
    await page.locator(".v2-lecture").getByRole("button", { name: "Close" }).click();
    await page.evaluate((p) => Object.assign(window.berliozDepart, p), plus);
    await bandeau.locator('[data-action="voir-fichier"]').click();
    await page.locator(".v2-lecture .v2-vide").waitFor();
    return page.locator(".v2-lecture .v2-vide").innerText();
  };
  check((await voir({ abime: "" })) === "This file is empty.", "vide, il se dit vide, pas en erreur");
  check((await voir({ refus: { "fichier.lire": "This file isn't text. Open it in another program." } })).startsWith("This file isn't text."), "illisible, la phrase du service");

  // --- les notes abîmées ---
  await ouvrir(() => ({ refus: { "notes.lister": "Notes aren't available: their file is damaged." }, abimes: [{ quoi: "notes", nom: "notes", fichier: "/home/example/Berlioz/notes.json", message: "Notes aren't available: their file is damaged." }] }));
  const notes = page.getByLabel("Notes", { exact: true });
  await notes.locator('[data-action="reparer"]').click();
  await notes.locator("[data-reparation]").waitFor();
  check((await bandeau.count()) === 0 && /Notes aren't available\./.test(await notes.innerText()), "les notes abîmées se disent chez elles, sans bandeau");
  if (sabotage !== "notes") await page.evaluate(() => (window.berliozDepart.refus = {}));
  await poser("main-agent", { etat: "libre" });
  await page.waitForTimeout(400);
  check((await page.locator("[data-note]").count()) === 3 && !/aren't available/.test(await notes.innerText()), "l'agent principal a fini son tour : elles reviennent seules");

  // Abîmées pendant que la fenêtre est ouverte, une note en cours de frappe : dites aussitôt, sans rechargement.
  const ABIMEES = { quoi: "notes", nom: "notes", fichier: "/home/example/Berlioz/notes.json", message: "Notes aren't available: their file is damaged." };
  const annoncer = (a) => page.evaluate((x) => window.berliozExemple.annoncer("fichier.abime", x), a);
  await ouvrir();
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByLabel("Text of the note").fill("Call the bank");
  if (sabotage !== "annonce") await annoncer(ABIMEES);
  await page.waitForTimeout(300);
  check((await page.locator("[data-note], .v2-composeur").count()) === 0 && /Notes aren't available\./.test(await notes.innerText()) && (await notes.locator('[data-action="reparer"]').count()) === 1, "abîmées fenêtre ouverte : le bloc le dit aussitôt, avec son bouton");
  if (sabotage !== "annonce") {
    await notes.locator('[data-action="reparer"]').click();
    await notes.locator("[data-reparation]").waitFor();
    await poser("main-agent", { etat: "libre" });
    await page.locator("[data-note]").first().waitFor();
    check((await page.getByLabel("Text of the note").inputValue()) === "Call the bank", "revenues, la note en cours de frappe est encore là");
  }

  // Le nom le plus long que le service accepte, 40 lettres : aucun bouton ne sort de son bloc.
  await ouvrir(() => ({ agents: (l) => l.map((a) => (a.type === "principal" ? { ...a, nom_affiche: "The-one-who-follows-all-of-my-missions-ok" } : a)) }));
  if (sabotage === "nom") await page.addStyleTag({ content: ".v2-regler { white-space: nowrap !important; max-width: none !important; }" });
  await annoncer(ABIMEES);
  await annoncer({ quoi: "automatisation", nom: "morning", fichier: "/home/example/Berlioz/automatisations/morning.json", message: "Damaged." });
  await page.locator('[data-abimes] [data-action="reparer"]').waitFor();
  for (const largeur of [1440, 1280, 1024, 960, 720]) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.waitForTimeout(100);
    const sortis = await page.evaluate(() => [...document.querySelectorAll('[data-action="reparer"]')].filter((b) => b.checkVisibility()).map((b) => {
      const r = b.getBoundingClientRect(), c = (b.closest('[aria-label="Notes"]') ?? b.closest("[data-abimes]")).getBoundingClientRect();
      return r.left >= c.left && r.right <= c.right && r.bottom <= c.bottom && /MISSIONS-OK TO REPAIR IT/i.test(b.innerText.replace(/\s+/g, " "));
    }));
    check(sortis.length === (largeur > 860 ? 2 : 1) && sortis.every(Boolean), `un nom de 40 lettres à ${largeur} px : ${sortis.length} bouton(s), ${sortis.filter((x) => !x).length} hors de son bloc`);
    const cartes = await page.locator(".rk-ciel-carte").evaluateAll((l) => l.filter((e) => e.checkVisibility()).map((e) => Math.round(e.getBoundingClientRect().height)));
    check(new Set(cartes).size <= 1, `et les cartes du jour gardent la même hauteur (${cartes.join(" et ") || "cachées"})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // --- les alertes et leur bouton ---
  await ouvrir();
  const alerte = page.locator("[data-alerte]");
  const suite = async (geste, phrase, mot) => {
    await geste();
    await alerte.waitFor();
    const dit = (await alerte.locator("p").innerText()).trim();
    const bouton = (await alerte.locator('[data-action="suivre-alerte"]').innerText()).toLowerCase();
    check(dit === phrase && bouton === mot, `${dit} [${bouton}]`);
    await alerte.locator('[data-action="suivre-alerte"]').click();
  };
  const alerter = (nom, type, plus = {}) => () => page.evaluate((a) => window.berliozExemple.alerter(...a), [nom, type, plus]);
  await suite(alerter("app-1", "compte-rendu-incomplet", { manque: ["Ce qui reste"] }), "app-1 didn't finish its report.", "open app-1");
  await page.locator('[data-fiche="app-1"] [role="tab"][aria-selected="true"]', { hasText: /mission/i }).waitFor();
  check((await alerte.count()) === 0, "elle ouvre la mission, et s'en va");
  await page.locator('[data-fiche="app-1"] [data-fermer]').click();
  await suite(alerter("main-agent", "message-non-remis"), "A message from Berlioz didn't reach main.", "open main");
  await page.locator('[data-fiche="main-agent"] [data-fermer]').click();
  await poser("app-1", { etat: "t-attend", question: "Trust this folder?" });
  await suite(alerter("app-1", "bloque-au-depart"), "app-1 needs an answer to start.", "answer");
  await page.locator('[data-fiche="app-1"] [role="tab"][aria-selected="true"]', { hasText: /terminal/i }).waitFor();
  await alerter("app-1", "bloque-au-depart")();
  await alerte.waitFor();
  await poser("app-1", { etat: "travaille" });
  await alerte.waitFor({ state: "detached" });
  check(true, "répondu, l'alerte s'en va seule");

  // --- moins d'animations ---
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ouvrir();
  await suivre("main-agent");
  await poser("main-agent", { etat: "demarre" });
  await page.waitForTimeout(150);
  check((await bouge(".v2-lignes")) === "", `rien ne bouge en démarrant : ${await bouge(".v2-lignes")}`);
  await poser("main-agent", { etat: "libre" });
  await poser("main-agent", { etat: "eteint" });
  await page.waitForTimeout(100);
  check((await courant("main-agent")) === "eteint" && !(await vus()).includes("extinction"), `éteint d'un coup : ${await vus()}`);
  await agent("shop-5").locator('[data-action="plier"]').click();
  check((await page.locator("[data-resume]").count()) === 1 && (await page.locator("[data-sous]").count()) === 0, "et replié d'un coup");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" ; ")}`);
} finally {
  await s.close();
}
done();
