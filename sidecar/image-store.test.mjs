import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { creerMagasinImages } from "./src/image-store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("poser/resoudre : round-trip fidele", () => {
  const s = creerMagasinImages();
  const ref = s.poser({ data: "QUJDRA==", media_type: "image/jpeg", size: 3 });
  assert.match(ref, /^img:[0-9a-f]{32}$/);
  const e = s.resoudre(ref);
  assert.equal(e.data, "QUJDRA==");
  assert.equal(e.media_type, "image/jpeg");
  assert.equal(e.size, 3);
});

test("content-addressed : memes octets -> meme ref, une seule entree", () => {
  const s = creerMagasinImages();
  const r1 = s.poser({ data: "MEME", media_type: "image/png", size: 3 });
  const r2 = s.poser({ data: "MEME", media_type: "image/png", size: 3 });
  assert.equal(r1, r2);
  assert.equal(s.stats().entrees, 1);
});

test("ref inconnue -> null (jamais un vide silencieux cote appelant)", () => {
  const s = creerMagasinImages();
  assert.equal(s.resoudre("img:inexistante"), null);
  assert.equal(s.existe("img:inexistante"), false);
});

test("borne par nombre d'entrees : le plus ancien est evince", () => {
  const s = creerMagasinImages({ maxEntrees: 3, maxOctetsTotal: 1e9 });
  const refs = ["a", "b", "c", "d"].map((d) => s.poser({ data: d, media_type: "image/jpeg", size: 1 }));
  assert.equal(s.stats().entrees, 3);
  assert.equal(s.resoudre(refs[0]), null, "le 1er (le plus ancien) a saute");
  assert.ok(s.resoudre(refs[3]), "le dernier est la");
});

test("borne par octets totaux detenus", () => {
  const gros = "x".repeat(1000);
  const s = creerMagasinImages({ maxEntrees: 1000, maxOctetsTotal: 2500 });
  s.poser({ data: gros + "1", media_type: "image/jpeg", size: 1 });
  s.poser({ data: gros + "2", media_type: "image/jpeg", size: 1 });
  s.poser({ data: gros + "3", media_type: "image/jpeg", size: 1 });
  assert.ok(s.stats().octets <= 2500, `octets detenus ${s.stats().octets} <= 2500`);
});

test("TTL : une ref expiree rend null (droit qui ne survit pas a son evenement)", () => {
  let t = 1000;
  const s = creerMagasinImages({ ttlMs: 100, now: () => t });
  const ref = s.poser({ data: "ephemere", media_type: "image/jpeg", size: 1 });
  assert.ok(s.resoudre(ref), "presente juste apres depot");
  t += 101;
  assert.equal(s.resoudre(ref), null, "expiree apres le TTL");
});

test("STRUCTUREL zero disque : le module n'importe pas fs", () => {
  const src = fs.readFileSync(path.join(__dirname, "src/image-store.mjs"), "utf8");
  assert.ok(!/from\s+["']node:fs["']/.test(src), "image-store ne doit jamais importer fs");
  assert.ok(!/require\(["']fs["']\)/.test(src));
});
