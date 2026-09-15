// PANNEAU AGENT - le dock des fiches d'agent (refonte V7, lot 2a).
//
// Il etait une fenetre qui glissait depuis la droite, avec une colonne
// d'avatars a gauche pour passer d'un agent a l'autre sans fermer. La decision
// D4 (`docs/CONCEPTION-refonte-front-v7.md` §1, 10/09) l'a remplace par un DOCK :
// jusqu'a quatre fiches cote a cote, la fiche LUE a sa largeur, les autres
// repliees en BANDE (avatar, etat, dernier message) qui se deplient au clic. La
// colonne d'avatars (canva 1y, choix du 25/07) etait l'alternative ecartee. Ce
// que ce fichier decide (qui est ouvert, qui est lu, quelles largeurs) vit dans
// le module pur `src/lib/dock-agents.mjs` ; ici on met en forme.
//
// CE N'EST TOUJOURS PAS UN COMPOSANT NEUF A L'INTERIEUR. Chaque fiche est
// `AgentPane`, la fenetre verifiee depuis juillet : le dock l'assemble.
//
// ------------------------------------------------------------------------
// LA DECISION QUE CE FICHIER PORTE : UNE FICHE REPLIEE N'EST PAS DEMONTEE.
//
// Son contenu reste monte, a sa largeur de lecture, cache sous la bande
// (`inert`, `visibility: hidden`). Replier puis deplier rend donc le MEME fil :
// meme noeud, meme brouillon dans la saisie, meme position de lecture.
// Demonter aurait perdu le brouillon (etat local de `Composer`) sans que rien
// ne le dise. La position, elle, serait revenue quand meme : Conversation.tsx la
// memorise par agent (`positionsLecture`). Levier `repli-demonte-la-fiche` : il
// remet le demontage, et verify/panneau-dock.verif.mjs doit rougir.
//
// LE FOND 1w (option tranchee, spec §3) : pas de voile. Le fond glisse de 26 px
// (RosterWindow, `[data-fond]`), l'ombre dure du dock fait la profondeur, et le
// fond reste CLIQUABLE : c'est par lui qu'on ouvre une deuxieme fiche sans
// fermer la premiere. Le voile qui fermait au clic part avec lui.
//
// LES TRANSITIONS sont celles de la maquette (D4 : "memes animations et
// transitions") : le dock glisse en .3 s, une fiche change de largeur en .38 s
// sur `cubic-bezier(.2,.7,.2,1)`, apparait et s'efface en .22 s
// (berlioz-panneaux.js l.432). Elles remplacent les 240 / 160 ms de juillet.
// Sous mouvement reduit, seul le fondu reste (index.css, `.rk-dock`).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { LARGEUR_MIN, LARGEUR_REGLAGES, dernierMessage, disposition, type Disposition, type Dock } from "@/lib/dock-agents.mjs";
import { etatAvatar } from "@/lib/etat-avatar.mjs";
import { etatLigne } from "@/lib/flotte.mjs";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { uiSabotaged } from "@/lib/uiSabotage";
import { AgentAvatar } from "./AgentAvatar";
import { AgentPane } from "./AgentPane";
import { AgentSettings } from "./AgentSettings";
import { ChipEtatAgent } from "./ChipEtat";

/** Levier regle 9 : une fiche repliee est demontee (le defaut que le dock evite). */
const DEMONTE = uiSabotaged("repli-demonte-la-fiche");

/** Levier regle 9, REDEFINI le 15/09 (ordre 2053) : "Mettre en pause" appelle
 *  l'arret (agent.stop) au lieu de l'endormissement (agent.suspend). Pose ICI,
 *  seul endroit ou les deux verbes existent. Depuis la fusion, les deux
 *  s'affichent "En pause" : seul le disque les distingue (uiSabotage.ts). */
const PAUSE_COUPE = uiSabotaged("endormi-comme-arrete");

/** Levier regle 9 (micro-fix avatar, 16/09) : un agent en pause dessine comme disponible. */
const SABOTE_AVATAR = uiSabotaged("avatar-pause-dessine-disponible");

/** Le temps de la sortie d'une fiche, celui de la maquette (`closeAgent`, 320 / 380 ms). */
const SORTIE_MS = 380;
/** Pas de la poignee au clavier. */
const PAS_CLAVIER = 16;

/** Bande : une fiche repliee, qui se deplie au clic. */
function Bande({
  agent,
  sante,
  messages,
  attente,
  compacte,
  onDeplier,
}: {
  agent: AgentStatus;
  /** `observed.health.state` : une sortie en echec se lit Erreur, pas En pause. */
  sante: string | null;
  messages: ChatMessage[];
  attente: boolean;
  compacte: boolean;
  onDeplier: () => void;
}) {
  const m = dernierMessage(messages);
  const qui = m?.qui === "toi" ? "Toi" : m?.qui === "pair" ? "Échange" : agent.name;
  return (
    // Le nom est le NOM ACCESSIBLE du bouton, comme l'etait celui de la colonne
    // d'avatars : `[aria-label="Claudette"]` reste la porte de la bascule.
    <button
      type="button"
      data-bande={compacte ? "compacte" : "large"}
      aria-label={agent.name}
      aria-expanded="false"
      title={`Déplier ${agent.name}`}
      onClick={onDeplier}
      className={compacte ? "rk-bande rk-bande--compacte" : "rk-bande"}
    >
      <span data-avatar className="flex-none">
        <AgentAvatar
          slug={agent.slug}
          taille={compacte ? 32 : 40}
          etat={etatAvatar(etatLigne(agent, { demandes: attente ? 1 : 0, sante }), { sabote: SABOTE_AVATAR })}
        />
      </span>
      {!compacte && <span className="rk-bande-nom">{agent.name}</span>}
      {attente ? (
        <span className="rk-bande-attente">{compacte ? "!" : "Attend votre accord"}</span>
      ) : (
        <ChipEtatAgent agent={agent} sante={sante} />
      )}
      {!compacte && (
        // Le fil du bureau ne porte que ce qui est arrive depuis l'ouverture de
        // la fenetre (aucun historique charge) : "Aucun message" dit ce qu'on
        // sait, pas "il ne s'est rien passe".
        <span data-bande-message className="rk-bande-message" title={m ? undefined : "Depuis l'ouverture de Berlioz"}>
          {m ? (
            <>
              <span className="rk-bande-qui">{qui}</span> {m.texte}
            </>
          ) : (
            "Aucun message"
          )}
        </span>
      )}
    </button>
  );
}

export function PanneauAgent({
  dock,
  largeur,
  immobile,
  flash,
  agents,
  observed,
  canalDe,
  messages,
  approvals,
  toolTrace,
  onDeplier,
  onFermer,
  onLargeur,
  onImmobileFini,
  onSend,
  onRestart,
  onEndormir,
  onArreter,
  onReconnect,
  onDecide,
  onReglages,
  reglages,
  onFermerReglages,
  onReglagesChanges,
}: {
  dock: Dock;
  /** Largeur demandee pour la fiche lue (poignee, persistee). */
  largeur: number;
  /** Restauration au demarrage : aucune transition (maquette `.apdock--still`). */
  immobile: boolean;
  /** Fiche rouverte alors qu'elle l'etait deja : on la signale. */
  flash: string | null;
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  canalDe: (slug: string) => ChannelView | undefined;
  messages: Record<string, ChatMessage[]>;
  approvals: Record<string, ApprovalEntry[]>;
  toolTrace: Record<string, { id: string; name: string; done: boolean }[]>;
  onDeplier: (slug: string) => void;
  onFermer: (slug: string) => void;
  onLargeur: (largeur: number) => void;
  onImmobileFini: () => void;
  onSend: (slug: string, text: string) => void;
  onRestart: (slug: string) => void;
  onEndormir: (slug: string) => void;
  onArreter: (slug: string) => void;
  onReconnect: (slug: string) => void;
  onDecide: (id: string, decision: "approved" | "denied") => void;
  onReglages: (slug: string) => void;
  /** La fiche dont les reglages sont ouverts (une seule a la fois), ou aucune. */
  reglages: string | null;
  onFermerReglages: () => void;
  /** Un reglage a change la fiche d'un agent : la liste se relit. */
  onReglagesChanges: () => void;
}) {
  // Une fiche ouverte sur un agent que la liste ne connait pas ENCORE (il vient
  // d'etre cree, la liste se rafraichit) n'est pas dessinee : l'ancien panneau
  // attendait de meme que l'agent existe, et un dock vide avec son ombre serait
  // un ecran qui n'existe nulle part.
  const ouverts = useMemo(() => dock.ouverts.filter((s) => agents[s]), [dock.ouverts, agents]);
  const lue = dock.lue && ouverts.includes(dock.lue) ? dock.lue : (ouverts[ouverts.length - 1] ?? null);
  const ouvert = ouverts.length > 0;
  const visible = useFenetreVisible();
  const refDock = useRef<HTMLElement>(null);

  // LES FICHES AFFICHEES : les ouvertes, plus celles qui sont en train de
  // sortir (le temps de leur fondu). Une fiche fermee reste donc un instant a
  // l'ecran, invisible et inerte ; une fiche rouverte pendant sa sortie la
  // reprend. L'ordre est celui de l'ouverture, et il ne bouge jamais : deplacer
  // un noeud dans le DOM le remonterait, et ce que le repli garde serait perdu.
  const cleOuverts = ouverts.join("|");
  const ouvertsRef = useRef(ouverts);
  ouvertsRef.current = ouverts;
  const [rendus, setRendus] = useState<string[]>(() => ouverts);
  const affiches = useMemo(() => {
    const neufs = ouverts.filter((s) => !rendus.includes(s));
    return neufs.length ? [...rendus, ...neufs] : rendus;
  }, [rendus, ouverts]);
  useEffect(() => {
    if (affiches !== rendus) setRendus(affiches);
  }, [affiches, rendus]);
  // Chaque fiche partante a SA minuterie. Premiere version : une minuterie
  // commune, relancee a chaque changement - deux fermetures rapprochees
  // gardaient la premiere fiche au DOM tant qu'on continuait de fermer (mesure
  // du vecteur panneau-dock, 11/09).
  const minuteries = useRef(new Map<string, number>());
  useEffect(() => {
    for (const s of rendus) {
      const partante = !ouvertsRef.current.includes(s);
      const t = minuteries.current.get(s);
      if (partante && t === undefined) {
        minuteries.current.set(
          s,
          window.setTimeout(() => {
            minuteries.current.delete(s);
            setRendus((r) => r.filter((x) => x !== s || ouvertsRef.current.includes(x)));
          }, SORTIE_MS),
        );
      } else if (!partante && t !== undefined) {
        window.clearTimeout(t);
        minuteries.current.delete(s);
      }
    }
  }, [rendus, cleOuverts]);
  useEffect(() => {
    const m = minuteries.current;
    return () => m.forEach((t) => window.clearTimeout(t));
  }, []);

  // UNE FICHE QUI ARRIVE A COTE D'UNE AUTRE part de zero et prend sa largeur
  // (la premiere, elle, arrive avec le dock qui glisse). Un rendu a largeur
  // nulle, puis la vraie : sans ce temps, le navigateur peint l'etat final.
  const [entrantes, setEntrantes] = useState<string[]>([]);
  const precedents = useRef<string[]>(ouverts);
  useLayoutEffect(() => {
    const avant = precedents.current;
    precedents.current = ouvertsRef.current;
    const neuves = avant.length ? ouvertsRef.current.filter((s) => !avant.includes(s)) : [];
    if (!neuves.length || immobile) return;
    setEntrantes(neuves);
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setEntrantes([]));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
      setEntrantes([]);
    };
  }, [cleOuverts, immobile]);

  // LE DOCK GLISSE a l'ouverture : monte ferme, puis ouvert a l'image suivante.
  const [entre, setEntre] = useState(false);
  useEffect(() => {
    if (!ouvert) {
      setEntre(false);
      return;
    }
    if (immobile) {
      setEntre(true);
      return;
    }
    const id = requestAnimationFrame(() => setEntre(true));
    return () => cancelAnimationFrame(id);
  }, [ouvert, immobile]);
  // La restauration est immobile deux images, le temps d'etre peinte en place.
  useEffect(() => {
    if (!immobile) return;
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(onImmobileFini);
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [immobile, onImmobileFini]);

  // LA LARGEUR DISPONIBLE : celle de la zone sous la barre haute, suivie en
  // direct (redimensionnement de la fenetre).
  const present = affiches.some((s) => agents[s]);
  const [dispo, setDispo] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1440));
  useLayoutEffect(() => {
    const parent = refDock.current?.parentElement;
    if (!parent) return;
    const suivre = () => setDispo(parent.clientWidth);
    suivre();
    const ro = new ResizeObserver(suivre);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [present]);

  // LES REGLAGES DANS LA FICHE (lot 2d) : tant qu'ils sont ouverts sur la fiche
  // lue, elle prend LEUR largeur (900, maquette `SETW`), sous les memes bornes
  // que la poignee. Largeur a part, non memorisee : la poignee la regle pendant
  // les reglages sans toucher a celle du fil, qui revient telle quelle a la
  // fermeture. A l'etroit, les bandes cedent d'abord, puis les reglages
  // (dock-agents.test.mjs, D9).
  const [largeurReglages, setLargeurReglages] = useState(LARGEUR_REGLAGES);
  const enReglages = Boolean(lue && reglages === lue);
  const calcul = disposition({ n: ouverts.length, largeur: enReglages ? largeurReglages : largeur, dispo });
  // Quand la derniere fiche se ferme, le dock glisse hors de l'ecran a la
  // largeur qu'il avait : on garde la derniere disposition, sinon il se
  // replierait a zero en meme temps qu'il part.
  const derniere = useRef<Disposition>(calcul);
  if (ouvert) derniere.current = calcul;
  const L = ouvert ? calcul : derniere.current;

  // ECHAP FERME LA FICHE LUE. La porte visible reste le bouton Fermer : aucune
  // fonction ne depend du seul clavier. Une palette ouverte garde son Echap
  // (CommandPalette l'ecoute en capture et l'annule).
  useEffect(() => {
    if (!lue) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onFermer(lue);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lue, onFermer]);

  // LA POIGNEE : la tranche gauche du dock elargit la fiche lue (maquette
  // `.ap-grip`, de 380 px a sa borne). Au clavier aussi : une poignee que seule
  // la souris atteint serait une fonction sans porte.
  const glisse = useRef<{ x: number; w: number } | null>(null);
  const [enGlisse, setEnGlisse] = useState(false);
  const borner = (w: number) => Math.round(Math.min(L.maxLue, Math.max(LARGEUR_MIN, w)));
  // Pendant les reglages, la poignee regle LEUR largeur (non memorisee), jamais
  // celle du fil : sinon l'effleurer memoriserait 900 comme largeur de lecture.
  const regler = enReglages ? setLargeurReglages : onLargeur;
  const poigneeBas = (e: PointerEvent<HTMLDivElement>) => {
    glisse.current = { x: e.clientX, w: L.lue };
    e.currentTarget.setPointerCapture(e.pointerId);
    setEnGlisse(true);
    e.preventDefault();
  };
  const poigneeBouge = (e: PointerEvent<HTMLDivElement>) => {
    if (!glisse.current) return;
    regler(borner(glisse.current.w + (glisse.current.x - e.clientX)));
  };
  const poigneeFin = () => {
    glisse.current = null;
    setEnGlisse(false);
  };
  const poigneeClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    const cible =
      e.key === "ArrowLeft"
        ? L.lue + PAS_CLAVIER
        : e.key === "ArrowRight"
          ? L.lue - PAS_CLAVIER
          : e.key === "Home"
            ? LARGEUR_MIN
            : e.key === "End"
              ? L.maxLue
              : null;
    if (cible === null) return;
    e.preventDefault();
    regler(borner(cible));
  };

  // Deplier une bande donne le focus a la fiche : le bouton de la bande vient
  // de disparaitre, et le focus ne doit pas tomber dans le vide.
  const deplier = (slug: string) => {
    onDeplier(slug);
    requestAnimationFrame(() =>
      refDock.current?.querySelector<HTMLElement>(`[data-fiche="${CSS.escape(slug)}"]`)?.focus({ preventScroll: true }),
    );
  };

  if (!present) return null;

  return (
    <aside
      ref={refDock}
      // LA PORTE N'EXISTE QUE SI UNE FICHE EST OUVERTE. Pendant que le dock sort,
      // il est encore a l'ecran mais n'est plus une surface : un vecteur qui
      // attend `panneau-agent` apres une fermeture ne doit pas le trouver.
      data-surface={ouvert ? "panneau-agent" : undefined}
      data-ouvert={ouvert && entre ? "" : undefined}
      data-immobile={immobile ? "" : undefined}
      data-glisse={enGlisse ? "" : undefined}
      data-cache={visible ? undefined : ""}
      aria-label="Fiches d'agent"
      className="rk-dock rk-ombre-dure"
      style={{ width: L.total }}
    >
      {ouvert && (
        <div
          data-poignee
          role="separator"
          aria-orientation="vertical"
          aria-label="Largeur de la fiche lue"
          aria-valuemin={LARGEUR_MIN}
          aria-valuemax={L.maxLue}
          aria-valuenow={L.lue}
          tabIndex={0}
          title="Redimensionner"
          className="rk-dock-poignee"
          onPointerDown={poigneeBas}
          onPointerMove={poigneeBouge}
          onPointerUp={poigneeFin}
          onPointerCancel={poigneeFin}
          onKeyDown={poigneeClavier}
        />
      )}
      {affiches.map((slug) => {
        const a = agents[slug];
        if (!a) return null;
        const partante = !ouverts.includes(slug);
        const estLue = !partante && slug === lue;
        const demandes = approvals[slug] ?? [];
        const largeurFiche = entrantes.includes(slug)
          ? 0
          : partante
            ? ouvert
              ? 0
              : L.lue
            : estLue
              ? L.lue
              : L.bande;
        // Sous le levier, une fiche repliee n'a plus de contenu : c'est le defaut.
        const monte = estLue || partante || !DEMONTE;
        return (
          <section
            key={slug}
            data-fiche={slug}
            data-lue={estLue ? "oui" : "non"}
            data-sortie={partante ? "" : undefined}
            data-flash={flash === slug ? "" : undefined}
            data-reglages={slug === reglages ? "" : undefined}
            aria-label={`Panneau de ${a.name}`}
            tabIndex={-1}
            className="rk-fiche"
            style={{ width: largeurFiche }}
          >
            {monte && (
              <div
                className="rk-fiche-contenu"
                style={{ width: L.lue }}
                inert={!estLue}
                aria-hidden={estLue ? undefined : true}
              >
                <AgentPane
                  surface={estLue}
                  agent={a}
                  observed={observed[slug]}
                  channel={canalDe(slug)}
                  messages={messages[slug] ?? []}
                  approvals={demandes}
                  toolTrace={toolTrace[slug] ?? []}
                  onDecide={onDecide}
                  onReglages={() => onReglages(slug)}
                  onSend={(text) => onSend(slug, text)}
                  onRestart={() => onRestart(slug)}
                  onEndormir={() => (PAUSE_COUPE ? onArreter(slug) : onEndormir(slug))}
                  onReconnect={() => onReconnect(slug)}
                  onFermer={() => onFermer(slug)}
                  // Les reglages de CETTE fiche, dans la fiche (lot 2d). Une fiche
                  // repliee les garde montes, brouillons compris ; seule leur
                  // porte se tait (`surface`).
                  reglages={
                    slug === reglages ? (
                      <AgentSettings
                        surface={estLue}
                        agent={a}
                        agents={Object.values(agents)}
                        observed={observed[slug]}
                        channel={canalDe(slug)}
                        onClose={onFermerReglages}
                        onChanged={onReglagesChanges}
                        onArreter={() => onArreter(slug)}
                      />
                    ) : undefined
                  }
                />
              </div>
            )}
            {!estLue && !partante && (
              <Bande
                agent={a}
                sante={observed[slug]?.health?.state ?? null}
                messages={messages[slug] ?? []}
                attente={demandes.length > 0}
                compacte={L.compacte}
                onDeplier={() => deplier(slug)}
              />
            )}
          </section>
        );
      })}
    </aside>
  );
}
