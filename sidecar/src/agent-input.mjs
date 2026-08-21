// ENVELOPPES -> CONTENU UTILISATEUR SDK (texte + blocs image).
//
// Pur et testable : ni queue, ni process. injectEnvelopes (agent-child) n'est plus
// qu'un appelant qui pousse le resultat dans la session.
//
// Le point dur (contestation Phase 0) : injectEnvelopes stringifiait TOUTE
// l'enveloppe en UN bloc texte. Une base64 dans le payload serait donc lue par le
// modele comme un PAVE DE TEXTE, pas comme une image. Ici :
//   1. les octets d'image ne transitent JAMAIS par le payload : ils arrivent sur
//      un champ de livraison transitoire `__vision` (pose par le superviseur a la
//      resolution de la ref, jamais persiste, jamais renvoye au bus) ;
//   2. le texte stringifie l'enveloppe SANS `__vision` -> zero base64 dans le
//      texte ; seul `payload.image.ref` (court) reste, ce qui permet a l'agent de
//      TRANSMETTRE l'image (Lot 2) en recopiant cette ref ;
//   3. l'image devient un vrai bloc {type:"image", source:{type:"base64",...}}.
//
// Forme de `__vision` (pose par le superviseur) :
//   { media_type, data }        -> image resolue, rendue en bloc vision
//   { error, detail }           -> resolution impossible (ref expiree) -> note visible
// Forme d'un rejet a l'ENTREE (pose par le connecteur, garde taille/MIME) :
//   payload.image = { error, detail, ... }  -> note visible, jamais de bloc

/** Clone superficiel sans le champ de livraison transitoire. */
function sansVision(e) {
  const { __vision, ...reste } = e;
  return reste;
}

/**
 * @param {object|object[]} envelopes une enveloppe ou un lot
 * @returns {{content: Array<object>, imageCount: number}} content = blocs SDK
 *   (au moins un bloc texte), imageCount = nombre de blocs image emis.
 */
export function envelopesToUserContent(envelopes) {
  const lot = Array.isArray(envelopes) ? envelopes : [envelopes];
  const content = [];
  let buf = [];
  let imageCount = 0;

  const flush = () => {
    if (buf.length) {
      content.push({ type: "text", text: buf.join("\n") });
      buf = [];
    }
  };

  buf.push(
    lot.length === 1
      ? `[BUS] message recu de "${lot[0]?.from}" (type: ${lot[0]?.type}).`
      : `[BUS] ${lot.length} messages recus pendant ton absence, du plus ancien au plus recent.`
  );
  buf.push("");

  lot.forEach((e, i) => {
    const prefixe = lot.length > 1 ? `--- ${i + 1}/${lot.length} --- ` : "";
    buf.push(`${prefixe}de "${e?.from}" (type: ${e?.type})\nEnveloppe: ${JSON.stringify(sansVision(e))}`);

    const rejet = e?.payload?.image?.error;
    if (rejet) {
      buf.push(`[image recue mais NON affichable : ${rejet}${e.payload.image.detail ? ` (${e.payload.image.detail})` : ""}].`);
    }

    const v = e?.__vision;
    if (v && v.error) {
      buf.push(`[image indisponible : ${v.error}${v.detail ? ` (${v.detail})` : ""}].`);
    } else if (v && v.data && v.media_type) {
      const ref = e?.payload?.image?.ref;
      buf.push(`[image ci-dessous - ${v.media_type}${ref ? `, ref ${ref}` : ""}]`);
      flush(); // le bloc image suit immediatement le texte de son enveloppe
      content.push({
        type: "image",
        source: { type: "base64", media_type: v.media_type, data: v.data },
      });
      imageCount++;
    }
  });

  buf.push("");
  const affordance = imageCount
    ? ' Une ou plusieurs images sont jointes en bloc vision : tu les VOIS. Pour en transmettre une a un pair, inclus dans le payload de bus_publish un objet image avec sa ref, ex payload: { image: { ref: "img:..." }, text: "..." }.'
    : "";
  buf.push(
    lot.length === 1
      ? `Traite ce message. Pour repondre, utilise l'outil bus_publish avec to="${lot[0]?.from}" et reply_to="${lot[0]?.id}".${affordance}`
      : `Traite ces messages ENSEMBLE dans ce tour. Pour repondre a l'un d'eux, utilise bus_publish avec le \`to\` et le \`reply_to\` de l'enveloppe concernee.${affordance}`
  );
  flush();

  return { content, imageCount };
}
