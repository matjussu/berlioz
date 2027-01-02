// Vérifie qu'une fiche ouverte laisse à chaque page sa pleine largeur, sans texte écrit à la verticale, à
// 1024 px, et qu'elle se ferme en allant aux projets ou aux réglages ; que la barre du haut garde ses deux
// quotas entiers jusqu'à 720 px, et que l'erreur du jour tient sur une ligne, sur les données d'exemple.
// Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/etroit.verif.mjs`.
// Falsifications : BERLIOZ_SABOTAGE=jauges (les jauges ne se replient pas), erreur (le bouton reste à côté).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
/** Les textes dont une ligne ne porte que trois caractères ou moins, sur trois lignes ou plus. */
const debout = () => {
  const pris = [];
  let lus = 0;
  const tour = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  for (let n = tour.nextNode(); n; n = tour.nextNode()) {
    const texte = n.data.trim();
    if (!texte || !n.parentElement.checkVisibility() || n.parentElement.closest(".sr-only")) continue;
    lus += 1;
    const plage = document.createRange();
    plage.selectNodeContents(n);
    const lignes = new Set([...plage.getClientRects()].map((r) => Math.round(r.top))).size;
    if (lignes >= 3 && texte.length / lignes <= 3) pris.push(`« ${texte} » sur ${lignes} lignes`);
  }
  return { lus, pris };
};
try {
  /** Le nom, les clics qui y mènent, ce qui doit y être, et les fiches qui restent ouvertes. */
  const PAGES = [
    ["accueil", [], "[data-agent]", 1],
    ["planning", ['[data-page="planning"]'], "[data-planning]", 1],
    ["graphe", ['[data-page="graphe"]'], ".v2-carte", 1],
    ["projets", ['[data-page="projets"]'], "button[data-projet]", 0],
    ["page d'un projet", ['[data-page="projets"]', 'button[data-projet="shop"]'], "[data-mission]", 0],
    ["fiche ouverte depuis un projet", ['[data-page="projets"]', 'button[data-projet="shop"]', '[data-mission="shop-5"]'], "[data-fiche]", 1],
    ["retour à la liste des projets", ['[data-page="projets"]', 'button[data-projet="shop"]', '[data-mission="shop-5"]', '[data-action="liste-projets"]'], "button[data-projet]", 0],
    ["réglages", ['[data-page="reglages"]'], "[data-lien]", 0],
    ["automatisations", ['[data-page="reglages"]', '[data-onglet="automatisations"]', '[data-automatisation="dependencies"] [data-action="modifier"]'], "[data-correction]", 0],
    ["comptes", ['[data-page="reglages"]', '[data-onglet="comptes"]'], "[data-branchement]", 0],
  ];
  const sabotage = process.env.BERLIOZ_SABOTAGE;
  const barre = await s.page.context().newPage();
  barre.setDefaultTimeout(8000);
  // Le pire cas : deux quotas à trois chiffres, et l'agenda qui ne répond plus.
  await barre.addInitScript(() => {
    window.berliozDepart = {
      agents: (l) => l.map((a) => (a.jauge ? { ...a, jauge: { ...a.jauge, quota: { cinq_heures_pct: 100, semaine_pct: 100 } } } : a)),
      jour: (j) => ({ ...j, agenda: { ...j.agenda, lu: new Date(Date.now() - 95 * 60000).toISOString(), erreur: "No answer.", erreur_code: "injoignable" } }),
    };
  });
  await barre.setViewportSize({ width: 1280, height: 720 });
  await barre.goto(`${BASE}/v2.html?exemple#accueil`);
  await barre.locator('[data-action="reessayer"]').waitFor();
  await barre.evaluate(() => document.fonts.ready);
  if (sabotage === "jauges") await barre.addStyleTag({ content: ".v2-quota .v2-jauge { display: inline-block !important; width: 74px !important; } .v2-quotas { flex-direction: row !important; }" });
  if (sabotage === "erreur") await barre.addStyleTag({ content: ".v2-accueil .rk-ciel-vide.v2-jour-erreur { flex-direction: row !important; }" });
  // Chaque palier, des deux côtés, et les largeurs courantes.
  for (const largeur of [1280, 1279, 1100, 1099, 1024, 1023, 960, 920, 919, 820, 800, 799, 720]) {
    await barre.setViewportSize({ width: largeur, height: 720 });
    await barre.waitForTimeout(100);
    const { textes, coupes } = await barre.evaluate(() => {
      const entete = document.querySelector("header");
      const zone = document.querySelector(".v2-quotas").getBoundingClientRect();
      const pieces = [...document.querySelectorAll(".v2-quota, .v2-quota *")].filter((e) => e.checkVisibility() && !e.closest("i"));
      const hors = (r, b) => r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
      const reste = [...entete.children].filter((e) => hors(e.getBoundingClientRect(), entete.getBoundingClientRect()));
      return { textes: [...document.querySelectorAll(".v2-quota")].map((e) => e.innerText.replace(/\s+/g, " ").trim().toLowerCase()).join(", "), coupes: pieces.filter((e) => hors(e.getBoundingClientRect(), zone)).length + reste.length };
    });
    check(textes === "5 h 100%, week 100%" && coupes === 0, `barre à ${largeur} px : « ${textes} », ${coupes} élément coupé`);
  }
  const LARGEURS = [1440, 1280, 1024, 960];
  const haut = () => barre.locator("[data-agent]").first().evaluate((e) => e.getBoundingClientRect().top);
  const hauts = [];
  for (const largeur of LARGEURS) {
    await barre.setViewportSize({ width: largeur, height: 720 });
    await barre.waitForTimeout(100);
    const lignes = await barre.locator('.v2-jour-erreur > span').evaluateAll((l) => l.map((e) => {
      const plage = document.createRange();
      plage.selectNodeContents(e);
      return new Set([...plage.getClientRects()].map((r) => Math.round(r.top))).size;
    }));
    check(lignes.length === 1 && lignes[0] === 1, `erreur du jour à ${largeur} px : ${lignes.join()} ligne`);
    // Mesuré sur la place, pas sur la police : WebKit écrit plus large que Chromium.
    const { dessous, entiers, debord } = await barre.evaluate(() => {
      const r = (e) => e.getBoundingClientRect();
      const erreur = document.querySelector(".v2-jour-erreur"), bloc = erreur.closest("section"), liste = bloc.querySelector(".rk-ciel-creneaux");
      liste.scrollTop = 0;
      const bas = Math.min(r(bloc).bottom, r(liste).bottom);
      return {
        dessous: r(erreur.querySelector("button")).top >= r(erreur.querySelector("span")).bottom,
        entiers: [...liste.querySelectorAll("[data-creneau]")].filter((e) => r(e).top >= r(erreur).bottom - 1 && r(e).bottom <= bas + 1).length,
        debord: bloc.scrollHeight - bloc.clientHeight,
      };
    });
    check(dessous && entiers >= 2 && debord === 0, `erreur du jour à ${largeur} px : bouton ${dessous ? "dessous" : "à côté"}, ${entiers} rendez-vous entiers, ${debord} px de trop`);
    hauts.push(await haut());
  }
  await barre.locator('[data-action="reessayer"]').click();
  await barre.locator(".v2-jour-erreur").waitFor({ state: "detached" });
  for (const [i, largeur] of LARGEURS.entries()) {
    await barre.setViewportSize({ width: largeur, height: 720 });
    await barre.waitForTimeout(100);
    check((await haut()) === hauts[i], `à ${largeur} px, l'erreur ne pousse pas la liste (${hauts[i]} puis ${await haut()})`);
  }
  await barre.close();

  for (const [nom, clics, pret, fiches] of PAGES) {
    const page = await s.page.context().newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1024, height: 720 });
    // La fiche s'ouvre par l'accueil ; le planning et le graphe la gardent.
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${BASE}/v2.html?exemple#accueil`);
    await page.locator('[data-agent="shop-5"] button').first().click();
    await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
    // Un clic du programme : la fiche peut couvrir ce bouton, et c'est la page qu'on regarde.
    for (const c of clics) await page.locator(c).first().evaluate((e) => e.click());
    await page.locator(pret).first().waitFor();
    await page.waitForTimeout(400);
    const { lus, pris } = await page.evaluate(debout);
    const large = await page.locator("main").evaluate((e) => e.getBoundingClientRect().width);
    check(large === 1024, `${nom} : pleine largeur (${large} px)`);
    const restees = await page.locator("[data-fiche]").count();
    check(restees === fiches, `${nom} : ${fiches ? "la fiche est ouverte" : "la fiche s'est fermée"} (${restees})`);
    check(lus > 3 && pris.length === 0, `${nom} : ${lus} textes, ${pris.join(" ; ") || "aucun à la verticale"}`);
    await page.close();
  }
} finally {
  await s.close();
}
done();
