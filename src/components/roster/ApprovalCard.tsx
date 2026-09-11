// Carte d'autorisation, EN LIGNE dans la conversation (design 2c) - la
// demande apparait la ou elle a ete provoquee, pas dans une file separee.
//
// Ce n'est pas une notification : la session de l'agent est REELLEMENT
// suspendue sur le gate canUseTool tant que la demande est pending. Les deux
// boutons appellent approval.decide, qui debloque (ou refuse) le tool call en
// attente. Aucun bouton decoratif.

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
 *
 * Exportee pour le bandeau d'accord de l'accueil (lot 1b) : la meme phrase,
 * d'une seule source, sur les deux surfaces.
 */
export function mentionRelais(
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
  channel,
  onDecide,
}: {
  approval: ApprovalEntry;
  channel: ChannelView | undefined;
  onDecide: (id: string, decision: "approved" | "denied") => void;
}) {
  // Nature omise quand le moteur n'a pas su classer l'action ("other") :
  // ecrire "— action" ajouterait un mot vide, pas une information.
  const nature = NATURE[approval.action_kind] ?? null;
  const risque = RISQUE[approval.risk] ?? RISQUE.medium;
  const relais = mentionRelais(approval.relaye_vers, channel);

  return (
    // Le filet gauche est VERMILLON : c'est exactement l'element de l'ecran
    // sur lequel l'utilisateur doit agir, et la session de l'agent est
    // reellement suspendue derriere. Le reste de la carte reste en encre : si
    // tout etait vermillon, plus rien ne designerait le geste.
    <div className="rk-rise flex flex-col border border-rk-line border-l-[3px] border-l-rk-accent bg-rk-warn-bg">
      <div className="flex items-baseline gap-3 border-b border-rk-line px-5 py-3">
        <span className="rk-libelle-fort">Autorisation requise</span>
        <span className="rk-libelle">{nature ? `${risque} · ${nature}` : risque}</span>
      </div>
      <div className="flex flex-col gap-3.5 px-5 py-4">

      {/* La commande EXACTE que l'agent veut executer, telle que le hub l'a
          enregistree. Jamais une reformulation : c'est ce qui sera lance. */}
      {approval.command && (
        <div className="border border-rk-line bg-rk-field px-3.5 py-2.5 text-[13px] leading-[1.6] break-all text-rk-strong">
          {approval.command}
        </div>
      )}
      {approval.cwd && (
        <div className="text-[11.5px] text-rk-dim">dans {approval.cwd}</div>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onDecide(approval.approval_id, "approved")}
          className="rk-btn"
        >
          Autoriser
        </button>
        <button
          type="button"
          onClick={() => onDecide(approval.approval_id, "denied")}
          // Filet fort et texte en encre (rk-btn-2) : le refus a moins de poids
          // que l'accord, jamais moins de lisibilite (retour Matteo du 26/07).
          className="rk-btn-2"
        >
          Refuser
        </button>
        {relais && (
          <span
            className={`ml-auto text-[11.5px] ${relais.alerte ? "text-rk-accent-txt" : "text-rk-dim"}`}
          >
            {relais.texte}
          </span>
        )}
      </div>
      </div>
    </div>
  );
}
