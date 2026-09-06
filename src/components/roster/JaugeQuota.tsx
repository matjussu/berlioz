// QUOTA D'ABONNEMENT, en barre haute. Deux jauges : Quota 5 h et Quota semaine.
//
// GLOBAL, jamais par agent : c'est le quota du compte, partage. Deux agents
// affichant "68 %" chacun feraient croire a deux consommations distinctes.
//
// SOURCE UNIQUE (06/09) : l'endpoint usage OAuth, mesure en PULL par le moteur
// (usage-oauth.mjs). L'ecran ne calcule plus RIEN - il n'y a plus de selection
// "plus contraignante" ni d'amorcage a interpreter : le moteur envoie deux
// retenues a libelles fixes, l'ecran les peint. La jauge Semaine montre
// weekly_all (tous modeles) ; la limite PAR MODELE (weekly_scoped) se lit au
// SURVOL, elle ne s'impose plus a l'affichage (decision Matteo 06/09, qui revient
// sur la regle "plus contraignante" du 26/07).
//
// TROIS ETATS, et aucun ne peut passer pour un autre :
//   mesure       les deux jauges portent un %, sauf `perime` (voir plus bas).
//   non-mesure   le moteur n'a pas encore mesure. Rendu en hachure, JAMAIS une
//                jauge a 0 % - une jauge vide se lit "rien n'est consomme".
//   sans-objet   auth refusee de facon persistante (cle API, Bedrock, Vertex).
//
// PERIME : au-dela de 5 min sans mesure fraiche, on hachure les deux jauges sans
// jeter la valeur - on cesse de promettre le chiffre en clair, on n'invente pas 0.
//
// REGLE PRODUIT (afficher, ne pas decider) : cette valeur INFORME pour que
// l'humain arbitre. Aucun code ne la lit pour brider un agent (usage-oauth.mjs
// porte la garantie cote moteur ; A12 la balaye).

import type { QuotaView } from "@/lib/agentHost";
import { formatClock, formatHeureReset } from "@/lib/format";
import { NonMesure } from "./NonMesure";

export function JaugeQuota({ quota }: { quota: QuotaView | null }) {
  // `null` = le moteur n'a pas encore repondu. C'est encore autre chose que son
  // etat "non-mesure", et ca ne dure que le temps du premier appel.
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

  return (
    <div className="flex items-center gap-7">
      {quota.retenues.map((f) => {
        // PERIME (>5 min) ou valeur absente (le kind manquait dans la reponse) :
        // hachure, jamais un %. Le libelle reste a cote - la jauge existe, son
        // remplissage n'est pas affichable en l'etat.
        if (quota.perime || f.utilisation == null) {
          return (
            <div key={f.horizon} className="flex min-w-0 items-center gap-2.5">
              <span className="rk-libelle-fin flex-none whitespace-nowrap">{f.libelle}</span>
              <NonMesure
                quoi={
                  quota.perime
                    ? `${f.libelle} (mesure trop ancienne, reçue à ${formatClock(f.mesure_a)})`
                    : f.libelle
                }
              />
            </div>
          );
        }

        // SURVOL : heure de la mesure + limite par modele (weekly_scoped) si le
        // moteur l'a donnee. C'est la seule chose que le pourcentage laisse
        // ouverte, et la limite par modele n'a plus sa place a l'affichage.
        const sc = f.scoped;
        const titre =
          `Mesuré à ${formatClock(f.mesure_a)}.` +
          (sc && sc.utilisation != null
            ? ` Limite ${sc.modele ?? "par modèle"} : ${Math.round(sc.utilisation)} %` +
              (sc.reinitialise_a ? ` (reset ${formatHeureReset(sc.reinitialise_a)})` : "")
            : "");

        return (
          <div key={f.horizon} className="flex min-w-0 items-center gap-2.5" title={titre}>
            <span className="rk-libelle-fin flex-none whitespace-nowrap">{f.libelle}</span>
            {/* VERMILLON : le quota est la seule valeur de cette barre sur laquelle
                l'utilisateur peut agir - en arbitrant ce qu'il lance (26/07). */}
            <span className="inline-block h-[5px] w-[118px] flex-none overflow-hidden bg-rk-line">
              <span
                className="block h-full bg-rk-accent"
                style={{ width: `${Math.min(100, Math.max(0, f.utilisation))}%` }}
              />
            </span>
            <span className="flex-none text-[12px] font-bold text-rk-bright tabular-nums">
              {Math.round(f.utilisation)} %
            </span>
            {/* L'HEURE DE REINITIALISATION, a cote du %. "reset 20h10" aujourd'hui,
                "reset mar. 08h00" un autre jour. En encre pale : valeur passive. */}
            <span className="rk-libelle-fin flex-none whitespace-nowrap text-rk-ghost tabular-nums">
              reset {formatHeureReset(f.reinitialise_a)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
