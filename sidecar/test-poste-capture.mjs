// VECTEUR test-poste-capture (D1, defaut mesure en heberge le 09/09).
//
// CE QUE CE VECTEUR CHARGE, ET QUI NE L'ETAIT PAS. Avant lui, `poste_capture`
// n'etait touche que par test-poste.mjs, qui verifiait uniquement que son NOM
// figurait dans OUTILS_POSTE. L'outil n'etait JAMAIS invoque et son resultat
// JAMAIS valide : une surface qu'aucun vecteur ne chargeait, donc verte et
// muette pendant que la forme du bloc image etait fausse. Le premier a
// l'invoquer pour de vrai a ete un agent heberge, en production, le 09/09.
//
// LA PROPRIETE : le resultat de `poste_capture` satisfait le schema MCP
// `CallToolResult`. Pas "ressemble a", pas "contient les bons champs selon
// moi" : on le passe au VRAI schema du SDK MCP, celui-la meme que le runtime
// de l'agent applique. Un controle ecrit a la main mesurerait ma comprehension
// du protocole, pas le protocole.
//
// FALSIFICATION (regle 9) : ROSTER_SABOTAGE=capture-forme-messages remet la
// forme fautive (`source:{type,media_type,data}`, celle de l'API Messages) et
// ce vecteur DOIT rougir - sur `invalid_union` a `content[1]`, exactement
// l'erreur que Jarvis a mesuree en heberge.
//
// CONTROLE POSITIF : le meme validateur, applique a un resultat texte connu
// bon (`poste_capacites`), doit ACCEPTER. Sans ce controle, un validateur
// casse (import rate, schema toujours faux) rendrait "REFUSE" sur tout et on
// lirait un echec la ou l'instrument est simplement aveugle.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { creerServeurPoste } from "./src/poste/serveur.mjs";

// Le schema MCP est resolu VIA le SDK agent, qui le porte comme dependance.
// On suit sa resolution au lieu de coder en dur un chemin .pnpm (qui casserait
// a la premiere montee de version) et au lieu de re-declarer le schema ici
// (qui ferait porter la garantie par ma copie, pas par le protocole).
const require0 = createRequire(import.meta.url);
const requireDepuisSdk = createRequire(require0.resolve("@anthropic-ai/claude-agent-sdk"));
const { CallToolResultSchema } = requireDepuisSdk("@modelcontextprotocol/sdk/types.js");
assert.ok(CallToolResultSchema, "CallToolResultSchema resolu depuis le SDK agent");

const PNG_B64 = Buffer.from("des-octets-png-quelconques").toString("base64");

/** Invoque un outil du serveur poste par son nom court et rend son CallToolResult. */
async function invoquer(nomCourt, appel, args = {}) {
  const srv = creerServeurPoste(appel);
  const outils = srv.instance._registeredTools;
  const def = outils?.[nomCourt];
  assert.ok(def, `outil ${nomCourt} enregistre sur le serveur poste`);
  const cb = def.callback ?? def.handler;
  assert.equal(typeof cb, "function", `outil ${nomCourt} porte un handler appelable`);
  return await cb(args, {});
}

// --- CONTROLE POSITIF : le validateur sait ACCEPTER. ---
//
// Il tourne EN PREMIER et hors levier : si le validateur etait casse, tout ce
// qui suit rendrait "REFUSE" et on conclurait a un defaut inexistant.
{
  const res = await invoquer("poste_capacites", async () => ({
    ok: true,
    data: { carte: "carte des chemins", paliers: [{ palier: "web", disponible: true, raison: "ok" }] },
  }));
  const v = CallToolResultSchema.safeParse(res);
  assert.ok(
    v.success,
    "CONTROLE POSITIF : un resultat texte connu bon doit passer le schema MCP. " +
      "S'il echoue, l'instrument est casse et AUCUNE conclusion de ce vecteur ne vaut. " +
      `Erreurs : ${JSON.stringify(v.error?.issues ?? null)}`,
  );
  console.log("OK controle positif (le validateur sait accepter)");
}

// --- LA PROPRIETE : une capture reelle passe le schema MCP. ---
{
  const res = await invoquer("poste_capture", async (verbe, params) => {
    assert.equal(verbe, "capture", "l'outil appelle bien le verbe capture");
    assert.equal(params.monitor, 2, "le monitor demande est transmis au backend");
    return { ok: true, data: { w: 1920, h: 1080, png_b64: PNG_B64 } };
  }, { monitor: 2 });

  const v = CallToolResultSchema.safeParse(res);

  // L'ASSERTION EST INCONDITIONNELLE, et c'est le point. Une premiere version de
  // ce vecteur branchait sur `sabotaged(...)` pour EXIGER l'echec sous levier :
  // elle restait verte des deux cotes, donc elle ne pouvait jamais rougir - le
  // vecteur se pliait autour de son propre levier au lieu de le subir. Une
  // garantie qui adapte son attente au sabotage ne prouve rien. Ici la propriete
  // est enoncee une fois ; sous `capture-forme-messages` c'est CETTE ligne qui
  // casse, sur l'`invalid_union` a `content[1]` qu'on veut voir.
  assert.ok(
    v.success,
    `le resultat de poste_capture doit passer CallToolResultSchema. Erreurs : ${JSON.stringify(v.error?.issues ?? null)}`,
  );

  // La capture doit VRAIMENT porter l'image, pas juste passer le schema :
  // un bloc image vide passerait le type et ne montrerait rien a l'agent.
  const img = res.content.find((c) => c.type === "image");
  assert.ok(img, "un bloc image est present");
  assert.equal(img.mimeType, "image/png", "mimeType a plat (forme MCP)");
  assert.equal(img.data, PNG_B64, "les octets de la capture sont ceux du backend, non tronques");
  assert.equal(img.source, undefined, "aucun residu de la forme API Messages (source{})");

  const txt = res.content.find((c) => c.type === "text");
  assert.ok(/1920x1080/.test(txt?.text ?? ""), "les dimensions reelles sont annoncees");
  console.log("OK poste_capture : forme MCP valide + image reellement portee");
}

// --- D2 (surface productrice) : la ref du magasin est DITE a l'agent. ---
//
// Le superviseur pose la capture au magasin et rend `image_ref`. Si l'outil ne
// la repercutait pas, la capacite d'envoyer une image existerait sans que
// l'agent puisse la nommer : un moyen non surface n'existe pas pour lui.
// Le geste exact doit figurer, pas seulement l'identifiant.
{
  const res = await invoquer("poste_capture", async () => ({
    ok: true,
    data: { w: 800, h: 600, png_b64: PNG_B64, image_ref: "img:deadbeef" },
  }));
  const v = CallToolResultSchema.safeParse(res);
  assert.ok(v.success, "le resultat avec ref reste valide MCP");
  const txt = res.content.find((c) => c.type === "text")?.text ?? "";
  assert.ok(txt.includes("img:deadbeef"), "la ref du magasin est annoncee a l'agent");
  assert.ok(/bus_publish/.test(txt) && /image/.test(txt), "le GESTE pour l'envoyer est nomme, pas seulement la ref");
  console.log("OK D2 : la ref et son geste d'envoi sont surfaces a l'agent");
}

// --- Sans ref (backend qui n'en pose pas), la capture reste utilisable. ---
//
// La pose au magasin est best-effort cote superviseur : si elle echoue, l'agent
// doit toujours VOIR sa capture. Une degradation de la transmission ne doit pas
// emporter la vision.
{
  const res = await invoquer("poste_capture", async () => ({
    ok: true, data: { w: 800, h: 600, png_b64: PNG_B64 },
  }));
  assert.ok(CallToolResultSchema.safeParse(res).success, "sans ref, le resultat reste valide MCP");
  assert.ok(res.content.some((c) => c.type === "image"), "l'agent VOIT quand meme sa capture");
  console.log("OK sans ref : la vision survit a l'echec de pose");
}

// --- G1 conserve : un backend absent rend une RAISON, et reste valide MCP. ---
//
// Un echec doit lui aussi etre un CallToolResult valide : un outil qui rend une
// erreur MALFORMEE remplace un message actionnable par un plantage de protocole,
// c'est-a-dire exactement le defaut qu'on corrige, sur le chemin d'erreur.
{
  const res = await invoquer("poste_capture", async () => ({ ok: false, error: "pont Windows indisponible" }));
  const v = CallToolResultSchema.safeParse(res);
  assert.ok(v.success, `meme en echec, le resultat reste un CallToolResult valide. ${JSON.stringify(v.error?.issues ?? null)}`);
  assert.equal(res.isError, true, "l'echec est marque isError");
  assert.ok(/pont Windows indisponible/.test(res.content[0].text), "la RAISON remonte a l'agent (G1)");
  console.log("OK G1 : echec explicite ET valide MCP");
}

console.log("\ntest-poste-capture : TOUT VERT");
