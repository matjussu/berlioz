import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ecrireJson } from "../src/fichiers.mjs";
import { TAILLE_MAX, gestesLecture } from "../src/lecture.mjs";
import { gestesReglages } from "../src/reglages.mjs";
import { neuf } from "./faux.mjs";

function monterLecture() {
  const l = neuf();
  const projet = path.join(l.dossier, "projets", "essai");
  const b = path.join(projet, ".berlioz");
  const mission = path.join(b, "missions", "m1");
  for (const d of [mission, path.join(b, "artefacts", "sous")]) fs.mkdirSync(d, { recursive: true });
  ecrireJson(l.reglages, { dossier_projets: path.dirname(projet) });
  const poser = (f, t = "bonjour") => { fs.writeFileSync(f, t); return f; };
  const capot = { fichiers: [] };
  const agents = { fiches: () => [{ mission: path.join(l.missions, "m2") }], decrire: async () => capot };
  fs.mkdirSync(path.join(l.missions, "m2"));
  ecrireJson(path.join(mission, "faits.json"), { ouverte: "2026-12-29T10:00:00+01:00" });
  const g = gestesLecture({ lieux: l, agents });
  return { l, projet, b, mission, poser, capot, g, lire: (chemin) => g["fichier.lire"]({ chemin }) };
}

test("fichier.lire : ce que Berlioz a designe, et rien d'autre", async () => {
  const m = monterLecture();
  const { poser, projet, b } = m;
  const claude = poser(path.join(m.l.dossier, "CLAUDE.md"));
  const ouverts = [
    poser(path.join(projet, "README.md")), poser(path.join(m.mission, "mission.md")),
    poser(path.join(m.l.missions, "m2", "mission.md")), poser(path.join(b, "artefacts", "page.html")),
  ];
  for (const f of ouverts) assert.deepEqual(m.lire(f), { chemin: f, nom: path.basename(f), taille: 7, texte: "bonjour", tronque: false });
  assert.throws(() => m.lire(claude), /désignés/);
  m.capot.fichiers = [{ chemin: claude }];
  await m.g["capot.lire"]({ agent: "a" });
  assert.equal(m.lire(claude).texte, "bonjour");

  // Existants, lisibles, et refuses.
  const interdits = [
    poser(path.join(projet, ".env")), poser(path.join(projet, "code.js")), poser(path.join(b, "projet.json"), "{}"),
    path.join(m.mission, "faits.json"), m.l.reglages, poser(m.l.service), poser(path.join(b, "artefacts", "sous", "a.txt")),
    "/etc/passwd", `${projet}/x/../README.md`, projet, "README.md",
  ];
  for (const f of interdits) assert.throws(() => m.lire(f), /désignés/, f);
  assert.throws(() => m.g["fichier.lire"]({}), /chemin/);
});

test("fichier.lire : etre designe ne suffit pas pour un secret, un lien qui sort, un binaire", async () => {
  const m = monterLecture();
  const env = m.poser(path.join(m.projet, ".env"), "JETON=x");
  const dehors = m.poser(path.join(m.l.dossier, "dehors.txt"));
  const artefact = (n) => path.join(m.b, "artefacts", n);
  fs.symlinkSync(dehors, path.join(m.projet, "README.md"));
  fs.symlinkSync(env, path.join(m.projet, "notes.md"));
  ecrireJson(path.join(m.b, "projet.json"), { documents: [".env", "README.md", "notes.md", "../../dehors.txt"] });
  m.capot.fichiers = [{ chemin: env }, { chemin: m.l.service }];
  await m.g["capot.lire"]({ agent: "a" });
  m.poser(m.l.service, "{}");
  for (const f of [env, path.join(m.projet, "README.md"), path.join(m.projet, "notes.md"), m.l.service]) assert.throws(() => m.lire(f), /n'ouvre pas ce fichier/, f);
  assert.throws(() => m.lire(dehors), /désignés/);
  assert.throws(() => m.lire(m.poser(artefact("a.png"), Buffer.from([0x89, 0x50, 0, 1]))), /pas du texte/);
  assert.throws(() => m.lire(artefact("sous")), /pas un fichier/);
  // Un gros fichier est coupe, meme au milieu d'un caractere.
  const gros = m.lire(m.poser(artefact("gros.txt"), `a${"é".repeat(TAILLE_MAX)}`));
  assert.deepEqual([gros.tronque, gros.taille, gros.texte.length], [true, 2 * TAILLE_MAX + 1, TAILLE_MAX / 2]);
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
  let nom = null;
  const { "reglages.ecrire": ecrire } = gestesReglages(l, () => {}, () => nom);
  ecrire({ principal: { nom: "vera" } });
  nom = "vera";
  ecrire({ principal: { nom: "vera", dossier: l.dossier }, liens: [] });
  for (const principal of [{ nom: "autre" }, { dossier: l.dossier }, null]) assert.throws(() => ecrire({ principal, liens: [{ nom: "a", url: "https://a.fr" }] }), /s'appelle vera/);
  assert.deepEqual(JSON.parse(fs.readFileSync(l.reglages, "utf8")), { principal: { nom: "vera", dossier: l.dossier }, liens: [] });
});
