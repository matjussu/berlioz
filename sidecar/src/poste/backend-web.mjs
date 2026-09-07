// POSTE DE TRAVAIL - backend WEB (palier 1, natif), cote superviseur.
//
// Lit une URL publique et rend un markdown LEGER, deterministe, sans modele.
// Complement (pas remplacement) de WebSearch/WebFetch : ceux-la cherchent ou
// resument ; celui-ci lit UNE url connue, de facon reproductible et journalisee.
//
// G1 (regle 9) : un backend absent rend une RAISON explicite, jamais un timeout
// muet. Le levier de falsification `poste-backend-absent` declare le backend
// absent -> lireWeb rend {ok:false, raison} SANS toucher le reseau, et le test
// doit voir cette raison (pas une attente qui pend).
//
// Pas de nouvelle dependance (turndown/jsdom) : reduction HTML minimale locale.
// "tout local et gratuit" (decision Matteo). Un convertisseur plus riche reste un
// upgrade possible plus tard, sous accord de dependance.

import { sabotaged } from "../sabotage.mjs";

const LIMITE = 100000; // borne de sortie (caracteres), evite les paves

export function etatBackendWeb() {
  if (sabotaged("poste-backend-absent")) {
    return { ok: false, raison: "backend web absent (sabotage poste-backend-absent)" };
  }
  return { ok: true, raison: "disponible" };
}

/**
 * @returns {Promise<{ok:true, titre?:string, markdown:string} | {ok:false, raison:string}>}
 */
export async function lireWeb(url, { fetchImpl, timeoutMs = 15000 } = {}) {
  const f = fetchImpl ?? globalThis.fetch;
  const etat = etatBackendWeb();
  if (!etat.ok) return { ok: false, raison: etat.raison }; // G1
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    return { ok: false, raison: `URL invalide (http/https attendu) : ${String(url).slice(0, 80)}` };
  }
  let res;
  try {
    res = await f(url, { redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    return { ok: false, raison: `echec reseau : ${String(e?.message ?? e).slice(0, 140)}` };
  }
  if (!res.ok) return { ok: false, raison: `HTTP ${res.status} ${res.statusText ?? ""}`.trim() };
  const ctype = res.headers.get("content-type") ?? "";
  const brut = await res.text();
  if (/application\/json/i.test(ctype)) {
    return { ok: true, titre: url, markdown: "```json\n" + brut.slice(0, LIMITE) + "\n```" };
  }
  if (!/text\/html/i.test(ctype) && !/<html[\s>]/i.test(brut)) {
    return { ok: true, titre: url, markdown: brut.slice(0, LIMITE) };
  }
  return { ok: true, ...htmlVersMarkdown(brut) };
}

const ENTITES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

function decode(s) {
  return s
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return _; } });
}

/**
 * Reduction HTML -> markdown minimale et DETERMINISTE. Extrait le <title>, retire
 * le bruit non affiche (script/style/noscript/head/svg), convertit titres,
 * paragraphes, listes, liens, gras/italique, code, puis strippe le reste.
 * @returns {{titre?:string, markdown:string}}
 */
export function htmlVersMarkdown(html) {
  const titreMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titre = titreMatch ? decode(titreMatch[1]).replace(/\s+/g, " ").trim() : undefined;

  let corps = html.replace(/<!--[\s\S]*?-->/g, "");
  // retirer le bruit non affiche
  for (const tag of ["script", "style", "noscript", "head", "svg", "template"]) {
    corps = corps.replace(new RegExp(`<${tag}[\\s\\S]*?<\\/${tag}>`, "gi"), " ");
  }
  // liens : <a href="X">txt</a> -> [txt](X)
  corps = corps.replace(/<a\b[^>]*?href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_, href, txt) => `[${txt.replace(/<[^>]+>/g, "").trim()}](${href})`);
  // titres
  corps = corps.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi,
    (_, n, txt) => `\n\n${"#".repeat(+n)} ${txt.replace(/<[^>]+>/g, "").trim()}\n\n`);
  // gras / italique / code inline
  corps = corps.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => `**${t.replace(/<[^>]+>/g, "").trim()}**`);
  corps = corps.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => `*${t.replace(/<[^>]+>/g, "").trim()}*`);
  corps = corps.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, t) => "`" + t.replace(/<[^>]+>/g, "").trim() + "`");
  // listes
  corps = corps.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${t.replace(/<[^>]+>/g, "").trim()}`);
  // sauts de bloc
  corps = corps.replace(/<\/(p|div|section|article|header|footer|ul|ol|tr|br\s*\/?)>/gi, "\n");
  corps = corps.replace(/<br\s*\/?>/gi, "\n");
  // strip le reste des balises
  corps = corps.replace(/<[^>]+>/g, " ");
  corps = decode(corps);
  // normaliser les blancs
  corps = corps.replace(/[ \t\f\v]+/g, " ")
               .replace(/\n[ \t]+/g, "\n")
               .replace(/\n{3,}/g, "\n\n")
               .trim();
  return { titre, markdown: corps.slice(0, LIMITE) };
}
