// Etats degrades de la fenetre d'agent. Chacun correspond a un etat REEL du
// moteur et se declenche sur un evenement, jamais sur une supposition :
//   ConnectingState  -> avant supervisor.ready (au demarrage, il est sous le
//                       rideau de chargement : RideauChargement.tsx, lot 0b-2)
//   StartingState    -> agent.status === "starting" (6b)
//   StoppedState     -> agent.status === "stopped" (6a)
//   ChannelBanner    -> channel.down pour le canal de l'agent (6e)
//   QuotaState       -> vraie erreur de rate-limit du SDK (6f) - voir note.
//
// Langage Berlioz. Deux points meritent d'etre dits, parce qu'ils ne sont pas
// que de la teinte :
//
// 1. L'attente n'est plus une roue qui tourne. Un anneau en rotation est une
//    forme ronde et un degrade de bordure, deux choses que ce systeme n'a pas.
//    Elle est remplacee par un carre qui bat, qui est l'idiome du curseur
//    monospace. L'information portee est la meme : ca vit, ca n'a pas fini.
// 2. Les messages qui viennent du moteur MOT POUR MOT sont de la prose longue
//    lue par un humain, donc soumis a la compensation du monospace : .rk-prose
//    bloque la colonne vers 70 caracteres. Un message de refus du superviseur
//    peut atteindre 300 caracteres ; en pleine largeur de fenetre, en mono, il
//    devient illisible exactement au moment ou il compte le plus.

import type { AgentStatus } from "@/lib/agentHost";
import { formatClock } from "@/lib/format";
import { heureEtat, statutAffiche } from "@/lib/etat-agent.mjs";
import { etatAvatar } from "@/lib/etat-avatar.mjs";
import { etatLigne } from "@/lib/flotte.mjs";
import { STATUS } from "@/lib/status-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";

/** Levier regle 9 (ordre 2053) : sans instant d'arret mesure, l'heure du rendu. */
const SABOTE_HEURE = uiSabotaged("pause-heure-de-rendu");

/** Levier regle 9 (micro-fix avatar, 16/09) : un agent en pause dessine comme disponible. */
const SABOTE_AVATAR = uiSabotaged("avatar-pause-dessine-disponible");

/** Battement d'attente : un carre plein qui clignote, idiome du curseur. */
function Battement({ className = "" }: { className?: string }) {
  return <span className={`rk-blink inline-block size-[9px] bg-rk-rule ${className}`} />;
}

// Connexion au moteur. DEUX etats, et la distinction est tout l'interet :
// tant qu'on attend, un battement est honnete ; des que le moteur a REFUSE de
// demarrer, il ne l'est plus. Le 21/07 en recette native, un superviseur
// orphelin gardait le verrou : le moteur disait tres bien pourquoi il
// refusait, l'interface jetait sa phrase et faisait tourner une roue. Elle ne
// mentait pas par exces d'activite, elle mentait par SILENCE.
export function ConnectingState({
  blocage,
  onRestart,
  enSession = false,
}: {
  blocage?: string | null;
  /** Redemarre le moteur mort. Fourni quand un geste de relance est possible
   *  (moteur tombe en cours de session). Absent = rien a offrir, on n'affiche
   *  pas un bouton qui ne ferait rien. */
  onRestart?: () => void;
  /** La fenetre avait DEJA atteint "ready" quand le moteur est tombe : mort en
   *  cours de session, par opposition a un refus de demarrage au boot. On ne
   *  dit pas la meme chose d'un moteur qui n'a jamais demarre et d'un moteur
   *  qui tournait puis s'est arrete - seul le CADRE change (titre + phrase), la
   *  RAISON (`blocage`) reste affichee mot-pour-mot dans les deux cas. */
  enSession?: boolean;
}) {
  if (blocage) {
    // Titre et cadre distincts selon le contexte (decision Matteo 22/08). Le
    // boot dit "n'a pas demarre" ; la mort en session dit "s'est arrete" et
    // rassure sur la conversation, qui est conservee (host.down garde les
    // messages, useRoster host.down).
    const titre = enSession ? "Le moteur s'est arrêté" : "Le moteur n'a pas démarré";
    const cadre = enSession
      ? "Le moteur tournait puis s'est arrêté. Vos conversations sont conservées ; redémarrez-le pour reprendre."
      : "Le moteur ne s'est pas lancé. Redémarrez-le, ou fermez l'autre fenêtre Berlioz si c'en est un conflit.";
    return (
      <div
        data-surface="moteur-injoignable"
        data-contexte={enSession ? "session" : "boot"}
        className="rk-fade flex flex-1 flex-col items-center justify-center px-10"
      >
        {/* LA CARTE DU SYSTEME, premier consommateur de l'ombre dure (lot 0b).
            `.rk-carte` porte le fond de feuille et le filet plein ;
            `.rk-ombre-dure` porte les 6 px de decalage net et, surtout, LEVE la
            regle `box-shadow: none !important` de @layer base - c'est la seule
            facon d'avoir une ombre dans ce systeme, et il faut la demander.
            Le lot 0a avait pose --rk-ombre et --rk-ombre-dure sans lecteur en
            l'ecrivant : "un jeton sans consommateur n'est pas une garantie".
            Cet ecran est le lecteur. C'est aussi sur lui que le rideau de
            chargement se leve quand le moteur tombe au demarrage (lot 0b-2,
            RideauChargement.tsx) : l'echec du rideau n'a pas d'ecran a lui. */}
        <div className="rk-carte rk-ombre-dure flex w-full max-w-[70ch] flex-col">
          <div className="flex items-center gap-3 border-b border-rk-rule px-5 py-3">
            {/* Vermillon : il y a un geste a faire, et il est dit plus bas. */}
            <span className="flex size-[18px] flex-none items-center justify-center bg-rk-accent text-[12px] font-bold text-rk-accent-fg">
              !
            </span>
            <span className="rk-libelle-fort">{titre}</span>
          </div>
          {/* Le message vient du moteur, mot pour mot : c'est lui qui sait
              pourquoi il refuse/s'est arrete, l'interface n'a pas a le paraphraser. */}
          <div className="rk-prose rk-prose-fort px-5 py-4">{blocage}</div>
          <div className="flex items-center justify-between gap-3 border-t border-rk-line px-5 py-3">
            <span className="rk-prose block text-[12.5px]">{cadre}</span>
            {onRestart && (
              <button
                type="button"
                onClick={onRestart}
                data-action="redemarrer-moteur"
                className="flex-none border border-rk-rule bg-rk-accent px-3 py-1.5 text-[12.5px] font-bold text-rk-accent-fg"
              >
                Redémarrer le moteur
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="rk-fade flex flex-1 flex-col items-center justify-center gap-4">
      <Battement />
      <div className="rk-libelle-fort">Connexion au superviseur</div>
      <div className="rk-prose text-center">Démarrage du moteur local…</div>
    </div>
  );
}

export function StartingState({ agent }: { agent: AgentStatus }) {
  return (
    <div className="rk-fade flex flex-1 flex-col items-center justify-center gap-4">
      <AgentAvatar slug={agent.slug} taille={44} etat="actif" />
      <div className="rk-libelle-fort">Démarrage de {agent.name}</div>
      <div className="flex items-center gap-2.5">
        <Battement className="size-[7px]" />
        <span className="rk-prose">Chargement de la mémoire et de la session…</span>
      </div>
    </div>
  );
}

export function StoppedState({
  agent,
  sante = null,
  onRestart,
  approbationEnAttente = false,
}: {
  agent: AgentStatus;
  /** `observed.health.state` : une sortie en echec est une erreur, pas une pause. */
  sante?: string | null;
  onRestart: () => void;
  approbationEnAttente?: boolean;
}) {
  // LA PAUSE (ordre 2026-09-15-2053, decision de Matteo). Trois ecrans, un seul
  // geste chacun, et c'est le SEUL geste de reprise de la fiche : l'en-tete n'en
  // offre plus (cycle-agent.mjs).
  //  - EN PAUSE (arrete ou endormi) : "Reprendre".
  //  - EN ERREUR (statut error, ou sortie en echec, health.state "dead") : "Relancer".
  //  - EN FILE : son texte propre, bouton compris (exception nommee au BACKLOG). Depuis
  //    la PR 3 du 16/09 il dit SA RAISON : le plafond d'agents, ou la memoire.
  //  - REFUS MEMOIRE (PR 3, decision Matteo du 16/09) : un motif pose sur l'etat, pas un
  //    etat. La fiche dit « Memoire insuffisante pour lancer X : N Mo libres, plancher
  //    P Mo » et offre « Reessayer ». Avant, le refus ne se voyait nulle part.
  // Le sous-titre "Démarré {relative}" est remplace : sur un agent qui ne tourne
  // pas, il datait le demarrage et se lisait comme l'heure de l'arret. La ligne
  // d'heure lit stopped_at, et rien d'autre (heureEtat, etat-agent.mjs).
  const etat = statutAffiche(agent, { sante });
  const enFile = etat.cle === "en-file";
  const erreur = etat.cle === STATUS.ERROR;
  const refus = enFile ? null : (etat.refus ?? null);
  const mo = (n: number | null | undefined) => (n == null ? "non mesuré" : `${n} Mo`);
  const heure = heureEtat(agent, { sante, sabote: SABOTE_HEURE });
  const titre = enFile
    ? `${agent.name} est en file d'attente`
    : refus
      ? `Mémoire insuffisante pour lancer ${agent.name}`
      : erreur
        ? `${agent.name} est en erreur`
        : `${agent.name} est en pause`;
  return (
    <div
      data-ecran-etat={enFile ? "en-file" : refus ? "refus-memoire" : erreur ? "erreur" : "pause"}
      className="rk-fade flex flex-1 items-center justify-center px-12"
    >
      <div className="flex max-w-[70ch] flex-col items-start">
        <div className="mb-5 flex items-center gap-3.5">
          {/* L'avatar d'un agent en pause est le MEME que sur la flotte (etat-avatar.mjs) :
              filet plein et gris, plus les tirets « debranche ». En file : actif, comme elle. */}
          <AgentAvatar
            slug={agent.slug}
            taille={44}
            etat={etatAvatar(etatLigne(agent, { demandes: approbationEnAttente ? 1 : 0, sante }), { sabote: SABOTE_AVATAR })}
          />
          <div>
            <div className="rk-libelle-fort">{titre}</div>
            {/* PATRON UNIQUE "X à [HH:MM | non mesuré]" (decision du 15/09, 21h35) :
                le meme agent se lit pareil ici et sur la flotte. Sans instant
                mesure, le creux du systeme ; jamais l'heure du rendu. */}
            {heure && (
              <div data-heure-etat className="rk-libelle mt-1 flex items-center gap-1.5">
                <span>{heure.prefixe} à</span>
                {heure.iso ? (
                  <span className="tabular-nums">{formatClock(heure.iso)}</span>
                ) : (
                  <NonMesure quoi={erreur ? "Heure de l'erreur" : "Heure de la mise en pause"} />
                )}
              </div>
            )}
          </div>
        </div>
        <div className="rk-prose mb-5">
          {enFile
            ? etat.raison === "memoire"
              ? `Mémoire insuffisante pour lancer ${agent.name} : ${mo(etat.dispo)} libres, plancher ${mo(etat.plancher)}. Un agent inactif a été mis en pause pour lui faire de la place ; ${agent.name} démarrera dès que cette mémoire sera rendue.`
              : `Le plafond d'agents éveillés est atteint${etat.position != null ? ` (${etat.position} en attente)` : ""}. Il démarrera dès qu'un créneau se libère.`
            : refus
              ? `Mémoire insuffisante pour lancer ${agent.name} : ${mo(refus.dispo)} libres, plancher ${mo(refus.plancher)}. Mettez un agent en pause pour libérer de la mémoire, puis réessayez.`
              : "Mémoire et conversation conservées."}
        </div>
        {/* Choix assume V1 (arbitrage Matteo 22/07) : une demande en attente
            sur un agent arrete n'offre AUCUN geste de decision ici - on
            l'explique au lieu de la taire. Decider pour un agent arrete
            (applique au redemarrage) est en backlog V1.1.
            Le filet est vermillon parce que quelque chose attend bien un geste
            de l'utilisateur ; le texte, lui, reste en encre : il informe. */}
        {approbationEnAttente && (
          <div className="mb-5 border border-rk-line border-l-[3px] border-l-rk-accent px-4 py-3">
            <span className="rk-prose block">
              Une approbation est en attente pour cet agent. Elle ne peut pas être décidée tant
              qu’il est {enFile ? "en file d’attente : relancez" : erreur ? "en erreur : relancez" : "en pause : reprenez"}-le
              pour voir la demande et trancher.
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="rk-btn"
          data-action={refus ? "reessayer" : enFile || erreur ? "relancer" : "reprendre"}
        >
          {refus ? "Réessayer" : enFile || erreur ? "Relancer" : "Reprendre"} {agent.name}
        </button>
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
    <div className="rk-fade flex flex-none items-center gap-4 border-b border-rk-line border-l-[3px] border-l-rk-accent bg-rk-warn-bg px-7 py-3">
      <span className="rk-prose rk-prose-fort flex-1">
        Le canal <span className="rk-puce rk-puce-agir">{handle}</span> a perdu la connexion
        {reason ? ` (${reason})` : ""}. Les messages envoyés depuis votre téléphone n'arrivent
        plus.
      </span>
      {onReconnect && (
        <button type="button" onClick={onReconnect} className="rk-btn rk-btn-mini flex-none">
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
export function QuotaState({ agent, resetAt }: { agent: AgentStatus; resetAt: string | null }) {
  return (
    <div className="rk-fade flex max-w-[70ch] flex-col border border-rk-line bg-rk-raised">
      <div className="border-b border-rk-line px-5 py-3">
        <span className="rk-libelle-fort">{agent.name} a atteint sa limite d'usage</span>
      </div>
      <div className="rk-prose px-5 py-4">
        La limite de calcul autorisée est atteinte. Votre message est gardé, il sera traité à la
        reprise.
      </div>
      {resetAt && (
        <div className="flex items-center gap-3 border-t border-rk-line px-5 py-2.5">
          <span className="rk-libelle">Reprise</span>
          <span className="text-[12px] text-rk-strong tabular-nums">{formatClock(resetAt)}</span>
        </div>
      )}
    </div>
  );
}
