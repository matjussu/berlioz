// TABLEAU DE BORD PROJET (design 4a). Tout vient de project.digest : ordres du
// bus, approbations du hub, activite git LOCALE, assets attaches. Rien n'est
// saisi a la main, rien n'est deduit d'un chiffre qu'on n'a pas.
//
// Volontairement ABSENTS parce que le moteur ne les expose pas (arbitrage
// Jarvis 21/07) : etat de CI et derniere mise en production. Un feu vert
// invente serait le pire cas. Ils reviendront avec le niveau 2 de la spec
// (jeton optionnel) - en attendant, pas d'emplacement vide qui reclame.

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type {
  AgentStatus,
  AssetEntry,
  Blocker,
  Metadonnees,
  ProjectDigest,
  RegistreGroupe,
} from "@/lib/agentHost";
import { agentHost } from "@/lib/agentHost";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
// La couverture generee du hero (lot 4b) : LA MEME fonction que la vitrine, et
// la meme graine prefixee `projet:`. Deux generateurs, ou deux graines, et le
// meme projet porterait deux images differentes selon qu'on le regarde de
// dehors ou de dedans - on lirait deux projets la ou il n'y en a qu'un.
import { illustrationProjet } from "@/lib/agentAvatar";
import { formatClock, formatRelative } from "@/lib/format";
import { estClos, estOuvert } from "@/lib/etat-ordre.mjs";
// Tri des assets : selecteur PUR sorti du composant le 10/09 pour etre mesurable
// (src/lib/assets-vue.test.mjs). On ne peut pas demander a un composant React,
// sous node, dans quel ORDRE il a rendu ses vignettes.
//
// LE FILTRE N'EST PLUS APPELE ICI EN USAGE NORMAL (lot 4c) : la recherche a
// demenage dans le tiroir. Il reste importe pour la seule branche du levier
// `assets-recherche-double`, qui REMET un champ dans cette fiche - un levier
// doit vivre la ou le defaut se commettrait.
import { filtrerAssets, listerAssets } from "@/lib/assets-vue.mjs";
import {
  GENRE_DEPOT,
  adresseUtilisable,
  iconeDeLHote,
  liensAEcrire,
} from "@/lib/liens-projet.mjs";
import type { DepotResolu, LienProjet } from "@/lib/liens-projet.mjs";
import { IconeProvider } from "../icones-provider";
import { uiSabotaged } from "@/lib/uiSabotage";
import { AssetCard } from "./AssetCard";
// Le tiroir fichiers (lot 4c) : la planche de gauche qui porte la liste
// COMPLETE et l'unique recherche. Import direct et non `lazy` : il ne tire
// aucune dependance lourde (il reutilise `AssetCard`, deja dans ce bundle), et
// son contenu ne se monte de toute facon qu'a l'ouverture.
import { TiroirFichiers } from "./TiroirFichiers";
// Charge a la demande : Plate (l'editeur/lecteur Markdown) ne pese sur le bundle
// que lorsqu'on ouvre reellement un document.
const DocumentView = lazy(() =>
  import("./DocumentView").then((m) => ({ default: m.DocumentView })),
);
// L'apercu leger (tous types sauf md) ne charge NI Plate NI l'editeur : ouvrir
// une image ne doit pas tirer le lecteur Markdown dans le bundle.
const ApercuView = lazy(() =>
  import("./ApercuView").then((m) => ({ default: m.ApercuView })),
);

const CHAMP =
  " border border-rk-line bg-rk-field px-3 py-1.5 text-[12.5px] text-rk-bright outline-none focus:border-rk-line";

// LE FORMULAIRE D'ATTACHE A ETE RETIRE (chantier reflet-du-dossier, 27/08). Les
// assets ne sont plus attaches a la main : ils sont SCANNES depuis le dossier du
// projet et references en place. Le dossier EST la source ; un formulaire pour y
// ajouter des fichiers redirait ce que le scan lit deja.

/** Le statut DERIVE (metadonnees.statut), en francais. */
const STATUT_LABEL: Record<string, string> = {
  actif: "Actif",
  inactif: "Inactif",
  archive: "Archivé",
};

/**
 * COULEUR par langage, facon GitHub (linguist). "Autres" et l'inconnu tombent sur
 * un gris neutre. Ce sont des couleurs de MARQUE, pas des tokens de theme : elles
 * restent les memes en clair et en sombre, comme la barre de langages de GitHub.
 */
const LANG_COULEURS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Swift: "#f05138",
  Java: "#b07219",
  Python: "#3572a5",
  Rust: "#dea584",
  Go: "#00add8",
  Ruby: "#701516",
  PHP: "#4f5d95",
  C: "#555555",
  "C++": "#f34b7d",
  "C#": "#178600",
  Kotlin: "#a97bff",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Astro: "#ff5a03",
  Shell: "#89e051",
  SQL: "#e38c00",
  Dart: "#00b4ab",
  Lua: "#000080",
  Scala: "#c22d40",
  R: "#198ce7",
};
const COULEUR_AUTRES = "#71717a";

/** Segments de la barre de langages : le top montre + le bucket "Autres" agrege.
 *  Vide quand la mesure n'existe pas (l'en-tete n'affiche alors pas de barre). */
function segmentsLangages(meta: Metadonnees | undefined) {
  if (!meta?.langages?.disponible) return [];
  const segs = meta.langages.langages.map((l) => ({
    langage: l.langage,
    pct: l.pct,
    couleur: LANG_COULEURS[l.langage] ?? COULEUR_AUTRES,
  }));
  if (meta.langages.autres_pct > 0.05) {
    segs.push({ langage: "Autres", pct: meta.langages.autres_pct, couleur: COULEUR_AUTRES });
  }
  return segs;
}

/**
 * Geste "ajouter une decision".
 *
 * LA CASE « importée (avant Berlioz) » EST RETIREE DU FORMULAIRE le 15/09
 * (recette de Matteo, ordre 2026-09-15-1108), et « Consigner » devient
 * « Ajouter ». Ce qui part, c'est la SAISIE de l'etiquette depuis cet ecran, pas
 * l'etiquette : les decisions deja importees gardent leur badge plus bas, et le
 * verbe `project.decision` accepte toujours `provenance`
 * (sidecar/src/projects/provenance.mjs, lu le 15/09). Une decision ajoutee ici
 * part donc sans provenance, c'est-a-dire native - ce que
 * `projets-ui.verif.mjs` (P3) lit sur le disque.
 */
function DecisionForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [titre, setTitre] = useState("");
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const ajouter = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("project.decision", {
        slug,
        title: titre.trim(),
        rationale: raison.trim() || undefined,
        by: "ui",
      });
      setTitre("");
      setRaison("");
      onDone();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          className={`${CHAMP} flex-1`}
          value={titre}
          placeholder="décision (titre)"
          aria-label="Titre de la décision"
          onChange={(e) => setTitre(e.target.value)}
        />
        <input
          className={`${CHAMP} flex-1`}
          value={raison}
          placeholder="pourquoi (optionnel)"
          aria-label="Justification de la décision"
          onChange={(e) => setRaison(e.target.value)}
        />
        <button
          type="button"
          className="rk-btn-3"
          disabled={!titre.trim() || occupe}
          onClick={ajouter}
        >
          {occupe ? "…" : "Ajouter"}
        </button>
      </div>
      {erreur && <div className="text-[12px] text-rk-accent-txt">{erreur}</div>}
    </div>
  );
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * LE VOCABULAIRE DES LIENS ET LA DERIVATION DU DEPOT ONT QUITTE CE FICHIER
 * (chantier C3, 10/09) : ils vivent dans `src/lib/liens-projet.mjs`.
 *
 * Ils y sont partis parce qu'ils etaient ECRITS DEUX FOIS. Le meme vocabulaire
 * (`LIENS_CONNUS`) etait recopie dans la surface telephone, et la meme
 * derivation du remote git (`repoWebUrl`) y etait refaite - avec, comme trace de
 * cette duplication, un commentaire qui l'assumait « au pire on lit prod au lieu
 * de Site en production ». Le moteur les applique maintenant AVANT de
 * transporter, donc les deux surfaces recoivent des libelles deja resolus et un
 * depot deja resolu : il n'y a plus de second exemplaire a tenir d'accord.
 *
 * AUCUN ETAT N'EST AFFICHE A COTE D'UN LIEN, et c'est une regle, pas un oubli.
 * L'arbitrage du 21/07 (en-tete de ce fichier) interdit l'etat de CI et la
 * derniere mise en production parce que le moteur ne les mesure pas. La pente de
 * ce lot etait d'ajouter une pastille « en ligne » ; elle reviendrait aussi par
 * une couleur ou par le mot « actif ».
 *
 * Un lien que l'utilisateur a donne est honnete : on ne pretend rien sur ce
 * qu'il y a au bout. Un voyant vert, lui, affirme une mesure qu'on n'a pas
 * faite. La seule chose qu'on dit d'une adresse, c'est d'ou elle vient
 * (« pré-rempli du dépôt git »), et ca c'est une mesure.
 */

/**
 * Point de rang : un carre d'encre, plus une pastille teintee par agent.
 *
 * La couleur par agent disait "cette ligne appartient au turquoise", ce qui
 * suppose d'avoir appris la convention. Elle est remplacee, la ou l'agent
 * compte vraiment, par son avatar - reconnaissable sans convention. Partout
 * ailleurs le point redevient ce qu'il est : une puce de liste.
 */
function Puce() {
  // La taille 6 n'etait demandee que par les blocs « Non classé » et « Non
  // rattaché », retires le 15/09 : le prop est parti avec eux.
  return <span className="flex-none bg-rk-dim" style={{ width: 7, height: 7 }} />;
}

function Section({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  /** Geste propre a la section, pose a droite de son titre. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      {/* L'EN-TETE DE SECTION EST UN BANDEAU (V7 .sec-head), plus un titre
          flottant au-dessus de son contenu : fond de feuille, filet en bas,
          pleine largeur de sa colonne. C'est ce qui donne a la fiche son
          rythme de registre - on lit une suite de bandeaux, pas une pile de
          paragraphes.

          Le CHIFFRE reste un aplat d'orange a l'encre (5,37:1, arbitrage du
          lot 0a) et il ne s'affiche qu'a partir de 1 : un "0" en pastille
          d'alerte dirait qu'il y a quelque chose a regarder la ou il n'y a
          rien, et c'est exactement le defaut que le lot 3c a corrige sur la
          colonne Bloquee du planning. */}
      <div className="rk-sec-head">
        <span className="flex items-center gap-2.5">
          <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">{title}</span>
          {count !== undefined && count > 0 && (
            <span className="flex h-[18px] min-w-[18px] items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
              {count}
            </span>
          )}
        </span>
        {action && <span className="flex flex-none items-center">{action}</span>}
      </div>
      <div className="px-[22px] py-4">{children}</div>
    </div>
  );
}

/**
 * LES LIENS DU PROJET, DANS LE BOUTON « LIENS » DU HERO (V7 .liens,
 * berlioz-projets.html l.74-82 et l.361-368).
 *
 * ILS ONT QUITTE LE CORPS DE LA FICHE le 15/09 (recette de Matteo, ordre
 * 2026-09-15-1108) : le bloc « Liens utiles » ENTIER - la liste et le geste de
 * saisie - passe dans un bouton deroulant en bas a droite du hero. Rien du geste
 * n'est perdu (D7) : lister, modifier, ajouter, retirer, enregistrer, annuler et
 * le refus nomme d'une adresse vivent dans le panneau, sous les memes portes
 * `data-bloc="liens-utiles"` et `data-liens-*`. Deux elements sont retires et
 * nommes : le bandeau de section « Liens utiles » et sa pastille de compte - le
 * panneau ouvert montre les liens eux-memes.
 *
 * CE QUE LE BLOC AVAIT REPARE (chantier C3, 10/09), et qui tient toujours. Il y
 * avait deux moities qui ne se parlaient pas : une section « Liens du projet »
 * qui affichait des adresses que PERSONNE ne pouvait saisir - aucun appel a
 * `project.create` n'existait dans tout `src/`, et le telephone disait pourtant
 * a Matteo « se saisit sur le bureau » - et un bouton « Dépôt » dans le pouls,
 * derive du remote git, donc absent des que le dossier n'etait pas un depot git.
 * Les deux defauts avaient la meme cause : un lien n'etait pas une chose qu'on
 * pouvait POSSEDER.
 *
 * LE BOUTON EXISTE MEME SANS LIEN, pour la raison qui faisait deja afficher la
 * section vide : c'est precisement quand un projet n'a aucun lien qu'il faut
 * pouvoir en ajouter un.
 *
 * UN LIEN S'OUVRE DEHORS, par `ouvrirDehors` (plugin opener au bureau, repli
 * `window.open` ailleurs), et plus par une ancre `target="_blank"`, qui ne
 * s'ouvrait pas au bureau (recette du 15/09). L'ancre garde son `href` : un
 * lecteur d'ecran lit toujours un lien, et son adresse reste lisible.
 *
 * LE PANNEAU S'OUVRE VERS LE BAS, ecart nomme a la maquette qui l'ouvre vers le
 * haut sur une liste de trois liens. Le hero fait 210 px et coupe ce qui deborde
 * (`overflow: hidden`, comme la maquette), et ce panneau porte aussi l'EDITION,
 * dont chaque ligne ajoute un rang de champs : vers le haut, il serait rogne par
 * le hero ou recouvrirait la barre haute. Il vit donc HORS du hero, dans
 * `.rk-hero-cadre`, et descend sur la specbar. `liens-projet-geste.verif.mjs`
 * (G0) exige que ses quatre coins soient les siens.
 *
 * UNE EDITION EN COURS NE SE FERME PAS EN SILENCE : ni le clic dehors, ni Echap,
 * ni le bouton ne referment le panneau tant qu'on n'a pas enregistre ou annule.
 * Refermer effacerait les lignes tapees sans rien dire.
 */
function LiensHero({
  slug,
  affichee,
  depot,
  onEcrit,
}: {
  slug: string;
  /** La liste COMPOSEE par le moteur (depot en tete, jamais deux fois). Cet
   *  ecran ne la recompose pas : le telephone lit la meme, et une composition
   *  refaite ici serait un second exemplaire de la regle. */
  affichee: LienProjet[];
  depot: DepotResolu | null;
  onEcrit: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [edition, setEdition] = useState(false);
  const [lignes, setLignes] = useState<{ label: string; url: string; genre?: string }[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const cadre = useRef<HTMLDivElement>(null);

  // LEVIERS regle 9, lus ICI et injectes : `uiSabotaged` est localStorage-only,
  // donc inerte sous node - le module pur ne peut pas les lire lui-meme sans
  // devenir intestable. Meme patron que les assets.
  const leviers = {
    iconeToujoursNeutre: uiSabotaged("liens-icone-toujours-neutre"),
    urlBrute: uiSabotaged("liens-url-brute"),
    schemaNonFiltre: uiSabotaged("liens-schema-non-filtre"),
  };
  // LEVIER `liens-ancre-seule` : le lien redevient l'ancre d'avant le 15/09,
  // sans geste. Il vit ICI parce que c'est ici que le defaut se commettrait.
  const ancreSeule = uiSabotaged("liens-ancre-seule");

  // Clic dehors et Echap referment le panneau - hors edition seulement.
  useEffect(() => {
    if (!ouvert || edition) return;
    const dehors = (e: MouseEvent) => {
      if (cadre.current && !cadre.current.contains(e.target as Node)) setOuvert(false);
    };
    const echap = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setOuvert(false);
    };
    document.addEventListener("mousedown", dehors);
    window.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("mousedown", dehors);
      window.removeEventListener("keydown", echap);
    };
  }, [ouvert, edition]);

  /**
   * L'ICONE, SEULEMENT QUAND ELLE DIT QUELQUE CHOSE.
   *
   * `iconeDeLHote` rend « non-attribue » pour un hote inconnu, et ce glyphe
   * neutre est le bon defaut LA OU IL A ETE ECRIT : sur une carte de provider,
   * une case vide se lirait comme un defaut d'affichage. Ici c'est l'inverse -
   * une ligne de liens ou trois adresses sur cinq portent le meme carre vide
   * donne a lire des icones cassees, pas une absence d'icone. Constate a
   * l'oracle sur la capture du 10/09, avant de figer la baseline.
   *
   * En EDITION la place est gardee malgre tout : sans elle, les champs de deux
   * lignes voisines ne s'alignent plus selon que l'hote est connu ou non.
   */
  const iconeOuRien = (url: string) => {
    const id = iconeDeLHote(url, leviers);
    return id === "non-attribue" ? null : id;
  };

  const modifier = () => {
    // Les lignes partent de la liste AFFICHEE, donc avec le depot deja
    // pre-rempli - derivation comprise. C'est ce pre-remplissage qui rend le
    // geste « corriger le depot » possible sans le retaper, et `liensAEcrire`
    // se charge de ne pas figer une derivation que Matteo n'a pas touchee.
    setLignes(affichee.map((l) => ({ label: l.label, url: l.url, ...(l.genre ? { genre: l.genre } : {}) })));
    setErreur(null);
    setEdition(true);
  };

  const majLigne = (i: number, champ: "label" | "url", valeur: string) =>
    setLignes((ls) => ls.map((l, k) => (k === i ? { ...l, [champ]: valeur } : l)));

  const enregistrer = async () => {
    setErreur(null);
    // ON REFUSE AVANT D'ENVOYER, en nommant le lien. Le moteur revalide (il n'a
    // pas le droit de faire confiance a son appelant), mais c'est ICI qu'il y a
    // quelqu'un devant l'ecran a qui dire ce qui ne va pas.
    const mauvais = lignes.find(
      (l) => l.url.trim() !== "" && adresseUtilisable(l.url, leviers) === null,
    );
    if (mauvais) {
      setErreur(
        `Adresse refusée pour « ${mauvais.label.trim() || "sans libellé"} » : seuls http et https sont acceptés.`,
      );
      return;
    }
    setOccupe(true);
    try {
      const aEcrire = liensAEcrire(
        lignes.map((l) => ({ ...l, url: adresseUtilisable(l.url, leviers) ?? "" })),
        depot,
      );
      await agentHost.request("project.links.set", { slug, links: aEcrire });
      setEdition(false);
      onEcrit();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div ref={cadre} className="rk-liens" data-liens-ouvert={ouvert ? "oui" : "non"}>
      <button
        type="button"
        data-testid="fiche-liens"
        className="rk-liens-bouton"
        aria-expanded={ouvert}
        aria-controls={`liens-${slug}`}
        disabled={edition}
        title={edition ? "Enregistrez ou annulez la modification d'abord" : undefined}
        onClick={() => setOuvert((o) => !o)}
      >
        Liens <i aria-hidden="true" />
      </button>
      {ouvert && (
        <div id={`liens-${slug}`} data-bloc="liens-utiles" className="rk-liens-panneau">
          {edition ? (
            <div className="flex flex-col gap-2 p-3.5">
              {lignes.map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex size-[15px] flex-none items-center justify-center">
                    {iconeOuRien(l.url) && (
                      <IconeProvider provider={iconeOuRien(l.url) as string} taille={15} className="text-rk-dim" />
                    )}
                  </span>
                  <input
                    className={`${CHAMP} w-[180px]`}
                    data-lien-label={i}
                    value={l.label}
                    placeholder="libellé"
                    aria-label={`Libellé du lien ${i + 1}`}
                    onChange={(e) => majLigne(i, "label", e.target.value)}
                  />
                  <input
                    className={`${CHAMP} w-[280px]`}
                    data-lien-url={i}
                    value={l.url}
                    placeholder="adresse"
                    aria-label={`Adresse du lien ${i + 1}`}
                    onChange={(e) => majLigne(i, "url", e.target.value)}
                  />
                  {/* D'OU VIENT L'ADRESSE, dit seulement en edition. Sans cette
                      phrase, un depot pre-rempli par la derivation se lirait comme
                      une saisie deja faite, et Matteo croirait avoir donne une
                      adresse qu'il n'a jamais donnee. */}
                  {l.genre === GENRE_DEPOT && depot?.source === "derive" && (
                    <span className="whitespace-nowrap text-[11px] text-rk-faint">
                      pré-rempli du dépôt git
                    </span>
                  )}
                  <button
                    type="button"
                    className="rk-btn-3"
                    data-lien-retirer={i}
                    aria-label={`Retirer le lien ${i + 1}`}
                    onClick={() => setLignes((ls) => ls.filter((_, k) => k !== i))}
                  >
                    Retirer
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="rk-btn-3"
                  data-liens-ajouter
                  onClick={() => setLignes((ls) => [...ls, { label: "", url: "" }])}
                >
                  Ajouter un lien
                </button>
                <span className="flex items-center gap-2">
                  <button type="button" data-liens-annuler className="rk-btn-3" disabled={occupe} onClick={() => setEdition(false)}>
                    Annuler
                  </button>
                  <button type="button" data-liens-enregistrer className="rk-btn-3" disabled={occupe} onClick={enregistrer}>
                    {occupe ? "…" : "Enregistrer"}
                  </button>
                </span>
              </div>
            </div>
          ) : (
            <>
              {affichee.length === 0 ? (
                <div className="whitespace-nowrap px-3.5 py-3 text-[13px] text-rk-faint">
                  Aucun lien. « Modifier » pour en ajouter un.
                </div>
              ) : (
                affichee.map((l, i) =>
                  l.url ? (
                    <a
                      key={`${l.label}-${i}`}
                      href={l.url}
                      {...(ancreSeule
                        ? { target: "_blank", rel: "noreferrer" }
                        : {
                            onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
                              e.preventDefault();
                              void ouvrirDehors(l.url);
                            },
                          })}
                      className="rk-liens-lien"
                    >
                      {iconeOuRien(l.url) && (
                        <IconeProvider provider={iconeOuRien(l.url) as string} taille={14} />
                      )}
                      {l.label} ↗
                    </a>
                  ) : (
                    // Une ligne sans adresse ne produit PAS de lien : elle menerait
                    // nulle part, et un lien mort se lit comme un defaut du produit.
                    // On la garde visible, sans ancre, et on DIT ce qui manque -
                    // « refusée » et « sans adresse » ne sont pas le meme manque.
                    <span key={`${l.label}-${i}`} className="rk-liens-lien text-rk-faint">
                      {l.label} · {l.refus === "schema" ? "adresse refusée" : "sans adresse"}
                    </span>
                  ),
                )
              )}
              <div className="flex justify-end px-3.5 py-2.5">
                <button type="button" data-liens-modifier className="rk-btn-3" onClick={modifier}>
                  Modifier
                </button>
              </div>
            </>
          )}
          {erreur && (
            <div data-liens-erreur className="px-3.5 pb-3 text-[12px] text-rk-accent-txt">
              {erreur}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Le nombre d'items de la face A FAIRE, tous groupes confondus. Une seule
 *  ecriture : le bandeau « Backlog » en fait sa pastille, la colonne son vide. */
function totalRegistre(groupes: RegistreGroupe[]) {
  return groupes.reduce((n, g) => n + g.items.length, 0);
}

/**
 * LA FACE "A FAIRE" DU REGISTRE, groupee par agent. Les items sans agent (les
 * chantiers) tombent dans un groupe "chantiers".
 *
 * Ce composant portait les DEUX faces (le prop `avecDate` montrait la date de
 * fin sur la face "fait"). La face "fait" est retiree de CETTE surface le
 * 10/09 (demande Matteo, ordre 2026-09-10-0025) : il ne reste donc plus qu'un
 * appelant, sans date. Le prop est retire avec la colonne plutot que garde
 * "au cas ou" - un prop sans appelant est du code mort qui pretend etre une
 * option.
 *
 * SON TITRE « À faire » EST RETIRE le 15/09 (recette de Matteo, ordre
 * 2026-09-15-1108) : pose sous le bandeau « Backlog », il redisait la section.
 * Le total qu'il portait a cote n'est pas perdu (D7) : il passe en pastille du
 * bandeau, comme celui des « Décisions de projet ». Sous 1 la pastille se tait,
 * et « Rien. » dit le vide a sa place.
 */
function RegistreColonne({
  groupes,
  nameOf,
}: {
  groupes: RegistreGroupe[];
  nameOf: (a?: string) => string;
}) {
  const total = totalRegistre(groupes);
  return (
    <div>
      {total === 0 ? (
        <p className="text-[12px] text-rk-faint">Rien.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groupes.map((g) => (
            <div key={g.agent ?? "__chantiers__"}>
              <div className="mb-1 text-[11px] font-medium tracking-[0.03em] text-rk-ghost">
                {g.agent ? nameOf(g.agent) : "chantiers"}
              </div>
              <div className="flex flex-col">
                {/* LIGNES NUMEROTEES (V7 .bl-row). Le rang est celui du GROUPE et
                    non de la page : les items sont groupes par agent, et une
                    numerotation continue d'un groupe a l'autre laisserait croire
                    a un ordre de priorite global qui n'existe pas.

                    PAS D'HORODATAGE, et c'est nomme : V7 en met un a droite de
                    chaque ligne, mais `RegistreItem.at` est "la date du fini
                    (fait seulement)" de l'aveu du type, et cette colonne rend la
                    face A FAIRE. `aggregate.mjs:387` construit d'ailleurs les
                    chantiers ouverts sans `at`. L'inventer aurait ete la seule
                    facon de remplir la colonne. */}
                {g.items.map((it, i) => (
                  <div key={it.order_id ?? it.chantier_id} className="rk-bl-row">
                    <span className="rk-bl-n">{String(i + 1).padStart(2, "0")}</span>
                    <span className="flex-1 text-[12px] font-bold text-rk-strong">{it.title}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProjectDashboard({
  slug,
  digest,
  agents,
  onDecide,
  onOpenAgent,
  onRefresh,
  onRetour,
}: {
  slug: string;
  digest: ProjectDigest | null;
  agents: Record<string, AgentStatus>;
  onDecide: (approvalId: string, decision: "approved" | "denied") => void;
  onOpenAgent: (slug: string) => void;
  onRefresh: () => void;
  /**
   * Revenir a la vitrine, porte par la plaque du hero (lot 4b).
   *
   * C'EST LA SEULE PORTE DE RETOUR DE LA SURFACE PROJETS depuis le retrait de la
   * colonne laterale (15/09, arbitrage D1). Son libelle, « Revenir à tous les
   * projets », est donc le canonique : c'etait celui de la colonne, et
   * « vitrine » est notre mot, pas celui de la personne qui lit l'ecran - un
   * lecteur d'ecran lit l'aria-label, pas le « ← Projets » peint.
   *
   * UNE SEULE PORTE, ET UN VECTEUR LE COMPTE. Le harnais n'active pas
   * `strictSelectors` (verify-kit/harness.mjs l.175-181) : deux boutons portant
   * ce libelle seraient departages en silence par l'ordre du DOM. Ce n'est pas
   * theorique : la sonde DOM du 15/09 a mesure qu'un selecteur de nom de projet
   * qui trouvait deux boutons sur la vitrine cliquait celui de la colonne, et
   * sept clics de cinq vecteurs l'employaient. `accueil-projets.verif.mjs` exige
   * donc 0 retour sur la vitrine (R1) et 1 sur la fiche, qui soit la plaque
   * (R2) ; le levier `projets-retour-double` fait rougir les deux.
   */
  onRetour: () => void;
}) {
  // Un agent absent du registre n'est pas "rien" : son nom n'a pas ete
  // mesure. Le libelle le dit en toutes lettres plutot qu'en tiret.
  const nameOf = (a?: string) => (a && agents[a]?.name) || a || "non mesuré";
  // Vue Document (lot 1a) : ouvrir un .md/.txt en lecture seule remplace le
  // tableau de bord. L'etat se reinitialise en changeant de projet, car
  // ProjectDashboard est monte avec key={selected} (Projets.tsx).
  const [openDoc, setOpenDoc] = useState<AssetEntry | null>(null);
  // LE TIROIR FICHIERS (lot 4c). La RECHERCHE n'est plus ici : elle vit dans le
  // tiroir, et elle y vit SEULE (arbitrage Matteo du 13/09). Cette fiche ne
  // garde qu'un apercu non filtrable et la porte qui ouvre le tiroir. Comme
  // `openDoc`, cet etat se reinitialise en changeant de projet (le composant est
  // monte avec key={selected}, Projets.tsx).
  const [tiroirOuvert, setTiroirOuvert] = useState(false);

  // LEVIER `assets-recherche-double` : le SECOND etat de requete que l'arbitrage
  // a ecarte. Il n'existe que sous le levier - en production cette valeur ne
  // bouge jamais de "" et l'apercu ne filtre rien. C'est exactement le defaut
  // qu'on veut pouvoir commettre a la demande : remettre un champ dans la fiche
  // « puisqu'il y en avait un avant ».
  const rechercheDouble = uiSabotaged("assets-recherche-double");
  const [rechercheFiche, setRechercheFiche] = useState("");

  // CTRL+K OUVRE LE TIROIR, ECHAP LE FERME.
  //
  // L'effet est declare AVANT les retours anticipes de ce composant (digest
  // absent, document ouvert) : un hook pose apres un `return` conditionnel
  // changerait l'ordre des hooks d'un rendu a l'autre. La garde est donc a
  // l'INTERIEUR - quand un document occupe la surface, le tiroir n'est pas
  // monte et son raccourci n'a rien a ouvrir.
  //
  // MESURE DU 13/09 : Ctrl/Cmd+K n'etait pris par personne dans `src/` - la
  // palette du composeur s'ouvre sur « / » tape (Composer.tsx l.48), le theme
  // prend Alt+T (mode.ts l.137), l'editeur Ctrl+S (DocumentEditor.tsx l.178).
  // Aucun geste existant n'est ecrase.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (openDoc) return;
        e.preventDefault();
        setTiroirOuvert(true);
        return;
      }
      // `defaultPrevented` respecte ce qu'une surface posee par-dessus a deja
      // traite (meme patron que PanneauAgent l.308) : Echap appartient au plus
      // proche, pas au plus ancien.
      if (e.key === "Escape" && !e.defaultPrevented) setTiroirOuvert(false);
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [openDoc]);

  if (!digest) {
    return (
      <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
        {/* L'ETAT DE CHARGEMENT PORTE LA MEME COQUILLE QUE LA FICHE CHARGEE, et
            ce n'est pas une coquetterie : il rendait une barre de 52 px qui
            n'existe plus nulle part ailleurs depuis le hero V7, donc l'ecran
            changeait de forme entre le chargement et le charge. Un aval reste
            fige pendant qu'on refait l'amont est exactement le defaut que le
            lot 3b a corrige sur la fiche d'ordre.

            La couverture est deterministe a partir du seul slug : elle n'attend
            pas le digest, et c'est ce qui permet a la coquille d'etre la tout
            de suite. La SPECBAR, elle, n'est PAS rendue - il n'y a aucune
            mesure a montrer, et une barre de champs vides affirmerait des
            cases a remplir plutot qu'une lecture en cours. */}
        <div className="rk-hero">
          <div
            className="rk-hero-couverture"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: illustrationProjet(`projet:${slug}`) }}
          />
          <div className="rk-plaque rk-ombre-dure">
            {/* LA PORTE DE RETOUR EXISTE DES LE CHARGEMENT. Avant, tant que le
                digest n'etait pas la, on ne pouvait sortir de la fiche que par
                la colonne laterale : le seul ecran de cette surface a n'avoir
                aucune porte etait celui ou l'on pouvait rester le plus
                longtemps. Depuis le retrait de cette colonne (15/09), la plaque
                est la seule sortie de la surface hors des onglets : elle ne peut
                donc pas attendre le digest. */}
            <button
              type="button"
              onClick={onRetour}
              data-testid="fiche-retour"
              aria-label="Revenir à tous les projets"
              className="flex-none text-[11px] font-bold tracking-[0.14em] text-rk-dim uppercase transition-colors hover:text-rk-bright"
            >
              ← Projets
            </button>
            <span
              className="font-display text-[26px] leading-none tracking-[0.02em] text-rk-strong"
              style={{ fontWeight: 400 }}
            >
              {slug}
            </span>
          </div>
        </div>
        <div className="rk-fade flex flex-1 items-center justify-center text-[13px] text-rk-faint">
          Lecture du tableau de bord…
        </div>
      </main>
    );
  }

  // Une vue Document ouverte prend toute la surface, avec retour au tableau de bord.
  if (openDoc) {
    // Chemin relatif a la racine du projet, pour le message de review envoye a l'agent (lot 1c).
    const racine = digest.assets_scan?.racine ?? "";
    const cheminRelatif =
      racine && openDoc.path.startsWith(racine)
        ? openDoc.path.slice(racine.length).replace(/^[\\/]+/, "")
        : openDoc.path.split(/[\\/]/).pop() || openDoc.path;
    return (
      <Suspense
        fallback={
          <div className="flex min-w-0 flex-1 items-center justify-center text-[13px] text-rk-faint">
            chargement…
          </div>
        }
      >
        {/* LES DEUX TYPES QUI MARCHENT DEJA GARDENT LEUR VUE, telle quelle : le
            .md (rendu Plate, commentaires, edition, surveillance) et le .txt
            (rendu brut). Seuls les types AJOUTES par cet ordre passent par
            l'apercu leger. Faire passer le .txt par la vue neuve aurait ete
            gratuit et aurait deplace un vecteur qui le mesure deja
            (verify/doc-view.verif.mjs:43-55) : on n'a rien a y gagner et une
            regression a y perdre. */}
        {openDoc.kind === "md" || openDoc.kind === "txt" ? (
          <DocumentView projectSlug={slug} asset={openDoc} cheminRelatif={cheminRelatif} onBack={() => setOpenDoc(null)} />
        ) : (
          <ApercuView projectSlug={slug} asset={openDoc} onBack={() => setOpenDoc(null)} />
        )}
      </Suspense>
    );
  }

  const now = Date.now();
  // LE PREDICAT EST REUTILISE, PAS REDIT (src/lib/etat-ordre.mjs).
  //
  // Cette ligne faisait `o.status !== "done"` et ignorait `clos` : le bureau
  // affichait « 2 ouvertes » quand le telephone affichait « 1 ouverte », sur
  // les memes donnees, pendant douze heures. Le telephone avait ete corrige a
  // la PR 11, pas cette surface - parce que chaque endroit redisait le
  // predicat au lieu de l'appeler, et que corriger l'un ne signale pas les
  // autres.
  const open = digest.orders.filter(estOuvert).length;
  const clos = digest.orders.filter(estClos).length;
  const doneThisWeek = digest.orders.filter(
    (o) => o.done_at && now - new Date(o.done_at).getTime() < WEEK_MS,
  ).length;
  const involved = new Set(digest.orders.map((o) => o.to)).size;
  // `repo` sert encore a la BRANCHE affichee dans la specbar. Le lien du depot,
  // lui, n'est plus derive ici : le moteur le resout (digest.depot) et le
  // bouton « Liens » du hero le porte, avec les autres.
  const repo = digest.repos.find((r) => r.available);

  // Activite recente : commits git locaux + decisions d'approbation reelles.
  const commits = digest.repos
    .filter((r) => r.available)
    .flatMap((r) => (r.commits ?? []).map((c) => ({ ...c, repo: r.path })));
  const decisions = digest.approvals.recent ?? [];
  const langSegs = segmentsLangages(digest.metadonnees);

  // FILTRE + TRI DES ASSETS. Le calcul vit dans lib/assets-vue.mjs ; ce qui se
  // decide ICI, c'est l'etat des LEVIERS (regle 9). `uiSabotaged` lit un
  // localStorage : il est inerte sous node, donc le selecteur ne peut pas
  // l'appeler lui-meme sans devenir intestable - le composant le lit et
  // l'INJECTE. Meme patron que ContexteDetail et ConnecteursAgent.
  const leviersAssets = {
    triSuitLeChemin: uiSabotaged("assets-tri-par-chemin"),
    rechercheInerte: uiSabotaged("assets-recherche-inerte"),
    compteExtrapole: uiSabotaged("assets-compte-extrapole"),
  };
  // L'APERCU DE LA FICHE NE FILTRE PAS. En production `rechercheDouble` est
  // faux, donc cette ligne rend `digest.assets` tel quel et la frappe n'a aucun
  // effet ici - il n'y a d'ailleurs aucun champ ou taper. Sous le levier, le
  // second champ reapparait et l'apercu se remet a filtrer : c'est l'etat
  // exact que l'arbitrage du 13/09 a ecarte, et le vecteur doit le voir.
  const assetsApercu = rechercheDouble
    ? filtrerAssets(digest.assets, rechercheFiche, leviersAssets)
    : digest.assets;

  return (
    <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
      {/* LE HERO (V7 .hero, 210 px) : la couverture GENEREE du projet, en grand.
          C'est `illustrationProjet` avec la meme graine `projet:<slug>` que la
          vitrine - deux graines, ou deux generateurs, et le meme projet aurait
          deux visages selon qu'on le regarde de dehors ou de dedans.

          CE QUE LE HERO NE PEUT PAS FAIRE, ET C'EST UN MANQUE NOMME (D7) : la
          vitrine affiche le LOGO du projet quand il en a un, et retombe sur
          l'illustration generee sinon. Ici c'est impossible - `ProjectDigest.project`
          expose {slug, name, repos, racine, created, archived} et PAS `logo`,
          qui ne vit que dans le type `Project` de la liste (useRoster.ts l.92-102).
          Le hero n'a donc que la couverture generee. Le porter demanderait un
          champ de plus sur le digest, cote moteur : hors de ce lot de front. */}
      {/* LE CADRE DU HERO. Il ne porte rien d'autre que le bouton « Liens »
          (voir `LiensHero`) : le hero coupe ce qui deborde, et le panneau des
          liens doit descendre au-dela. */}
      <div className="rk-hero-cadre">
        <div className="rk-hero">
          <div
            className="rk-hero-couverture"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: illustrationProjet(`projet:${slug}`) }}
          />
          {/* LA PLAQUE mord d'un pixel sur le filet du hero : elle est POSEE sur
              l'image, pas rangee dessous. Son ombre dure vient de `.rk-ombre-dure`
              et non du CSS de `.rk-plaque` : @layer base annule toute box-shadow
              qui ne porte pas cette classe. */}
          <div className="rk-plaque rk-ombre-dure">
            {/* LE LIBELLE CANONIQUE DU RETOUR, et la seule porte qui le porte sur
                la surface (voir `onRetour` plus haut, et R1/R2 dans
                accueil-projets.verif.mjs). */}
            <button
              type="button"
              onClick={onRetour}
              data-testid="fiche-retour"
              aria-label="Revenir à tous les projets"
              className="flex-none text-[11px] font-bold tracking-[0.14em] text-rk-dim uppercase transition-colors hover:text-rk-bright"
            >
              ← Projets
            </button>
            <span
              className="font-display text-[26px] leading-none tracking-[0.02em] text-rk-strong"
              style={{ fontWeight: 400 }}
            >
              {digest.project?.name ?? slug}
            </span>
          </div>
        </div>
        <LiensHero
          slug={slug}
          affichee={digest.liens_affiches ?? []}
          depot={digest.depot ?? null}
          onEcrit={onRefresh}
        />
      </div>

      {/* LA BARRE DE SPECS (V7 .specbar).

          CE QU'ELLE NE PORTE PAS, ET CE N'EST PAS UN OUBLI (D7, arbitrage B du
          13/09 tranche par Matteo : "on n'invente pas si on n'a pas, donc on ne
          met pas"). La maquette y met quatre champs : Type, Statut, Cree,
          Source. Deux seulement ont une source. `Type` vaut "Projet" en dur dans
          la maquette, et le moteur n'expose aucun type ni tag. `Source` y vaut
          "Vocal Matteo · 19/07 23h53", et RIEN dans `ProjectDigest` ne porte la
          provenance d'un projet. Les afficher aurait demande de les inventer.
          A leur place : la derniere activite, qui elle est mesuree. */}
      <div className="rk-specbar">
        {/* STATUT DERIVE (actif / inactif / archive) : l'age du dernier commit,
            ou le flag archived. Une DERIVATION honnete, jamais une saisie. */}
        <div className="rk-spec">
          <span className="rk-libelle">Statut</span>
          <b
            className="text-[12px] text-rk-strong"
            data-statut={digest.metadonnees?.statut ?? "actif"}
          >
            {STATUT_LABEL[digest.metadonnees?.statut ?? "actif"]}
          </b>
        </div>

        {digest.project?.created && (
          <div className="rk-spec">
            <span className="rk-libelle">Créé</span>
            <b className="text-[12px] tabular-nums text-rk-strong">
              {new Date(digest.project.created).toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </b>
          </div>
        )}

        {digest.metadonnees?.derniere_activite && (
          <div className="rk-spec">
            <span className="rk-libelle">Dernière activité</span>
            <b className="text-[12px] text-rk-strong">
              {formatRelative(digest.metadonnees.derniere_activite)}
            </b>
          </div>
        )}

        <div className="rk-spec">
          <span className="rk-libelle">Agents</span>
          <b className="text-[12px] text-rk-strong">
            {involved > 0
              ? `${involved} impliqué${involved > 1 ? "s" : ""}`
              : "aucun impliqué"}
          </b>
        </div>

        {/* LES COMPTEURS PORTENT UNE MARQUE, et elle traverse le restyle
            inchangee. Sans elle, l'accord entre cette surface et le telephone
            n'est pas MESURABLE : on ne pourrait comparer que deux lectures du
            meme digest, c'est-a-dire la donnee avec elle-meme - et ca resterait
            vert le jour ou une des deux surfaces la lit de travers, qui est
            exactement le defaut du 01/08. */}
        <div className="rk-spec" data-compteur="ouvertes">
          <span className="rk-libelle">Ouvertes</span>
          <b className="text-[12px] tabular-nums text-rk-strong">{open}</b>
        </div>
        <div className="rk-spec" data-compteur="livrees">
          <span className="rk-libelle">Livrées cette sem.</span>
          <b className="text-[12px] tabular-nums text-rk-strong">{doneThisWeek}</b>
        </div>
        <div className="rk-spec" data-compteur="clos">
          <span className="rk-libelle">Clos</span>
          <b className="text-[12px] tabular-nums text-rk-strong">{clos}</b>
        </div>

        {repo?.branch && (
          <div className="rk-spec">
            <span className="rk-libelle">Branche</span>
            <b className="text-[12px] text-rk-strong">{repo.branch}</b>
            {repo.clean === false && (
              <span className="text-[11.5px] text-rk-accent-txt">
                {repo.dirty_files} modifié(s)
              </span>
            )}
          </div>
        )}

        {/* BARRE DE LANGAGES (facon GitHub) : composition en langages de la
            racine, poids en bytes. Le bucket "Autres" agrege la queue pour
            sommer a 100 %. Absente quand la mesure n'existe pas - regle rouge :
            pas de mesure, pas d'affichage.

            LA FORME EST CELLE DE V7, LES COULEURS SONT CELLES DE LINGUIST, et
            c'est un arbitrage et non un compromis mou. V7 peint ses quatre
            segments avec des remplissages du SYSTEME (encre, orange, hachure,
            pointille) ; le lot 0a a decide noir sur blanc de ne pas resorber les
            25 hex linguist de ce fichier - "les visuels generes sont des images,
            pas du chrome" - parce que les remapper "rendrait les segments de
            langage indiscernables". On prend donc de V7 ce qu'il apporte sans
            rien detruire : la barre cerclee d'un filet, et des pastilles
            CARREES cerclees a la place des points.

            Le `rounded-full` d'avant etait de toute facon inerte : @layer base
            pose `*:not(.rk-rond):not(.rk-rond *) { border-radius: 0 !important }`
            et la pastille ne portait pas `rk-rond`. Etabli par lecture de la
            regle et du balisage, pas par un rendu mesure. */}
        {langSegs.length > 0 && (
          <div className="rk-spec rk-spec--lang" data-langages>
            <div className="rk-langbar">
              <div className="rk-langbar-barre">
                {langSegs.map((s) => (
                  <i
                    key={s.langage}
                    style={{ width: `${s.pct}%`, backgroundColor: s.couleur }}
                    title={`${s.langage} ${s.pct.toFixed(1)}%`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[10px] tracking-[0.08em] text-rk-dim">
                {langSegs.map((s) => (
                  <span key={s.langage} className="rk-langbar-cle">
                    <i style={{ backgroundColor: s.couleur }} />
                    <b className="font-bold tabular-nums">{s.pct.toFixed(1)}%</b>
                    <span>{s.langage}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LE CORPS EN DEUX COLONNES (V7 .main, 1fr + 380px).
          A gauche ce qui se LIT et ce qui attend une decision ; a droite les
          OBJETS du projet, ses documents et son depot. La colonne droite est
          fixe : c'est une colonne de vignettes et de commits, elle n'a pas a
          s'etirer avec la fenetre.

          CHAQUE COLONNE DEFILE POUR SON COMPTE (`min-h-0` + `overflow-y-auto`).
          Sans le `min-h-0`, une grille en `1fr` laisse ses enfants imposer leur
          hauteur intrinseque et c'est la PAGE entiere qui defile : les deux
          en-tetes de section sortiraient de l'ecran des le premier projet un
          peu garni. */}
      <div className="rk-fiche-corps">
        <div className="rk-fiche-colonne min-h-0 overflow-y-auto">
          {/* LES LIENS ONT QUITTE CETTE COLONNE le 15/09 pour le bouton « Liens »
              du hero (voir `LiensHero`). La raison qui les posait ici en tete -
              garder le geste « ouvrir le dépôt » dans le premier ecran - tient
              toujours, et mieux : le hero est au-dessus de la specbar. */}

          {/* En attente de vous */}
          {digest.blockers.length > 0 && (
            <Section title="En attente de vous" count={digest.blockers.length}>
              <div className="flex flex-col border border-rk-warn-line border-l-2 border-l-rk-accent bg-rk-warn-bg">
                {digest.blockers.map((b: Blocker, i) => (
                  <div
                    key={`${b.kind}-${b.approval_id ?? b.order_id ?? i}`}
                    className="flex items-center gap-3 border-b border-rk-warn-line px-[18px] py-3.5 last:border-b-0"
                  >
                    <Puce />
                    <span className="w-[52px] flex-none truncate text-[12px] font-semibold text-rk-dim">
                      {nameOf(b.agent)}
                    </span>
                    <span className="flex-1 text-[13.5px] text-rk-strong">{b.title}</span>
                    <span className="flex-none text-[12px] text-rk-faint">
                      {formatRelative(b.since)}
                    </span>
                    {b.kind === "approbation-en-attente" && b.approval_id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "approved")}
                          className="rk-btn rk-btn-mini flex-none"
                        >
                          Autoriser
                        </button>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "denied")}
                          className="flex-none border border-rk-line px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-rk-line hover:text-rk-bright"
                        >
                          Refuser
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenAgent(b.agent)}
                        className="flex-none border border-rk-line px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-rk-line hover:text-rk-bright"
                      >
                        Répondre
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* La section "Prevu" a ete RETIREE (Lot 3, decision Matteo) : elle
              faisait double emploi - les ordres ouverts sont deja dans le
              Backlog (a-faire) et le court terme vit sur le Planning. Rien n'est
              perdu : tout ce que Prevu montrait est couvert par le Backlog
              (verifie, test-projet D14). La derivation digest.prevu, elle,
              RESTE : le brief des rituels la lit encore (rituals/render.mjs).

              L'ACTIVITE RECENTE A ETE SCINDEE EN DEUX (lot 4b) et elle a
              demenage en colonne droite. Elle melangeait deux natures que ce
              fichier tient pourtant deja pour distinctes : les COMMITS du depot
              et les DECISIONS D'APPROBATION du hub. V7 leur donne deux places -
              un bloc "Depot" pour les commits, l'activite pour le reste - et
              c'est la bonne lecture : on ne cherche pas un commit et une
              autorisation dans le meme mouvement. */}

          {/* REGISTRE = MEMOIRE LONGUE DU PROJET (chantier 28/08). Derive du bus
              durable + chantiers, JAMAIS du planning ephemere (le Kanban du jour
              qui se reset au /clear).

              LA COLONNE "FAIT" EST RETIREE DE CETTE SURFACE le 10/09 (demande
              Matteo, ordre 2026-09-10-0025) : cet ecran sert a voir ce qui
              RESTE, et la moitie droite figee sur du fini le noyait. Ce qui est
              retire ici, c'est l'AFFICHAGE, pas la memoire : `deriverRegistre`
              continue de rendre les deux faces, et `digest.backlog.fait` a un
              second consommateur mesure le 10/09 - la surface telephone
              (sidecar/src/mobile/public/index.html:550, rendu :663-671), qui
              n'est pas dans le perimetre de cet ordre. Retirer le calcul aurait
              donc casse le telephone, pas nettoye du code mort. */}
          <Section title="Backlog" count={totalRegistre(digest.backlog.a_faire)}>
            <RegistreColonne groupes={digest.backlog.a_faire} nameOf={nameOf} />
          </Section>

          {/* LES ARBITRAGES DE CE PROJET - les questions qui attendent encore,
              a distinguer des decisions consignees juste en dessous : ce sont
              les deux etats du meme objet, et les separer a l'ecran est ce qui
              rend la difference lisible. Cette surface FILTRE sur l'attribut
              projet : un arbitrage sans projet n'y est pas, et c'est l'accueil
              qui garantit qu'il reste visible. */}
          {(digest.arbitrages ?? []).length > 0 && (
            <Section title="Arbitrages en attente" count={(digest.arbitrages ?? []).length}>
              <div className="flex flex-col">
                {(digest.arbitrages ?? []).map((a) => (
                  <div
                    key={a.id}
                    data-arbitrage={a.id}
                    className="flex items-baseline gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <span className="w-[130px] flex-none text-[10.5px] text-rk-ghost">
                      {formatRelative(a.cree_le)}
                      {a.bloquant ? " · bloque" : ""}
                    </span>
                    <span className="flex-1 text-[13px] text-rk-mid">
                      {a.question}
                      <span className="mt-1 block text-[11.5px] leading-relaxed text-rk-ghost">
                        {a.agent} recommande : {a.recommandation}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Decisions de PROJET - distinctes des decisions d'approbation du
              hub (Activite recente) : deux natures, jamais fondues. Le
              fichier decisions.jsonl avait un ecrivain et zero lecteur
              jusqu'au 22/07 : consigner ecrivait dans le vide. */}
          <Section title="Décisions de projet" count={(digest.decisions ?? []).length}>
            <div className="flex flex-col gap-3">
              <DecisionForm slug={slug} onDone={onRefresh} />
              {(digest.decisions ?? []).length === 0 ? (
                <p className="text-[12px] text-rk-faint">Aucune décision consignée.</p>
              ) : (
                <div className="flex flex-col">
                  {[...(digest.decisions ?? [])].reverse().map((d) => (
                    <div
                      key={d.id}
                      className="flex items-baseline gap-3 border-t border-rk-line-faint py-2.5"
                    >
                      <span className="w-[130px] flex-none text-[10.5px] text-rk-ghost">
                        {formatClock(d.at)}
                      </span>
                      <span className="flex-1 text-[13px] text-rk-mid">
                        {d.title}
                        {d.rationale && (
                          <span className="text-rk-dim"> · {d.rationale}</span>
                        )}
                      </span>
                      {d.provenance === "importee" && (
                        <span className="flex-none border border-rk-line px-1.5 py-[1px] text-[10.5px] text-rk-ghost">
                          importée · avant Berlioz
                        </span>
                      )}
                      <span className="flex-none text-[11.5px] text-rk-ghost">
                        {d.by === "ui" ? "vous" : d.by}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Section>

          {/* LES BLOCS « NON CLASSÉ » ET « NON RATTACHÉ » ONT QUITTE LA FICHE le
              15/09 (recette de Matteo, ordre 2026-09-15-1108, nommes au titre de
              D7). Ils ne dependaient pas du projet ouvert : c'etait la MEME liste
              globale, rendue sur chaque fiche - mesure en production le 15/09,
              50 ordres sans projet, tous clos, et 2 enveloppes sans identifiant.

              CE QUI EST RETIRE, C'EST L'AFFICHAGE, rien d'autre (decision de
              Matteo : « on les garde »). Les ordres restent au bus ; les verbes
              `project.unclassified` et `order.rejets` repondent toujours ; un
              ordre sans projet reste dit « non rattaché » sur les cartes du
              planning et dans la fiche d'ordre ; le telephone garde sa section
              « Non rattaché » (D5, surfaces-filtrantes B7). Ce que le bureau ne
              montre plus : la liste de ces ordres, et la RAISON d'un blocage
              orphelin, qui ne se lit plus qu'au telephone. */}
        </div>

        {/* LA COLONNE DROITE : les OBJETS du projet - ses documents, son depot,
            ce qui a ete decide. A gauche on lit le projet, ici on le manipule.
            Elle defile pour son compte et sa largeur est FIXE (380 px, V7
            .main) : une colonne de vignettes et de commits n'a aucune raison
            de s'etirer avec la fenetre. */}
        <div className="min-h-0 overflow-y-auto">
          {/* ASSETS = REFLET DU DOSSIER (chantier 27/08). Les documents sont
              DECOUVERTS en scannant la racine du projet et references en place.
              Plus de geste d'attache : le dossier EST la source. Un bouton
              rafraichit le scan (pas de watch permanent). Cliquer une vignette
              OUVRE le fichier (bureau).

              UNE SEULE LISTE, du plus recent au plus ancien (recette Matteo,
              ordre 2026-09-10-1254). Le groupement par familles est retire : la
              question qu'on se pose devant cette page est "qu'est-ce qui a
              bouge", et les en-tetes la coupaient en cinq listes ou le tri
              n'etait juste qu'a l'interieur de chaque bloc.

              LA PHRASE "Reflet de <racine>" EST RETIREE le 10/09 (demande
              Matteo, ordre 2026-09-10-0025) : le chemin absolu du dossier
              occupait toute la barre a chaque projet pour une information qu'on
              lit une fois. Le fallback "Aucun dossier a refleter" part avec
              elle - l'absence de dossier est deja DITE, en toutes lettres et au
              milieu de la section, par "Aucun dossier lie a scanner" (:disponible
              === false), qui dit en plus quoi faire.

              CE QUI RESTE DANS LA BARRE, ET POURQUOI CE N'EST PAS UN OUBLI : le
              nombre de fichiers ignores et la mention "liste tronquee". La borne
              MAX_FICHIERS du scan (scan.mjs:85) tronque a 2000 documents et la
              regle de ce moteur est qu'un plafond se DIT ; retirer cette mention
              ferait exactement le plafond muet que le scan s'interdit. Les deux
              ne s'affichent que lorsqu'elles valent autre chose que zero.

              LA GRILLE PASSE DE 4 A 2 COLONNES (lot 4b) : la section vit
              desormais dans une colonne de 380 px, et quatre vignettes y
              seraient larges de 80 px. La liste, son tri et sa recherche sont
              inchanges - seule la largeur du contenant a change. */}
          {/* LE COMPTE N'EST PLUS UN BADGE DE SECTION : il est porte par « Tout
              voir · N », comme dans la maquette (berlioz-projets.html l.390).
              Garder les deux aurait affiche le meme nombre deux fois a 20 px
              d'ecart. */}
          <Section
            title="Assets"
            action={
              digest.assets.length > 0 ? (
                <button
                  type="button"
                  data-testid="assets-tout-voir"
                  onClick={() => setTiroirOuvert(true)}
                  className="text-[10px] font-bold tracking-[0.12em] text-rk-accent-txt uppercase transition-colors hover:text-rk-bright"
                >
                  Tout voir · {digest.assets.length}
                </button>
              ) : null
            }
          >
            <div data-surface="assets" className="flex flex-col gap-4">
              {/* LA BARRE N'A PLUS DE CHAMP DE RECHERCHE (lot 4c) : la frappe
                  vit dans le tiroir, et elle y vit seule. Ce qui RESTE ici est
                  l'etat du scan, et ce n'est pas un oubli de l'avoir garde :
                  la borne MAX_FICHIERS (scan.mjs l.84) tronque a 2000
                  documents et la regle de ce moteur est qu'un plafond se DIT.
                  Les deux mentions ne s'affichent qu'au-dessus de zero.

                  Le « N sur M » est parti AVEC la recherche : il disait ce que
                  le filtre cachait, et il n'y a plus de filtre a cet endroit. */}
              <div className="flex items-center gap-2 text-[11.5px] text-rk-ghost">
                <span className="min-w-0 flex-1 truncate">
                  {digest.assets_scan?.ignores
                    ? `${digest.assets_scan.ignores} fichier(s) ignoré(s)`
                    : ""}
                  {digest.assets_scan?.tronque
                    ? `${digest.assets_scan?.ignores ? " · " : ""}liste tronquée`
                    : ""}
                </span>
                <button type="button" className="rk-btn-3 flex-none" onClick={onRefresh}>
                  Rafraîchir
                </button>
              </div>

              {/* LE CHAMP DU LEVIER. Il n'existe QUE sous `assets-recherche-double`
                  et c'est tout son objet : sous lui, deux champs de recherche
                  coexistent sur la surface projet et l'apercu se remet a filtrer.
                  En production, ce bloc n'est jamais rendu. */}
              {rechercheDouble && (
                <input
                  type="search"
                  className={`${CHAMP} min-w-0`}
                  value={rechercheFiche}
                  placeholder="rechercher un document"
                  aria-label="Rechercher un document par nom"
                  onChange={(e) => setRechercheFiche(e.target.value)}
                />
              )}

              {digest.assets_scan?.disponible === false ? (
                <p className="text-[13px] text-rk-faint">
                  Aucun dossier lié à scanner. Liez un dépôt au projet, ou définissez une racine.
                </p>
              ) : digest.assets.length === 0 ? (
                <p className="text-[13px] text-rk-faint">Aucun document dans le dossier.</p>
              ) : assetsApercu.length === 0 ? (
                <p className="text-[13px] text-rk-faint">
                  Aucun document dont le nom contient « {rechercheFiche.trim()} ».
                </p>
              ) : (
                <>
                  {/* UN APERCU, PAS LA LISTE. Six feuillets, le compte de la
                      maquette, dans la colonne de 380 px du lot 4b - donc deux
                      colonnes de trois. Le dossier entier se lit dans le
                      tiroir, et « Tout voir · N » dit combien il en reste.

                      LA BORNE EST A SIX ET PAS PLUS HAUT, alors qu'un decor de
                      vecteur en porte sept (capture-vignettes, un fichier par
                      famille) : monter la borne pour loger ce decor serait un
                      seuil taille sur un cas, c'est-a-dire une tolerance. Ce
                      vecteur regarde desormais le tiroir, qui porte la liste
                      complete - c'est ce qu'il mesurait depuis le debut. */}
                  <div data-assets-grille className="grid grid-cols-2 gap-4">
                    {listerAssets(assetsApercu, leviersAssets)
                      .slice(0, 6)
                      .map((a: AssetEntry) => (
                        <AssetCard key={a.path} projectSlug={slug} asset={a} onOpen={setOpenDoc} />
                      ))}
                  </div>
                </>
              )}
            </div>
          </Section>

          {/* LE DEPOT (V7 .sec-head "Dépôt" + liste de commits). Il porte les
              COMMITS, et rien d'autre : la branche et l'etat de proprete vivent
              dans la specbar, en haut, ou ils sont lus d'un coup d'oeil avec le
              reste de l'identite du projet. Les redire ici en ferait deux
              exemplaires a tenir d'accord.

              Ces commits sont LOCAUX (git de la racine, aggregate.mjs) et c'est
              tout ce qu'on affirme. Pas d'etat de CI, pas de derniere mise en
              production : l'arbitrage du 21/07, rappele en tete de ce fichier,
              les interdit tant que le moteur ne les mesure pas. */}
          <Section title="Dépôt" count={commits.length}>
            {commits.length === 0 ? (
              <p className="text-[12px] text-rk-faint">Aucun commit lisible.</p>
            ) : (
              <div className="flex flex-col">
                {commits.slice(0, 8).map((c) => (
                  <div key={c.sha} className="rk-bl-row">
                    <code className="rk-bl-n text-rk-accent-txt opacity-100">{c.sha}</code>
                    <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-rk-strong">
                      {c.subject}
                    </span>
                    <span className="flex-none text-[10px] tracking-[0.08em] text-rk-ghost tabular-nums">
                      {formatClock(c.at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* L'ACTIVITE RECENTE, REDUITE AUX DECISIONS D'APPROBATION (lot 4b).
              Elle melangeait les commits et les autorisations du hub ; les
              commits sont partis au bloc Depot, juste au-dessus. Ce fichier
              tenait deja ces deux natures pour distinctes - le commentaire des
              "Decisions de projet" le dit en toutes lettres - V7 n'a fait que
              leur donner deux places au lieu d'une. */}
          <Section title="Activité récente" count={decisions.length}>
            {decisions.length === 0 ? (
              <p className="text-[12px] text-rk-faint">Aucune décision récente.</p>
            ) : (
              <div className="flex flex-col">
                {decisions.slice(0, 5).map((d) => (
                  <div key={d.approval_id} className="rk-bl-row">
                    <span className="rk-bl-n">{formatClock(d.decided_at)}</span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-rk-mid">
                      {d.by === "ui" ? "Vous" : d.by} ·{" "}
                      {d.decision === "approved" ? "autorisé" : "refusé"} · {d.title}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>

      {/* LE TIROIR, hors des deux colonnes : il est `fixed` et couvre le bord
          gauche de la fenetre, pas une colonne. Il est rendu DANS `<main>` pour
          rester sous la meme surface `tableau-bord-projet` - un vecteur qui
          part de la fiche le trouve sans changer de racine.

          Il n'est PAS dans `[data-surface="assets"]`, et c'est une contrainte
          mesuree : projets-ui P2bis exige EXACTEMENT une grille
          `[data-assets-grille]` dans cette surface, et la grille du tiroir n'en
          porte pas. */}
      <TiroirFichiers
        ouvert={tiroirOuvert}
        onFermer={() => setTiroirOuvert(false)}
        projectSlug={slug}
        assets={digest.assets}
        scanTronque={digest.assets_scan?.tronque === true}
        leviers={leviersAssets}
        onOpen={(a) => {
          // Ouvrir un document FERME le tiroir : la vue Document prend toute la
          // surface, et un tiroir laisse ouvert derriere elle se retrouverait
          // par-dessus au retour, sans que personne ne l'ait rouvert.
          setTiroirOuvert(false);
          setOpenDoc(a);
        }}
      />
    </main>
  );
}
