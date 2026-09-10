// TABLEAU DE BORD PROJET (design 4a). Tout vient de project.digest /
// project.unclassified : ordres du bus, approbations du hub, activite git
// LOCALE, assets attaches. Rien n'est saisi a la main, rien n'est deduit d'un
// chiffre qu'on n'a pas.
//
// Volontairement ABSENTS parce que le moteur ne les expose pas (arbitrage
// Jarvis 21/07) : etat de CI et derniere mise en production. Un feu vert
// invente serait le pire cas. Ils reviendront avec le niveau 2 de la spec
// (jeton optionnel) - en attendant, pas d'emplacement vide qui reclame.

import { lazy, Suspense, useState } from "react";
import type {
  AgentStatus,
  AssetEntry,
  Blocker,
  Metadonnees,
  ProjectDigest,
  RegistreGroupe,
  Unclassified,
  Rejets,
} from "@/lib/agentHost";
import { agentHost } from "@/lib/agentHost";
import { formatClock, formatRelative } from "@/lib/format";
import { estClos, estOuvert } from "@/lib/etat-ordre.mjs";
// Filtre / tri / groupement des assets : selecteur PUR sorti du composant le
// 10/09 pour etre mesurable (src/lib/assets-vue.test.mjs). On ne peut pas
// demander a un composant React, sous node, dans quel ORDRE il a rendu ses
// vignettes.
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

/** Geste "consigner une decision" - meme discipline de provenance. */
function DecisionForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [titre, setTitre] = useState("");
  const [raison, setRaison] = useState("");
  const [importe, setImporte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const consigner = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("project.decision", {
        slug,
        title: titre.trim(),
        rationale: raison.trim() || undefined,
        by: "ui",
        provenance: importe ? "importee" : undefined,
      });
      setTitre("");
      setRaison("");
      setImporte(false);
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
        <label className="flex items-center gap-1.5 text-[12px] text-rk-dim">
          <input
            type="checkbox"
            checked={importe}
            aria-label="Décision importée d'avant Berlioz"
            onChange={(e) => setImporte(e.target.checked)}
          />
          importée (avant Berlioz)
        </label>
        <button
          type="button"
          className="rk-btn-3"
          disabled={!titre.trim() || occupe}
          onClick={consigner}
        >
          {occupe ? "…" : "Consigner"}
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
function Puce({ size = 7 }: { size?: number }) {
  return <span className="flex-none bg-rk-dim" style={{ width: size, height: size }} />;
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
      <div className="mb-3.5 flex items-center gap-2.5">
        <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">{title}</span>
        {count !== undefined && count > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
            {count}
          </span>
        )}
        {action && <span className="ml-auto flex items-center">{action}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * LE BLOC « LIENS UTILES » : tous les liens du projet au meme endroit, le depot
 * compris, et le seul endroit du produit ou ils se saisissent.
 *
 * CE QU'IL REPARE (chantier C3, 10/09). Il y avait deux moities qui ne se
 * parlaient pas : une section « Liens du projet » qui affichait des adresses que
 * PERSONNE ne pouvait saisir - aucun appel a `project.create` n'existait dans
 * tout `src/`, et le telephone disait pourtant a Matteo « se saisit sur le
 * bureau » - et un bouton « Dépôt » dans le pouls, derive du remote git, donc
 * absent des que le dossier n'etait pas un depot git. Les deux defauts avaient la
 * meme cause : un lien n'etait pas une chose qu'on pouvait POSSEDER.
 *
 * LA SECTION S'AFFICHE MEME VIDE, et c'est un renversement assume. Elle se
 * cachait a vide parce qu'« une section vide serait une invitation sans porte » -
 * l'argument etait juste tant qu'il n'y avait pas de porte. Il y en a une
 * maintenant, et c'est precisement quand un projet n'a aucun lien qu'il faut
 * pouvoir en ajouter un.
 */
function LiensUtiles({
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
  const [edition, setEdition] = useState(false);
  const [lignes, setLignes] = useState<{ label: string; url: string; genre?: string }[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  // LEVIERS regle 9, lus ICI et injectes : `uiSabotaged` est localStorage-only,
  // donc inerte sous node - le module pur ne peut pas les lire lui-meme sans
  // devenir intestable. Meme patron que les assets.
  const leviers = {
    iconeToujoursNeutre: uiSabotaged("liens-icone-toujours-neutre"),
    urlBrute: uiSabotaged("liens-url-brute"),
    schemaNonFiltre: uiSabotaged("liens-schema-non-filtre"),
  };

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

  const ouvrir = () => {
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
    <Section
      title="Liens utiles"
      count={affichee.length}
      action={
        edition ? (
          <span className="flex items-center gap-2">
            <button type="button" data-liens-annuler className="rk-btn-3" disabled={occupe} onClick={() => setEdition(false)}>
              Annuler
            </button>
            <button type="button" data-liens-enregistrer className="rk-btn-3" disabled={occupe} onClick={enregistrer}>
              {occupe ? "…" : "Enregistrer"}
            </button>
          </span>
        ) : (
          <button type="button" data-liens-modifier className="rk-btn-3" onClick={ouvrir}>
            Modifier
          </button>
        )
      }
    >
      <div data-bloc="liens-utiles" className="flex flex-col gap-2">
        {edition ? (
          <>
            {lignes.map((l, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="flex size-[15px] flex-none items-center justify-center">
                  {iconeOuRien(l.url) && (
                    <IconeProvider provider={iconeOuRien(l.url) as string} taille={15} className="text-rk-dim" />
                  )}
                </span>
                <input
                  className={`${CHAMP} w-[220px]`}
                  data-lien-label={i}
                  value={l.label}
                  placeholder="libellé"
                  aria-label={`Libellé du lien ${i + 1}`}
                  onChange={(e) => majLigne(i, "label", e.target.value)}
                />
                <input
                  className={`${CHAMP} flex-1`}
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
            <div>
              <button
                type="button"
                className="rk-btn-3"
                data-liens-ajouter
                onClick={() => setLignes((ls) => [...ls, { label: "", url: "" }])}
              >
                Ajouter un lien
              </button>
            </div>
          </>
        ) : affichee.length === 0 ? (
          <div className="text-[13px] text-rk-faint">
            Aucun lien. « Modifier » pour en ajouter un.
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {affichee.map((l, i) =>
              l.url ? (
                <a
                  key={`${l.label}-${i}`}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-[13px] text-rk-mid transition-colors hover:text-rk-accent-txt"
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
                <span key={`${l.label}-${i}`} className="text-[13px] text-rk-faint">
                  {l.label} · {l.refus === "schema" ? "adresse refusée" : "sans adresse"}
                </span>
              ),
            )}
          </div>
        )}
        {erreur && (
          <div data-liens-erreur className="text-[12px] text-rk-accent-txt">
            {erreur}
          </div>
        )}
      </div>
    </Section>
  );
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
 */
function RegistreColonne({
  titre,
  groupes,
  nameOf,
}: {
  titre: string;
  groupes: RegistreGroupe[];
  nameOf: (a?: string) => string;
}) {
  const total = groupes.reduce((n, g) => n + g.items.length, 0);
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2 text-[12.5px] font-semibold text-rk-dim">
        {titre}
        <span className="text-[11px] font-normal text-rk-faint">{total}</span>
      </div>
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
                {g.items.map((it) => (
                  <div
                    key={it.order_id ?? it.chantier_id}
                    className="flex items-baseline gap-2.5 border-t border-rk-line-faint py-1.5"
                  >
                    <Puce size={5} />
                    <span className="flex-1 text-[12.5px] text-rk-mid">{it.title}</span>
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

/**
 * Les trois motifs, dits en francais et distingues a l'ecran. Le dernier accuse
 * le MOTEUR et non le producteur : le retour etait rattachable, il a ete perdu
 * a la lecture. Le fondre avec les deux autres effacerait cette difference.
 */
const LIBELLE_MOTIF: Record<string, string> = {
  "sans-identifiant": "sans identifiant",
  "retour-orphelin": "ordre inconnu",
  "retour-hors-ordre": "lu avant son ordre",
};

export function ProjectDashboard({
  slug,
  digest,
  unclassified,
  rejets,
  agents,
  onDecide,
  onOpenAgent,
  onRefresh,
}: {
  slug: string;
  digest: ProjectDigest | null;
  unclassified: Unclassified | null;
  rejets: Rejets | null;
  agents: Record<string, AgentStatus>;
  onDecide: (approvalId: string, decision: "approved" | "denied") => void;
  onOpenAgent: (slug: string) => void;
  onRefresh: () => void;
}) {
  // Un agent absent du registre n'est pas "rien" : son nom n'a pas ete
  // mesure. Le libelle le dit en toutes lettres plutot qu'en tiret.
  const nameOf = (a?: string) => (a && agents[a]?.name) || a || "non mesuré";
  // Vue Document (lot 1a) : ouvrir un .md/.txt en lecture seule remplace le
  // tableau de bord. L'etat se reinitialise en changeant de projet, car
  // ProjectDashboard est monte avec key={selected} (Projets.tsx).
  const [openDoc, setOpenDoc] = useState<AssetEntry | null>(null);
  // RECHERCHE D'ASSETS (10/09) : filtre LIVE, cote client, sur le nom de
  // fichier. Il n'y a rien a demander au moteur - la liste des documents est
  // deja entiere dans le digest, un aller-retour ne ferait qu'ajouter une
  // latence a une frappe. Comme `openDoc`, cet etat se reinitialise en changeant
  // de projet (ProjectDashboard est monte avec key={selected}, Projets.tsx) :
  // une recherche ne suit pas d'un projet a l'autre.
  const [rechercheAsset, setRechercheAsset] = useState("");

  if (!digest) {
    return (
      <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[52px] flex-none items-center border-b border-rk-line bg-rk-header px-12">
          <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">{slug}</span>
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
  // `repo` sert encore a la BRANCHE affichee dans le pouls. Le lien du depot,
  // lui, n'est plus derive ici : le moteur le resout (digest.depot) et le bloc
  // « Liens utiles » le porte, avec les autres.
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
  };
  const rechercheNormalisee = rechercheAsset.trim();
  const assetsVisibles = filtrerAssets(digest.assets, rechercheAsset, leviersAssets);

  return (
    <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
      {/* Pouls du projet */}
      <div className="flex h-[52px] flex-none items-center justify-between border-b border-rk-line bg-rk-header px-12">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
            {digest.project?.name ?? slug}
          </span>
          {/* STATUT DERIVE (actif / inactif / archivé) : l'age du dernier commit,
              ou le flag archived. Une DERIVATION honnete, jamais une saisie. La
              date de creation suit, et la derniere activite. Le type/les tags ne
              sont PAS ici (differes, remplaces par ces metadonnees derivees). */}
          <span
            className="border border-rk-line px-1.5 py-[1px] text-[10.5px] uppercase tracking-wide text-rk-dim"
            data-statut={digest.metadonnees?.statut ?? "actif"}
          >
            {STATUT_LABEL[digest.metadonnees?.statut ?? "actif"]}
          </span>
          {digest.metadonnees?.derniere_activite && (
            <span className="text-[11.5px] text-rk-ghost">
              dernière activité {formatRelative(digest.metadonnees.derniere_activite)}
            </span>
          )}
          {digest.project?.created && (
            <span className="text-[11.5px] text-rk-ghost">
              · créé le{" "}
              {new Date(digest.project.created).toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
          )}
          <span className="text-[12px] text-rk-ghost">
            {involved > 0 ? `${involved} agent${involved > 1 ? "s" : ""} impliqué${involved > 1 ? "s" : ""}` : "aucun agent impliqué"}
          </span>
        </div>
        {/* LES COMPTEURS PORTENT UNE MARQUE. Sans elle, l'accord entre cette
            surface et le telephone n'est pas MESURABLE : on ne pourrait
            comparer que deux lectures du meme digest, c'est-a-dire la donnee
            avec elle-meme - et ca resterait vert le jour ou une des deux
            surfaces la lit de travers, qui est exactement le defaut du
            01/08. La marque est ce qui rend la contradiction visible a un
            instrument. */}
        <div className="flex items-center text-[12px] text-rk-dim">
          <span className="flex items-baseline gap-1.5" data-compteur="ouvertes">
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{open}</span>
            ouvertes
          </span>
          <span
            className="ml-4 flex items-baseline gap-1.5 border-l border-rk-line pl-4"
            data-compteur="livrees"
          >
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{doneThisWeek}</span>
            livrées cette sem.
          </span>
          <span
            className="ml-4 flex items-baseline gap-1.5 border-l border-rk-line pl-4"
            data-compteur="clos"
          >
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{clos}</span>
            clos
          </span>
          {repo?.branch && (
            <span className="ml-4 flex items-center gap-2 border-l border-rk-line pl-4">
              <span className=" text-[11.5px] text-rk-mid">{repo.branch}</span>
              {repo.clean === false && (
                <span className="text-rk-accent-txt">{repo.dirty_files} modifié(s)</span>
              )}
            </span>
          )}
          {/* LE BOUTON « Dépôt » A QUITTE LE POULS (chantier C3, 10/09, arbitrage
              Matteo). Il vivait ici parce qu'il etait DERIVE et qu'il n'avait
              nulle part d'autre ou aller ; maintenant qu'il est un lien comme
              les autres, le laisser ici en aurait fait le seul lien du projet a
              ne pas etre avec les liens du projet. Le bloc « Liens utiles » est
              donc pose en TETE de la page, la ou l'oeil arrivait sur ce bouton -
              deplacer le lien sans deplacer l'acces aurait echange un defaut
              contre un autre. */}
        </div>
      </div>

      {/* BARRE DE LANGAGES (facon GitHub) : composition en langages de la racine,
          poids en bytes. Le bucket "Autres" agrege la queue pour sommer a 100 %.
          Absente quand la mesure n'existe pas (pas de racine, pas de code
          reconnu) - regle rouge : pas de mesure, pas d'affichage. */}
      {langSegs.length > 0 && (
        <div className="flex-none border-b border-rk-line bg-rk-header px-12 py-2.5" data-langages>
          <div className="flex h-[6px] w-full overflow-hidden">
            {langSegs.map((s) => (
              <div
                key={s.langage}
                style={{ width: `${s.pct}%`, backgroundColor: s.couleur }}
                title={`${s.langage} ${s.pct.toFixed(1)}%`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-rk-dim">
            {langSegs.map((s) => (
              <span key={s.langage} className="flex items-center gap-1.5">
                <span className="size-[8px] flex-none rounded-full" style={{ backgroundColor: s.couleur }} />
                {s.langage} <span className="tabular-nums text-rk-ghost">{s.pct.toFixed(1)}%</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-12 pt-7 pb-6">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-8">
          {/* LIENS UTILES, EN TETE. Le bouton « Dépôt » etait dans le pouls, donc
              dans le premier ecran ; le bloc qui le remplace se pose ici, juste
              en dessous, pour que le geste « ouvrir le dépôt » reste a la meme
              hauteur d'oeil. Fusionner les liens sans garder cet acces aurait
              rendu la page plus propre et le produit moins pratique. */}
          <LiensUtiles
            slug={slug}
            affichee={digest.liens_affiches ?? []}
            depot={digest.depot ?? null}
            onEcrit={onRefresh}
          />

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

          {/* Activite recente. La section "Prevu" a ete RETIREE (Lot 3, decision
              Matteo) : elle faisait double emploi - les ordres ouverts sont deja
              dans le Backlog (a-faire) et le court terme vit sur le Planning.
              Rien n'est perdu : tout ce que Prevu montrait est couvert par le
              Backlog (verifie, test-projet D14). La derivation digest.prevu, elle,
              RESTE : le brief des rituels la lit encore (rituals/render.mjs). */}
          <div>
            <div className="mb-3 text-[12.5px] font-semibold text-rk-dim">Activité récente</div>
            {commits.length === 0 && decisions.length === 0 ? (
              <p className="text-[12px] text-rk-faint">Aucune activité lisible.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {decisions.slice(0, 3).map((d) => (
                  <div key={d.approval_id} className="flex items-center gap-2.5">
                    <span className="w-11 flex-none text-[10.5px] text-rk-ghost">
                      {formatClock(d.decided_at)}
                    </span>
                    <Puce size={4} />
                    <span className="flex-1 truncate text-[12px] text-rk-dim">
                      {d.by === "ui" ? "Vous" : d.by} · {d.decision === "approved" ? "autorisé" : "refusé"} · {d.title}
                    </span>
                  </div>
                ))}
                {commits.slice(0, 6).map((c) => (
                  <div key={c.sha} className="flex items-center gap-2.5">
                    <span className="w-11 flex-none text-[10.5px] text-rk-ghost">
                      {formatClock(c.at)}
                    </span>
                    <Puce size={4} />
                    <span className="flex-1 truncate text-[12px] text-rk-dim">
                      {c.author} · {c.sha} · {c.subject}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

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
          <Section title="Backlog">
            <RegistreColonne titre="À faire" groupes={digest.backlog.a_faire} nameOf={nameOf} />
          </Section>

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
              ne s'affichent que lorsqu'elles valent autre chose que zero. */}
          <Section title="Assets" count={assetsVisibles.length}>
            <div data-surface="assets" className="flex flex-col gap-4">
              {/* Barre : rechercher + etat du scan + rafraichir. */}
              <div className="flex items-center justify-between gap-3 text-[11.5px] text-rk-ghost">
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="search"
                    className={`${CHAMP} w-[220px] flex-none`}
                    value={rechercheAsset}
                    placeholder="rechercher un document"
                    aria-label="Rechercher un document par nom"
                    onChange={(e) => setRechercheAsset(e.target.value)}
                  />
                  <span className="min-w-0 truncate">
                    {/* Le filtre DIT ce qu'il cache : sans ce "sur N", la section
                        afficherait un compte plus petit que le dossier sans que
                        rien n'explique la difference. */}
                    {rechercheNormalisee ? `${assetsVisibles.length} sur ${digest.assets.length}` : ""}
                    {digest.assets_scan?.ignores
                      ? `${rechercheNormalisee ? " · " : ""}${digest.assets_scan.ignores} fichier(s) ignoré(s)`
                      : ""}
                    {digest.assets_scan?.tronque ? " · liste tronquée" : ""}
                  </span>
                </div>
                <button type="button" className="rk-btn-3 flex-none" onClick={onRefresh}>
                  Rafraîchir
                </button>
              </div>

              {digest.assets_scan?.disponible === false ? (
                <p className="text-[13px] text-rk-faint">
                  Aucun dossier lié à scanner. Liez un dépôt au projet, ou définissez une racine.
                </p>
              ) : digest.assets.length === 0 ? (
                <p className="text-[13px] text-rk-faint">Aucun document dans le dossier.</p>
              ) : assetsVisibles.length === 0 ? (
                // Une recherche sans resultat n'est PAS un dossier vide : le dire
                // autrement eviterait de croire que les documents ont disparu.
                <p className="text-[13px] text-rk-faint">
                  Aucun document dont le nom contient « {rechercheNormalisee} ».
                </p>
              ) : (
                // UNE SEULE GRILLE, du plus recent au plus ancien (recette
                // Matteo du 10/09). Les en-tetes de familles coupaient la page
                // en cinq listes ; la question qu'on se pose devant elle est
                // "qu'est-ce qui a bouge", et elle se lit maintenant d'un coup
                // d'oeil, en haut a gauche.
                <div data-assets-grille className="grid grid-cols-4 gap-4">
                  {listerAssets(assetsVisibles, leviersAssets).map((a: AssetEntry) => (
                    <AssetCard key={a.path} projectSlug={slug} asset={a} onOpen={setOpenDoc} />
                  ))}
                </div>
              )}
            </div>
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

          {/* Non classe : des ORDRES orphelins (ce que le moteur expose),
              visibles et jamais absorbes dans un projet par devinette. */}
          {unclassified && unclassified.count > 0 && (
            <div className="pb-6">
              <div className="mb-3 flex items-baseline gap-2.5">
                <span className="text-[13px] font-semibold text-rk-dim">Non classé</span>
                <span className="text-[12px] text-rk-ghost">sans projet rattaché</span>
              </div>
              <div className="flex flex-col">
                {unclassified.orders.map((o) => (
                  <div
                    key={o.order_id}
                    className="flex items-center gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <Puce size={6} />
                    <span className="flex-1 truncate text-[13px] text-rk-mid">
                      {o.title} · {nameOf(o.to)} · {formatRelative(o.dispatched_at)}
                    </span>
                  </div>
                ))}
              </div>
              {unclassified.hint && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-rk-ghost">
                  {unclassified.hint}
                </p>
              )}
            </div>
          )}

          {/* CE QUE L'AGREGATION A JETE. Bloc SEPARE de « Non classe », et pas
              une ligne de plus dedans : au-dessus ce sont des ordres mal ranges,
              ici des enveloppes qui n'ont pas d'ordre du tout. Les fondre dirait
              que c'est le meme probleme.

              Jusqu'au 01/08 ces enveloppes disparaissaient en silence sur deux
              `continue`. Le cas grave est un order-blocked orphelin : une raison
              de blocage qui n'existait pour personne. */}
          {rejets && rejets.count > 0 && (
            <div className="pb-6">
              <div className="mb-3 flex items-baseline gap-2.5">
                <span className="text-[13px] font-semibold text-rk-dim">Non rattaché</span>
                <span className="text-[12px] text-rk-ghost">
                  {rejets.count} enveloppe{rejets.count > 1 ? "s" : ""} qu'aucun ordre ne réclame
                </span>
              </div>
              <div className="flex flex-col">
                {rejets.rejets.map((r) => (
                  <div
                    key={r.at + r.type + (r.order_id ?? "")}
                    className="flex items-start gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <Puce size={6} />
                    <span className="flex-1 text-[13px] text-rk-mid">
                      <span className="rk-libelle-fin">{LIBELLE_MOTIF[r.motif] ?? r.motif}</span>{" "}
                      {r.type}
                      {r.order_id ? ` · ${r.order_id}` : ""} · {nameOf(r.from)} ·{" "}
                      {formatRelative(r.at)}
                      {/* LA RAISON SURVIT AU REJET. Sans elle on saurait qu'on a
                          perdu quelque chose sans savoir quoi, ce qui ne vaut
                          guere mieux que le silence. */}
                      {r.raison && (
                        <span className="mt-1 block text-[11.5px] leading-relaxed text-rk-ghost">
                          {r.raison}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              {rejets.hint && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-rk-ghost">{rejets.hint}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
