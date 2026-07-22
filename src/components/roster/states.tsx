// Etats degrades de la fenetre d'agent. Chacun correspond a un etat REEL du
// moteur et se declenche sur un evenement, jamais sur une supposition :
//   ConnectingState  -> avant supervisor.ready
//   StartingState    -> agent.status === "starting" (6b)
//   StoppedState     -> agent.status === "stopped" (6a)
//   ChannelBanner    -> channel.down pour le canal de l'agent (6e)
//   QuotaState       -> vraie erreur de rate-limit du SDK (6f) - voir note.

import type { CSSProperties } from "react";
import type { AgentStatus } from "@/lib/agentHost";
import { formatClock, formatRelative } from "@/lib/format";

function Spinner() {
  return (
    <span className="rk-spin mb-6 box-border inline-block size-[26px] rounded-full border-2 border-[#2a2a2a] border-t-rk-accent" />
  );
}

// Connexion au moteur. DEUX etats, et la distinction est tout l'interet :
// tant qu'on attend, un spinner est honnete ; des que le moteur a REFUSE de
// demarrer, il ne l'est plus. Le 21/07 en recette native, un superviseur
// orphelin gardait le verrou : le moteur disait tres bien pourquoi il
// refusait, l'interface jetait sa phrase et faisait tourner une roue. Elle ne
// mentait pas par exces d'activite, elle mentait par SILENCE.
export function ConnectingState({ blocage }: { blocage?: string | null }) {
  if (blocage) {
    return (
      <div className="rk-fade flex flex-1 flex-col items-center justify-center px-10 text-center">
        <div className="mb-5 flex size-[26px] items-center justify-center rounded-full border-2 border-rk-accent text-[15px] text-rk-accent">
          !
        </div>
        <div className="text-[16px] font-semibold text-rk-bright">
          Le moteur n'a pas démarré
        </div>
        {/* Le message vient du moteur, mot pour mot : c'est lui qui sait
            pourquoi il refuse, l'interface n'a pas a le paraphraser. */}
        <div className="mt-2 max-w-[460px] text-[13px] leading-relaxed text-rk-dim">
          {blocage}
        </div>
        <div className="mt-3 text-[12px] text-rk-ghost">
          Fermez l'autre fenêtre Roster, puis relancez celle-ci.
        </div>
      </div>
    );
  }
  return (
    <div className="rk-fade flex flex-1 flex-col items-center justify-center">
      <Spinner />
      <div className="text-[16px] font-semibold text-rk-bright">Connexion au superviseur</div>
      <div className="mt-2 text-[13px] text-rk-faint">Démarrage du moteur local…</div>
    </div>
  );
}

export function StartingState({ agent }: { agent: AgentStatus }) {
  return (
    <div
      className="rk-fade flex flex-1 flex-col items-center justify-center"
      style={{ "--agent": agent.color } as CSSProperties}
    >
      <Spinner />
      <div className="text-[16px] font-semibold text-rk-bright">Démarrage de {agent.name}</div>
      <div className="mt-2 flex items-center gap-2 text-[13px] text-rk-faint">
        <span className="size-1.5 rounded-full bg-[var(--agent)]" />
        Chargement de la mémoire et de la session…
      </div>
    </div>
  );
}

export function StoppedState({
  agent,
  onRestart,
  approbationEnAttente = false,
}: {
  agent: AgentStatus;
  onRestart: () => void;
  approbationEnAttente?: boolean;
}) {
  return (
    <div
      className="rk-fade flex flex-1 items-center justify-center px-12"
      style={{ "--agent": agent.color } as CSSProperties}
    >
      <div className="flex max-w-[400px] flex-col items-center text-center">
        <span className="mb-5 box-border flex size-10 items-center justify-center rounded-full border-[1.5px] border-[var(--agent)]">
          <span className="size-2.5 rounded-[2px] bg-rk-mute" />
        </span>
        <div className="mb-2 text-[17px] font-semibold text-rk-bright">
          {agent.name} est arrêté
        </div>
        <div className="mb-[22px] text-[13.5px] leading-[1.6] text-balance text-rk-dim">
          Son processus ne tourne pas sur cette machine. Sa mémoire et cette conversation sont
          conservées, tout reprendra exactement où vous en étiez.
        </div>
        {/* Choix assume V1 (arbitrage Matteo 22/07) : une demande en attente
            sur un agent arrete n'offre AUCUN geste de decision ici - on
            l'explique au lieu de la taire. Decider pour un agent arrete
            (applique au redemarrage) est en backlog V1.1. */}
        {approbationEnAttente && (
          <div className="mb-[22px] rounded-lg border border-rk-line-soft px-4 py-3 text-[12.5px] leading-[1.6] text-rk-dim">
            Une approbation est en attente pour cet agent. Elle ne peut pas être décidée tant
            qu’il est arrêté : démarrez-le pour voir la demande et trancher.
          </div>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="rounded-lg bg-rk-accent px-5 py-[9px] text-[13px] font-semibold text-rk-accent-fg transition-all duration-150 hover:bg-rk-accent-hi active:scale-[0.98]"
        >
          Relancer {agent.name}
        </button>
        <span className="mt-3.5 text-[12px] text-rk-ghost">
          {agent.started_at ? `Démarré ${formatRelative(agent.started_at)}` : "Aucune session en cours"}
        </span>
      </div>
    </div>
  );
}

export function ChannelBanner({
  connector,
  reason,
  onReconnect,
}: {
  connector: string;
  reason: string | null;
  onReconnect?: () => void;
}) {
  const handle = connector.replace(/^tg:/, "@");
  return (
    <div className="rk-fade flex flex-none items-center gap-3 border-b border-rk-warn-line bg-rk-warn-bg px-7 py-[11px]">
      <span className="size-[7px] flex-none rounded-full bg-rk-accent" />
      <span className="flex-1 text-[13px] text-rk-strong">
        Le canal <span className="font-mono text-[12.5px]">{handle}</span> a perdu la connexion
        {reason ? ` (${reason})` : ""}. Les messages envoyés depuis votre téléphone n'arrivent plus.
      </span>
      {onReconnect && (
        <button
          type="button"
          onClick={onReconnect}
          className="flex-none rounded-md bg-rk-accent px-3.5 py-[5px] text-[12px] font-semibold text-rk-accent-fg transition-colors hover:bg-rk-accent-hi"
        >
          Reconnecter
        </button>
      )}
    </div>
  );
}

// 6f - QUOTA EPUISE. Etat REEL (le SDK renvoie une vraie erreur de rate-limit),
// mais son declencheur n'est pas encore capte par le moteur (voir
// docs/NON-VERIFIE.md). Composant pret ; il ne s'affiche que sur un vrai
// signal, jamais sur une supposition. `resetAt` n'est rendu que s'il est MESURE
// (present dans l'erreur du SDK), sinon on dit "limite atteinte" sans heure.
export function QuotaState({
  agent,
  resetAt,
}: {
  agent: AgentStatus;
  resetAt: string | null;
}) {
  return (
    <div className="rk-fade flex max-w-[74%] flex-col gap-3 rounded-[10px] border border-rk-line-soft bg-rk-header px-5 py-[18px]">
      <div className="text-[13px] font-semibold text-rk-bright">
        {agent.name} a atteint sa limite d'usage
      </div>
      <div className="text-[13.5px] leading-[1.6] text-balance text-rk-dim">
        La limite de calcul autorisée est atteinte. Votre message est gardé, il sera traité à la
        reprise.
      </div>
      {resetAt && (
        <div className="flex items-center gap-2.5 text-[12px] text-rk-strong">
          <span className="inline-block h-1 w-[120px] overflow-hidden rounded-full bg-[#242424]">
            <span className="block h-full w-full bg-rk-mute" />
          </span>
          Reprise à {formatClock(resetAt)}
        </div>
      )}
    </div>
  );
}
