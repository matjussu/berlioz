// Copier et coller dans le terminal, sur les données d'exemple. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/presse-papiers.verif.mjs`.
// Falsification : `BERLIOZ_SABOTAGE=<nom>` retire un point du terminal servi, et le scénario doit rougir.
import { launchPage, makeCheck } from "./kit.mjs";

// Sans écran, le navigateur a son presse-papiers à lui : celui de la machine n'est ni lu ni écrit.
delete process.env.DISPLAY;
delete process.env.WAYLAND_DISPLAY;

const BASE = process.env.BASE ?? "http://localhost:1421";
const SABOTAGES = {
  osc52: ["registerOscHandler(52", "registerOscHandler(9952"],
  rejeu: ["ecoute && document.hasFocus()", "document.hasFocus()"],
  focus: ["ecoute && document.hasFocus()", "ecoute"],
  invalide: [/catch \{\s*return "";/, "catch { return donnees;"],
  vide: ["if (texte) navigator", "if (true) navigator"],
  coller: ["if (!MAC &&", "if (false &&"],
  mac: ["if (!MAC &&", "if ("],
  image: ['startsWith("image/")', 'startsWith("rien/")'],
  selection: [" && term.hasSelection()", ""],
  option: ["macOptionClickForcesSelection: true", "macOptionClickForcesSelection: false"],
};
const sabotage = process.env.BERLIOZ_SABOTAGE;
if (sabotage && !SABOTAGES[sabotage]) throw new Error(`sabotage inconnu : ${sabotage}`);
const { check, done } = makeCheck();

const osc = (charge) => `\x1b]52;c;${charge}\x07`;
const base64 = (texte) => Buffer.from(texte).toString("base64");

async function ouvrir({ mac = false } = {}) {
  const s = await launchPage({ device: "desktop" });
  const { page } = s;
  page.setDefaultTimeout(5000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE).origin });
  let retire = !sabotage;
  if (sabotage) await page.route(/\/src\/v2\/Terminal\.tsx/, async (route) => {
    const reponse = await route.fetch();
    const avant = await reponse.text();
    const apres = avant.replace(...SABOTAGES[sabotage]);
    retire = apres !== avant;
    await route.fulfill({ response: reponse, body: apres });
  });
  await page.addInitScript(({ mac, rejoue }) => {
    if (mac) Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
    window.berliozDepart = { frappes: [], terminal: () => `une ligne\r\n${rejoue}tampon rejoué\r\n` };
  }, { mac, rejoue: osc(base64("vieille copie")) });
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.evaluate(() => navigator.clipboard.writeText("avant"));
  await page.locator('[data-agent="shop-5"] button').first().click();
  await page.locator(".xterm-helper-textarea:focus").waitFor({ state: "attached" });
  await page.locator(".xterm-rows", { hasText: "tampon rejoué" }).waitFor();
  if (!retire) throw new Error(`le sabotage « ${sabotage} » n'a rien retiré`);
  let n = 0;
  return {
    ...s,
    erreurs,
    /** L'agent écrit dans son terminal : on attend que ce soit à l'écran, puis que la copie ait pu se faire. */
    async ecrire(donnees) {
      const marque = `marque${++n}.`;
      await page.evaluate((d) => window.berliozExemple.annoncer("terminal.sortie", { nom: "shop-5", donnees: d }), `${donnees}${marque}\r\n`);
      await page.locator(".xterm-rows", { hasText: marque }).waitFor();
      await page.waitForTimeout(150);
    },
    copie: () => page.evaluate(() => navigator.clipboard.readText()),
    poser: (texte) => page.evaluate((t) => navigator.clipboard.writeText(t), texte),
    async frappes(touche) {
      await page.evaluate(() => (window.berliozDepart.frappes.length = 0));
      await page.keyboard.press(touche);
      await page.waitForTimeout(200);
      return page.evaluate(() => window.berliozDepart.frappes.join(""));
    },
    /** Glisser sur la première ligne du terminal, une touche tenue. */
    async glisser(touche) {
      const b = await page.locator(".xterm-screen").boundingBox();
      await page.keyboard.down(touche);
      await page.mouse.move(b.x + 2, b.y + 6);
      await page.mouse.down();
      await page.mouse.move(b.x + 120, b.y + 6, { steps: 6 });
      await page.mouse.up();
      await page.keyboard.up(touche);
      return page.locator(".xterm-selection > div").count();
    },
  };
}

const t = await ouvrir();
try {
  check((await t.copie()) === "avant", `le tampon rejoué ne refait pas une vieille copie (${await t.copie()})`);

  await t.ecrire(osc(base64("copié par l'agent : été")));
  check((await t.copie()) === "copié par l'agent : été", `OSC 52 arrive dans le presse-papiers, accents compris (${await t.copie()})`);

  await t.poser("avant");
  await t.page.evaluate(() => (window.berliozDepart.frappes.length = 0));
  await t.ecrire(osc("?"));
  const rendu = await t.page.evaluate(() => window.berliozDepart.frappes.join(""));
  check((await t.copie()) === "avant" && rendu === "", "un agent qui demande à lire le presse-papiers n'obtient rien");
  await t.ecrire(osc("pas du base64 !"));
  await t.ecrire(osc("/w=="));
  check((await t.copie()) === "avant", `une copie illisible n'écrit rien, et le terminal continue (${await t.copie()})`);
  await t.ecrire(osc(""));
  check((await t.copie()) === "avant", `une copie vide n'efface rien (${await t.copie()})`);

  await t.page.evaluate(() => (document.hasFocus = () => false));
  await t.ecrire(osc(base64("copie sans focus")));
  await t.page.evaluate(() => delete document.hasFocus);
  check((await t.copie()) === "avant", `une page sans focus n'écrit rien (${await t.copie()})`);

  await t.poser("collé au clavier");
  const colle = await t.frappes("Control+v");
  check(colle === "collé au clavier", `Ctrl+V colle le texte (${JSON.stringify(colle)})`);

  await t.page.evaluate(async () => {
    const toile = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
    toile.getContext("2d").fillRect(0, 0, 4, 4);
    const image = await new Promise((r) => toile.toBlob(r, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
  });
  const image = await t.frappes("Control+v");
  check(image === "\x16", `Ctrl+V sur une image envoie la touche à Claude Code (${JSON.stringify(image)})`);

  await t.poser("avant");
  await t.page.evaluate(() => addEventListener("keydown", (e) => e.code === "KeyC" && (window.retenue = e.defaultPrevented)));
  await t.frappes("Control+Shift+C");
  const retenue = await t.page.evaluate(() => window.retenue);
  check((await t.copie()) === "avant" && retenue === false, `Ctrl+Maj+C sans sélection n'écrase rien et laisse passer la touche (${await t.copie()}, retenue : ${retenue})`);

  // L'agent prend la souris, comme Claude Code en plein écran.
  await t.ecrire("\x1b[?1002h\x1b[?1006h");
  check((await t.glisser("Shift")) > 0, "souris prise par l'agent : Maj et glisser sélectionnent");
  await t.frappes("Control+Shift+C");
  check((await t.copie()).startsWith("une ligne"), `Ctrl+Maj+C copie la sélection (${JSON.stringify(await t.copie())})`);
  check(t.erreurs.length === 0, `aucune erreur dans la page (${t.erreurs[0] ?? 0})`);
} finally {
  await t.close();
}

const m = await ouvrir({ mac: true });
try {
  await m.ecrire("\x1b[?1002h\x1b[?1006h");
  check((await m.glisser("Alt")) > 0, "Mac, souris prise par l'agent : Option et glisser sélectionnent");
  const touche = await m.frappes("Control+v");
  check(touche === "\x16", `Mac : Ctrl+V reste à Claude Code (${JSON.stringify(touche)})`);
} finally {
  await m.close();
}
done();
