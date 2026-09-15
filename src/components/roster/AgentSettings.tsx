// REGLAGES D'UN AGENT, DANS LA FICHE (refonte V7, lot 2d).
//
// Ils s'ouvraient en modale au-dessus de toute la fenetre (design 5a, puis les
// quatre sections par type de #162, 09/09). Ils prennent maintenant la place du
// fil DANS la fiche, en quatre onglets : maquette
// `docs/conception/maquette-v7/berlioz-reglages-agent-canva.html`, option 2a
// tranchee le 10/09, portee dans `berlioz-panneaux.js` l.454-524. Le fil n'est
// pas demonte pendant ce temps (AgentPane.tsx), et la fiche prend la largeur des
// reglages (dock-agents.mjs, LARGEUR_REGLAGES).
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
//
// ------------------------------------------------------------------------
// CE QUE LA MAQUETTE PROPOSE ET QUE CET ECRAN NE PREND PAS (arbitrage de Jarvis
// du 11/09 a 17h18, option A, fonde sur D7 et la spec §3 "Tout est garde") :
//
// - LE SEUL ENREGISTRER (detail 2e). Chaque geste garde sa prise d'effet : au
//   clic, la reponse du moteur faisant foi (connecteurs, plugins, skills,
//   modele, effort) ; par son bouton et son verbe (droits, role, pairs) ; a
//   l'autosave (CLAUDE.md) ; sur l'empreinte affichee (MCP). Un Enregistrer
//   global ne ferait que rejouer des ecritures deja faites, et un Annuler global
//   ne saurait pas les defaire honnetement. Du pied on garde ce qui est vrai :
//   le COMPTE des ecritures de cette ouverture, et "Appliquees au prochain
//   demarrage" seulement s'il y a une session vivante qui ne les a pas recues.
//   Le point orange d'un onglet dit un BROUILLON non enregistre.
// - LA REPARTITION DES ONGLETS. La maquette range MCP et plugins sous MOTEUR et
//   les connecteurs sous RESEAU : les quatre sections de #162 seraient coupees
//   en deux, alors que leur ordre est une decision (ce que le reglage engage).
//   Elles restent groupees sous CAPACITES, les droits en tete ; les droits ne
//   vont pas sous MOTEUR, qui est du confort.
// - "SANS MOT" (detail 2f). Les etats prennent les carres de la maquette
//   (encre, orange, tiret) et gardent leur mot : un carre orange et un carre
//   d'encre ne se distinguent que par la couleur.
// - Le canal reste en lecture seule (le rattacher exige un jeton), le role reste
//   avec les pairs (meme surface, "ce que les pairs voient de lui"). "Vu en
//   derniere session", le signe et les skills bundled restent : la maquette les
//   retire, aucune decision ne le fait (D7).

import { useCallback, useEffect, useId, useRef, useState } from "react";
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
import { gestesCycle } from "@/lib/cycle-agent.mjs";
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
// que le modele ne sait pas honorer. Cette table ne sert qu'a nommer : le
// segment porte le CODE du SDK (detail 2d, "les codes SDK suffisent"), le
// libelle francais passe en infobulle et en nom accessible.
const LIBELLES_EFFORT: Record<string, string> = {
  low: "Minimal",
  medium: "Modéré",
  high: "Approfondi",
  xhigh: "Très approfondi",
  max: "Maximal",
};

/** Les quatre onglets, et les brouillons qui allument le point orange de chacun. */
const ONGLETS = [
  { id: "identite", libelle: "Identité", brouillons: ["claude-md"] },
  { id: "moteur", libelle: "Moteur", brouillons: [] },
  { id: "capacites", libelle: "Capacités", brouillons: ["droits"] },
  { id: "reseau", libelle: "Réseau", brouillons: ["role-pairs"] },
] as const;
type IdOnglet = (typeof ONGLETS)[number]["id"];

/** Hauteur repliee du CLAUDE.md, en lignes (maquette : "8 / 212 lignes"). */
const LIGNES_REPLIE = 8;

/** Leviers regle 9 (uiSabotage.ts) : la note du pied et le point des onglets. */
const NOTE_TOUJOURS = uiSabotaged("reglages-note-toujours");
const POINT_MUET = uiSabotaged("reglages-point-muet");

interface Fichier {
  path: string;
  exists: boolean;
  text: string;
}

function Bloc({ titre, extra, children }: { titre: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="rk-libelle">{titre}</span>
        {extra}
      </div>
      {children}
    </div>
  );
}

function Cellule({ large = false, children }: { large?: boolean; children: React.ReactNode }) {
  return <div className={large ? "rk-reglages-cellule rk-reglages-cellule--large" : "rk-reglages-cellule"}>{children}</div>;
}

export function AgentSettings({
  agent,
  agents,
  observed,
  channel,
  onClose,
  onChanged,
  onArreter,
  surface = true,
}: {
  agent: AgentStatus;
  agents: AgentStatus[];
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  onClose: () => void;
  onChanged: () => void;
  /** Arrete l'agent (`agent.stop`), descendu de l'en-tete de la fiche (ordre
   *  2053). Absent : le geste n'est pas offert. */
  onArreter?: () => void;
  /** Faux quand la fiche est repliee sous sa bande : les reglages restent
   *  montes (leurs brouillons aussi), mais leur porte ne se declare pas. */
  surface?: boolean;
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

  // L'ONGLET, le depli du CLAUDE.md, et ce que le pied compte. Tous les onglets
  // restent MONTES : un onglet inactif est cache, pas demonte, sinon changer
  // d'onglet jetterait le brouillon des droits ou des pairs sans le dire.
  const [onglet, setOnglet] = useState<IdOnglet>("identite");
  const [deplie, setDeplie] = useState(false);
  const [brouillons, setBrouillons] = useState<Record<string, boolean>>({});
  const [ecritures, setEcritures] = useState({ toutes: 0, differees: 0 });
  const uid = useId();
  const refsOnglets = useRef<Partial<Record<IdOnglet, HTMLButtonElement | null>>>({});

  const signaler = useCallback(
    (cle: string, modifie: boolean) =>
      setBrouillons((b) => (Boolean(b[cle]) === modifie ? b : { ...b, [cle]: modifie })),
    [],
  );
  const signalerDroits = useCallback((m: boolean) => signaler("droits", m), [signaler]);
  const signalerRolePairs = useCallback((m: boolean) => signaler("role-pairs", m), [signaler]);
  // UNE ECRITURE REUSSIE, et si son effet attend le prochain demarrage de CET
  // agent. Le role, lui, n'attend rien de lui : il entre dans l'annuaire de ses
  // pairs a LEUR demarrage.
  const compter = useCallback(
    (differe: boolean) =>
      setEcritures((e) => ({ toutes: e.toutes + 1, differees: e.differees + (differe ? 1 : 0) })),
    [],
  );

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
  // prise d'effet MESUREE. Tant qu'il n'a pas abouti, le texte est un
  // BROUILLON : l'onglet le dit. Une frappe pendant l'envoi relance la
  // minuterie, et le point reste allume jusqu'au dernier envoi.
  const planifierSauvegarde = (valeur: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    setEtat("modifié…");
    signaler("claude-md", true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      agentHost
        .request<{ effet: string; redemarrage_requis: boolean }>("agent.claude_md.write", {
          agent: agent.slug,
          text: valeur,
        })
        .then((r) => {
          setEtat(
            r.redemarrage_requis
              ? `Enregistré · prendra effet au prochain démarrage de ${agent.name}`
              : "Enregistré",
          );
          if (!timer.current) signaler("claude-md", false);
          compter(Boolean(r.redemarrage_requis));
        })
        .catch((e) => setErreur(String((e as Error)?.message ?? e)));
    }, 700);
  };

  const majFiche = (champs: Record<string, unknown>) => {
    agentHost
      .request("agent.update", { agent: agent.slug, ...champs })
      .then(() => {
        // Modele et effort sont lus a l'ouverture de la session.
        compter(true);
        onChanged();
      })
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));
  };

  // LES ONGLETS AU CLAVIER : fleches, Debut, Fin (motif ARIA des onglets, a
  // activation automatique). La souris n'est pas le seul chemin.
  const clavierOnglets = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = ONGLETS.findIndex((o) => o.id === onglet);
    const n = ONGLETS.length;
    const cible =
      e.key === "ArrowRight"
        ? (i + 1) % n
        : e.key === "ArrowLeft"
          ? (i - 1 + n) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (cible < 0) return;
    e.preventDefault();
    const id = ONGLETS[cible].id;
    setOnglet(id);
    refsOnglets.current[id]?.focus();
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

  const dossier = fichier ? fichier.path.replace(/\/CLAUDE\.md$/, "") : null;
  const nomFichier = fichier ? (fichier.path.split("/").pop() ?? "CLAUDE.md") : "CLAUDE.md";
  const nbLignes = texte ? texte.replace(/\n$/, "").split("\n").length : 0;

  // LA NOTE DU PIED N'EST DITE QUE VRAIE : une session vivante (un agent arrete,
  // en erreur ou endormi n'en a pas), ET au moins une ecriture qu'elle n'a pas
  // recue. Sur un agent arrete, "au prochain demarrage" est le seul moment ou
  // un reglage s'applique : le dire serait une evidence qui se lit comme un
  // avertissement.
  const sessionVivante = agent.status !== STATUS.STOPPED && agent.status !== STATUS.ERROR;
  const noteVisible = NOTE_TOUJOURS || (sessionVivante && ecritures.differees > 0);

  // Le geste d'arret et sa raison : la meme decision que partout (cycle-agent.mjs).
  const arret = gestesCycle(agent, { sante: observed?.health?.state ?? null }).arreter;

  const panneau = (id: IdOnglet, contenu: React.ReactNode) => (
    <div
      role="tabpanel"
      id={`${uid}-panneau-${id}`}
      aria-labelledby={`${uid}-onglet-${id}`}
      data-onglet={id}
      hidden={id !== onglet}
      className="rk-reglages-grille"
    >
      {contenu}
    </div>
  );

  return (
    <section
      data-surface={surface ? "reglages-agent" : undefined}
      data-onglet-actif={onglet}
      aria-label={`Réglages de ${agent.name}`}
      className="rk-reglages"
    >
      <div className="rk-reglages-tete">
        <div
          role="tablist"
          aria-label={`Sections des réglages de ${agent.name}`}
          className="rk-reglages-onglets"
          onKeyDown={clavierOnglets}
        >
          {ONGLETS.map((o) => {
            const choisi = o.id === onglet;
            const point = !POINT_MUET && o.brouillons.some((b) => brouillons[b]);
            return (
              <button
                key={o.id}
                ref={(el) => {
                  refsOnglets.current[o.id] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-onglet-${o.id}`}
                aria-selected={choisi}
                aria-controls={`${uid}-panneau-${o.id}`}
                tabIndex={choisi ? 0 : -1}
                data-onglet={o.id}
                data-brouillon={point ? "" : undefined}
                onClick={() => setOnglet(o.id)}
                className="rk-reglages-onglet"
              >
                <i className="rk-reglages-point" aria-hidden="true" />
                {o.libelle}
                {point && <span className="sr-only"> : brouillon non enregistré</span>}
              </button>
            );
          })}
        </div>
        {/* FERMER LES REGLAGES, EN GLYPHE : le mot "Fermer" est deja celui de la
            fiche, juste au-dessus, et les deux se lisaient pareil pour deux
            effets differents (oracle du 11/09). Le glyphe est celui de
            l'ancienne modale ; le nom accessible dit ce qu'il ferme, et le
            bouton Reglages de l'en-tete, enfonce, referme aussi. */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer les réglages"
          title="Fermer les réglages"
          className="rk-btn-2 rk-btn-mini rk-reglages-fermer"
        >
          ✕
        </button>
      </div>

      {/* `overflow-y-auto` N'EST PAS DECORATIF : c'est par cette classe que le
          vecteur MCP trouve le conteneur qui defile (mcp-validation-ui l.391).
          Sans elle, `closest` rendait null et le check rougissait. */}
      <div className="rk-reglages-corps overflow-y-auto">
        {/* ================= IDENTITE ================= */}
        {panneau(
          "identite",
          <>
            {/* LE VRAI CLAUDE.md, replie sur huit lignes comme la maquette, et
                depliable. Il s'ecrit a chaque frappe (autosave), comme avant. */}
            <Cellule large>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="rk-libelle">Personnalité &amp; règles</span>
                {fichier && !fichier.exists && (
                  <span className="text-[11.5px] text-rk-accent-txt">fichier absent, il sera créé</span>
                )}
                {/* Le VRAI chemin du dossier de l'agent, pas une jolie approximation. */}
                {dossier && (
                  <span className="rk-reglages-chemin" title={dossier}>
                    {dossier}
                  </span>
                )}
              </div>
              <div>
                <textarea
                  value={texte}
                  spellCheck={false}
                  aria-label={`${nomFichier} de ${agent.name}`}
                  data-claude-md
                  data-deplie={deplie ? "" : undefined}
                  onChange={(e) => {
                    setTexte(e.target.value);
                    planifierSauvegarde(e.target.value);
                  }}
                  className="rk-reglages-md"
                />
                <button
                  type="button"
                  aria-expanded={deplie}
                  onClick={() => setDeplie((d) => !d)}
                  className="rk-reglages-mdbarre"
                >
                  {deplie ? "Replier" : "Déplier"}
                  <span className="rk-reglages-mdbarre-r">
                    {deplie || nbLignes <= LIGNES_REPLIE
                      ? `${nbLignes} ligne${nbLignes > 1 ? "s" : ""}`
                      : `${LIGNES_REPLIE} / ${nbLignes} lignes`}{" "}
                    · écrit dans {nomFichier}
                  </span>
                </button>
              </div>
              <span className="text-[11.5px] text-rk-ghost">
                {etat ?? (fichier ? `Enregistré automatiquement dans ${nomFichier}` : "Lecture…")}
              </span>
            </Cellule>

            {/* Canal : LECTURE SEULE. Rattacher un canal exige un jeton, donc
                une liste cliquable promettrait ce qu'elle ne peut pas faire. */}
            <Cellule>
              <Bloc titre="Canal">
                <div className="flex items-center gap-2.5 border border-rk-line px-3.5 py-2.5">
                  <span
                    aria-hidden="true"
                    className={`rk-carre ${!channel ? "rk-carre--tiret" : channel.down ? "rk-carre--orange" : ""}`}
                  />
                  {channel ? (
                    <>
                      <span className="flex-1 text-[13px] text-rk-bright">Telegram</span>
                      <span className="text-[11px] text-rk-dim">
                        {channel.connector.replace(/^tg:/, "@")}
                      </span>
                      {channel.down && <span className="text-[11px] text-rk-accent-txt">coupé</span>}
                    </>
                  ) : (
                    <span className="flex-1 text-[13px] text-rk-mid">Aucun canal rattaché</span>
                  )}
                </div>
                <span className="mt-1.5 block text-[11px] text-rk-ghost">
                  Le rattachement se fait à la création du canal (jeton requis).
                </span>
              </Bloc>
            </Cellule>

            {/* SIGNE DE L'AGENT, en lecture seule. Le choix de teinte a ete
                retire : le bureau n'affiche plus aucune pastille de couleur,
                donc ce controle agissait sur une valeur que plus rien ne
                rendait. L'avatar, lui, est derive du slug et ne peut pas
                changer - c'est ce qui en fait une identite. */}
            <Cellule>
              <Bloc titre="Signe">
                <div className="flex items-center gap-3.5">
                  <AgentAvatar slug={agent.slug} taille={44} etat="actif" />
                  <span className="rk-prose text-[12px]">
                    Dérivé du nom technique de l'agent. Il est le même partout, et il ne change
                    jamais.
                  </span>
                </div>
              </Bloc>
            </Cellule>
          </>,
        )}

        {/* ================= MOTEUR ================= */}
        {panneau(
          "moteur",
          <>
            {/* MODELE. Cable jusqu'aux options de session (vecteur M1) : le
                choix a un effet reel. Comme il est lu AU DEMARRAGE de la
                session, changer de modele sur un agent qui tourne ne prend
                effet qu'au prochain demarrage - on le dit, exactement comme
                pour la personnalite. */}
            <Cellule>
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
            </Cellule>

            {/* NIVEAU DE REFLEXION (effort), en BARRE SEGMENTEE (detail 2d :
                "une echelle, pas une liste").
                La regle rouge, version effort : JAMAIS un curseur qui a l'air
                actif sans avoir d'effet. Le piege ici n'est pas une erreur au
                demarrage - c'est qu'il n'y en a AUCUNE : sur un modele qui ne
                gere pas le niveau demande, le SDK retrograde EN SILENCE. Un
                reglage inerte ne se verrait donc jamais.
                D'ou : on n'affiche le choix que pour un modele dont la
                capacite a ete MESUREE (supportedModels du SDK), et on nomme
                explicitement les trois autres situations - mesure en cours,
                mesure impossible, modele sans effort. La barre n'a que les
                crans MESURES : celle de la maquette en a six, en dur. */}
            <Cellule>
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
                      <div role="radiogroup" aria-label="Niveau de réflexion" className="rk-segments">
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
                              role="radio"
                              aria-checked={actif}
                              aria-label={niveau === null ? libelle : `${libelle} (${niveau})`}
                              title={libelle}
                              data-niveau={niveau ?? "defaut"}
                              onClick={() => {
                                majFiche({ effort: niveau });
                                setEtatEffort(
                                  agent.status === STATUS.STOPPED
                                    ? `Niveau : ${libelle}`
                                    : `Niveau : ${libelle} · prendra effet au prochain démarrage`,
                                );
                              }}
                              className="rk-segment"
                            >
                              {niveau ?? "défaut"}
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
            </Cellule>

            {/* ARRETER (ordre 2026-09-15-2053) : descendu de l'en-tete de la fiche,
                conserve en action secondaire, et range sous MOTEUR parce que c'est
                son processus qu'il coupe. Aucune promesse sur le reveil : depuis le
                22/08, un pair ou le canal redemarre a froid un agent arrete
                (supervisor.mjs, maybeDemarrerParPair). Desactive, la raison est
                ECRITE et pas seulement en infobulle : un bouton grise ne se survole
                pas au clavier. */}
            {onArreter && (
              <Cellule>
                <Bloc titre="Arrêt">
                  <p className="text-[12px] leading-relaxed text-rk-dim">
                    Arrêter : coupe son processus sur cette machine.
                  </p>
                  <button
                    type="button"
                    onClick={onArreter}
                    disabled={!arret.actif}
                    aria-label={`Arrêter ${agent.name}`}
                    data-action="arreter"
                    className="rk-btn-2 rk-btn-mini mt-2"
                  >
                    Arrêter
                  </button>
                  {arret.raison && (
                    <span data-raison-arret className="mt-1.5 block text-[11px] text-rk-ghost">
                      {arret.raison}
                    </span>
                  )}
                </Bloc>
              </Cellule>
            )}

            {/* ---------- VU EN DERNIERE SESSION ----------
                CE BLOC N'EST PAS DE LA CONFIGURATION, et son ancien titre le
                laissait croire. C'est une MESURE DE SESSION (system/init du
                SDK) : pour un agent arrete, il decrit la DERNIERE session, pas
                l'etat courant. Il DIT ce qu'il est dans son titre, et il est
                REPLIE par defaut (09/09) : un temoin n'a pas a occuper l'ecran.

                Il reste a plat, sans cartes par marque : les noms qu'il porte
                viennent de mcpServerStatus et ne sont PAS les ids des
                catalogues - les grouper demanderait un second mapping, sur des
                noms qu'aucun catalogue ne gouverne. */}
            <Cellule large>
              <details data-bloc="vu-derniere-session" className="group">
                <summary className="mb-2.5 flex cursor-pointer items-baseline justify-between list-none">
                  <span className="rk-libelle">Vu en dernière session</span>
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
            </Cellule>
          </>,
        )}

        {/* ================= CAPACITES =================
            LES DROITS EN TETE : c'est le seul reglage de cet ecran qui touche
            a ce qu'un agent peut faire sans qu'on le lui demande. Le ranger
            avec le modele et l'effort - qui sont du confort - l'aurait fait
            lire comme une preference de plus.

            PUIS LES QUATRE SECTIONS PAR TYPE (#162), DANS LEUR ORDRE, qui
            n'est pas alphabetique : il descend par ce que le reglage engage.
            Un serveur MCP EXECUTE une commande, un connecteur decide de ce que
            l'agent PEUT VOIR, un plugin de ce qu'il CHARGE, un skill de ce
            qu'il sait faire. Le registre `providers` descend d'ici : une seule
            requete pour les trois sections. */}
        {panneau(
          "capacites",
          <>
            <Cellule large>
              <DroitsAgent agent={agent} onBrouillon={signalerDroits} onEcrit={compter} />
            </Cellule>
            <Cellule>
              <McpAgent agent={agent} providers={providers} onEcrit={compter} />
            </Cellule>
            <Cellule>
              <ConnecteursAgent agent={agent} providers={providers} onEcrit={compter} />
            </Cellule>
            <Cellule large>
              <PluginsSkillsAgent agent={agent} providers={providers} onEcrit={compter} />
            </Cellule>
          </>,
        )}

        {/* ================= RESEAU =================
            Le role et les pairs : qui il est pour les autres, et avec qui il
            parle. Les pairs sont une PERMISSION (communiquer ET reveiller) ;
            le role vit avec eux parce que c'est ce que les pairs voient de
            l'agent. `agents` sert au picker : on ne relie qu'a des agents
            EXISTANTS, jamais une reference tapee a la main. */}
        {panneau(
          "reseau",
          <Cellule large>
            <RolePairsAgent
              agent={agent}
              agents={agents}
              onChanged={onChanged}
              onBrouillon={signalerRolePairs}
              onEcrit={compter}
            />
          </Cellule>,
        )}
      </div>

      {/* LE PIED (detail 2e), reduit a ce qui est vrai : le compte des
          ecritures de cette ouverture, et la note du prochain demarrage
          seulement quand elle l'est. Pas d'Enregistrer ni d'Annuler globaux :
          chaque geste a deja les siens (voir l'en-tete du fichier). */}
      <div
        data-pied-reglages
        data-ecritures={ecritures.toutes}
        data-differees={ecritures.differees}
        className="rk-reglages-pied"
      >
        <span className="rk-reglages-compte">
          {ecritures.toutes > 0 ? (
            <>
              <b>{ecritures.toutes}</b> modification{ecritures.toutes > 1 ? "s" : ""} enregistrée
              {ecritures.toutes > 1 ? "s" : ""}
            </>
          ) : (
            "Aucune modification enregistrée"
          )}
        </span>
        {noteVisible && (
          <span data-note-demarrage className="rk-reglages-note">
            Appliquées au prochain démarrage de {agent.name}
          </span>
        )}
        {erreur && <span className="rk-reglages-erreur">{erreur}</span>}
      </div>
    </section>
  );
}
