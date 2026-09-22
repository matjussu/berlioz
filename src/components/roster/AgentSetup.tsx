// Creation / import d'un agent. Les deux portes d'entree sont REELLES :
// "Nouvel agent" appelle agent.create, l'import est cable sur import.scan puis
// import.setup. Aucun lien mort - c'est la porte du dogfooding.
//
// L'import se fait en DEUX temps parce que le moteur l'impose, et qu'il a
// raison : `import.scan` n'ecrit RIEN, il inventorie. On montre donc ce qui
// sera repris ET ce qui ne le sera PAS avant d'ecrire quoi que ce soit. Un
// import qui n'annoncerait que ses prises laisserait croire qu'il prend tout.
//
// Ce panneau sert au premier lancement (2d) ET depuis "+ Nouvel agent" de la
// colonne laterale : l'entree existe sur toutes les planches du design, et le
// moteur recreant toujours un agent par defaut, l'ecran 2d ne peut pas etre
// la seule porte (voir docs/NON-VERIFIE.md).
//
// PRESENTATION REFONDUE (paquet 3, maquette V7 validee, 22/09 - reference
// docs/conception/maquette-v7/berlioz-nouvel-agent.html). "Decrire" pose nom et
// role sur une ligne et demote les pieces jointes (lien, image) sous un filet ;
// "Epreuve" met le manuscrit a gauche (le heros) et les reglages, recommandations
// et conseils dans un rail a droite ; le choix Creer/Importer passe en selecteur
// segmente. AUCUN champ ni verbe retire : agent.brouiller, agent.create,
// models.list, import.scan et import.setup sont inchanges - seule la mise en
// page bouge.

import { useEffect, useState } from "react";
import { agentHost, type Recommandation, type Conseil } from "@/lib/agentHost";
import { couleurAgent } from "@/lib/agentAvatar";
import { AgentAvatar } from "./AgentAvatar";

/** Forme rendue par models.list (mesure SDK, dedoublonnee par modele). Meme
 *  contrat que l'ecran de configuration (AgentSettings). */
interface ListeModeles {
  mesure: boolean;
  erreur?: string;
  modeles: { id: string; alias: string | null; display_name: string | null; description: string | null }[];
}

// EFFORTS : l'enum ferme du moteur (sidecar efforts.mjs). Reproduit ici pour le
// selecteur ; le moteur reste la source qui TRANCHE (agent.create refuse un
// effort hors liste). Du moins au plus couteux.
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

// JEU D'OUTILS COMPLET pose a la creation (ADR "agents heberges non brides").
// Set EXPLICITE : le gate est une appartenance exacte, aucun joker n'est honore
// (mesure 27/08, agent-child.mjs outilsPreApprouves = Set.has). Bash est
// VOLONTAIREMENT absent de la pre-approbation : en mode auto il reste utilisable
// (il defere au classifieur, une commande normale s'execute sans prompt), mais
// le garde catastrophe (rm -rf /, mkfs, dd vers disque...) reste actif - le
// pre-approuver le bypasserait (decisionOutil verifie preApproved AVANT le
// garde). C'est le "non bride" utile sans retirer le seul garde que l'auto ne
// couvre pas. Representation a confirmer avec Matteo (arbitrage relaye 27/08).
const OUTILS_COMPLET = [
  "Read",
  "Glob",
  "Grep",
  "Edit",
  "Write",
  "Task",
  "WebSearch",
  "WebFetch",
  "NotebookEdit",
];

// Libelles des genres de recommandation (brique 2). Table de NOMS, pas de logique.
const TYPE_RECO: Record<string, string> = {
  plugin: "Plugin",
  categorie: "Catégorie",
  connecteur: "Connecteur",
};

// Libelles des genres de conseil (brique 5). Table de NOMS, pas de logique.
const TYPE_CONSEIL: Record<string, string> = {
  conception: "Conception",
  amelioration: "Amélioration",
  vigilance: "Vigilance",
};

// Selecteur de dossier NATIF. Il n'existe que dans la fenetre Tauri : en mode
// navigateur (dev-bridge, et donc nos captures) il n'y a pas de systeme de
// fichiers accessible. Le champ chemin reste donc le moyen principal, et le
// bouton n'apparait que la ou il fonctionne - plutot qu'un bouton grise qui
// promettrait quelque chose d'indisponible.
const fenetreNative = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// La couleur d'agent n'est plus CHOISIE. Elle est derivee de la meme graine
// que l'avatar (couleurAgent), pour deux raisons : le bureau n'affiche plus
// aucune pastille de couleur - un choix sans effet visible serait un controle
// qui ment - et laisser choisir une teinte a cote d'un avatar deja colore
// donnerait deux identites concurrentes au meme agent. Le champ `color`
// continue d'etre ecrit dans agent.json (le moteur le range dans le confort,
// champs-agent.mjs:28) : la valeur reste reelle, elle n'est plus arbitraire.

interface Inventaire {
  root: string;
  is_claude_setup: boolean;
  skills: string[];
  agents: string[];
  commands: string[];
  mcp: unknown;
  // DEUX listes distinctes cote moteur, et il faut les DEUX : `unsupported`
  // porte notamment le refus des permissions (raison de securite : une allow
  // rule importee pourrait court-circuiter le centre d'approbation), tandis
  // que `ignored` porte les manques et les fichiers illisibles. N'en montrer
  // qu'une revenait a afficher ce que l'import prend en taisant ce qu'il
  // refuse - la moitie flatteuse.
  ignored?: string[];
  unsupported?: string[];
  claude_md?: unknown;
}

/** Slug technique derive du nom saisi, conforme au moteur (^[a-z0-9][a-z0-9-]*$). */
export function versSlug(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const champ =
  "rk-champ w-full";

// LE FIL DES TROIS TEMPS : decrire -> rediger -> relire. C'est une VRAIE
// sequence (chaque temps depend du precedent), donc la numeroter a un sens - et
// surtout elle rend lisible le geste central de ce chantier : on RELIT avant que
// l'agent existe. Vermillon sur le temps courant seulement, tout le reste tenu
// au calme (regle du vermillon : reserve a ce sur quoi on agit).
function FilCreation({ phase }: { phase: "saisie" | "generation" | "relecture" }) {
  const temps = [
    { cle: "saisie", n: "1", label: "Décrire" },
    { cle: "generation", n: "2", label: "Rédiger" },
    { cle: "relecture", n: "3", label: "Relire" },
  ] as const;
  const rang = temps.findIndex((t) => t.cle === phase);
  return (
    <div className="flex">
      {temps.map((t, i) => {
        const actif = i === rang;
        const passe = i < rang;
        return (
          <div
            key={t.cle}
            className={[
              "flex flex-1 items-baseline gap-2 border-t-2 pt-2",
              actif ? "border-rk-accent" : "border-rk-line",
            ].join(" ")}
          >
            <span
              className={[
                "text-[9px] tabular-nums tracking-[0.14em]",
                actif ? "text-rk-accent-txt" : passe ? "text-rk-dim" : "text-rk-ghost",
              ].join(" ")}
            >
              {t.n}
            </span>
            <span
              className={[
                "text-[10px] uppercase tracking-[0.16em]",
                actif ? "text-rk-bright" : passe ? "text-rk-dim" : "text-rk-ghost",
              ].join(" ")}
            >
              {t.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// BASCULE CREER / IMPORTER : le meme choix qu'avant (le lien "importer un
// dossier existant" de juillet), mais rendu en selecteur segmente pose en tete,
// pour qu'il se lise comme un choix de mode et non comme une porte de sortie.
// Reutilise .rk-segments/.rk-segment (deja la charte, cf AgentSettings). Absent
// de l'ecran d'import : la relecture d'un brouillon en cours ne doit pas etre
// jetee par un clic de mode, et l'import garde sa propre sortie (Annuler).
function BasculeMode({
  vue,
  onChange,
  disabled,
}: {
  vue: "creer" | "importer";
  onChange: (v: "creer" | "importer") => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Créer ou importer un agent" className="rk-segments">
      <button
        type="button"
        role="radio"
        aria-checked={vue === "creer"}
        disabled={disabled}
        onClick={() => onChange("creer")}
        className="rk-segment whitespace-nowrap uppercase tracking-[0.12em]"
      >
        Créer avec l'intendant
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={vue === "importer"}
        disabled={disabled}
        onClick={() => onChange("importer")}
        className="rk-segment whitespace-nowrap uppercase tracking-[0.12em]"
      >
        Importer un dossier
      </button>
    </div>
  );
}

export function AgentSetup({
  depart = "creer",
  onDone,
  onCancel,
}: {
  depart?: "creer" | "importer";
  onDone: (slug: string) => void;
  onCancel: () => void;
}) {
  const [vue, setVue] = useState<"creer" | "importer">(depart);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const [nom, setNom] = useState("");
  const [role, setRole] = useState("");

  const [chemin, setChemin] = useState("");
  const [inv, setInv] = useState<Inventaire | null>(null);
  const [rapport, setRapport] = useState<string | null>(null);
  const [slugImport, setSlugImport] = useState("");

  // FLUX DE CREATION INTELLIGENTE (brique 1). Trois phases : on decrit l'agent,
  // l'intendant genere un CLAUDE.md, on le RELIT (et on le corrige) avant que
  // l'agent existe. Rien n'est ecrit sur disque tant qu'on n'a pas valide (G1).
  const [phase, setPhase] = useState<"saisie" | "generation" | "relecture">("saisie");
  const [outils, setOutils] = useState("");
  // Lien depose par l'utilisateur (brique 4) : contexte que l'intendant WebFetch
  // pendant qu'il redige. Facultatif.
  const [lien, setLien] = useState("");
  // Image deposee (brique 4) : {media_type, data(base64)} que l'intendant REGARDE
  // comme contexte. Facultative. imageNom = juste pour l'affichage.
  const [image, setImage] = useState<{ media_type: string; data: string } | null>(null);
  const [imageNom, setImageNom] = useState("");
  const [brouillon, setBrouillon] = useState("");
  const [model, setModel] = useState<string | null>(null);
  const [effort, setEffort] = useState<string | null>(null);
  const [listeModeles, setListeModeles] = useState<ListeModeles | null>(null);
  // Outils recommandes par l'intendant (brique 2). LECTURE SEULE : on les montre
  // dans l'Epreuve, rien n'est branche.
  const [recommandations, setRecommandations] = useState<Recommandation[]>([]);
  // Conseils de l'intendant (brique 5). LECTURE SEULE : on les affiche, rien de plus.
  const [conseils, setConseils] = useState<Conseil[]>([]);
  // Outils que l'utilisateur COCHE pour les brancher au valider (brique 3). Clefs
  // `type:id`. DECOCHE par defaut : rien n'est branche sans un geste explicite (G3).
  const [aBrancher, setABrancher] = useState<Set<string>>(new Set());

  const parcourir = async () => {
    setErreur(null);
    try {
      // Import DYNAMIQUE : le module ne doit pas etre charge en mode
      // navigateur, ou il n'a aucun sens.
      const { open } = await import("@tauri-apps/plugin-dialog");
      const choix = await open({
        directory: true,
        multiple: false,
        title: "Choisir un dossier d'agent",
      });
      if (typeof choix === "string") setChemin(choix);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  };

  const slug = versSlug(nom);

  // LE BROUILLON ARRIVE PAR UN EVENEMENT TRANSIENT (intendance.brouillon), pas
  // par un retour d'appel : la generation dure le tour de l'intendant, et le
  // verbe agent.brouiller rend la main tout de suite. On ecoute donc l'event et
  // on bascule en relecture quand il porte NOTRE slug. Rien n'est sur disque.
  useEffect(() => {
    if (phase !== "generation") return;
    const off = agentHost.onEvent((ev) => {
      if (ev.event === "intendance.brouillon" && ev.params.slug === slug) {
        setBrouillon(ev.params.claude_md);
        setRecommandations(ev.params.recommandations ?? []);
        setConseils(ev.params.conseils ?? []);
        setPhase("relecture");
      }
    });
    return off;
  }, [phase, slug]);

  // Les modeles proposables viennent de la MESURE (models.list, supportedModels
  // du SDK), jamais d'une table figee - une table perime en silence au prochain
  // modele. Charge une fois a l'ouverture de la relecture.
  useEffect(() => {
    if (phase !== "relecture" || listeModeles) return;
    let vivant = true;
    void agentHost
      .request<ListeModeles>("models.list", undefined)
      .then((l) => {
        if (vivant) setListeModeles(l);
      })
      .catch((e) => {
        if (vivant) setListeModeles({ mesure: false, erreur: String((e as Error)?.message ?? e), modeles: [] });
      });
    return () => {
      vivant = false;
    };
  }, [phase, listeModeles]);

  // ETAPE 1 : on lance l'intendant. Il ne cree RIEN, il redige. La creation
  // reelle attend la validation (etape 2).
  // Lecture d'une image deposee -> {media_type, data base64}. Bornee (image/*,
  // 5 Mo) : la base64 voyage dans l'appel, on ne veut pas d'un pave.
  const surImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErreur(null);
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setErreur("Le fichier doit être une image.");
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setErreur("Image trop lourde (5 Mo maximum).");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setErreur("Image illisible.");
    reader.onload = () => {
      const url = String(reader.result ?? "");
      const m = url.match(/^data:([^;]+);base64,(.*)$/);
      if (!m) {
        setErreur("Image illisible.");
        return;
      }
      setImage({ media_type: m[1], data: m[2] });
      setImageNom(f.name);
    };
    reader.readAsDataURL(f);
  };

  const generer = async () => {
    setErreur(null);
    setOccupe(true);
    setPhase("generation");
    try {
      await agentHost.request("agent.brouiller", {
        slug,
        nom: nom.trim(),
        role: role.trim(),
        outils: outils.trim(),
        lien: lien.trim(),
        image: image ?? undefined,
      });
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
      setPhase("saisie");
    } finally {
      setOccupe(false);
    }
  };

  // ETAPE 2 : l'utilisateur a relu (et peut-etre corrige) le brouillon. On cree
  // l'agent avec le CLAUDE.md RELU (G2) et sa fiche au maximum : model + effort
  // choisis, jeu d'outils complet. Le mode auto est acquis a l'hebergement, on
  // n'a rien a poser pour lui.
  const valider = async () => {
    setErreur(null);
    setOccupe(true);
    try {
      await agentHost.request("agent.create", {
        slug,
        name: nom.trim(),
        description: role.trim(),
        color: couleurAgent(slug),
        claude_md: brouillon,
        model,
        effort,
        allowed_tools: OUTILS_COMPLET,
        // Les outils COCHES dans l'Epreuve, branches a la creation (brique 3).
        // Vide si l'utilisateur n'a rien coche : rien n'est branche (G3).
        outils_a_brancher: recommandations
          .filter((r) => aBrancher.has(`${r.type}:${r.id}`))
          .map((r) => ({ type: r.type, id: r.id })),
      });
      onDone(slug);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const analyser = async () => {
    setErreur(null);
    setInv(null);
    setRapport(null);
    setOccupe(true);
    try {
      const r = await agentHost.request<{ inventory: Inventaire; report: string }>("import.scan", {
        source: chemin.trim(),
      });
      setInv(r.inventory);
      setRapport(r.report);
      if (!slugImport) {
        setSlugImport(versSlug(chemin.trim().split("/").filter(Boolean).pop() ?? ""));
      }
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const importer = async () => {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await agentHost.request<{ imported: boolean; raison?: string }>("import.setup", {
        source: chemin.trim(),
        slug: slugImport,
        mode: "copy",
      });
      if (!r.imported) throw new Error(r.raison ?? "import refusé");
      onDone(slugImport);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  if (vue === "creer") {
    // ETAPE 3 : RELECTURE, LE GESTE CENTRAL DU CHANTIER. L'agent n'existe pas
    // encore. On relit (et on corrige) le CLAUDE.md redige par l'intendant, on
    // regle modele et effort, PUIS on valide. C'est la validation qui ecrit, pas
    // la generation - et l'ecran le DIT, il ne le sous-entend pas.
    //
    // DEUX COLONNES (maquette V7) : le manuscrit tient toute la hauteur a gauche,
    // c'est le heros de l'etape ; le rail de droite porte les reglages, les
    // recommandations et les conseils, qui ne disputent pas la vedette au texte.
    if (phase === "relecture") {
      return (
        <div data-surface="creation-agent-relecture" className="rk-scale-in flex w-[760px] max-w-full flex-col gap-5">
          <span className="rk-libelle-fort">Épreuve</span>
          <div className="flex flex-wrap items-center gap-3">
            <AgentAvatar slug={slug} taille={36} etat="actif" />
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-semibold text-rk-bright">{nom.trim() || slug}</span>
              <span className="text-[11.5px] text-rk-dim">
                {role.trim() || "Rôle à préciser dans le CLAUDE.md"}
              </span>
            </div>
            <div className="ml-auto min-w-[220px] max-w-[300px] flex-1">
              <FilCreation phase="relecture" />
            </div>
          </div>

          {/* LA VERITE, DITE. La promesse de ce geste est qu'on relit AVANT que
              l'agent soit ecrit : l'ecran la porte, il ne la sous-entend pas.
              C'est G1 rendue visible - meme esprit que l'ecran d'intendance qui
              nomme ce qui a ete ecrit et ce qui ne l'a pas ete. */}
          <p className="rk-prose">
            Rien n'est encore écrit. <span className="rk-puce">agents/{slug}</span> n'existe pas
            tant que vous n'avez pas validé. Relisez le brouillon, corrigez-le, puis créez.
          </p>

          <div className="flex flex-wrap items-stretch gap-4">
            {/* COLONNE MANUSCRIT : le heros de l'etape, pleine hauteur. */}
            <label className="flex min-w-[300px] flex-[1.55] flex-col gap-2">
              <span className="rk-libelle">CLAUDE.md, brouillon de l'intendant</span>
              <textarea
                className={`${champ} min-h-[330px] flex-1 resize-y font-mono text-[12px] leading-relaxed`}
                value={brouillon}
                onChange={(e) => setBrouillon(e.target.value)}
              />
            </label>

            {/* RAIL : reglages poses a la creation, puis recommandations et
                conseils. Sobres, tenus a droite : ils accompagnent le manuscrit,
                ils ne le disputent pas. */}
            <div className="flex min-w-[240px] flex-1 flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="rk-libelle">Réglages</span>
                <div className="flex flex-wrap gap-3">
                  <label className="flex min-w-[110px] flex-1 flex-col gap-1.5">
                    <span className="text-[11px] text-rk-dim">Modèle</span>
                    <select
                      className={champ}
                      value={model ?? ""}
                      onChange={(e) => setModel(e.target.value || null)}
                    >
                      <option value="">Par défaut du moteur</option>
                      {listeModeles?.modeles.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name ?? m.alias ?? m.id}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex min-w-[100px] flex-1 flex-col gap-1.5">
                    <span className="text-[11px] text-rk-dim">Effort</span>
                    <select
                      className={champ}
                      value={effort ?? ""}
                      onChange={(e) => setEffort(e.target.value || null)}
                    >
                      <option value="">Par défaut du moteur</option>
                      {EFFORTS.map((niv) => (
                        <option key={niv} value={niv}>
                          {niv}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {listeModeles && !listeModeles.mesure && (
                  <span className="text-[11px] text-rk-accent-txt">
                    Modèles non mesurés{listeModeles.erreur ? ` (${listeModeles.erreur})` : ""}, le défaut s'applique.
                  </span>
                )}
              </div>

              {/* RECOMMANDATIONS ACTIONNABLES (brique 3). L'intendant les tire du
                  catalogue d'apres le role ; l'utilisateur COCHE ce qu'il veut.
                  Rien n'est branche sans une case cochee - decoche par defaut, et
                  l'ecran le DIT, comme il dit que l'agent n'existe pas encore. */}
              {recommandations.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-rk-line pt-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="rk-libelle">Recommandations outils</span>
                    <span className="text-[10px] text-rk-ghost">
                      cochez ce que l'agent doit avoir ; décoché = simple suggestion
                    </span>
                  </div>
                  <ul className="flex flex-col gap-2.5">
                    {recommandations.map((r, i) => {
                      const cle = `${r.type}:${r.id}`;
                      return (
                        <li key={i} className="flex flex-col gap-0.5 border-l border-rk-line pl-3">
                          <label className="flex cursor-pointer items-baseline gap-2.5">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-3.5 flex-none cursor-pointer"
                              style={{ accentColor: "var(--rk-accent)" }}
                              checked={aBrancher.has(cle)}
                              onChange={(e) => {
                                setABrancher((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(cle);
                                  else next.delete(cle);
                                  return next;
                                });
                              }}
                            />
                            <span className="rk-libelle-fin flex-none text-rk-dim">{TYPE_RECO[r.type] ?? r.type}</span>
                            <span className="text-[12.5px] text-rk-bright">{r.nom || r.id}</span>
                          </label>
                          {r.pourquoi && (
                            <span className="pl-[26px] text-[11.5px] leading-relaxed text-rk-dim">{r.pourquoi}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* CONSEILS DE L'INTENDANT (brique 5), LECTURE SEULE. Conception,
                  amelioration, vigilance, melanges au jugement. Informatif :
                  l'ecran les montre, rien n'en est fait. */}
              {conseils.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-rk-line pt-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="rk-libelle">Conseils de l'intendant</span>
                    <span className="text-[10px] text-rk-ghost">informatif, à vous de juger</span>
                  </div>
                  <ul className="flex flex-col gap-2.5">
                    {conseils.map((c, i) => (
                      <li key={i} className="flex flex-col gap-0.5 border-l border-rk-line pl-3">
                        <span className="rk-libelle-fin flex-none text-rk-dim">{TYPE_CONSEIL[c.type] ?? c.type}</span>
                        <span className="text-[12px] leading-relaxed text-rk-text">{c.texte}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              disabled={!brouillon.trim() || occupe}
              onClick={valider}
              className="rk-btn"
            >
              {occupe ? "Création…" : "Valider et créer l'agent"}
            </button>
            <button
              type="button"
              disabled={occupe}
              onClick={() => {
                setBrouillon("");
                setRecommandations([]);
                setConseils([]);
                setABrancher(new Set());
                setPhase("saisie");
              }}
              className="text-[11px] tracking-[0.1em] text-rk-dim uppercase underline-offset-4 transition-colors hover:text-rk-bright hover:underline disabled:text-rk-mute"
            >
              recommencer la description
            </button>
            <button type="button" onClick={onCancel} className="rk-btn-3 ml-auto">
              Annuler
            </button>
          </div>
        </div>
      );
    }

    // ETAPES 1 et 2 : DECRIRE, puis laisser l'intendant REDIGER. Nom et role sur
    // une ligne, description libre, pieces jointes demotees. Pendant la
    // redaction, l'intendant travaille (son propre fil d'agent le montre) ; on
    // attend l'evenement intendance.brouillon pour passer en relecture.
    const enGeneration = phase === "generation";
    return (
      <div data-surface="creation-agent" className="rk-scale-in flex w-[560px] max-w-full flex-col gap-5">
        <span className="rk-libelle-fort">Nouvel agent</span>

        <BasculeMode vue="creer" onChange={setVue} disabled={enGeneration} />

        <div className="flex flex-col gap-3.5">
          <FilCreation phase={phase} />
          <p className="rk-prose">
            Décrivez-le. L'intendant en rédige les instructions, vous les relisez avant qu'il
            existe.
          </p>
        </div>

        {/* Nom + Role sur une ligne (2 colonnes) ; le slug DERIVE cite dessous,
            comme le fragment de machine qu'il est : c'est le nom du dossier cree,
            pas un detail cache. */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-3">
            <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
              <span className="rk-libelle">Nom</span>
              <input
                className={champ}
                value={nom}
                autoFocus
                placeholder="Nora"
                disabled={enGeneration}
                onChange={(e) => setNom(e.target.value)}
              />
            </label>
            <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
              <span className="rk-libelle">Rôle</span>
              <input
                className={champ}
                value={role}
                placeholder="Assistante d'ingénierie"
                disabled={enGeneration}
                onChange={(e) => setRole(e.target.value)}
              />
            </label>
          </div>
          {slug && (
            <span className="text-[11px] text-rk-ghost">
              dossier <span className="rk-puce">agents/{slug}</span>
            </span>
          )}
        </div>

        {/* Description libre : elle NOURRIT la redaction de l'intendant. Les
            outils souhaites sont du contexte, pas une installation (brique 1). */}
        <label className="flex flex-col gap-1.5">
          <span className="rk-libelle">Ce qu'il fait, outils souhaités (facultatif)</span>
          <textarea
            className={`${champ} min-h-[92px] resize-y text-[12.5px] leading-relaxed`}
            value={outils}
            placeholder="Décrivez librement : ce qu'il fait, comment il travaille, les outils que vous aimeriez qu'il ait."
            disabled={enGeneration}
            onChange={(e) => setOutils(e.target.value)}
          />
        </label>

        {/* CONTEXTE FACULTATIF : les deux pieces jointes (lien, image) demotees
            sous un filet, cote a cote. Elles nourrissent la redaction mais ne
            sont pas le geste principal ; le lien reutilise WebFetch (deja
            pre-approuve) et l'image voyage en base64 hors du texte -> pas de
            fuite (D2). */}
        <div className="flex flex-col gap-2.5 border-t border-dashed border-rk-line-soft pt-3.5">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="rk-libelle">Contexte facultatif</span>
            <span className="text-[10.5px] text-rk-ghost">l'intendant s'en sert pour rédiger</span>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
              <span className="text-[11px] text-rk-dim">Lien à analyser</span>
              <input
                className={champ}
                type="url"
                value={lien}
                placeholder="https://..."
                disabled={enGeneration}
                onChange={(e) => setLien(e.target.value)}
              />
            </label>
            <div className="flex min-w-[180px] flex-1 flex-col gap-1.5">
              <span className="text-[11px] text-rk-dim">Image à analyser</span>
              {!image ? (
                <label
                  className={`flex min-h-[37px] items-center gap-2 border border-dashed border-rk-line px-2.5 text-[11.5px] text-rk-dim transition-colors ${
                    enGeneration
                      ? "pointer-events-none opacity-60"
                      : "cursor-pointer hover:border-rk-rule hover:text-rk-text"
                  }`}
                >
                  <span aria-hidden>＋</span>
                  Choisir une image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={enGeneration}
                    onChange={surImage}
                  />
                </label>
              ) : (
                <div className="flex min-h-[37px] items-center gap-2 border border-rk-line px-2.5 text-[12px] text-rk-dim">
                  <span className="min-w-0 flex-1 truncate">{imageNom || "image"}</span>
                  <label
                    className={`text-[10px] tracking-[0.1em] uppercase transition-colors ${
                      enGeneration
                        ? "pointer-events-none text-rk-mute"
                        : "cursor-pointer text-rk-ghost hover:text-rk-text"
                    }`}
                  >
                    changer
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={enGeneration}
                      onChange={surImage}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={enGeneration}
                    onClick={() => {
                      setImage(null);
                      setImageNom("");
                    }}
                    className="text-[10px] tracking-[0.1em] text-rk-ghost uppercase transition-colors hover:text-rk-accent-txt disabled:text-rk-mute"
                  >
                    retirer
                  </button>
                </div>
              )}
            </div>
          </div>
          <span className="text-[11px] text-rk-ghost">Lien ouvert et image regardée comme contexte. Image seule, 5 Mo maximum.</span>
        </div>

        {enGeneration && (
          <div className="flex items-center gap-2.5 border border-rk-line bg-rk-header px-3.5 py-3">
            <span className="rk-pulse size-[7px] flex-none bg-rk-accent" />
            <span className="text-[12.5px] text-rk-dim">
              {nom.trim() || slug} se documente sur le web et rédige son CLAUDE.md. Cela prend un
              moment. Vous le relirez, avec ses recommandations d'outils, avant qu'il soit créé.
            </span>
          </div>
        )}
        {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            disabled={!slug || occupe || enGeneration}
            onClick={generer}
            className="rk-btn"
          >
            {enGeneration ? "Rédaction…" : "Rédiger avec l'intendant"}
          </button>
          <button type="button" onClick={onCancel} className="rk-btn-3 ml-auto">
            Annuler
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-surface="import" className="rk-scale-in flex w-[560px] max-w-full flex-col gap-4">
      <span className="rk-libelle-fort">Importer un dossier d'agent existant</span>

      <p className="rk-prose">
        Indiquez un dossier contenant un setup Claude Code (un{" "}
        <span className="rk-puce">CLAUDE.md</span> ou un dossier{" "}
        <span className="rk-puce">.claude/</span>). Il est d'abord analysé, sans rien écrire, et
        le dossier source n'est jamais modifié.
      </p>

      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex min-w-[200px] flex-1 flex-col gap-1.5">
          <span className="text-[12px] text-rk-dim">Chemin du dossier</span>
          <input
            className={`${champ} text-[12.5px]`}
            value={chemin}
            autoFocus
            placeholder="/home/vous/mon-agent"
            onChange={(e) => setChemin(e.target.value)}
          />
        </label>
        {fenetreNative() && (
          <button
            type="button"
            onClick={parcourir}
            className="rk-btn-3"
          >
            Parcourir…
          </button>
        )}
        {/* HIERARCHIE DES GESTES SUR CET ECRAN (retour Matteo du 26/07).
            Le texte au-dessus promet que le dossier est D'ABORD analyse, sans
            rien ecrire. Le geste dominant doit donc etre l'analyse tant que
            rien n'a ete lu - sur une surface qui touche a des fichiers
            existants, l'action la plus engageante ne doit pas tirer l'oeil
            devant un champ vide. Une fois le scan rendu, l'analyse recule et
            l'import prend le premier rang : c'est l'inventaire qui decide,
            pas la mise en page. */}
        <button
          type="button"
          disabled={!chemin.trim() || occupe}
          onClick={analyser}
          className={inv ? "rk-btn-2" : "rk-btn"}
        >
          {occupe ? "…" : "Analyser"}
        </button>
      </div>

      {inv && (
        <div className="rk-fade flex flex-col gap-3 border border-rk-line-soft bg-rk-header px-4 py-3.5">
          {!inv.is_claude_setup ? (
            <div className="text-[13px] text-rk-accent-txt">
              Aucun setup Claude Code détecté dans ce dossier.
            </div>
          ) : (
            <>
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-bright">Ce qui sera repris</div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-rk-mid">
                {inv.claude_md ? <span>CLAUDE.md</span> : null}
                {inv.skills.length > 0 && <span>{inv.skills.length} skill(s)</span>}
                {inv.agents.length > 0 && <span>{inv.agents.length} sous-agent(s)</span>}
                {inv.commands.length > 0 && <span>{inv.commands.length} commande(s)</span>}
                {inv.mcp ? <span>serveurs MCP</span> : null}
              </div>

              {/* CE QUI NE SUIVRA PAS : permissions (refus de securite),
                  hooks, plugins, et les manques ou fichiers illisibles. */}
              {[...(inv.unsupported ?? []), ...(inv.ignored ?? [])].length > 0 && (
                <>
                  <div className="mt-1 text-[13px] font-semibold text-rk-accent-txt">
                    Ce qui ne sera PAS repris
                  </div>
                  <ul className="flex flex-col gap-1.5 text-[12px] leading-relaxed text-rk-dim">
                    {[...(inv.unsupported ?? []), ...(inv.ignored ?? [])].map((l, i) => (
                      <li key={i}>· {l}</li>
                    ))}
                  </ul>
                </>
              )}

              <label className="mt-1 flex flex-col gap-1.5">
                <span className="text-[12px] text-rk-dim">Nom technique de l'agent</span>
                <input
                  className={`${champ} text-[12.5px]`}
                  value={slugImport}
                  onChange={(e) => setSlugImport(versSlug(e.target.value))}
                />
              </label>
              <span className="text-[11.5px] text-rk-ghost">
                Mode copie : le dossier source est laissé intact.
              </span>
            </>
          )}
        </div>
      )}

      {rapport && (
        <details className="text-[12px] text-rk-faint">
          <summary className="cursor-pointer text-rk-ghost">Rapport détaillé</summary>
          <pre className="mt-2 max-h-52 overflow-auto border border-rk-line bg-rk-field p-3 text-[11px] leading-relaxed whitespace-pre-wrap">
            {rapport}
          </pre>
        </details>
      )}

      {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={!inv?.is_claude_setup || !slugImport || occupe}
          onClick={importer}
          className={inv?.is_claude_setup ? "rk-btn" : "rk-btn-3"}
        >
          {occupe ? "Import…" : "Importer"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rk-btn-3 ml-auto"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}
