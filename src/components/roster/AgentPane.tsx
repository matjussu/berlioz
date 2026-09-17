// Panneau principal : la fenetre d'un agent. Compose l'en-tete, l'eventuel
// bandeau de canal coupe, le corps (conversation ou etat degrade), le bandeau
// d'etat mesure et la zone de saisie. Le corps affiche est une pure fonction du
// STATUT REEL de l'agent - jamais un etat choisi a la main.
//
// Depuis le lot 2a (refonte V7), c'est une FICHE du dock (PanneauAgent.tsx).
// L'en-tete prend la forme de la maquette (`berlioz-panneaux.js`, `panelHTML` :
// avatar, nom, description et puce d'etat, puis la rangee de gestes en
// dessous). Depuis la pause (ordre 2026-09-15-2053), elle ne porte plus qu'UN
// geste de cycle : "Mettre en pause" sur un agent vivant. La reprise est portee
// par l'ecran d'etat du corps (states.tsx), Arreter par les Reglages (onglet
// Moteur).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { AgentAvatar } from "./AgentAvatar";
import { Conversation } from "./Conversation";
import { ZoneActivite } from "./ZoneActivite";
import { StatusBar } from "./StatusBar";
import { Composer } from "./Composer";
import { ApprovalCard } from "./ApprovalCard";
import { ChannelBanner, StartingState, StoppedState } from "./states";
import { STATUS } from "@/lib/status-agent.mjs";
import { ChipEtatAgent } from "./ChipEtat";
import { fusionnerCommandes } from "@/lib/palette-commandes.mjs";
import { gestesCycle } from "@/lib/cycle-agent.mjs";
import { statutAffiche } from "@/lib/etat-agent.mjs";
import { etatLigne, transitionLigne } from "@/lib/flotte.mjs";
import { etatAvatar } from "@/lib/etat-avatar.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";

// Clefs calculees depuis le contrat : `Record<AgentState, string>` force tsc a
// exiger les CINQ valeurs. Ajouter une valeur au contrat sans l'etiqueter ici
// casse la compilation - le bureau est verrouille par le type (le mobile l'est
// par le vecteur runtime).
// LE VERROU D'EXHAUSTIVITE A DEMENAGE, IL N'A PAS DISPARU (lot 0b). La table
// `STATUS_LABEL: Record<AgentStatus["status"], string>` vivait ici et forcait
// tsc a couvrir les cinq statuts du contrat. Elle est remplacee par la table
// `ETATS: Record<CleEtat, Forme>` de ChipEtat.tsx, qui couvre les memes cinq
// statuts PLUS les quatre etats du langage 1l - et `<ChipEtat etat={agent.status}>`
// verifie en plus que tout statut du contrat est bien une cle de ce
// vocabulaire. Le verrou est donc strictement plus serre qu'avant.

/** La duree d'une transition d'etat : celle de la flotte (Flotte.tsx,
 *  `DUREE_TRANSITION_MS`), quatre crans, le temps de les voir. */
const DUREE_TRANSITION_MS = 520;

/** Levier regle 9 (lot 2d) : ouvrir les reglages demonte le fil, le defaut que la fiche evite. */
const DEMONTE_FIL = uiSabotaged("reglages-demonte-le-fil");

/** Levier regle 9 (micro-fix avatar, 16/09) : un agent en pause dessine comme disponible. */
const SABOTE_AVATAR = uiSabotaged("avatar-pause-dessine-disponible");

/** Ce que fait le geste de pause, dit au survol. Desactive, il dit a la place
 *  POURQUOI il l'est (cycle-agent.mjs). */
const TITRE_PAUSE = "Mettre en pause : libère la RAM, se réveille au premier message";

export function AgentPane({
  agent,
  observed,
  channel,
  messages,
  approvals,
  toolTrace,
  onSend,
  onRestart,
  onEndormir,
  onReconnect,
  onDecide,
  onReglages,
  onFermer,
  surface = true,
  reglages,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  messages: ChatMessage[];
  approvals: ApprovalEntry[];
  toolTrace: { id: string; name: string; done: boolean }[];
  onSend: (text: string) => void;
  /** Demarre l'agent (`agent.start`) : REPREND un agent en pause (reveille un
   *  endormi, redemarre un arrete), RELANCE un agent en erreur. */
  onRestart: () => void;
  /** Met l'agent en pause (`agent.suspend`). */
  onEndormir: () => void;
  onReconnect?: () => void;
  onDecide: (id: string, decision: "approved" | "denied") => void;
  onReglages: () => void;
  /** Present quand la fiche vit dans le dock au-dessus d'un autre ecran. */
  onFermer?: () => void;
  /** Faux quand la fiche est repliee sous sa bande : ce qu'elle contient n'est
   *  pas a l'ecran, donc ses portes ne se declarent pas (`data-surface`). */
  surface?: boolean;
  /** Les reglages de l'agent quand ils sont ouverts (lot 2d) : ils prennent la
   *  place du fil, qui reste monte dessous. */
  reglages?: React.ReactNode;
}) {
  // Une demande en attente = le tour de l'agent est REELLEMENT suspendu sur
  // le gate. L'ecran entier le reflete : en-tete, saisie, bandeau d'etat.
  const pending = approvals[0] ?? null;
  const stopped = agent.status === STATUS.STOPPED || agent.status === STATUS.ERROR;
  const starting = agent.status === STATUS.STARTING;
  // On ne laisse pas ecrire pendant qu'une decision est attendue : le tour
  // est suspendu, le message partirait dans le vide.
  const composerDisabled = stopped || starting || Boolean(pending);

  // ZONE D'ACTIVITE (lot C) : ce que fait l'agent MAINTENANT, dockee entre le fil
  // et la barre d'etat. C'est ici que vit "attend votre accord" et la carte de
  // decision (sortie du fil, Q1 de l'ordre). Sous le levier `activite-dans-le-fil`,
  // elle est injectee DANS le fil au lieu d'ici, pour rejouer le defaut retire.
  const activiteDansLeFil = uiSabotaged("activite-dans-le-fil");
  const zoneActivite = (
    <ZoneActivite
      observed={observed}
      messages={messages}
      toolTrace={toolTrace}
      pending={pending}
      approvals={approvals}
      attenteOutil={pending?.tool ?? null}
      approvalCard={pending && <ApprovalCard approval={pending} channel={channel} onDecide={onDecide} />}
    />
  );

  // LE CYCLE DE VIE (lot 2a, puis la pause de l'ordre 2053). UN emplacement en
  // en-tete : "Mettre en pause", offert sur un agent vivant, DESACTIVE avec sa
  // raison pendant le demarrage. Sur l'ecran d'etat (pause, erreur, en file), il
  // n'y a plus rien : la reprise est le gros bouton du corps, et un second bouton
  // la doublait. La decision, et ce que le moteur sait faire, sont dans
  // cycle-agent.mjs ; la sante distingue un crash d'une pause (etat-agent.mjs).
  const sante = observed?.health?.state ?? null;
  const principal = gestesCycle(agent, { sante }).principal;
  const fin = statutAffiche(agent, { sante });

  // LES TRANSITIONS D'ETAT, celles de la flotte : un agent vivant qui s'endort
  // ou s'arrete voit son avatar se debrancher en quatre crans, un agent qui
  // repart se rebrancher. Meme fonction (`transitionLigne`, flotte.mjs), meme
  // duree. Coupees sous mouvement reduit et fenetre cachee (spec §2).
  const visible = useFenetreVisible();
  const reduit = useMouvementReduit();
  const etat = etatLigne(agent, { demandes: approvals.length });
  const etatAvant = useRef(etat);
  const minuterie = useRef<number | null>(null);
  const [transition, setTransition] = useState<ReturnType<typeof transitionLigne>>(null);
  useLayoutEffect(() => {
    const avant = etatAvant.current;
    etatAvant.current = etat;
    const t = visible && !reduit ? transitionLigne(avant, etat) : null;
    if (!t) return;
    if (minuterie.current) window.clearTimeout(minuterie.current);
    setTransition(t);
    minuterie.current = window.setTimeout(() => {
      minuterie.current = null;
      setTransition(null);
    }, DUREE_TRANSITION_MS);
  }, [etat, visible, reduit]);
  useEffect(
    () => () => {
      if (minuterie.current) window.clearTimeout(minuterie.current);
    },
    [],
  );

  return (
    // `min-h-0` N'EST PAS DECORATIF ICI, c'est le correctif du defaut de
    // defilement du 26/07 (mesure du 31/07). Ce <main> est un element flex
    // d'une colonne : sans `min-height: 0`, sa taille minimale automatique
    // vaut la hauteur de son CONTENU, donc il gonfle a 2191 px dans un parent
    // de 848 et la contrainte de hauteur cesse de descendre. Le fil de
    // conversation recevait alors 2009 px de place, n'avait rien a faire
    // defiler, et le premier message se retrouvait a -1195 px du haut de la
    // fenetre - hors d'atteinte, coupe par l'`overflow-hidden` de la racine.
    //
    // C'etait le SEUL lien casse de la chaine : `Conversation` porte
    // `overflow-y-auto`, ce qui annule deja sa propre taille minimale
    // automatique, et le conteneur de `RosterWindow` porte deja `min-h-0`.
    <main
      data-surface={surface ? "conversation-agent" : undefined}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {/* En-tete. L'identite de l'agent est portee par son AVATAR, plus par un
          liseret teinte : la teinte demandait d'avoir appris la convention, et
          un degrade n'existe pas dans ce systeme. Les portes sont des mots, pas
          des pictogrammes - la charte n'a aucune icone dessinee, et un mot n'a
          pas besoin d'infobulle pour se lire. */}
      <div data-fiche-tete className="rk-fiche-tete">
        <div className="rk-fiche-ligne">
          <span data-avatar data-transition={transition ?? undefined} className="rk-fiche-avatar">
            <AgentAvatar
              slug={agent.slug}
              taille={40}
              etat={etatAvatar(etatLigne(agent, { demandes: approvals.length, sante }), { sabote: SABOTE_AVATAR })}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="rk-fiche-nom">{agent.name}</div>
            {agent.description && <div className="rk-fiche-desc">{agent.description}</div>}
          </div>
          <span className="rk-fiche-etat">
            {pending ? (
              <span className="bg-rk-accent px-2 py-1 text-[10px] tracking-[0.14em] text-rk-accent-fg uppercase">
                Approbation requise
              </span>
            ) : (
              <>
                {/* L'EGALISEUR ne dit qu'une chose : il est EN COURS (maquette,
                    badge `st--on` et son `meq`). Une animation porte une
                    information d'etat (spec §2) : au repos, rien ne bouge. */}
                {agent.status === STATUS.WORKING && (
                  <span className="rk-meq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                {/* ÉTAT FIN : En pause / En file / Erreur quand l'état le dit,
                    sinon le statut ordinaire, dans le langage 1l (lot 0b).
                    `ChipEtatAgent` lit la MÊME source (`statutAffiche`) : la
                    dérivation n'est pas refaite ici, seulement rendue. */}
                <ChipEtatAgent agent={agent} sante={sante} />
              </>
            )}
          </span>
        </div>
        <div
          data-surface={surface ? "agent-entete-actions" : undefined}
          className="rk-fiche-actions"
        >
          {/* METTRE EN PAUSE : l'agent rend sa RAM et SE REVEILLE au premier
              message (agent.suspend). Pas de confirmation : c'est reversible.
              `data-action` garde le nom du verbe moteur, que les vecteurs lisent. */}
          {principal && (
            <button
              type="button"
              onClick={onEndormir}
              disabled={!principal.actif}
              aria-label={`${principal.libelle} ${agent.name}`}
              title={principal.raison ?? TITRE_PAUSE}
              className="rk-btn-2 rk-btn-mini"
              data-action={principal.action}
            >
              {principal.libelle}
            </button>
          )}
          {/* REGLAGES, EN BASCULE (lot 2d, maquette `ap-setbtn`) : ils s'ouvrent
              dans la fiche, a la place du fil, et le meme bouton les referme.
              `aria-pressed` dit s'ils sont ouverts. */}
          <button
            type="button"
            onClick={onReglages}
            aria-label={`Réglages de ${agent.name}`}
            aria-pressed={Boolean(reglages)}
            data-action="reglages"
            className="rk-btn-2 rk-btn-mini"
          >
            Réglages
          </button>
          {/* PORTE VISIBLE de fermeture. Echap ferme aussi, mais aucune
              fonction ne doit dependre du seul clavier : le raccourci est un
              accelerateur, jamais le seul chemin. */}
          {onFermer && (
            <button
              type="button"
              onClick={onFermer}
              aria-label="Fermer"
              className="rk-btn-2 rk-btn-mini"
              data-fermer
            >
              Fermer
            </button>
          )}
        </div>
      </div>

      {/* Bandeau canal coupe (6e) */}
      {channel?.down && (
        <ChannelBanner
          connector={channel.connector}
          reason={channel.reason}
          onReconnect={onReconnect}
        />
      )}

      {/* LE CORPS, ET LES REGLAGES PAR-DESSUS (lot 2d). Ouverts, les reglages
          prennent la place du fil ; le fil, le bandeau d'etat et la saisie
          restent MONTES dessous, caches et inertes - meme regle que le repli
          du dock (PanneauAgent.tsx) : demonter perdrait le brouillon de la
          saisie sans que rien ne le dise (levier `reglages-demonte-le-fil`).
          Les deux couches partagent UNE cellule de grille plutot qu'un calque
          en position absolue : aucun bloc de positionnement ne change pour la
          palette du composeur ni pour le detail du contexte, et le fil garde
          sa hauteur pendant qu'il est couvert. */}
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
        {!(reglages && DEMONTE_FIL) && (
          <div
            data-sous-reglages={reglages ? "" : undefined}
            inert={reglages ? true : undefined}
            aria-hidden={reglages ? true : undefined}
            className="col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col"
            style={reglages ? { visibility: "hidden" } : undefined}
          >
            {/* Corps : fonction du statut reel */}
            {starting ? (
              <StartingState agent={agent} />
            ) : stopped ? (
              <StoppedState agent={agent} sante={sante} onRestart={onRestart} approbationEnAttente={Boolean(pending)} />
            ) : (
              <>
                <Conversation
                  agentSlug={agent.slug}
                  agentName={agent.name}
                  messages={messages}
                  zoneEnFil={activiteDansLeFil ? zoneActivite : null}
                />
                {/* Zone d'activite dockee, entre le fil et la barre d'etat. Sous
                    le levier, elle passe DANS le fil (zoneEnFil) au lieu d'ici. */}
                {!activiteDansLeFil && zoneActivite}
              </>
            )}

            {/* Bandeau d'etat mesure */}
            <StatusBar agent={agent} observed={observed} channel={channel} pending={pending} />

            {/* Saisie */}
            <Composer
              agentName={agent.name}
              disabled={composerDisabled}
              placeholder={
                stopped
                  ? fin.cle === STATUS.ERROR || fin.cle === "en-file"
                    ? `Relancez ${agent.name} pour lui écrire`
                    : `Reprenez ${agent.name} pour lui écrire`
                  : starting
                    ? `${agent.name} démarre…`
                    : pending
                      ? "En attente de votre décision…"
                      : undefined
              }
              onSend={onSend}
              commandes={fusionnerCommandes(observed?.tooling)}
              mesureAbsente={
                !(
                  observed?.tooling?.slash_commands_names?.length ||
                  observed?.tooling?.skills_available_names?.length
                )
              }
            />
          </div>
        )}
        {reglages && <div className="col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col">{reglages}</div>}
      </div>
    </main>
  );
}
