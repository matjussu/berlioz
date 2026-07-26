// PROGRESSION D'UN AGENT SUR SON PLAN.
//
// Source : les appels TodoWrite que l'agent fait deja. Aucune convention ne
// lui est imposee, aucun transport n'a change - c'est de la lecture.
//
// TROIS CAS, et le troisieme est le plus important :
//
//  1. L'agent tient un plan : on montre l'etape, le total, et surtout le
//     LIBELLE que l'agent a lui-meme redige (`activeForm`). Une ligne qui dit
//     "Cablage du connecteur, etape 4 sur 9" vaut mieux que "en cours".
//  2. Le plan S'ALLONGE : la liste est reecrite en entier a chaque appel, donc
//     un agent qui decouvre deux etapes passe de 5/7 a 5/9. La progression
//     RECULE. Ce n'est pas une anomalie a masquer, c'est le travail reel - on
//     n'empeche donc rien, et l'affichage ne doit pas avoir l'air casse.
//  3. L'agent ne tient AUCUN plan et travaille quand meme. TodoWrite n'est pas
//     obligatoire. On rend NON MESURE, jamais "0 sur 0" et jamais une barre
//     vide : les deux se liraient "zero avancement" alors qu'on ne sait rien.
//
// Un sous-agent tient son propre plan, invisible d'ici. On le NOMME plutot que
// de le masquer : sinon la progression du parent semblerait figee pendant que
// le travail avance ailleurs.

import type { ObservedState } from "@/lib/agentHost";
import { NonMesure } from "./NonMesure";

export function Progression({
  plan,
  compact = false,
}: {
  plan: ObservedState["plan"] | undefined;
  compact?: boolean;
}) {
  // Aucun plan mesure. Ni 0/0, ni barre vide.
  if (!plan || plan.total == null) {
    return (
      <span className="flex items-center gap-2">
        {!compact && <span className="rk-libelle-fin">Plan</span>}
        <NonMesure quoi="Plan de l'agent" />
        {plan?.sous_agent_masque && !compact && (
          <span
            className="rk-libelle-fin"
            title="Un sous-agent tient son propre plan. Il n'est pas visible depuis le parent."
          >
            sous-agent non détaillé
          </span>
        )}
      </span>
    );
  }

  const faits = plan.faits ?? 0;
  const etape = plan.etape;

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {!compact && <span className="rk-libelle-fin">Plan</span>}
      {/* Le libelle vient de l'agent, on ne le reformule pas. */}
      {plan.en_cours && (
        <span className="min-w-0 truncate text-[11.5px] text-rk-text">{plan.en_cours}</span>
      )}
      <span className="flex-none text-[11.5px] text-rk-dim tabular-nums">
        {etape != null ? `étape ${etape} sur ${plan.total}` : `${faits} sur ${plan.total}`}
      </span>
      {plan.sous_agent_masque && (
        <span
          className="rk-libelle-fin flex-none"
          title="Un sous-agent tient son propre plan. Il n'est pas visible depuis le parent."
        >
          +
        </span>
      )}
    </span>
  );
}
