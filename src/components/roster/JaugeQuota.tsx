// QUOTA D'ABONNEMENT, en barre haute.
//
// GLOBAL, jamais par agent : c'est le quota du compte, partage. Deux agents
// affichant "68 %" chacun feraient croire a deux consommations distinctes.
//
// TROIS ETATS, et aucun ne peut passer pour un autre :
//   mesure       la ou les fenetres rapportees par le SDK
//   non-mesure   aucun evenement recu. L'evenement n'est emis qu'au CHANGEMENT,
//                donc il n'y en a aucun avant le premier tour. Rendu en
//                hachure, JAMAIS en jauge a 0 % - une jauge vide se lit
//                "rien n'est consomme", ce qu'on ne sait pas.
//   sans-objet   les limites de plan ne s'appliquent pas (cle API, Bedrock,
//                Vertex). Aucune valeur n'arrivera jamais, et faire patienter
//                l'utilisateur serait mentir par silence.
//
// REGLE PRODUIT rappelee ici parce que c'est l'ecran qui la rend visible :
// cette valeur INFORME pour que l'humain arbitre. Aucun code ne la lit pour
// brider un agent (observability/quota.mjs porte la garantie cote moteur).

import type { QuotaView } from "@/lib/agentHost";
import { NonMesure } from "./NonMesure";

const LIBELLE: Record<string, string> = {
  five_hour: "Quota 5 h",
  seven_day: "Quota semaine",
};

export function JaugeQuota({ quota }: { quota: QuotaView | null }) {
  // `null` = le moteur n'a pas encore repondu. C'est encore autre chose que
  // son etat "non-mesure", et ca ne dure que le temps du premier appel.
  if (!quota || quota.etat === "non-mesure") {
    return (
      <div className="flex items-center gap-2.5">
        <span className="rk-libelle-fin">Quota</span>
        <NonMesure quoi="Quota d'abonnement" />
      </div>
    );
  }

  if (quota.etat === "sans-objet") {
    return (
      <div className="flex items-center gap-2.5" title={quota.raison ?? undefined}>
        <span className="rk-libelle-fin">Quota</span>
        <span className="rk-libelle-fin text-rk-ghost">sans objet</span>
      </div>
    );
  }

  // Les fenetres s'EMPILENT : deux jauges cote a cote debordaient la colonne
  // (constate a 248 px), et une valeur qui deborde hors de son panneau est
  // illisible avant d'etre fausse.
  return (
    <div className="flex flex-col gap-1.5">
      {quota.fenetres.map((f) => (
        <div key={f.type} className="flex items-center gap-2">
          <span className="rk-libelle-fin w-[74px] flex-none">{LIBELLE[f.type] ?? f.type}</span>
          {/* `utilisation` est OPTIONNEL au contrat SDK. Absente, elle se rend
              comme non mesuree, jamais comme 0 : la fenetre existe, son
              remplissage n'est pas connu. */}
          {f.utilisation == null ? (
            <NonMesure quoi={LIBELLE[f.type] ?? f.type} />
          ) : (
            <>
              <span className="inline-block h-[5px] flex-1 overflow-hidden bg-rk-line">
                <span
                  className="block h-full bg-rk-rule"
                  style={{ width: `${Math.min(100, Math.max(0, f.utilisation))}%` }}
                />
              </span>
              <span className="w-[38px] flex-none text-right text-[12px] font-bold text-rk-bright tabular-nums">
                {Math.round(f.utilisation)} %
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
