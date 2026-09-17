// ICÔNES DE PROVIDER - vrais logos de marque, embarqués en local.
//
// CONTRAINTE MESURÉE, et elle n'a pas bougé avec le passage aux vrais logos :
// AgentAvatar.tsx:41 pose qu'« aucune donnee exterieure n'entre dans cette
// chaine » de rendu. Les tracés sont donc INLINE. Aucun CDN, aucun <img src>,
// aucun fetch : l'écran se dessine hors ligne, exactement comme avant.
//
// D'OÙ VIENNENT LES TRACÉS (règle 13) : de `simple-icons` 16.30.0, la
// collection de référence des marques officielles - un paquet récupéré HORS du
// dépôt, dont on a extrait les chemins pour les recopier ici. Berlioz ne gagne
// donc aucune dépendance : le paquet a servi de source, pas de bibliothèque.
// Chaque entrée cite son fichier d'origine et la couleur officielle de la
// marque. Ce ne sont pas des redessins de mémoire - c'était le cas de la
// version précédente de ce fichier, et c'est précisément ce que Matteo a
// écarté le 09/09.
//
// USAGE DES MARQUES : application personnelle de Matteo, non distribuée, les
// logos servent à identifier un service. Les marques appartiennent à leurs
// propriétaires.
//
// LES QUATRE MARQUES QUASI-NOIRES SONT RENDUES EN `currentColor`, et c'est le
// seul écart assumé au « multicolore » demandé. Vercel et Notion sont
// officiellement #000000, Railway #0B0D0E, Anthropic #191919 ; le panneau
// sombre de Berlioz est #171614 depuis la refonte V7 du 10/09 (--v7-feuille en
// mode sombre, index.css ; c'était #1b1b1e avant, et le raisonnement ne change
// pas d'un iota). Un triangle noir sur ce fond n'est pas un logo, c'est un trou. La FORME officielle est conservée - c'est
// elle qui rend un logo reconnaissable - et seule la teinte suit le thème,
// exactement ce que font Vercel et Notion dans leurs propres interfaces
// sombres. Les marques chromatiques (Google, Telegram, Supabase, Obsidian)
// gardent, elles, leur couleur officielle dans les deux thèmes.
//
// LES PROVIDERS SANS MARQUE gardent un glyphe neutre dessiné ici (décision
// Matteo, 09/09) : Maison, Non attribué, qmd, Superpowers, Sylphx, Matt Pocock,
// Whisper. Aucun d'eux n'a de logo officiel, et en inventer un ferait passer un
// dessin maison pour une identité de marque.
//
// Context7 n'a PAS de logo dans la source : il tombe sur le glyphe neutre, en
// attente d'arbitrage (le logo Upstash, son éditeur, existe côté source mais
// afficherait une marque différente du nom porté par la carte).
//
// Les ids de PROVIDER sont ceux de sidecar/src/mcp/providers.mjs, qui fait autorité.
// Le dictionnaire porte aussi des icônes de LIENS, qui ne sont pas des providers
// (grep du 15/09 : aucun id `github` dans providers.mjs) : `github` (liens du
// projet, 10/09), puis `claude` et `googledrive` (réglette de liens de l'accueil,
// 15/09, ordre 2026-09-15-2106), puis `whatsapp`, `moodle` et `monportail` (liste
// de liens de Matteo donnée à la recette du 17/09, ordre 2026-09-17-1700 ;
// `telegram` existait déjà). `ent-dauphine` a été retiré au même moment : l'ENT
// sort de la liste de Matteo et son glyphe n'avait plus aucun usage (grep du 17/09).

/** Traits communs aux glyphes DESSINÉS (jamais aux logos de marque). */
const NEUTRE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Les tracés, par id de provider. Un id absent tombe sur le neutre. */
const GLYPHES: Record<string, React.ReactNode> = {
  // ---------- MARQUES OFFICIELLES (simple-icons 16.30.0) ----------
  // Google - simple-icons 16.30.0, google.svg ; couleur officielle #4285F4
  google: <path fill="#4285F4" d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />,
  // Notion - simple-icons 16.30.0, notion.svg ; couleur officielle #000000 (quasi-noir) -> currentColor, sinon invisible sur le panneau sombre #171614
  notion: <path fill="currentColor" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" />,
  // Vercel - simple-icons 16.30.0, vercel.svg ; couleur officielle #000000 (quasi-noir) -> currentColor, sinon invisible sur le panneau sombre #171614
  vercel: <path fill="currentColor" d="m12 1.608 12 20.784H0Z" />,
  // Anthropic - simple-icons 16.30.0, anthropic.svg ; couleur officielle #191919 (quasi-noir) -> currentColor, sinon invisible sur le panneau sombre #171614
  anthropic: <path fill="currentColor" d="M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z" />,
  // Obsidian - simple-icons 16.30.0, obsidian.svg ; couleur officielle #7C3AED
  obsidian: <path fill="#7C3AED" d="M19.355 18.538a68.967 68.959 0 0 0 1.858-2.954.81.81 0 0 0-.062-.9c-.516-.685-1.504-2.075-2.042-3.362-.553-1.321-.636-3.375-.64-4.377a1.707 1.707 0 0 0-.358-1.05l-3.198-4.064a3.744 3.744 0 0 1-.076.543c-.106.503-.307 1.004-.536 1.5-.134.29-.29.6-.446.914l-.31.626c-.516 1.068-.997 2.227-1.132 3.59-.124 1.26.046 2.73.815 4.481.128.011.257.025.386.044a6.363 6.363 0 0 1 3.326 1.505c.916.79 1.744 1.922 2.415 3.5zM8.199 22.569c.073.012.146.02.22.02.78.024 2.095.092 3.16.29.87.16 2.593.64 4.01 1.055 1.083.316 2.198-.548 2.355-1.664.114-.814.33-1.735.725-2.58l-.01.005c-.67-1.87-1.522-3.078-2.416-3.849a5.295 5.295 0 0 0-2.778-1.257c-1.54-.216-2.952.19-3.84.45.532 2.218.368 4.829-1.425 7.531zM5.533 9.938c-.023.1-.056.197-.098.29L2.82 16.059a1.602 1.602 0 0 0 .313 1.772l4.116 4.24c2.103-3.101 1.796-6.02.836-8.3-.728-1.73-1.832-3.081-2.55-3.831zM9.32 14.01c.615-.183 1.606-.465 2.745-.534-.683-1.725-.848-3.233-.716-4.577.154-1.552.7-2.847 1.235-3.95.113-.235.223-.454.328-.664.149-.297.288-.577.419-.86.217-.47.379-.885.46-1.27.08-.38.08-.72-.014-1.043-.095-.325-.297-.675-.68-1.06a1.6 1.6 0 0 0-1.475.36l-4.95 4.452a1.602 1.602 0 0 0-.513.952l-.427 2.83c.672.59 2.328 2.316 3.335 4.711.09.21.175.43.253.653z" />,
  // Telegram - simple-icons 16.30.0, telegram.svg ; couleur officielle #26A5E4
  telegram: <path fill="#26A5E4" d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />,
  // Supabase - simple-icons 16.30.0, supabase.svg ; couleur officielle #3FCF8E
  supabase: <path fill="#3FCF8E" d="M11.9 1.036c-.015-.986-1.26-1.41-1.874-.637L.764 12.05C-.33 13.427.65 15.455 2.409 15.455h9.579l.113 7.51c.014.985 1.259 1.408 1.873.636l9.262-11.653c1.093-1.375.113-3.403-1.645-3.403h-9.642z" />,
  // Railway - simple-icons 16.30.0, railway.svg ; couleur officielle #0B0D0E (quasi-noir) -> currentColor, sinon invisible sur le panneau sombre #171614
  railway: <path fill="currentColor" d="M.113 10.27A13.026 13.026 0 000 11.48h18.23c-.064-.125-.15-.237-.235-.347-3.117-4.027-4.793-3.677-7.19-3.78-.8-.034-1.34-.048-4.524-.048-1.704 0-3.555.005-5.358.01-.234.63-.459 1.24-.567 1.737h9.342v1.216H.113v.002zm18.26 2.426H.009c.02.326.05.645.094.961h16.955c.754 0 1.179-.429 1.315-.96zm-17.318 4.28s2.81 6.902 10.93 7.024c4.855 0 9.027-2.883 10.92-7.024H1.056zM11.988 0C7.5 0 3.593 2.466 1.531 6.108l4.75-.005v-.002c3.71 0 3.849.016 4.573.047l.448.016c1.563.052 3.485.22 4.996 1.364.82.621 2.007 1.99 2.712 2.965.654.902.842 1.94.396 2.934-.408.914-1.289 1.458-2.353 1.458H.391s.099.42.249.886h22.748A12.026 12.026 0 0024 12.005C24 5.377 18.621 0 11.988 0z" />,
  // GitHub - simple-icons 16.30.0, github.svg ; couleur officielle #181717 (quasi-noir) -> currentColor, sinon invisible sur le panneau sombre #171614
  // AJOUTE LE 10/09 pour le bloc « liens utiles » (chantier C3) : il manquait, et c'est
  // le seul hote qui compte vraiment dans ce bloc - un depot sur trois projets de Matteo
  // sur quatre. Sans lui le lien principal tombait sur le glyphe neutre, en silence.
  github: <path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />,

  // AJOUTÉS LE 15/09 pour la réglette de liens de l'accueil (ordre 2026-09-15-2106),
  // avec la même règle de couleur que les marques ci-dessus. PROVENANCE VÉRIFIÉE le 15/09
  // au soir : les deux tracés, recopiés par script de `gen-reglette.mjs` (pièce de
  // l'ordre), ont été comparés lettre à lettre à l'attribut d de claude.svg et de
  // googledrive.svg de simple-icons@16.30.0 (jsdelivr) : identiques, 1811 et 483
  // caractères ; couleurs officielles lues dans data/simple-icons.json de la même
  // version. Même comparaison faite indépendamment par Jarvis.
  // Claude - claude.svg ; couleur officielle #D97757. Distinct d'`anthropic` (l'éditeur,
  // logo « A ») : la réglette nomme le service, pas la société.
  claude: <path fill="#D97757" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />,
  // Google Drive - googledrive.svg ; couleur officielle #4285F4
  googledrive: <path fill="#4285F4" d="M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574zm-4.76 1.73a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214zm2.259 12.653-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z" />,

  // AJOUTÉS LE 17/09 pour la liste de liens de Matteo (ordre 2026-09-17-1700, sous-lot 1),
  // même règle de couleur que les marques ci-dessus. PROVENANCE (règle 13) : tracés recopiés
  // depuis simple-icons 16.30.0 (jsdelivr, icons/whatsapp.svg = 1104 car., icons/moodle.svg
  // = 992 car.) ; couleurs officielles lues dans data/simple-icons.json de la même version
  // (WhatsApp #25D366, Moodle #F98012). `telegram`, déjà présent plus haut, sert le lien
  // Telegram de la même liste.
  // WhatsApp - whatsapp.svg ; couleur officielle #25D366 (chromatique, gardée dans les deux thèmes).
  whatsapp: <path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />,
  // Moodle - moodle.svg ; couleur officielle #F98012 (chromatique, gardée dans les deux thèmes).
  moodle: <path fill="#F98012" d="M12 0C5.3726 0 0 5.3726 0 12s5.3726 12 12 12 12-5.3726 12-12S18.6274 0 12 0Zm1.1348 5.7402.0351.123-2.7363 1.9903c.3694.2606.7968.609 1.0078.8438l.0762.1035c-1.2878 2.2571-3.737 3.0557-6.3164 2.1816l.0195-.1601h-.002c-.0784-.5679-.0962-1.0524-.0585-1.463-.7507-.003-1.5298-.0402-2.2832-.0663l-.5157.0175c-.0994.8449-.0351 2.135-.0254 2.3223.3492 1.2819.2977 2.2907.295 3.5293-.4134-1.0028-.8995-2.097-.416-3.4668l-.0098-.3183c-.0007-.0143-.0683-1.1532.037-2.0625l-.4081.0136-.0371-.1191C5.7922 6.8402 8.5032 6.218 13.1348 5.7402Zm1.623 2.5137c1.2202 0 2.1885.2691 2.9043.8066.8138.601 1.2207 1.4866 1.2207 2.6582v5.6856h-2.7344v-5.3691c0-1.1225-.4634-1.6836-1.3906-1.6836-.9278 0-1.3906.561-1.3906 1.6836v5.3691h-2.7344v-5.3691c0-.5183-.0986-.9144-.293-1.1934.6172-.435 1.1534-1.0124 1.5723-1.7246.0297.029.0597.0574.0879.0879.5044-.6349 1.4233-.9512 2.7578-.9512zm-9.6094 3.2344c.932.3 1.8614.393 2.7364.287a3.5455 3.5455 0 0 0-.0098.2599v5.3691H5.1426v-5.6855c0-.0787.0022-.1544.0058-.2305z" />,

  // ---------- GLYPHES NEUTRES : providers sans logo de marque ----------
  // Dessinés ici, et assumés comme tels. Chacun dit ce que l'outil FAIT, ce qui
  // est la seule chose honnête à montrer quand il n'y a pas de marque.

  // Un haltère : Sports PSL, le portail sports de l'université (monportail.psl.eu), qui
  // n'a pas de logo dans la source. Glyphe dessiné aux traits NEUTRE comme les autres
  // sans marque : il nomme l'activité (le sport) plutôt que d'inventer une identité de
  // marque (décision du 09/09). Ajouté le 17/09 (ordre 2026-09-17-1700, sous-lot 1), il
  // remplace `ent-dauphine`, retiré en même temps que le lien ENT.
  monportail: (
    <g {...NEUTRE}>
      <path d="M6.5 12h11M6.5 8.5v7M17.5 8.5v7M4 10v4M20 10v4" />
    </g>
  ),

  // Une étincelle : Superpowers est une bibliothèque de méthodes.
  superpowers: (
    <g {...NEUTRE}>
      <path d="M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1L2.5 12l7.1-2.4z" />
    </g>
  ),
  // Une silhouette : Matt Pocock est une personne, pas une entreprise.
  "matt-pocock": (
    <g {...NEUTRE}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20.5a7.2 7.2 0 0 1 14.4 0" />
    </g>
  ),
  // Une feuille à coin plié : Sylphx sert des PDF.
  sylphx: (
    <g {...NEUTRE}>
      <path d="M13.8 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.2z" />
      <path d="M13.8 2.5v5.7h5.7" />
    </g>
  ),
  // Une onde : Whisper transcrit du son. Nomme la technologie et rien d'autre -
  // le serveur exécute whisper.cpp en local, aucun service OpenAI n'est appelé,
  // et c'est pour ça qu'aucun logo OpenAI n'apparaît ici.
  whisper: (
    <g {...NEUTRE}>
      <path d="M3 12h1.8M7 8.5v7M10.5 5.5v13M14 8v8M17.5 10.2v3.6M21 12h-.2" />
    </g>
  ),
  // Une loupe sur des lignes : qmd cherche dans des documents locaux.
  qmd: (
    <g {...NEUTRE}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5M7.8 9h5.4M7.8 12h3.4" />
    </g>
  ),
  // Un livre ouvert : Context7 sert de la documentation. Provisoire - la marque
  // n'est pas dans la source, l'arbitrage est en attente.
  context7: (
    <g {...NEUTRE}>
      <path d="M12 6.8S10.2 5 4.5 5v13c5.7 0 7.5 1.8 7.5 1.8s1.8-1.8 7.5-1.8V5c-5.7 0-7.5 1.8-7.5 1.8z" />
      <path d="M12 6.8v13" />
    </g>
  ),
  // Une maison : ce que Matteo a écrit lui-même.
  maison: (
    <g {...NEUTRE}>
      <path d="M3.5 10.8 12 3.5l8.5 7.3v9.2a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
      <path d="M9.6 21v-6.4h4.8V21" />
    </g>
  ),
  // NON ATTRIBUÉ : un contour interrompu. Il doit se lire comme une place vide -
  // un emplacement qui attend une attribution - et surtout pas comme une marque.
  "non-attribue": (
    <g {...NEUTRE}>
      <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3" strokeDasharray="3 2.6" />
    </g>
  ),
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
