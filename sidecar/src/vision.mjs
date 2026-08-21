// GARDE-FOU VISION - le seul point qui dit ce qu'un agent a le droit de VOIR.
//
// Whitelist EXACTE des types acceptes par le bloc image du SDK. Elle n'est PAS
// tiree de preview.mjs (dont la map MIME porte aussi "svg" - hors vision ET
// vecteur script en <img>) : elle est copiee du type Base64ImageSource du SDK
// epingle, @anthropic-ai/sdk 0.115.0, resources/messages/messages.d.ts:95-98 :
//   media_type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'
// Un type hors de cette liste serait refuse par l'API a l'envoi ; on le refuse
// ICI, visiblement, plutot que de laisser partir un bloc que le modele ne verra
// jamais (regle 9 : jamais de drop muet).
export const VISION_MEDIA_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

// Plafond octets (image DECODEE). Reference : limite par-image de l'API Messages
// d'Anthropic = 5 Mo (docs.anthropic.com/.../vision, "up to 5MB per image").
// Au-dela, l'API rejette : on ne fabrique pas un bloc voue au rejet. Les photos
// Telegram sont pre-compressees et tiennent tres en dessous ; le plafond mord
// surtout sur un document image envoye en fichier (hors v1, D3) ou une image
// forgee. Aligne sur la limite REELLE, pas sur les 512 Ko du dashboard
// (preview.mjs:25, qui est un cap d'affichage, pas de vision).
export const MAX_VISION_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Un type est-il visible par le modele ? Normalise la casse ; refuse le vide.
 */
export function estTypeVision(mime) {
  return VISION_MEDIA_TYPES.includes(String(mime ?? "").toLowerCase());
}

/**
 * Verdict d'admission d'une image en bloc vision. `size` = octets DECODES (peut
 * etre null si inconnu au moment du controle metadata ; on ne rejette alors PAS
 * sur la taille - le controle sur octets reels se fait a l'aval, sur bytes.length).
 * Retour : { ok:true } | { ok:false, reason, detail } - reason JAMAIS vide, pour
 * qu'un refus soit toujours affichable (regle 9).
 */
export function validerImageVision({ mime, size } = {}) {
  const type = String(mime ?? "").toLowerCase();
  if (!estTypeVision(type)) {
    return { ok: false, reason: "type_non_supporte", detail: type || "(vide)" };
  }
  if (size != null && Number(size) > MAX_VISION_IMAGE_BYTES) {
    return { ok: false, reason: "trop_lourde", detail: `${size} > ${MAX_VISION_IMAGE_BYTES}` };
  }
  return { ok: true, media_type: type };
}

/**
 * Choisit, dans le tableau des tailles Telegram d'une photo, les candidats du
 * plus GROS au plus PETIT dont la taille CONNUE tient sous le plafond (une taille
 * inconnue reste candidate : on tranchera sur les octets reels apres download).
 *
 * C'est le "downscale sans lib" : Telegram fournit deja plusieurs tailles ; on
 * prend la plus grande utilisable au lieu de redimensionner nous-memes. Le
 * caller telecharge dans cet ordre et retient la premiere dont bytes.length tient.
 *
 * @param {{file_id:string,file_size?:number|null}[]} sizes tableau message.photo
 * @param {number} cap plafond octets
 * @returns {{file_id:string,file_size:number|null}[]} candidats, plus gros d'abord
 */
export function candidatsPhotoSousPlafond(sizes, cap = MAX_VISION_IMAGE_BYTES) {
  const arr = Array.isArray(sizes) ? sizes.filter((s) => s && s.file_id) : [];
  // Telegram rend les tailles du plus petit au plus grand ; on veut l'inverse,
  // et on ecarte celles dont la taille CONNUE depasse deja le plafond.
  return arr
    .map((s) => ({ file_id: s.file_id, file_size: s.file_size ?? null }))
    .filter((s) => s.file_size == null || s.file_size <= cap)
    // Plus grande taille CONNUE d'abord ; une taille inconnue passe en dernier
    // (candidate de repli, tranchee sur ses octets reels), jamais en tete.
    .sort((a, b) => (b.file_size ?? -1) - (a.file_size ?? -1));
}
