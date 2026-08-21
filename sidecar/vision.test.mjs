import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VISION_MEDIA_TYPES,
  MAX_VISION_IMAGE_BYTES,
  estTypeVision,
  validerImageVision,
  candidatsPhotoSousPlafond,
} from "./src/vision.mjs";

test("whitelist = exactement les 4 types du SDK, pas svg", () => {
  assert.deepEqual([...VISION_MEDIA_TYPES], ["image/jpeg", "image/png", "image/gif", "image/webp"]);
  assert.ok(estTypeVision("image/jpeg"));
  assert.ok(estTypeVision("IMAGE/PNG")); // insensible a la casse
  assert.ok(!estTypeVision("image/svg+xml")); // svg exclu (vecteur script + hors vision)
  assert.ok(!estTypeVision(""));
  assert.ok(!estTypeVision("application/pdf"));
});

test("validerImageVision : type refuse, taille refusee, raison jamais vide", () => {
  assert.equal(validerImageVision({ mime: "image/jpeg", size: 1000 }).ok, true);

  const t = validerImageVision({ mime: "image/svg+xml", size: 10 });
  assert.equal(t.ok, false);
  assert.equal(t.reason, "type_non_supporte");
  assert.ok(t.detail, "detail present pour l'affichage");

  const g = validerImageVision({ mime: "image/jpeg", size: MAX_VISION_IMAGE_BYTES + 1 });
  assert.equal(g.ok, false);
  assert.equal(g.reason, "trop_lourde");

  // taille inconnue : on ne rejette PAS sur la taille (controle aval sur octets reels)
  assert.equal(validerImageVision({ mime: "image/jpeg", size: null }).ok, true);
});

test("candidatsPhotoSousPlafond : plus grand connu d'abord, > plafond ecarte, inconnu en dernier", () => {
  const sizes = [
    { file_id: "s", file_size: 1000 },
    { file_id: "m", file_size: 50_000 },
    { file_id: "l", file_size: 200_000 },
    { file_id: "xl", file_size: 9_000_000 }, // > plafond -> ecarte
    { file_id: "u", file_size: null }, // inconnu -> dernier
  ];
  const c = candidatsPhotoSousPlafond(sizes);
  assert.deepEqual(c.map((x) => x.file_id), ["l", "m", "s", "u"]);

  // tableau vide / absent -> []
  assert.deepEqual(candidatsPhotoSousPlafond(undefined), []);
  assert.deepEqual(candidatsPhotoSousPlafond([]), []);
});
