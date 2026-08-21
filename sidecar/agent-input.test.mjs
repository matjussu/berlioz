import { test } from "node:test";
import assert from "node:assert/strict";
import { envelopesToUserContent } from "./src/agent-input.mjs";

// Un marqueur base64 reconnaissable, long, pour prouver qu'il ne fuit PAS en texte.
const B64 = "QUJDQUJDQUJD".repeat(40); // ~480 chars

const textOf = (content) => content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
const images = (content) => content.filter((b) => b.type === "image");

test("sans image : un seul bloc texte, comportement inchange", () => {
  const env = { id: "e1", from: "jarvis", type: "info", payload: { text: "coucou" } };
  const { content, imageCount } = envelopesToUserContent(env);
  assert.equal(imageCount, 0);
  assert.equal(images(content).length, 0);
  assert.match(textOf(content), /Enveloppe: /);
  assert.match(textOf(content), /"text":"coucou"/);
});

test("avec image resolue : bloc vision emis, base64 ABSENTE du texte (anti-pave)", () => {
  const env = {
    id: "e2",
    from: "tg:test",
    type: "channel-in",
    payload: { text: "une photo", image: { ref: "img:abc123", media_type: "image/jpeg", size: 62435 } },
    __vision: { media_type: "image/jpeg", data: B64 },
  };
  const { content, imageCount } = envelopesToUserContent(env);

  assert.equal(imageCount, 1);
  const imgs = images(content);
  assert.equal(imgs.length, 1);
  assert.deepEqual(imgs[0], {
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: B64 },
  });

  const txt = textOf(content);
  assert.ok(!txt.includes(B64), "la base64 ne doit JAMAIS apparaitre en texte");
  assert.ok(!txt.includes("__vision"), "le champ de livraison transitoire est strippe du texte");
  assert.match(txt, /img:abc123/, "la ref reste, pour permettre la transmission Lot 2");
  assert.match(txt, /bus_publish/, "l'affordance de transmission est presente");
});

test("rejet a l'entree (garde taille/MIME) : note visible, aucun bloc image (regle 9)", () => {
  const env = {
    id: "e3",
    from: "tg:test",
    type: "channel-in",
    payload: { text: "", image: { error: "trop_lourde", detail: "8000000 > 5242880" } },
  };
  const { content, imageCount } = envelopesToUserContent(env);
  assert.equal(imageCount, 0);
  assert.equal(images(content).length, 0);
  assert.match(textOf(content), /NON affichable : trop_lourde/);
});

test("resolution impossible a la livraison (ref expiree) : note visible, pas de bloc muet", () => {
  const env = {
    id: "e4",
    from: "dev",
    type: "info",
    payload: { text: "regarde", image: { ref: "img:expiree" } },
    __vision: { error: "ref_expiree", detail: "img:expiree" },
  };
  const { content, imageCount } = envelopesToUserContent(env);
  assert.equal(imageCount, 0);
  assert.match(textOf(content), /image indisponible : ref_expiree/);
});

test("lot mixte : une image + un texte, les deux enveloppes presentes", () => {
  const lot = [
    { id: "a", from: "tg:test", type: "channel-in", payload: { image: { ref: "img:x" } }, __vision: { media_type: "image/png", data: B64 } },
    { id: "b", from: "jarvis", type: "info", payload: { text: "salut" } },
  ];
  const { content, imageCount } = envelopesToUserContent(lot);
  assert.equal(imageCount, 1);
  const txt = textOf(content);
  assert.match(txt, /2 messages recus/);
  assert.match(txt, /"ref":"img:x"/);
  assert.match(txt, /"text":"salut"/);
  assert.ok(!txt.includes(B64));
});
