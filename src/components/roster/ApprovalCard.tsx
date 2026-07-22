// Carte d'autorisation, EN LIGNE dans la conversation (design 2c) - la
// demande apparait la ou elle a ete provoquee, pas dans une file separee.
//
// Ce n'est pas une notification : la session de l'agent est REELLEMENT
// suspendue sur le gate canUseTool tant que la demande est pending. Les deux
// boutons appellent approval.decide, qui debloque (ou refuse) le tool call en
// attente. Aucun bouton decoratif.

import type { CSSProperties } from "react";
import type { ApprovalEntry } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";

/** Nature de l'action, dite a partir des champs REELS du hub. */
const NATURE: Record<string, string> = {
  deploy: "mise en production",
  "file-delete": "suppression de fichiers",
  merge: "fusion de branche",
  shell: "commande shell",
  network: "accès réseau",
};

const RISQUE: Record<string, string> = {
  high: "Action sensible",
  medium: "Action à confirmer",
  low: "Action courante",
};

/**
 * Mention de relais. Quatre cas distincts, parce qu'ils ne veulent pas dire
 * la meme chose pour quelqu'un dont la session est bloquee :
 *   - rien d'enregistre        -> aucun canal, on n'affiche rien
 *   - remis au bus + canal up  -> parti sur Telegram
 *   - remis au bus + canal down-> en attente d'envoi (le bus redelivrera)
 *   - echec enregistre         -> on le DIT, on ne le cache pas
 */
function mentionRelais(
  relais: ApprovalEntry["relaye_vers"],
  canal: ChannelView | undefined,
): { texte: string; alerte: boolean } | null {
  if (!relais) return null;
  if (!relais.ok) return { texte: "Échec d'envoi Telegram", alerte: true };
  if (canal?.down) return { texte: "En attente d'envoi sur Telegram", alerte: true };
  return { texte: "Aussi envoyé sur Telegram", alerte: false };
}

export function ApprovalCard({
  approval,
  color,
  channel,
  onDecide,
}: {
  approval: ApprovalEntry;
  color: string;
  channel: ChannelView | undefined;
  onDecide: (id: string, decision: "approved" | "denied", scope?: "once" | "always") => void;
}) {
  // Nature omise quand le moteur n'a pas su classer l'action ("other") :
  // ecrire "— action" ajouterait un mot vide, pas une information.
  const nature = NATURE[approval.action_kind] ?? null;
  const risque = RISQUE[approval.risk] ?? RISQUE.medium;
  const relais = mentionRelais(approval.relaye_vers, channel);

  return (
    <div
      className="rk-rise flex max-w-[74%] flex-col gap-3.5 rounded-[10px] border border-rk-warn-line border-l-2 border-l-rk-accent bg-rk-warn-bg px-5 py-[18px]"
      style={{ "--agent": color } as CSSProperties}
    >
      <div className="flex items-center gap-2.5">
        <span className="text-[13px] font-semibold text-rk-bright">Autorisation requise</span>
        <span className="text-[12px] text-[#8f7a4d]">
          {nature ? `${risque} — ${nature}` : risque}
        </span>
      </div>

      {/* La commande EXACTE que l'agent veut executer, telle que le hub l'a
          enregistree. Jamais une reformulation : c'est ce qui sera lance. */}
      {approval.command && (
        <div className="rounded-[7px] border border-[#242424] bg-[#0c0c0c] px-3.5 py-2.5 font-mono text-[13px] break-all text-rk-strong">
          {approval.command}
        </div>
      )}
      {approval.cwd && (
        <div className="font-mono text-[11.5px] text-rk-faint">dans {approval.cwd}</div>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onDecide(approval.approval_id, "approved", "once")}
          className="rounded-lg bg-rk-accent px-[18px] py-2 text-[13px] font-semibold text-rk-accent-fg transition-all duration-150 hover:bg-rk-accent-hi active:scale-[0.98]"
        >
          Autoriser
        </button>
        {/* TOUJOURS AUTORISER - jamais le geste par defaut, et jamais offert
            seul : la regle qu'il cree est visible et revocable des sa
            naissance, dans le panneau Regles. Une permission durable qu'on ne
            peut pas retrouver ni retirer est une permission qu'on a perdue. */}
        <button
          type="button"
          onClick={() => onDecide(approval.approval_id, "approved", "always")}
          title="Crée une règle durable, visible et révocable dans le panneau Règles"
          className="rounded-lg border border-[#333] px-[18px] py-2 text-[13px] font-medium text-rk-mid transition-colors hover:border-[#444] hover:text-rk-bright"
        >
          Toujours autoriser
        </button>
        <button
          type="button"
          onClick={() => onDecide(approval.approval_id, "denied")}
          className="rounded-lg border border-[#333] px-[18px] py-2 text-[13px] font-medium text-rk-mid transition-colors hover:border-[#444] hover:text-rk-bright"
        >
          Refuser
        </button>
        {relais && (
          <span
            className={`ml-auto text-[12px] ${relais.alerte ? "text-rk-accent" : "text-rk-ghost"}`}
          >
            {relais.texte}
          </span>
        )}
      </div>
    </div>
  );
}
