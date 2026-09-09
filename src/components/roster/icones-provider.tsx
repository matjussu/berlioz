// ICÔNES DE PROVIDER - dessinées ici, servies par personne.
//
// CONTRAINTE MESURÉE, pas un goût : AgentAvatar.tsx:41 pose qu'« aucune donnee
// exterieure n'entre dans cette chaine » de rendu, et le dépôt ne portait au
// 09/09/2026 aucun logo tiers (public/ : tauri.svg, vite.svg ; src/assets/ :
// react.svg). Aller chercher un logo sur un CDN romprait cette propriété pour
// de la décoration - et un écran qui dépend du réseau pour se dessiner échoue
// hors ligne sans le dire. Tout est donc inline.
//
// CE QUE CES GLYPHES SONT, ET NE SONT PAS : des marques SIMPLIFIÉES, redessinées
// en formes géométriques pour être lisibles à 16-20 px. Ce ne sont pas les logos
// officiels des marques, et ils ne prétendent pas l'être : ils servent à
// distinguer une carte d'une autre d'un coup d'oeil.
//
// TROIS RÈGLES DE DESSIN, chacune pour une raison :
//   - monochrome à `currentColor`, jamais les couleurs de marque : la palette
//     Berlioz est étroite, un logo en couleur y crie, et une icône monochrome
//     traverse les états actif/inactif sans se refaire ;
//   - aucun <text> : un texte SVG rétrécit avec son viewBox et serait illisible
//     à la taille visée - les monogrammes sont donc des tracés ;
//   - un seul viewBox 24x24 et une seule épaisseur de trait, sinon les icônes
//     n'ont pas le même poids visuel côte à côte dans une liste.
//
// Les ids sont ceux de sidecar/src/mcp/providers.mjs, qui fait autorité. Un id
// sans icône ici ne casse rien : il rend le glyphe neutre (voir IconeProvider).

const TRAITS = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Les tracés, par id de provider. Un id absent d'ici tombe sur le neutre. */
const GLYPHES: Record<string, React.ReactNode> = {
  // Le G, réduit à son arc et sa barre.
  google: (
    <>
      <path d="M20.4 12.2a8.4 8.4 0 1 1-2.5-6" />
      <path d="M20.4 12.2h-8.2" />
    </>
  ),
  // Le carré de Notion et son N.
  notion: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M9 16.5v-9l6 9v-9" />
    </>
  ),
  // Le triangle de Vercel.
  vercel: <path d="M12 4.5 21 19.5H3z" />,
  // Éclat rayonnant, dans l'esprit de la marque Anthropic.
  anthropic: (
    <>
      <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
    </>
  ),
  // Le cristal facetté d'Obsidian.
  obsidian: (
    <>
      <path d="M13.2 2.6 5.5 7.4 7.4 18.6l6.6 2.8 4.5-6.2-1.8-10z" />
      <path d="m13.2 2.6 1.5 12.6 3.8-.4M14.7 15.2 7.4 18.6" />
    </>
  ),
  // L'avion de papier de Telegram.
  telegram: (
    <>
      <path d="M21.5 3.5 2.5 11l6.3 2.3z" />
      <path d="m8.8 13.3 1 6.6 3.1-4.1 5.4 3.6 3.2-15.9z" />
    </>
  ),
  // L'éclair de Supabase.
  supabase: <path d="M13.2 2.2 4.4 13.4h6.3l-.9 8.4 8.8-11.2h-6.3z" />,
  // Les rails de Railway.
  railway: (
    <>
      <path d="M4.5 4.5v15M9.5 4.5v15M14.5 4.5v15M19.5 4.5v15" />
      <path d="M3 9.5h18" />
    </>
  ),
  // Le livre ouvert de Context7 : de la doc, c'est ce qu'il sert.
  context7: (
    <>
      <path d="M12 6.8S10.2 5 4.5 5v13c5.7 0 7.5 1.8 7.5 1.8s1.8-1.8 7.5-1.8V5c-5.7 0-7.5 1.8-7.5 1.8z" />
      <path d="M12 6.8v13" />
    </>
  ),
  // L'étincelle de Superpowers.
  superpowers: <path d="M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1L2.5 12l7.1-2.4z" />,
  // Une silhouette : Matt Pocock est une personne, pas une entreprise.
  "matt-pocock": (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20.5a7.2 7.2 0 0 1 14.4 0" />
    </>
  ),
  // Une feuille à coin plié : Sylphx sert des PDF.
  sylphx: (
    <>
      <path d="M13.8 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.2z" />
      <path d="M13.8 2.5v5.7h5.7" />
    </>
  ),
  // Une onde : Whisper transcrit du son. Nomme la technologie, et rien d'autre -
  // le serveur exécute whisper.cpp en local et n'appelle aucun service OpenAI.
  whisper: <path d="M3 12h1.8M7 8.5v7M10.5 5.5v13M14 8v8M17.5 10.2v3.6M21 12h-.2" />,
  // Une loupe sur des lignes : qmd cherche dans des documents locaux.
  qmd: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5M7.8 9h5.4M7.8 12h3.4" />
    </>
  ),
  // Une maison : ce que Matteo a écrit lui-même.
  maison: (
    <>
      <path d="M3.5 10.8 12 3.5l8.5 7.3v9.2a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
      <path d="M9.6 21v-6.4h4.8V21" />
    </>
  ),
  // NON ATTRIBUÉ : un contour interrompu. Il doit se lire comme une place
  // vide - un emplacement qui attend une attribution - et surtout pas comme
  // une marque de plus.
  "non-attribue": <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3" strokeDasharray="3 2.6" />,
};

/**
 * L'icône d'un provider. Un id inconnu - ou connu du moteur mais pas encore
 * dessiné ici - rend le glyphe « non attribué » plutôt que rien : une carte
 * sans icône se lirait comme un défaut d'affichage, alors que la seule chose
 * qui manque est un dessin.
 */
export function IconeProvider({
  provider,
  taille = 16,
  className = "",
}: {
  provider: string;
  taille?: number;
  className?: string;
}) {
  const glyphe = GLYPHES[provider] ?? GLYPHES["non-attribue"];
  return (
    <svg
      viewBox="0 0 24 24"
      width={taille}
      height={taille}
      aria-hidden="true"
      focusable="false"
      className={`flex-none ${className}`}
      {...TRAITS}
    >
      {glyphe}
    </svg>
  );
}

/** Vrai si ce provider a son propre dessin (sert au test de couverture). */
export function aUnGlyphe(provider: string): boolean {
  return Object.prototype.hasOwnProperty.call(GLYPHES, provider);
}

export const IDS_GLYPHES = Object.keys(GLYPHES);
