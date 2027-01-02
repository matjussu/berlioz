import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ecrireJson } from "../src/fichiers.mjs";
import { IMAGE_MAX, TAILLE_MAX, gestesLecture } from "../src/lecture.mjs";
import { gestesReglages } from "../src/reglages.mjs";
import { neuf } from "./faux.mjs";

function monterLecture() {
  const l = neuf();
  const projet = path.join(l.dossier, "projets", "essai");
  const b = path.join(projet, ".berlioz");
  const mission = path.join(b, "missions", "m1");
  for (const d of [mission, path.join(b, "artifacts", "sous")]) fs.mkdirSync(d, { recursive: true });
  ecrireJson(l.reglages, { projects_folder: path.dirname(projet) });
  const poser = (f, t = "bonjour") => { fs.writeFileSync(f, t); return f; };
  const signales = [];
  const capot = { fichiers: [] };
  const agents = { fiches: () => [{ mission: path.join(l.missions, "m2") }], decrire: async () => capot };
  fs.mkdirSync(path.join(l.missions, "m2"));
  ecrireJson(path.join(mission, "facts.json"), { ouverte: "2026-12-29T10:00:00+01:00" });
  const g = gestesLecture({ lieux: l, agents, abimes: () => signales.map((fichier) => ({ fichier })) });
  return { signales, l, projet, b, mission, poser, capot, g, lire: (chemin) => g["fichier.lire"]({ chemin }) };
}

test("fichier.lire : ce que Berlioz a designe, et rien d'autre", async () => {
  const m = monterLecture();
  const { poser, projet, b } = m;
  const claude = poser(path.join(m.l.dossier, "CLAUDE.md"));
  const ouverts = [
    poser(path.join(projet, "README.md")), poser(path.join(m.mission, "mission.md")),
    poser(path.join(m.l.missions, "m2", "mission.md")), poser(path.join(b, "artifacts", "page.html")),
  ];
  for (const f of ouverts) assert.deepEqual(m.lire(f), { chemin: f, nom: path.basename(f), taille: 7, texte: "bonjour", tronque: false });
  assert.throws(() => m.lire(claude), /lists itself/);
  m.capot.fichiers = [{ chemin: claude }];
  await m.g["capot.lire"]({ agent: "a" });
  assert.equal(m.lire(claude).texte, "bonjour");

  // Existants, lisibles, et refuses.
  const interdits = [
    poser(path.join(projet, ".env")), poser(path.join(projet, "code.js")), poser(path.join(b, "project.json"), "{}"),
    path.join(m.mission, "facts.json"), m.l.reglages, poser(m.l.service), poser(path.join(b, "artifacts", "sous", "a.txt")),
    "/etc/passwd", `${projet}/x/../README.md`, projet, "README.md",
  ];
  for (const f of interdits) assert.throws(() => m.lire(f), /lists itself/, f);
  assert.throws(() => m.g["fichier.lire"]({}), /understand/);
});

test("fichier.lire : etre designe ne suffit pas pour un secret, un lien qui sort, un binaire", async () => {
  const m = monterLecture();
  const env = m.poser(path.join(m.projet, ".env"), "JETON=x");
  const dehors = m.poser(path.join(m.l.dossier, "dehors.txt"));
  const artefact = (n) => path.join(m.b, "artifacts", n);
  fs.symlinkSync(dehors, path.join(m.projet, "README.md"));
  fs.symlinkSync(env, path.join(m.projet, "notes.md"));
  ecrireJson(path.join(m.b, "project.json"), { documents: [".env", "README.md", "notes.md", "../../dehors.txt"] });
  m.capot.fichiers = [{ chemin: env }, { chemin: m.l.service }];
  await m.g["capot.lire"]({ agent: "a" });
  m.poser(m.l.service, "{}");
  for (const f of [env, path.join(m.projet, "README.md"), path.join(m.projet, "notes.md"), m.l.service]) assert.throws(() => m.lire(f), /doesn't open this file/, f);
  assert.throws(() => m.lire(dehors), /lists itself/);
  assert.throws(() => m.lire(m.poser(artefact("a.png"), Buffer.from([0x89, 0x50, 0, 1]))), /isn't text/);
  assert.throws(() => m.lire(artefact("sous")), /not a file/);
  // Un gros fichier est coupe, meme au milieu d'un caractere.
  const gros = m.lire(m.poser(artefact("gros.txt"), `a${"é".repeat(TAILLE_MAX)}`));
  assert.deepEqual([gros.tronque, gros.taille, gros.texte.length], [true, 2 * TAILLE_MAX + 1, TAILLE_MAX / 2]);
});

test("fichier.lire : un fichier signale abime, lui seul, et tant qu'il est signale", () => {
  const m = monterLecture();
  const dossier = path.join(m.l.dossier, "agents", "scout");
  fs.mkdirSync(dossier, { recursive: true });
  const fiche = m.poser(path.join(dossier, "agent.json"), '{"nom":"sco');
  const voisin = m.poser(path.join(dossier, "process.json"), "{}");
  assert.throws(() => m.lire(fiche), /lists itself/);
  m.signales.push(fiche);
  assert.deepEqual(m.lire(fiche), { chemin: fiche, nom: "agent.json", taille: 11, texte: '{"nom":"sco', tronque: false });
  for (const f of [voisin, dossier, `${dossier}/../scout/agent.json`]) assert.throws(() => m.lire(f), /lists itself/, f);
  assert.throws(() => m.g["artefact.image"]({ chemin: fiche }), /lists itself/);
  // Signale ne suffit pas pour un fichier reserve, un dossier, un binaire, un lien.
  const cle = m.poser(path.join(dossier, "credentials.json"), "{");
  m.signales.push(m.poser(m.l.service, "{"), cle, dossier, voisin);
  for (const f of [m.l.service, cle]) assert.throws(() => m.lire(f), /doesn't open this file/, f);
  assert.throws(() => m.lire(dossier), /not a file/);
  m.poser(voisin, "\0\0");
  assert.throws(() => m.lire(voisin), /isn't text/);
  m.poser(fiche, "x".repeat(TAILLE_MAX + 1));
  assert.deepEqual([m.lire(fiche).tronque, m.lire(fiche).texte.length], [true, TAILLE_MAX]);
  m.poser(voisin, "{}");
  for (const cible of [voisin, m.poser(path.join(m.l.dossier, "dehors.txt"))]) {
    fs.rmSync(fiche);
    fs.symlinkSync(cible, fiche);
    assert.throws(() => m.lire(fiche), /doesn't open this file/, cible);
  }
  fs.rmSync(fiche);
  assert.throws(() => m.lire(fiche), /no longer exists/);
  // Repare et relu : il n'est plus signale.
  m.poser(fiche, "{}");
  m.signales.length = 0;
  assert.throws(() => m.lire(fiche), /lists itself/);
});

test("artefact.image : une vraie image posee dans artefacts/, et rien d'autre", () => {
  const m = monterLecture();
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const voir = (chemin) => m.g["artefact.image"]({ chemin });
  const dans = (n, t) => m.poser(path.join(m.b, "artifacts", n), t);
  const ecran = dans("ecran.png", PNG);
  assert.deepEqual(voir(ecran), { chemin: ecran, nom: "ecran.png", taille: PNG.length, type: "image/png", base64: PNG.toString("base64") });
  for (const f of [dans("faux.png", "JETON=x"), dans("dessin.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>")]) assert.throws(() => voir(f), /only shows PNG/, f);
  assert.throws(() => voir(dans("lourde.png", Buffer.concat([PNG, Buffer.alloc(IMAGE_MAX)]))), /too big/);
  // La meme image, ailleurs que dans artefacts/, meme designee ; ou derriere un lien.
  const cle = m.poser(path.join(m.projet, "logo.png"), PNG);
  ecrireJson(path.join(m.b, "project.json"), { documents: ["logo.png"] });
  fs.symlinkSync(cle, path.join(m.b, "artifacts", "lien.png"));
  for (const f of [cle, path.join(m.b, "artifacts", "lien.png"), dans("sous/a.png", PNG), "/etc/passwd"]) assert.throws(() => voir(f), /lists itself/, f);
});

test("dossiers.lister : les dossiers visibles, chez l'utilisateur seulement", () => {
  const m = monterLecture();
  const avant = process.env.HOME;
  process.env.HOME = m.l.dossier;
  try {
    const lister = (chemin) => m.g["dossiers.lister"]({ chemin });
    fs.mkdirSync(path.join(m.projet, "src"));
    m.poser(path.join(m.projet, "fichier.txt"));
    fs.symlinkSync("/etc", path.join(m.projet, "lien"));
    assert.deepEqual(lister(m.projet), { chemin: m.projet, parent: path.dirname(m.projet), dossiers: ["src"] });
    const maison = m.g["dossiers.lister"]({});
    assert.deepEqual([maison.chemin, maison.parent], [m.l.dossier, null]);
    assert.ok(maison.dossiers.includes("projets"));
    for (const d of ["/", "/etc", path.dirname(m.l.dossier), `${m.l.dossier}/..`, m.b, path.join(m.b, "missions"), path.join(m.projet, "lien"), "projets", path.join(m.projet, "fichier.txt"), "/absent"]) {
      assert.throws(() => lister(d), undefined, d);
    }
  } finally {
    process.env.HOME = avant;
  }
});

test("reglages : un principal deja cree ne change pas de nom", () => {
  const l = neuf();
  let deja = null;
  const { "reglages.ecrire": ecrire } = gestesReglages(l, () => {}, () => deja);
  ecrire({ principal: { nom: "scout" } });
  deja = { nom: "scout", nom_affiche: "Scout the watcher", dossier: l.dossier };
  ecrire({ principal: { nom: "scout", dossier: l.dossier }, liens: [] });
  assert.throws(() => ecrire({ principal: { nom: "scout", dossier: l.agents } }), /works in/);
  for (const nom of ["autre", "Main"]) assert.throws(() => ecrire({ principal: { nom }, liens: [{ nom: "a", url: "https://a.fr" }] }), /is called Scout the watcher/);
  assert.throws(() => gestesReglages(l, () => {}, () => ({ ...deja, dossier: l.agents }))["reglages.ecrire"]({ principal: { nom: "scout" } }), /works in/);
  // Son nom affiche, ou aucun nom : rien n'est demande.
  ecrire({ principal: { nom: "Scout the watcher" } });
  ecrire({ principal: { dossier: l.dossier } });
  ecrire({ principal: { nom: "scout", dossier: l.dossier } });
  assert.deepEqual(JSON.parse(fs.readFileSync(l.reglages, "utf8")), { main_agent: { name: "scout", folder: l.dossier }, links: [] });
});
