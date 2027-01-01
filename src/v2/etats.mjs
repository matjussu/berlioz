// Une image par état d'un écran, sur les données d'exemple, et `etats.md` qui dit ce que chacune montre :
//   VERIFY_KIT=<dossier du harnais> pnpm etats:v2 accueil [--sortie <dossier>] [--seul <nom>]
// Les états d'un écran s'écrivent dans etats/<ecran>.mjs. Rien ne va dans le dépôt.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { francais } from "./francais.mjs";
import { atelier, dossierNeuf } from "./photo.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { sortie: { type: "string" }, seul: { type: "string" } } });
const ecrans = fs.readdirSync(new URL("./etats/", import.meta.url)).map((f) => path.basename(f, ".mjs"));
const [ecran] = positionals;
if (!ecrans.includes(ecran)) {
  console.error(`Quel écran ? ${ecrans.join(", ")}`);
  process.exit(2);
}
const { etats, manques, titre, note, partout = [] } = await import(`./etats/${ecran}.mjs`);
const sortie = path.resolve(values.sortie ?? path.join(os.tmpdir(), "berlioz-etats", ecran));

const VARIANTES = { sombre: { sombre: true }, "1024x720": { largeur: 1024, hauteur: 720 }, "1024x720-sombre": { largeur: 1024, hauteur: 720, sombre: true } };
const texte = [`# ${titre} : tous les états`, "", "Données d'exemple, à une date et une heure fixes. 1440 x 900 en clair, sauf mention.", ...(note ? ["", note] : [])];
const vues = new Map();
const rates = [];
let n = 0, prises = 0;

await atelier(async (photographier) => {
  if (values.seul) fs.mkdirSync(sortie, { recursive: true });
  else dossierNeuf(sortie);
  for (const { famille, renvoi, nom, montre, vrai, voir, variantes = partout, ...image } of etats) {
    if (famille) {
      texte.push("", `## ${famille}`, "");
      if (renvoi) texte.push(`- (${renvoi})`);
      continue;
    }
    const numero = String((n += 1)).padStart(2, "0");
    const fichiers = [];
    for (const v of ["", ...variantes]) {
      const fichier = `${numero}-${nom}${v && `-${v}`}.png`;
      fichiers.push(`\`${fichier}\``);
      if (values.seul && values.seul !== nom) continue;
      try {
        const vue = await photographier(path.join(sortie, fichier), {
          ...image,
          ...VARIANTES[v],
          // L'image ne vaut que si l'état y est : présent, et dans le cadre.
          controler: async (page) => {
            await image.controler?.(page);
            const la = page.locator(voir).first();
            await la.waitFor();
            const { height } = page.viewportSize();
            const { y } = await la.boundingBox();
            if (!v && y >= height) throw new Error(`${voir} est hors du cadre (à ${Math.round(y)} px)`);
            // Falsification : un seul mot français, dans une infobulle, et chaque image est refusée.
            if (process.env.BERLIOZ_SABOTAGE === "francais") await page.evaluate(() => (document.querySelector("main").title = "Fermer"));
            // Tout ce qui se lit ou s'entend est en anglais (textes.test.mjs ne voit que le code).
            const lus = await page.evaluate(() => [...document.body.innerText.split("\n"), ...[...document.querySelectorAll("*")].flatMap((e) => ["aria-label", "title", "placeholder", "alt"].map((a) => e.getAttribute(a) ?? ""))]);
            const restes = [...new Set(lus.filter(francais))];
            if (restes.length) throw new Error(`en français : ${restes.join(" | ")}`);
          },
        });
        const empreinte = createHash("sha256").update(vue).digest("hex");
        if (vues.has(empreinte)) throw new Error(`même image que ${vues.get(empreinte)} : l'état ne se voit pas`);
        vues.set(empreinte, fichier);
      } catch (e) {
        rates.push(`${fichier} : ${e.message.split("\n").slice(0, 3).join(" ")}`);
        fs.rmSync(path.join(sortie, fichier), { force: true });
        continue;
      }
      prises += 1;
      console.log(fichier);
    }
    texte.push(`- ${fichiers.join(", ")} : ${montre} **En vrai.** ${vrai}`);
  }
});
if (manques.length) texte.push("", "## Prévu ou demandé, absent de la fenêtre", "", ...manques.map((m) => `- ${m}`));
if (!values.seul) fs.writeFileSync(path.join(sortie, "etats.md"), `${texte.join("\n")}\n`);
console.log(`${prises} image(s), ${n} état(s) dans ${sortie}`);
if (rates.length) {
  console.error(`${rates.length} échec(s) :\n${rates.join("\n")}`);
  process.exitCode = 1;
}
