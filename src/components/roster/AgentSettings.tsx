// REGLAGES D'UN AGENT (design 5a). Panneau d'edition, ouvert depuis l'engrenage
// de l'en-tete.
//
// Trois verites que cet ecran doit dire, et qui viennent de mesures :
//
// 1. La personnalite editee est LE vrai CLAUDE.md de l'agent (lot B), pas une
//    copie. La planche annonce "personality.md" : on affiche le vrai nom et le
//    vrai chemin, parce qu'un fichier qu'on croit editer et qui n'existe pas
//    serait un mensonge de plus.
// 2. Une sauvegarde ne prend PAS effet a chaud. Mesure du 21/07 : le CLAUDE.md
//    est relu a la session suivante. On l'ecrit apres chaque enregistrement
//    quand l'agent tourne - une ecriture dont l'effet est differe sans le dire
//    serait un mensonge.
// 3. Les outils/skills "disponibles" sont une MESURE DE SESSION (system/init du
//    SDK), pas une configuration. Pour un agent arrete, ils decrivent la
//    DERNIERE session : on affiche donc leur date de mesure, jamais comme
//    l'etat courant de la config.

import { useEffect, useRef, useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import {
  agentHost,
  type AgentStatus,
  type EffortCapabilities,
  type ObservedState,
} from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { formatRelative } from "@/lib/format";
import { STATUS } from "@/lib/status-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { DroitsAgent } from "./DroitsAgent";
import { RolePairsAgent } from "./RolePairsAgent";
import { McpAgent } from "./McpAgent";
import { ConnecteursAgent } from "./ConnecteursAgent";
import { PluginsSkillsAgent } from "./PluginsSkillsAgent";

// LIBELLES locaux des modeles - table de NOMS, jamais de liste. La liste des
// modeles proposables vient de la MESURE (models.list, supportedModels du
// SDK) : une table figee perime au prochain modele en silence - c'est comme
// ca que Fable 5 a manque a l'appel (spec du 22/07). Cette table ne CREE
// jamais d'entree ; un modele mesure absent d'ici s'affiche sous son nom
// systeme avec le badge "sans libelle".
const LIBELLES_MODELES: Record<string, { nom: string; note: string }> = {
  "claude-opus-4-8": { nom: "Opus 4.8", note: "raisonnement profond" },
  "claude-sonnet-5": { nom: "Sonnet 5", note: "équilibré" },
  "claude-haiku-4-5-20251001": { nom: "Haiku 4.5", note: "rapide" },
  "claude-fable-5": { nom: "Fable 5", note: "le plus capable, tâches longues" },
};

/** Forme rendue par models.list (mesure SDK, dedoublonnee par modele). */
interface ListeModeles {
  mesure: boolean;
  mesure_a?: string;
  erreur?: string;
  modeles: { id: string; alias: string | null; display_name: string | null; description: string | null }[];
}

// Libelles des niveaux de reflexion. L'ORDRE d'affichage vient de la mesure
// (`supportedModels()`), pas de cette table : on n'affiche jamais un niveau
// que le modele ne sait pas honorer. Cette table ne sert qu'a nommer.
const LIBELLES_EFFORT: Record<string, string> = {
  low: "Minimal",
  medium: "Modéré",
  high: "Approfondi",
  xhigh: "Très approfondi",
  max: "Maximal",
};

// Palette de la planche 5a (six pastilles).

interface Fichier {
  path: string;
  exists: boolean;
  text: string;
}

function Bloc({ titre, extra, children }: { titre: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">{titre}</span>
        {extra}
      </div>
      {children}
    </div>
  );
}

export function AgentSettings({
  agent,
  agents,
  observed,
  channel,
  onClose,
  onChanged,
}: {
  agent: AgentStatus;
  agents: AgentStatus[];
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [fichier, setFichier] = useState<Fichier | null>(null);
  const [texte, setTexte] = useState("");
  const [etat, setEtat] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [etatModele, setEtatModele] = useState<string | null>(null);
  const [etatEffort, setEtatEffort] = useState<string | null>(null);
  // `undefined` = mesure en cours. On distingue "pas encore mesure" de
  // "mesure et negatif" : afficher un curseur pendant qu'on ignore la
  // capacite reviendrait a promettre un effet non verifie.
  const [capacites, setCapacites] = useState<EffortCapabilities | undefined>(undefined);
  // `undefined` = mesure en cours. mesure:false = le selecteur le DIT - il
  // ne retombe jamais en silence sur la table locale des libelles.
  const [listeModeles, setListeModeles] = useState<ListeModeles | undefined>(undefined);
  // REGISTRE DES PROVIDERS, chargé UNE fois ici et descendu aux trois sections.
  // Il vit dans le moteur (providers.mjs) : un second exemplaire dans le front
  // aurait dérivé au premier arbitrage. `{}` tant qu'il n'est pas là - les
  // groupes rendent alors l'id du provider, jamais une case vide.
  const [providers, setProviders] = useState<Record<string, { nom: string }>>({});
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let vivant = true;
    agentHost
      .request<{ providers: Record<string, { nom: string }> }>("providers.catalogue", undefined)
      .then((r) => vivant && setProviders(r.providers ?? {}))
      // Un échec ne casse pas le panneau : les cartes porteront l'id du
      // provider au lieu de son nom. C'est moins joli, et ce n'est pas faux.
      .catch(() => {});
    return () => {
      vivant = false;
    };
  }, []);

  // Liste des modeles + capacites d'effort, MESUREES aupres du SDK (meme
  // sonde, mise en cache cote moteur). A l'ouverture du panneau et a chaque
  // changement de modele persiste : le cache moteur amortit, aucune
  // re-sonde SDK.
  useEffect(() => {
    let vivant = true;
    (async () => {
      let liste: ListeModeles;
      try {
        liste = await agentHost.request<ListeModeles>("models.list", undefined);
      } catch (e) {
        liste = { mesure: false, erreur: String((e as Error)?.message ?? e), modeles: [] };
      }
      if (!vivant) return;
      setListeModeles(liste);
      // Les capacites d'effort se demandent pour les modeles MESURES (plus
      // le modele deja persiste de l'agent, pour que son etat d'effort
      // reste lisible meme si la liste a echoue).
      const ids = [
        ...new Set([...liste.modeles.map((m) => m.id), ...(agent.model ? [agent.model] : [])]),
      ];
      try {
        const c = await agentHost.request<EffortCapabilities>("models.capabilities", {
          models: ids,
        });
        if (vivant) setCapacites(c);
      } catch (e) {
        // Un echec de mesure ne doit pas casser le panneau : il doit rendre
        // l'ignorance VISIBLE.
        if (vivant)
          setCapacites({ mesure: false, erreur: String((e as Error)?.message ?? e), modeles: {} });
      }
    })();
    return () => {
      vivant = false;
    };
  }, [agent.model]);

  useEffect(() => {
    let vivant = true;
    agentHost
      .request<Fichier>("agent.claude_md", { agent: agent.slug })
      .then((f) => {
        if (!vivant) return;
        setFichier(f);
        setTexte(f.text);
      })
      .catch((e) => vivant && setErreur(String((e as Error)?.message ?? e)));
    return () => {
      vivant = false;
    };
  }, [agent.slug]);

  // Enregistrement automatique (comme la planche), suivi de la mention de
  // prise d'effet MESUREE.
  const planifierSauvegarde = (valeur: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    setEtat("modifié…");
    timer.current = window.setTimeout(() => {
      agentHost
        .request<{ effet: string; redemarrage_requis: boolean }>("agent.claude_md.write", {
          agent: agent.slug,
          text: valeur,
        })
        .then((r) =>
          setEtat(
            r.redemarrage_requis
              ? `Enregistré · prendra effet au prochain démarrage de ${agent.name}`
              : "Enregistré",
          ),
        )
        .catch((e) => setErreur(String((e as Error)?.message ?? e)));
    }, 700);
  };

  const majFiche = (champs: Record<string, unknown>) => {
    agentHost
      .request("agent.update", { agent: agent.slug, ...champs })
      .then(onChanged)
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));
  };

  const t = observed?.tooling;
  // MODELE REELLEMENT MONTE (D5) : cle primaire de result.modelUsage, jamais
  // l'echo system/init (observed.model). Turn-requiring (null tant qu'aucun
  // tour). Le levier "barre-modele-echo" fait retomber sur l'echo (falsif).
  const modeleReel = uiSabotaged("barre-modele-echo")
    ? observed?.model
    : observed?.model_usage?.primary;
  const utilises = new Map((t?.tools_used ?? []).map((u) => [u.name, u.count]));
  const disponibles = t?.tools_available_names ?? [];
  const mcp = t?.mcp_servers ?? [];
  const skillsUtilises = new Set(t?.skills_used ?? []);
  const skillsDispo = t?.skills_available_names ?? [];

  // Une seule liste : outils, skills et MCP, chacun marque utilise ou non.
  const lignes = [
    ...disponibles.map((n) => ({ nom: n, type: "outil", fois: utilises.get(n) ?? 0 })),
    ...skillsDispo.map((n) => ({ nom: n, type: "skill", fois: skillsUtilises.has(n) ? 1 : 0 })),
    ...mcp.map((m) => ({ nom: m.name, type: "mcp", fois: m.called ? 1 : 0 })),
  ];
  const nbUtilises = lignes.filter((l) => l.fois > 0).length;

  return (
    // LARGEUR PLAFONNEE, PAS FIXE. `w-[940px]` etait une largeur DURE : sous une
    // fenetre plus etroite que 940 + 2x32 de marge, le panneau debordait de
    // l'ecran et sa colonne de droite passait hors champ - sans barre de
    // defilement horizontale pour la rattraper, puisque le conteneur ne defile
    // qu'en vertical. Berlioz est une application de bureau, mais sa fenetre se
    // redimensionne. Meme patron que Reglages.tsx:72 (`w-full max-w-[860px]`).
    <div data-surface="reglages-agent" className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-rk-voile p-4 lg:p-8">
      <div className="rk-scale-in flex max-h-full w-full max-w-[940px] flex-col overflow-hidden border border-rk-line bg-rk-panel">
        <div className="flex flex-none items-center justify-between border-b border-rk-line px-6 py-[18px]">
          <div className="flex items-center gap-2.5">
            <AgentAvatar slug={agent.slug} taille={22} etat="actif" />
            <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">
              Réglages de {agent.name}
            </span>
          </div>
          <div className="flex items-center gap-[18px]">
            {/* Le VRAI chemin du dossier de l'agent, pas une jolie approximation. */}
            {fichier && (
              <span className=" text-[12px] text-rk-dim">
                {fichier.path.replace(/\/CLAUDE\.md$/, "")}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex size-6 items-center justify-center border border-rk-line-soft text-[13px] text-rk-dim transition-colors hover:text-rk-bright"
            >
              ✕
            </button>
          </div>
        </div>

        {/* UNE COLONNE SOUS 1024px. A deux colonnes sur une fenetre etroite, la
            colonne de droite (300px fixes) mange la moitie de la place et la
            personnalite - qui est un editeur de texte - devient inutilisable.
            Le seul point de rupture du panneau, et il est ici parce que c'est
            le seul endroit ou la mise en page a deux lectures possibles. */}
        <div className="grid flex-1 grid-cols-1 gap-7 overflow-y-auto p-6 lg:grid-cols-[1fr_300px]">
          {/* ---------- personnalite : LE vrai CLAUDE.md ---------- */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Personnalité &amp; règles</span>
              {fichier && !fichier.exists && (
                <span className="text-[11.5px] text-rk-accent-txt">fichier absent, il sera créé</span>
              )}
            </div>
            <textarea
              value={texte}
              spellCheck={false}
              onChange={(e) => {
                setTexte(e.target.value);
                planifierSauvegarde(e.target.value);
              }}
              className="min-h-[380px] flex-1 resize-none border border-rk-line bg-rk-field px-[18px] py-4 text-[12px] leading-[1.75] text-rk-mid focus:border-rk-line focus:outline-none"
            />
            <span className="text-[11.5px] text-rk-ghost">
              {etat ?? (fichier ? `Enregistré automatiquement dans ${fichier.path.split("/").pop()}` : "Lecture…")}
            </span>

            {/* ---------- DROITS ----------
                Sous la personnalite et non dans la colonne de droite : c'est
                le seul reglage de cet ecran qui touche a ce qu'un agent peut
                faire sans qu'on le lui demande. Le ranger avec le modele et
                l'effort - qui sont du confort - l'aurait fait lire comme une
                preference de plus. */}
            <div className="mt-2 border-t border-rk-line pt-5">
              <DroitsAgent agent={agent} />
            </div>

            {/* ---------- ROLE + PAIRS (graphe de communication) ----------
                Apres les droits, meme famille : les pairs sont une PERMISSION
                (communiquer ET reveiller), pas une preference. Le role, lui, est
                du confort, mais il vit ici avec les pairs parce que c'est ce que
                les pairs voient de l'agent. `agents` sert au picker : on ne relie
                qu'a des agents EXISTANTS, jamais une reference tapee a la main. */}
            <div className="mt-2 border-t border-rk-line pt-5">
              <RolePairsAgent agent={agent} agents={agents} onChanged={onChanged} />
            </div>

            {/* ---------- LES QUATRE SECTIONS, PAR TYPE ----------
                Elles etaient trois blocs empiles, tries alphabetiquement, sans
                regroupement : MCP en cles techniques brutes, connecteurs et
                plugins a plat, skills reduits a un compteur. Depuis le 09/09
                chaque section groupe ses items en cartes par MARQUE, et les
                skills ont leur propre section.

                L'ORDRE DES SECTIONS N'EST PAS ALPHABETIQUE, il descend par ce
                que le reglage engage : un serveur MCP EXECUTE une commande, un
                connecteur decide de ce que l'agent PEUT VOIR, un plugin de ce
                qu'il CHARGE, un skill de ce qu'il sait faire. C'est la meme
                raison qui les met ici et non dans la colonne de droite, qui est
                celle des preferences.

                Le registre `providers` descend d'ici : une seule requete pour
                les trois sections. */}
            <div className="mt-2 flex flex-col gap-7 border-t border-rk-line pt-5">
              <McpAgent agent={agent} providers={providers} />
              <ConnecteursAgent agent={agent} providers={providers} />
              <PluginsSkillsAgent agent={agent} providers={providers} />
            </div>
          </div>

          {/* ---------- colonne de droite ---------- */}
          <div className="flex flex-col gap-[22px]">
            {/* MODELE. Cable jusqu'aux options de session (vecteur M1) : le
                choix a un effet reel. Comme il est lu AU DEMARRAGE de la
                session, changer de modele sur un agent qui tourne ne prend
                effet qu'au prochain demarrage - on le dit, exactement comme
                pour la personnalite. */}
            <Bloc titre="Modèle">
              {listeModeles === undefined ? (
                <div className=" border border-rk-line px-3.5 py-3 text-[12px] text-rk-ghost">
                  Mesure des modèles disponibles…
                </div>
              ) : !listeModeles.mesure ? (
                // Etat HONNETE : la mesure a echoue, on le dit. Jamais de
                // retombee silencieuse sur la table locale des libelles.
                <div className=" border border-rk-line px-3.5 py-3 text-[12px] leading-relaxed text-rk-dim">
                  Mesure des modèles indisponible : le sélecteur ne peut rien proposer.
                  <span className="mt-1 block text-[11px] text-rk-ghost">
                    {listeModeles.erreur}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col overflow-hidden border border-rk-line">
                  {listeModeles.modeles.map((m) => {
                    const libelle = LIBELLES_MODELES[m.id];
                    const nom = libelle?.nom ?? m.display_name ?? m.id;
                    const actif = (agent.model ?? null) === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          majFiche({ model: m.id });
                          setEtatModele(
                            agent.status === STATUS.STOPPED
                              ? `Modèle : ${nom}`
                              : `Modèle : ${nom} · prendra effet au prochain démarrage`,
                          );
                        }}
                        className={[
                          "flex items-center gap-2.5 border-t border-rk-line px-3.5 py-2.5 text-left transition-colors first:border-t-0",
                          actif ? "bg-rk-user" : "hover:bg-rk-sel",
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
                        <span
                          className={`flex-1 text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                        >
                          {nom}
                        </span>
                        {!libelle && (
                          <span className=" border border-rk-line px-1.5 py-[1px] text-[10px] text-rk-ghost">
                            sans libellé
                          </span>
                        )}
                        <span className="text-[11px] text-rk-faint">
                          {libelle?.note ?? m.id}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Aucun choix enregistre : on le DIT, plutot que de cocher un
                  modele au hasard et laisser croire qu'il a ete choisi. */}
              <span className="mt-1.5 block text-[11px] text-rk-ghost">
                {etatModele ??
                  (agent.model
                    ? modeleReel && modeleReel !== agent.model
                      ? `Session en cours sur ${modeleReel}`
                      : ""
                    : "Aucun modèle choisi : le défaut du SDK s'applique.")}
              </span>
            </Bloc>

            {/* NIVEAU DE REFLEXION (effort).
                La regle rouge, version effort : JAMAIS un curseur qui a l'air
                actif sans avoir d'effet. Le piege ici n'est pas une erreur au
                demarrage - c'est qu'il n'y en a AUCUNE : sur un modele qui ne
                gere pas le niveau demande, le SDK retrograde EN SILENCE. Un
                reglage inerte ne se verrait donc jamais.
                D'ou : on n'affiche le choix que pour un modele dont la
                capacite a ete MESUREE (supportedModels du SDK), et on nomme
                explicitement les trois autres situations - mesure en cours,
                mesure impossible, modele sans effort. */}
            {(() => {
              const modeleCourant = agent.model ?? null;
              const cap = modeleCourant ? capacites?.modeles[modeleCourant] : undefined;
              const nomModele =
                (modeleCourant && LIBELLES_MODELES[modeleCourant]?.nom) ??
                listeModeles?.modeles.find((m) => m.id === modeleCourant)?.display_name ??
                modeleCourant;

              let note: string;
              if (!modeleCourant) note = "Choisissez d'abord un modèle : la capacité dépend de lui.";
              else if (capacites === undefined) note = "Mesure des capacités du modèle…";
              else if (!capacites.mesure)
                note = "Capacité non mesurée : le réglage reste indisponible plutôt qu'incertain.";
              else if (!cap?.connu) note = `Capacité inconnue pour ${nomModele} : aucun réglage proposé.`;
              else if (!cap.supporte) note = `${nomModele} ne gère pas le niveau de réflexion.`;
              else note = "";

              const choisissable = Boolean(cap?.connu && cap.supporte && cap.niveaux.length);

              return (
                <Bloc titre="Niveau de réflexion">
                  {choisissable && (
                    <div className="flex flex-col overflow-hidden border border-rk-line">
                      {/* "Défaut du SDK" est un choix a part entiere : il rend
                          la main plutot que d'imposer une valeur devinee. */}
                      {[null, ...cap!.niveaux].map((niveau) => {
                        const actif = (agent.effort ?? null) === niveau;
                        const libelle =
                          niveau === null
                            ? "Défaut du SDK"
                            : (LIBELLES_EFFORT[niveau] ?? niveau);
                        return (
                          <button
                            key={niveau ?? "defaut"}
                            type="button"
                            onClick={() => {
                              majFiche({ effort: niveau });
                              setEtatEffort(
                                agent.status === STATUS.STOPPED
                                  ? `Niveau : ${libelle}`
                                  : `Niveau : ${libelle} · prendra effet au prochain démarrage`,
                              );
                            }}
                            className={[
                              "flex items-center gap-2.5 border-t border-rk-line px-3.5 py-2.5 text-left transition-colors first:border-t-0",
                              actif ? "bg-rk-user" : "hover:bg-rk-sel",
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
                            <span
                              className={`flex-1 text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                            >
                              {libelle}
                            </span>
                            {niveau !== null && (
                              <span className=" text-[11px] text-rk-faint">{niveau}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <span className="mt-1.5 block text-[11px] text-rk-ghost">
                    {note || etatEffort || ""}
                  </span>
                  {/* Un reglage enregistre AVANT un changement de modele peut
                      devenir inapplicable. Le taire laisserait croire qu'il
                      s'applique encore : on le dit, sans effacer le choix de
                      l'utilisateur a sa place. */}
                  {agent.effort && capacites?.mesure && cap?.connu && !cap.supporte && (
                    <span className="mt-1 block text-[11px] text-rk-accent-txt">
                      Réglage « {LIBELLES_EFFORT[agent.effort] ?? agent.effort} » enregistré mais
                      non appliqué avec ce modèle.
                    </span>
                  )}
                  {capacites?.mesure && capacites.mesure_a && choisissable && (
                    <span className="mt-1 block text-[11px] text-rk-ghost">
                      Capacités mesurées auprès du SDK {formatRelative(capacites.mesure_a)}.
                    </span>
                  )}
                </Bloc>
              );
            })()}

            {/* SIGNE DE L'AGENT, en lecture seule. Le choix de teinte a ete
                retire : le bureau n'affiche plus aucune pastille de couleur,
                donc ce controle agissait sur une valeur que plus rien ne
                rendait. L'avatar, lui, est derive du slug et ne peut pas
                changer - c'est ce qui en fait une identite. */}
            <Bloc titre="Signe">
              <div className="flex items-center gap-3.5">
                <AgentAvatar slug={agent.slug} taille={44} etat="actif" />
                <span className="rk-prose text-[12px]">
                  Dérivé du nom technique de l'agent. Il est le même partout, et il ne change
                  jamais.
                </span>
              </div>
            </Bloc>

            {/* Canal : LECTURE SEULE. Rattacher un canal exige un jeton, donc
                une liste cliquable promettrait ce qu'elle ne peut pas faire. */}
            <Bloc titre="Canal">
              <div className="flex flex-col overflow-hidden border border-rk-line">
                {channel ? (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <span
                      className={`size-1.5 ${channel.down ? "bg-rk-accent" : "bg-rk-ok"}`}
                    />
                    <span className="flex-1 text-[13px] text-rk-bright">Telegram</span>
                    <span className=" text-[11px] text-rk-dim">
                      {channel.connector.replace(/^tg:/, "@")}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <span className="size-1.5 bg-rk-line" />
                    <span className="flex-1 text-[13px] text-rk-mid">Aucun canal rattaché</span>
                  </div>
                )}
              </div>
              <span className="mt-1.5 block text-[11px] text-rk-ghost">
                Le rattachement se fait à la création du canal (jeton requis).
              </span>
            </Bloc>

            {/* ---------- VU EN DERNIERE SESSION ----------
                CE BLOC N'EST PAS DE LA CONFIGURATION, et son ancien titre le
                laissait croire. C'est une MESURE DE SESSION (system/init du
                SDK) : pour un agent arrete, il decrit la DERNIERE session, pas
                l'etat courant. Range parmi des reglages qui, eux, s'editent, il
                se lisait comme la liste de ce que l'agent a - alors qu'aucune
                de ses lignes ne se coche.

                D'ou deux changements le 09/09 : il DIT ce qu'il est dans son
                titre, et il est REPLIE par defaut. Les quatre sections de
                gauche portent desormais la configuration ; celui-ci n'est plus
                qu'un temoin, et un temoin n'a pas a occuper l'ecran.

                Il reste a plat, sans cartes par marque : les noms qu'il porte
                viennent de mcpServerStatus et ne sont PAS les ids des
                catalogues - les grouper demanderait un second mapping, sur des
                noms qu'aucun catalogue ne gouverne. */}
            <details data-bloc="vu-derniere-session" className="group">
              <summary className="mb-2.5 flex cursor-pointer items-baseline justify-between list-none">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                  Vu en dernière session
                </span>
                <span className="text-[11px] text-rk-faint">
                  {lignes.length > 0 ? `${nbUtilises} utilisés / ${lignes.length}` : "rien mesuré"}
                </span>
              </summary>
              <div className="flex flex-col gap-2.5">
              {lignes.length === 0 ? (
                // Rien de MESURE : on le dit, on n'affiche pas une liste vide
                // comme si l'agent n'avait aucun outil.
                <p className="text-[12px] leading-relaxed text-rk-faint">
                  Rien de mesuré pour l'instant. La liste des outils disponibles est fournie par
                  la session elle-même : elle apparaîtra au premier démarrage de {agent.name}.
                </p>
              ) : (
                <>
                  <div className="flex max-h-56 flex-col overflow-y-auto border border-rk-line">
                    {lignes.map((l) => (
                      <div
                        key={`${l.type}-${l.nom}`}
                        className="flex items-center gap-2.5 border-t border-rk-line px-3.5 py-2.5 first:border-t-0"
                      >
                        <span className="flex-1 truncate text-[12px] text-rk-strong">
                          {l.nom}
                        </span>
                        {l.fois > 0 ? (
                          <span className="flex-none text-[11px] text-rk-mid">
                            {l.type === "outil" ? `utilisé · ${l.fois} fois` : "utilisé"}
                          </span>
                        ) : (
                          <span className="flex-none text-[11px] text-rk-ghost">disponible</span>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* PROVENANCE : c'est une mesure de session, pas la config. */}
                  <span className="mt-1.5 block text-[11px] text-rk-ghost">
                    Mesuré lors de la dernière session
                    {t?.measured_at ? ` · ${formatRelative(t.measured_at)}` : ""}
                  </span>
                </>
              )}
              </div>
            </details>

            {erreur && <div className="text-[12px] text-rk-accent-txt">{erreur}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
