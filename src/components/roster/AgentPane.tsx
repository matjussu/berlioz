// Panneau principal : la fenetre d'un agent. Compose l'en-tete, l'eventuel
// bandeau de canal coupe, le corps (conversation ou etat degrade), le bandeau
// d'etat mesure et la zone de saisie. Le corps affiche est une pure fonction du
// STATUT REEL de l'agent - jamais un etat choisi a la main.

import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { AgentAvatar } from "./AgentAvatar";
import { Conversation } from "./Conversation";
import { StatusBar } from "./StatusBar";
import { Composer } from "./Composer";
import { ApprovalCard } from "./ApprovalCard";
import { ChannelBanner, StartingState, StoppedState } from "./states";
import { STATUS } from "@/lib/status-agent.mjs";
import { ChipEtatAgent } from "./ChipEtat";
import { fusionnerCommandes } from "@/lib/palette-commandes.mjs";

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
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  messages: ChatMessage[];
  approvals: ApprovalEntry[];
  toolTrace: { id: string; name: string; done: boolean }[];
  onSend: (text: string) => void;
  onRestart: () => void;
  onEndormir: () => void;
  onReconnect?: () => void;
  onDecide: (id: string, decision: "approved" | "denied") => void;
  onReglages: () => void;
  /** Present quand le panneau coulisse au-dessus d'un autre ecran. Absent
   *  quand la fenetre agent EST l'ecran (premier lancement, moteur muet). */
  onFermer?: () => void;
}) {
  // Une demande en attente = le tour de l'agent est REELLEMENT suspendu sur
  // le gate. L'ecran entier le reflete : en-tete, saisie, bandeau d'etat.
  const pending = approvals[0] ?? null;
  const stopped = agent.status === STATUS.STOPPED || agent.status === STATUS.ERROR;
  const starting = agent.status === STATUS.STARTING;
  // On ne laisse pas ecrire pendant qu'une decision est attendue : le tour
  // est suspendu, le message partirait dans le vide.
  const composerDisabled = stopped || starting || Boolean(pending);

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
    <main data-surface="conversation-agent" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {/* En-tete. L'identite de l'agent est portee par son AVATAR, plus par un
          liseret teinte : la teinte demandait d'avoir appris la convention, et
          un degrade n'existe pas dans ce systeme. La porte des reglages est un
          mot, pas un pictogramme - la charte n'a aucune icone dessinee, et un
          mot n'a pas besoin d'infobulle pour se lire. */}
      <div className="flex h-[52px] flex-none items-center justify-between border-b border-rk-rule bg-rk-header px-6">
        <div className="flex min-w-0 items-center gap-3">
          <AgentAvatar
            slug={agent.slug}
            taille={26}
            etat={pending ? "attente" : stopped ? "arrete" : "actif"}
          />
          <span className="truncate text-[12px] font-bold tracking-[0.12em] text-rk-bright uppercase">
            {agent.name}
          </span>
          {agent.description && (
            <span className="truncate text-[11.5px] text-rk-dim">{agent.description}</span>
          )}
        </div>
        <div data-surface="agent-entete-actions" className="flex flex-none items-center gap-2">
          {pending ? (
            <span className="mr-2 bg-rk-accent px-2 py-1 text-[10px] tracking-[0.14em] text-rk-accent-fg uppercase">
              Approbation requise
            </span>
          ) : (
            // ÉTAT FIN (Lot 5) : Endormi / En file quand l'état le dit, sinon le
            // statut ordinaire. Le libellé nu a laissé la place au BADGE du
            // langage 1l (lot 0b) : un mot en petites capitales grises disait
            // « arrêté » exactement comme il disait « au repos », alors que ces
            // deux-là ne veulent pas dire la même chose du tout. Le badge donne
            // à chacun un trait, une texture et une puce.
            // `ChipEtatAgent` lit la MÊME source (`statutAffiche`) : la
            // dérivation n'est pas refaite ici, seulement rendue.
            <ChipEtatAgent agent={agent} className="mr-2" />
          )}
          {/* ENDORMIR (C4). Visible SEULEMENT quand l'agent tourne : endormir un
              agent arrete n'a pas de sens, et un bouton grise sur un etat ou il
              n'agit pas laisserait croire a une action. Distinct d'un arret :
              l'agent endormi rend sa RAM et SE REVEILLE au premier message. Pas
              de confirmation - c'est reversible, un message le rallume. */}
          {!stopped && !starting && (
            <button
              type="button"
              onClick={onEndormir}
              aria-label={`Endormir ${agent.name}`}
              title="Endormir : libère la RAM, se réveille au premier message"
              className="rk-btn-3 rk-btn-mini"
              data-action="endormir"
            >
              Endormir
            </button>
          )}
          <button
            type="button"
            onClick={onReglages}
            aria-label={`Réglages de ${agent.name}`}
            className="rk-btn-3 rk-btn-mini"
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
              className="rk-btn-3 rk-btn-mini"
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

      {/* Corps : fonction du statut reel */}
      {starting ? (
        <StartingState agent={agent} />
      ) : stopped ? (
        <StoppedState agent={agent} onRestart={onRestart} approbationEnAttente={Boolean(pending)} />
      ) : (
        <Conversation
          agentSlug={agent.slug}
          agentName={agent.name}
          messages={messages}
          observed={observed}
          toolTrace={toolTrace}
          approvalCard={
            pending && (
              <ApprovalCard approval={pending} channel={channel} onDecide={onDecide} />
            )
          }
        />
      )}

      {/* Bandeau d'etat mesure */}
      <StatusBar agent={agent} observed={observed} channel={channel} pending={pending} />

      {/* Saisie */}
      <Composer
        agentName={agent.name}
        disabled={composerDisabled}
        placeholder={
          stopped
            ? `Relancez ${agent.name} pour lui écrire`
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
    </main>
  );
}
