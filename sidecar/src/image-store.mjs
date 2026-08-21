// MAGASIN D'IMAGES EPHEMERE - live-only, en memoire, JAMAIS le disque.
//
// Raison d'etre (D2, decision Matteo 21/08) : un agent qui recoit une image la
// VOIT en pixels mais n'en detient pas la base64 en texte (on la lui retire
// justement, sinon le modele lirait un pave base64). Il ne peut donc pas la
// recopier dans un payload pour la transmettre. Le bus ne porte qu'une REFERENCE
// opaque ; les octets vivent ici, cote superviseur, et sont resolus au seul point
// de livraison (child.send bus-in). Consequence : les journaux append-only
// (inbox/outbox.jsonl) ne portent PAS de base64 - le cout "log bloat" que Matteo
// avait assume disparait, remplace par ce cout RAM, BORNE ci-dessous.
//
// AUCUN import fs : c'est la forme structurelle de la garantie "zero disque".
// Un writeFile ici serait une persistance orpheline (cf decision photo 20/08).

import crypto from "node:crypto";

const DEFAUTS = {
  maxEntrees: 64,
  maxOctetsTotal: 64 * 1024 * 1024, // 64 Mo de base64 detenus au plus
  ttlMs: 15 * 60 * 1000, // 15 min : une image vue/transmise l'est vite
};

/**
 * @param {{maxEntrees?:number,maxOctetsTotal?:number,ttlMs?:number,now?:()=>number}} opts
 *   `now` injectable pour falsifier le TTL sans horloge murale.
 */
export function creerMagasinImages(opts = {}) {
  const cfg = { ...DEFAUTS, ...opts };
  const now = opts.now ?? (() => Date.now());
  // ref -> { data(base64), media_type, size(octets decodes), poids(len base64), cree }
  const m = new Map();

  const refDe = (data) =>
    "img:" + crypto.createHash("sha256").update(data).digest("hex").slice(0, 32);

  function purgerExpirees(t = now()) {
    for (const [ref, e] of m) {
      if (t - e.cree > cfg.ttlMs) m.delete(ref);
    }
  }

  function octetsDetenus() {
    let s = 0;
    for (const e of m.values()) s += e.poids;
    return s;
  }

  function evincerJusquaBornes() {
    // Ordre d'insertion = ordre d'anciennete (Map conserve l'ordre) : on evince
    // par la tete (le plus ancien) jusqu'a rentrer dans les deux bornes.
    while (m.size > cfg.maxEntrees || octetsDetenus() > cfg.maxOctetsTotal) {
      const plusAncien = m.keys().next().value;
      if (plusAncien === undefined) break;
      m.delete(plusAncien);
    }
  }

  return {
    /**
     * Depose une image et rend sa reference. Content-addressed (sha256) : deux
     * fois les memes octets -> meme ref, une seule entree (dedup). Rafraichit
     * l'anciennete d'une entree redeposee.
     * @param {{data:string, media_type:string, size?:number}} img data = base64
     * @returns {string} ref opaque "img:<hex>"
     */
    poser({ data, media_type, size }) {
      if (typeof data !== "string" || !data.length) {
        throw new Error("magasin image : data base64 vide");
      }
      const ref = refDe(data);
      purgerExpirees();
      // Redepot : on retire puis re-insere pour remettre l'entree en queue
      // (la plus recente), sinon une image encore utilisee serait evincee.
      m.delete(ref);
      m.set(ref, {
        data,
        media_type,
        size: size ?? null,
        poids: data.length,
        cree: now(),
      });
      evincerJusquaBornes();
      return ref;
    },

    /**
     * Resout une ref -> { data, media_type, size } ou null si inconnue/expiree.
     * Une entree expiree est supprimee et rend null : un droit de lecture ne
     * survit pas a son TTL (meme esprit que la relecture du graphe).
     */
    resoudre(ref) {
      const e = m.get(ref);
      if (!e) return null;
      if (now() - e.cree > cfg.ttlMs) {
        m.delete(ref);
        return null;
      }
      return { data: e.data, media_type: e.media_type, size: e.size };
    },

    existe(ref) {
      return this.resoudre(ref) != null;
    },

    /** Observabilite / tests : etat borne courant. */
    stats() {
      purgerExpirees();
      return { entrees: m.size, octets: octetsDetenus(), maxEntrees: cfg.maxEntrees, maxOctetsTotal: cfg.maxOctetsTotal, ttlMs: cfg.ttlMs };
    },
  };
}
