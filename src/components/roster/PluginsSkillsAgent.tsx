// LES PLUGINS ET SKILLS D'UN AGENT - separation de CONTEXTE, pas d'usage.
//
// Meme famille que les connecteurs claude.ai juste au-dessus : cet ecran touche
// a ce que l'agent CHARGE au demarrage de ses conversations. Un plugin coche est
// charge pour lui ; un plugin decoche ne l'est pas du tout - son contexte n'entre
// jamais dans la session. La liste par defaut n'est donc pas "tout ce qui
// existe", c'est "tout ce que cet agent chargera".
//
// ------------------------------------------------------------------------
// PAS DE STATUT RESEAU, PAS DE POLLING. C'est la difference dure avec les
// connecteurs : un plugin n'a pas d'etat connecte/deconnecte, il n'y a rien a
// sonder. Deux proprietes seulement, toutes deux rendues d'un coup par le
// moteur :
//   - ASSIGNE ou non : l'agent le charge (case cochee = id dans `attribues`).
//   - RESOLU ou non : le plugin est installe dans le cache, donc chargeable
//     (badge "resolu"), sinon il est absent du cache et ne se chargera pas
//     (badge "manquant"). C'est une propriete du plugin lui-meme, pas de
//     l'assignation - d'ou un badge sur CHAQUE ligne, coche ou non.
//
// L'attention n'est donc justifiee que sur un cas : un plugin coche ET manquant,
// parce que celui-la est demande mais ne se chargera pas. Un plugin manquant
// mais decoche n'est qu'une information neutre.
//
// ------------------------------------------------------------------------
// UN AJOUT, UN RETRAIT OU UNE BASCULE DES SKILLS BUNDLED NE PREND PAS EFFET A
// CHAUD. Le moteur repond toujours redemarrage_requis:true : ce qui est charge
// l'est a l'ouverture de la session. On le DIT apres chaque geste, exactement
// comme les connecteurs, les serveurs MCP et la personnalite - une ecriture dont
// l'effet est differe sans le dire serait un mensonge.

import { useEffect, useState } from "react";
import { agentHost, type AgentStatus } from "@/lib/agentHost";
import { grouperParProvider } from "@/lib/groupes-provider.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { CarteProvider, SectionReglage } from "./CarteProvider";

interface DefPlugin {
  nom: string;
  resolu: boolean;
  /** Ce que le plugin apporte, separe du nom depuis le 09/09 : fondus, ils
   *  donnaient des titres de carte a rallonge une fois groupes par marque. */
  note?: string;
  /** Id de provider servi par le moteur. Optionnel : un moteur plus ancien ne
   *  l'envoie pas, l'item tombe en "Non attribué" plutot que de casser. */
  provider?: string;
}

interface VuePlugins {
  slug: string;
  attribues: string[];
  catalogue: Record<string, DefPlugin>;
  disableBundled: boolean;
  skillsOff: string[];
}

interface ReponseBascule {
  slug: string;
  attribues: string[];
  redemarrage_requis: boolean;
}

interface ReponseSkills {
  slug: string;
  disableBundled: boolean;
  skillsOff: string[];
  redemarrage_requis: boolean;
}

export function PluginsSkillsAgent({
  agent,
  providers,
  onEcrit,
}: {
  agent: AgentStatus;
  providers: Record<string, { nom: string }>;
  /** Une bascule a abouti (pied des reglages, lot 2d). */
  onEcrit?: (differe: boolean) => void;
}) {
  const [vue, setVue] = useState<VuePlugins | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Erreur d'un geste (bascule plugin ou skills bundled), distincte de l'erreur
  // de lecture : l'une casse toute la surface, l'autre est locale au geste.
  const [erreurGeste, setErreurGeste] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Geste en vol : on desactive la ligne concernee (id du plugin, ou la clef
  // "__bundled__" pour le toggle des skills) pour eviter un double appel qui
  // laisserait l'etat local et le moteur en desaccord.
  const [enVol, setEnVol] = useState<string | null>(null);

  // FETCH INITIAL. Un seul releve, pas de polling : rien a sonder ensuite.
  useEffect(() => {
    let vivant = true;
    agentHost
      .request<VuePlugins>("agent.plugins", { slug: agent.slug })
      .then((v) => {
        if (!vivant) return;
        setVue(v);
        setErreur(null);
      })
      .catch((e) => {
        if (vivant) setErreur(String((e as Error)?.message ?? e));
      });
    return () => {
      vivant = false;
    };
  }, [agent.slug]);

  const basculerPlugin = async (id: string, attribue: boolean) => {
    setErreurGeste(null);
    setMessage(null);
    setEnVol(id);
    const method = attribue ? "agent.plugins.retirer" : "agent.plugins.ajouter";
    try {
      const r = await agentHost.request<ReponseBascule>(method, {
        slug: agent.slug,
        plugin: id,
      });
      // La reponse fait FOI de la nouvelle liste des attribues - on ne modifie
      // pas la liste a la main de notre cote, on prend celle du moteur.
      setVue((v) => (v ? { ...v, attribues: r.attribues } : v));
      const nom = vue?.catalogue[id]?.nom ?? id;
      setMessage(
        `${nom} ${attribue ? "retiré" : "ajouté"} · prendra effet au prochain démarrage de ${agent.name}`,
      );
      onEcrit?.(r.redemarrage_requis !== false);
    } catch (e) {
      setErreurGeste(String((e as Error)?.message ?? e));
    } finally {
      setEnVol(null);
    }
  };

  const basculerBundled = async (desactiverActuel: boolean) => {
    setErreurGeste(null);
    setMessage(null);
    setEnVol("__bundled__");
    try {
      const r = await agentHost.request<ReponseSkills>("agent.skills.ecrire", {
        slug: agent.slug,
        disableBundled: !desactiverActuel,
      });
      // La reponse fait FOI : on prend disableBundled et skillsOff du moteur.
      setVue((v) =>
        v ? { ...v, disableBundled: r.disableBundled, skillsOff: r.skillsOff } : v,
      );
      setMessage(
        `Skills bundled ${r.disableBundled ? "désactivés" : "réactivés"} · prendra effet au prochain démarrage de ${agent.name}`,
      );
      onEcrit?.(r.redemarrage_requis !== false);
    } catch (e) {
      setErreurGeste(String((e as Error)?.message ?? e));
    } finally {
      setEnVol(null);
    }
  };

  // LA SURFACE EXISTE DES LE PREMIER RENDU, lecture et echec compris. Meme
  // regle que les connecteurs : un panneau qui disparait quand il ne sait pas
  // est la pire facon de ne pas savoir.
  if (!vue) {
    return (
      <div data-surface="plugins-skills-agent">
        <SectionReglage titre="Plugins">
          {erreur ? (
            <p className="rk-prose rk-prose-fort">
              Les plugins de {agent.name} n’ont pas pu être lus : {erreur}
            </p>
          ) : (
            <p className="rk-prose">Lecture des plugins…</p>
          )}
        </SectionReglage>
      </div>
    );
  }

  const items = Object.keys(vue.catalogue)
    .map((id) => ({
      id,
      nom: vue.catalogue[id]?.nom ?? id,
      note: vue.catalogue[id]?.note ?? "",
      resolu: Boolean(vue.catalogue[id]?.resolu),
      provider: vue.catalogue[id]?.provider,
      actif: vue.attribues.includes(id),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  const groupes = grouperParProvider(items, providers, {
    triSuitActifs: uiSabotaged("groupes-tri-suit-actifs"),
    toutReplie: uiSabotaged("groupes-tout-replie"),
  });

  const attribues = new Set(vue.attribues);
  // Combien des plugins attribues sont reellement chargeables (resolus). C'est
  // le seul chiffre qui compte : un attribue manquant ne se chargera pas.
  const chargeables = vue.attribues.filter((id) => vue.catalogue[id]?.resolu).length;
  const bundledEnVol = enVol === "__bundled__";

  return (
    // DEUX SECTIONS, UN SEUL PROPRIETAIRE DE DONNEES. Plugins et skills se
    // lisent comme deux sujets - c'est la demande - mais ils viennent du MEME
    // releve (agent.plugins) et s'ecrivent par deux verbes voisins. Les separer
    // en deux composants aurait double le releve pour un gain d'apparence.
    <div data-surface="plugins-skills-agent" className="flex flex-col gap-7">
      <SectionReglage
        titre="Plugins"
        compte={
          items.length === 0
            ? "aucun plugin connu"
            : `${attribues.size} attribué${attribues.size > 1 ? "s" : ""} · ${chargeables} chargeable${chargeables > 1 ? "s" : ""}`
        }
        enTete={
          /* LE COEUR, dit en une phrase : ce n'est pas une separation d'usage,
             c'est une separation de CONTEXTE. */
          <p className="rk-prose">
            {agent.name} ne charge que ses plugins cochés. Le contexte des plugins non cochés ne
            se charge pas du tout au démarrage de ses conversations.
          </p>
        }
      >
        {items.length === 0 ? (
          <p className="rk-prose">
            Aucun plugin connu. Ils apparaissent ici dès qu’un plugin est déclaré pour le compte.
          </p>
        ) : (
          groupes.map((g) => (
            <CarteProvider
              key={g.provider}
              provider={g.provider}
              nom={g.nom}
              nbItems={g.nbItems}
              nbActifs={g.nbActifs}
              ouvertParDefaut={g.ouvertParDefaut}
            >
              {g.items.map((item, i) => {
                const actif = attribues.has(item.id);
                const occupe = enVol === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-plugin={item.id}
                    data-attribue={actif ? "oui" : "non"}
                    data-resolu={item.resolu ? "oui" : "non"}
                    disabled={occupe}
                    onClick={() => void basculerPlugin(item.id, actif)}
                    className={[
                      "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors",
                      i === 0 ? "" : "border-t border-rk-line",
                      occupe ? "opacity-60" : "hover:bg-rk-sel",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "flex size-3.5 flex-none items-center justify-center border",
                        actif ? "border-rk-accent" : "border-rk-line",
                      ].join(" ")}
                    >
                      {actif && <span className="size-1.5 bg-rk-accent" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        className={`truncate text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                      >
                        {item.nom}
                      </span>
                      {/* La note dit ce que le plugin apporte ; l'id reste
                          visible quand il n'y en a pas, car c'est lui qu'on
                          retrouve dans une config. */}
                      <span className="truncate text-[11px] text-rk-faint">
                        {item.note || item.id}
                      </span>
                    </span>
                    <BadgeResolu resolu={item.resolu} attribue={actif} />
                  </button>
                );
              })}
            </CarteProvider>
          ))
        )}
      </SectionReglage>

      {/* ---------- SKILLS, SECTION A PART ENTIERE ----------
          Ils vivaient en retrait sous les plugins. Ils ont leur propre section
          depuis le 09/09 : un interrupteur qui coupe TOUS les skills bundled
          n'est pas un detail de la section plugins, et le lire comme tel
          faisait rater ce qu'il fait.

          PAS DE CARTES PROVIDER ICI, et c'est mesure : le moteur n'expose pour
          les skills qu'un booleen et un compte, pas une liste d'items. La
          liste vivante des skills n'est connue qu'APRES le demarrage de la
          session (note oeuf-et-poule de skills-plugins-par-agent.mjs), donc
          rien a grouper. Inventer des cartes ici afficherait une structure que
          la donnee ne porte pas. */}
      <SectionReglage
        titre="Skills"
        compte={vue.disableBundled ? "bundled désactivés" : "bundled actifs"}
        enTete={
          <p className="rk-prose">
            Les skills viennent surtout des plugins ci-dessus : chaque plugin apporte les siens.
            Ce réglage ne touche que les skills fournis d’origine avec Claude Code.
          </p>
        }
      >
        <div className="flex flex-col overflow-hidden border border-rk-line">
          <button
            type="button"
            data-skills-bundled-off={vue.disableBundled ? "oui" : "non"}
            disabled={bundledEnVol}
            onClick={() => void basculerBundled(vue.disableBundled)}
            className={[
              "flex items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors",
              bundledEnVol ? "opacity-60" : "hover:bg-rk-sel",
            ].join(" ")}
          >
            <span
              className={[
                "flex size-3.5 flex-none items-center justify-center border",
                vue.disableBundled ? "border-rk-accent" : "border-rk-line",
              ].join(" ")}
            >
              {vue.disableBundled && <span className="size-1.5 bg-rk-accent" />}
            </span>
            <span
              className={`flex-1 text-[13px] ${vue.disableBundled ? "text-rk-bright" : "text-rk-mid"}`}
            >
              Désactiver les skills fournis d’origine avec Claude Code
            </span>
          </button>
        </div>

        {/* skillsOff : configuration avancee. On en montre le COMPTE et les
            NOMS - le compte seul obligeait a aller lire un fichier pour savoir
            lequel etait coupe. Toujours rien affiche s'il n'y en a aucun. */}
        {vue.skillsOff.length > 0 && (
          <div className="flex flex-col gap-1 border border-rk-line px-3.5 py-2.5">
            <span className="text-[11px] text-rk-ghost">
              {vue.skillsOff.length} skill{vue.skillsOff.length > 1 ? "s" : ""} explicitement
              coupé{vue.skillsOff.length > 1 ? "s" : ""} pour {agent.name} (configuration
              avancée) :
            </span>
            <span className="font-mono text-[11px] break-all text-rk-faint">
              {[...vue.skillsOff].sort((a, b) => a.localeCompare(b, "fr")).join(", ")}
            </span>
          </div>
        )}
      </SectionReglage>

      {message && <span className="rk-libelle-fin">{message}</span>}
      {erreurGeste && <span className="text-[12.5px] text-rk-accent-txt">{erreurGeste}</span>}
    </div>
  );
}

// Badge d'un plugin : resolu (installe, chargeable) ou manquant (absent du
// cache). Chaque etat porte une pastille ET un mot. L'attention n'est forte que
// sur un attribue manquant : celui-la est demande mais ne se chargera pas.
function BadgeResolu({ resolu, attribue }: { resolu: boolean; attribue: boolean }) {
  // Les carres du detail 2f (lot 2d) : encre = resolu, orange = demande et
  // manquant, tiret = manquant sans etre demande. Le mot reste a cote.
  if (resolu) {
    return (
      <span
        data-resolu-badge="resolu"
        className="flex flex-none items-center gap-1.5 text-[11px] text-rk-mid"
      >
        <span aria-hidden="true" className="rk-carre" />
        résolu
      </span>
    );
  }
  // Manquant. Neutre par defaut ; attention seulement s'il est attribue, car
  // alors il est demande sans etre chargeable.
  const ton = attribue ? "text-rk-accent-txt" : "text-rk-ghost";
  const pastille = attribue ? "rk-carre--orange" : "rk-carre--tiret";
  return (
    <span
      data-resolu-badge="manquant"
      className={`flex flex-none items-center gap-1.5 text-[11px] ${ton}`}
    >
      <span aria-hidden="true" className={`rk-carre ${pastille}`} />
      manquant
    </span>
  );
}
