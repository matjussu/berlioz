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
  coque: ['invoke("lire_image")', 'invoke("rien")'],
  types: ["e.clipboardData.types.length ? null", "true ? null"],
  taille: ["image.size > IMAGE_MAX", "false"],
  entree: ["refColle.current && donnees", "false && donnees"],
  selection: [" && term.hasSelection()", ""],
  option: ["macOptionClickForcesSelection: true", "macOptionClickForcesSelection: false"],
};
const sabotage = process.env.BERLIOZ_SABOTAGE;
if (sabotage && !SABOTAGES[sabotage]) throw new Error(`sabotage inconnu : ${sabotage}`);
const { check, done } = makeCheck();

const osc = (charge) => `\x1b]52;c;${charge}\x07`;
const base64 = (texte) => Buffer.from(texte).toString("base64");

async function ouvrir({ mac = false, coque = false } = {}) {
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
  await page.addInitScript(({ mac, coque, rejoue }) => {
    if (mac) Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
    // La coque ne connaît qu'une commande, sans argument (contrat, « Coller une image »).
    if (coque) window.__TAURI_INTERNALS__ = { invoke: async (...a) => { window.demandes = [...(window.demandes ?? []), a]; if (a[0] !== "lire_image") throw "command not found"; return window.lue(); } };
    window.berliozDepart = { frappes: [], images: [], terminal: () => `une ligne\r\n${rejoue}tampon rejoué\r\n` };
  }, { mac, coque, rejoue: osc(base64("vieille copie")) });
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
    images: () => page.evaluate(() => window.berliozDepart.images),
    avis: async () => ((await page.locator(".v2-avis").count()) ? page.locator(".v2-avis").innerText() : ""),
    /** Un collage fabriqué, pour choisir la taille du fichier. */
    async coller(taille, texte) {
      await page.evaluate(({ taille, texte }) => {
        window.berliozDepart.images.length = 0;
        const d = new DataTransfer();
        d.items.add(new File([new Uint8Array(taille)], "image.png", { type: "image/png" }));
        if (texte) d.setData("text/plain", texte);
        document.querySelector(".xterm-helper-textarea").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
      }, { taille, texte });
      await page.waitForTimeout(200);
    },
    /** Ce que WebKitGTK donne pour une image : un collage vide, sans type. */
    async collerVide(texte) {
      await page.evaluate((texte) => {
        const d = new DataTransfer();
        if (texte) d.setData("text/plain", texte);
        window.demandes = [];
        window.berliozDepart.images.length = window.berliozDepart.frappes.length = 0;
        document.querySelector(".xterm-helper-textarea").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
      }, texte);
      await page.waitForTimeout(200);
      return page.evaluate(() => ({ demandes: window.demandes, images: [...window.berliozDepart.images], frappes: window.berliozDepart.frappes.join("") }));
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

  const envoyee = await t.page.evaluate(async () => {
    const toile = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
    toile.getContext("2d").fillRect(0, 0, 4, 4);
    const image = await new Promise((r) => toile.toBlob(r, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
  });
  const touches = await t.frappes("Control+v");
  // Le navigateur réencode l'image en la copiant : on vérifie que c'est un PNG entier, sans préfixe.
  const images = await t.images();
  const octets = Buffer.from(images[0] ?? "", "base64");
  check(images.length === 1 && octets.subarray(1, 4).toString() === "PNG" && octets.subarray(-8, -4).toString() === "IEND" && touches === "", `Ctrl+V sur une image l'envoie au service, entière, et rien au terminal (${images.length} image, ${octets.length} octets, ${JSON.stringify(touches)})`);

  await t.coller(10 * 1024 * 1024 + 1);
  check(/too big: Berlioz takes up to 10 MB/.test(await t.avis()) && (await t.images()).length === 0, `une image trop lourde n'est pas envoyée, et la fenêtre le dit (${await t.avis()})`);
  await t.coller(10 * 1024 * 1024);
  await t.page.waitForFunction(() => window.berliozDepart.images.length === 1);
  check((await t.avis()) === "", "à la limite exacte, elle part, et l'avis d'avant s'efface");
  await t.coller(10, "du texte");
  check((await t.images()).length === 0, "une copie qui porte aussi du texte colle le texte, pas l'image");
  await t.page.evaluate(() => (window.berliozDepart.refus = { "image.coller": "A question or a menu is open in the terminal of shop-5. Answer it or close it, then paste the image again." }));
  await t.coller(10);
  await t.page.locator(".v2-avis").waitFor();
  check(/^A question or a menu is open in the terminal of shop-5\./.test(await t.avis()), "le refus du service se lit tel quel");
  await t.page.evaluate(() => (window.berliozDepart.refus = {}));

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

const a = await ouvrir();
try {
  await a.page.evaluate(() => (window.berliozDepart.muets = ["image.coller"]));
  await a.coller(10);
  await a.page.locator(".v2-terminal-colle").waitFor();
  const entree = await a.frappes("Enter");
  const lettre = await a.frappes("a");
  check(entree === "" && lettre === "a", `pendant l'envoi, l'attente se voit, on écrit, et Entrée ne part pas sans l'image (${JSON.stringify([entree, lettre])})`);
} finally {
  await a.close();
}

// La fenêtre native, avec une fausse coque.
const c = await ouvrir({ coque: true });
try {
  await c.page.evaluate(() => (window.lue = async () => "aW1hZ2U="));
  let r = await c.collerVide();
  check(JSON.stringify(r) === JSON.stringify({ demandes: [["lire_image"]], images: ["aW1hZ2U="], frappes: "" }), `fenêtre native : un collage vide demande l'image à la coque et l'envoie telle quelle (${JSON.stringify(r)})`);
  r = await c.collerVide("du texte");
  check(r.demandes.length === 0 && r.images.length === 0 && r.frappes === "du texte", `fenêtre native : un texte se colle sans rien demander à la coque (${JSON.stringify(r)})`);
  await c.page.evaluate(() => (window.lue = async () => null));
  r = await c.collerVide();
  check(r.demandes.length === 1 && r.images.length === 0 && (await c.avis()) === "" && (await c.page.locator(".v2-terminal-colle").count()) === 0, "fenêtre native : pas d'image, rien ne part et rien ne se dit");
  await c.page.evaluate(() => (window.lue = () => Promise.reject("Berlioz can't read this image. Copy it again, then paste it.")));
  await c.collerVide();
  check(/^Berlioz can't read this image\. Copy it again/.test(await c.avis()), `fenêtre native : le refus de la coque se lit tel quel (${await c.avis()})`);
  await c.page.evaluate(() => (window.lue = () => new Promise((ok) => (window.finir = ok))));
  await c.collerVide();
  await c.page.locator(".v2-terminal-colle").waitFor();
  const entree = await c.frappes("Enter");
  await c.page.evaluate(() => window.finir(null));
  await c.page.locator(".v2-terminal-colle").waitFor({ state: "detached" });
  check(entree === "" && (await c.frappes("Enter")) === "\r", "fenêtre native : l'attente se voit pendant la lecture, et Entrée revient après");
} finally {
  await c.close();
}

const m = await ouvrir({ mac: true, coque: true });
try {
  await m.ecrire("\x1b[?1002h\x1b[?1006h");
  check((await m.glisser("Alt")) > 0, "Mac, souris prise par l'agent : Option et glisser sélectionnent");
  check((await m.collerVide()).demandes.length === 0, "Mac : la coque ne lit pas d'image, on ne lui demande rien");
  const touche = await m.frappes("Control+v");
  check(touche === "\x16", `Mac : Ctrl+V reste à Claude Code (${JSON.stringify(touche)})`);
} finally {
  await m.close();
}
done();
