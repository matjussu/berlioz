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
//
// ------------------------------------------------------------------------
// CE QUI A CHANGE LE 31/07, ET POURQUOI
//
// 1. LA FENETRE MONTREE EST CALCULEE. Cet ecran affichait 1 % de consommation
//    hebdomadaire le 26/07 alors que le compte etait a 98 %. Il n'a jamais
//    menti : il rendait fidelement `seven_day`, une fenetre choisie d'avance,
//    pendant que la limite qui contraignait reellement Matteo etait
//    `seven_day_opus`. On montre desormais LA PLUS CONTRAIGNANTE de chaque
//    horizon, calculee (src/lib/fenetres-quota.mjs). L'ecran suit le
//    changement de modele sans qu'on y retouche.
//
// 2. LE LIBELLE DIT LAQUELLE. "Quota semaine 98 %" ne dit pas de quoi, et un
//    chiffre qui change quand on change de modele serait alors incomprehensible.
//    La precision (Opus, Sonnet) s'affiche des que la fenetre retenue n'est
//    pas la generique.
//
// 3. L'HEURE DE LA MESURE EST A COTE DE LA VALEUR. Le pourcentage ne bouge
//    qu'a la reception d'un `rate_limit_event`, donc il date du dernier tour
//    d'agent et non de l'instant du regard - constate le 26/07, 43 % affiche
//    contre 45-46 % reels. Ce n'est pas un retard a corriger, c'est du temps
//    reel a cesser de promettre. Chaque jauge porte SON heure : les fenetres
//    ne sont pas mises a jour au meme moment, et une heure globale
//    attribuerait a l'une la fraicheur de l'autre.
//
// 4. LES DEUX JAUGES SUR UNE MEME LIGNE, barre remplie en VERMILLON plutot
//    qu'un pourcentage nu (demande de Matteo du 26/07). Elles etaient
//    empilees parce qu'elles vivaient dans une colonne laterale de 248 px ;
//    en barre haute, la contrainte n'existe plus.

import type { QuotaView } from "@/lib/agentHost";
import { plusContraignantes } from "@/lib/fenetres-quota.mjs";
import { formatClock } from "@/lib/format";
import { NonMesure } from "./NonMesure";
import { uiSabotaged } from "@/lib/uiSabotage";

type Retenue = {
  type: string;
  utilisation: number | null;
  mesure_a: string | null;
  libelle: string;
  precision: string | null;
  // Provenance : la valeur vient de l'amorcage (API SDK instable), pas d'un
  // rate_limit_event. Rendue NON-MESUREE, jamais un %.
  amorce?: boolean;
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

  // Le moteur calcule deja `retenues`. On recalcule ICI quand il ne l'a pas
  // envoye - un moteur d'une version anterieure, ou la doublure d'un vecteur.
  // La selection est la MEME fonction des deux cotes : il n'existe pas deux
  // regles de choix qui pourraient diverger.
  const retenues: Retenue[] = (quota.retenues ??
    plusContraignantes(quota.fenetres)) as Retenue[];

  return (
    <div className="flex items-center gap-7">
      {retenues.map((f) => (
        <div key={f.type} className="flex min-w-0 items-center gap-2.5">
          <span className="rk-libelle-fin flex-none whitespace-nowrap">
            {f.libelle}
            {/* La precision n'apparait QUE si elle porte une information :
                sur la fenetre generique, "Quota semaine (générique)" ferait
                du bruit pour dire qu'il n'y a rien a dire. */}
            {f.precision && <span className="text-rk-ghost"> {f.precision}</span>}
          </span>
          {/* `utilisation` est OPTIONNEL au contrat SDK. Absente, elle se rend
              comme non mesuree, jamais comme 0 : la fenetre existe, son
              remplissage n'est pas connu.
              AMORCE : une valeur issue de l'amorcage (API instable
              usage_EXPERIMENTAL) porte `amorce` et se rend NON MESUREE, jamais
              un % - seuls les rate_limit_event du contrat stable donnent un
              pourcentage affiche. Le levier "quota-amorce-affichee-mesuree" fait
              ignorer ce drapeau (la valeur amorcee reparait en %) pour la
              falsification. */}
          {f.utilisation == null ||
          (f.amorce && !uiSabotaged("quota-amorce-affichee-mesuree")) ? (
            <NonMesure
              quoi={f.amorce ? `${f.libelle} (amorçage, valeur non stabilisée)` : f.libelle}
            />
          ) : (
            <>
              <span className="inline-block h-[5px] w-[118px] flex-none overflow-hidden bg-rk-line">
                {/* VERMILLON : lieu decide le 26/07. Le quota est la seule
                    valeur de cette barre sur laquelle l'utilisateur peut agir
                    - en arbitrant ce qu'il lance. */}
                <span
                  className="block h-full bg-rk-accent"
                  style={{ width: `${Math.min(100, Math.max(0, f.utilisation))}%` }}
                />
              </span>
              <span className="flex-none text-[12px] font-bold text-rk-bright tabular-nums">
                {Math.round(f.utilisation)} %
              </span>
              {/* L'HEURE DE LA MESURE, pas l'heure qu'il est. Elle repond a la
                  seule question que le pourcentage laisse ouverte : de quand
                  date-t-il. En encre pale : c'est une valeur passive. */}
              <span
                className="rk-libelle-fin flex-none whitespace-nowrap text-rk-ghost tabular-nums"
                title={`Dernière mesure reçue du moteur à ${formatClock(f.mesure_a)}. La valeur ne change qu'au tour d'agent suivant.`}
              >
                à {formatClock(f.mesure_a)}
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
