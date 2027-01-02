// Une erreur tient en une phrase, suivie du bouton qui la règle.

import { useState, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { nomDe } from "./agents";
import type { Service } from "./useService";

/** Le bouton d'une erreur. `enCours` : le mot pendant que `onRegler` travaille. */
export function Regler({ onRegler, enCours, children, ...bouton }: { onRegler: () => unknown; enCours?: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [occupe, setOccupe] = useState(false);
  return (
    <button
      type="button"
      // Pas `disabled` : le focus partirait pendant l'attente.
      aria-disabled={occupe || undefined}
      onClick={async () => {
        if (occupe) return;
        setOccupe(!!enCours);
        await onRegler();
        setOccupe(false);
      }}
      className="v2-regler"
      {...bouton}
    >
      {occupe ? enCours : children}
    </button>
  );
}

export function Bandeau({ phrase, detail, calme, onFermer, children, ...cadre }: {
  phrase: string;
  /** Au survol. */
  detail?: string;
  /** Reste longtemps, ou redit une ligne de l'accueil : pas d'orange en plus. */
  calme?: boolean;
  onFermer?: () => void;
  children?: ReactNode;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={calme ? "v2-bandeau v2-bandeau--calme" : "v2-bandeau"} {...cadre}>
      <p title={detail}>{phrase}</p>
      {children}
      {onFermer && (
        <button type="button" aria-label="Close" onClick={onFermer} className="v2-bandeau-fermer">
          ×
        </button>
      )}
    </div>
  );
}

const principal = (service: Service) => service.agents?.find((a) => a.type === "principal");

/** Un refus de l'agent principal : éteint, on l'allume d'ici ; sinon la raison du service. */
export function RefusPrincipal({ refus, service, children }: { refus: string; service: Service; children?: ReactNode }) {
  const chef = principal(service);
  const arrete = chef && (chef.etat === "eteint" || chef.etat === "interrompu");
  if (!arrete) return <><span role="alert">{refus}</span>{children}</>;
  return (
    <>
      <span role="alert">{nomDe(chef)} {chef.etat === "eteint" ? "is off" : "stopped"}.</span>
      <Regler data-action="allumer-principal" enCours="Turning on…" onRegler={() => service.rallumer(chef.nom)}>
        Turn on {nomDe(chef)}
      </Regler>
    </>
  );
}

/** Un refus ne vaut que tant que l'agent principal n'a pas changé d'état : rallumé, il peut dire oui. */
export function useRefusPrincipal(service: Service): [string | null, (refus: string | null) => void] {
  const etat = principal(service)?.etat;
  const [dit, setDit] = useState<{ refus: string; etat: typeof etat } | null>(null);
  return [dit && dit.etat === etat ? dit.refus : null, (refus) => setDit(refus === null ? null : { refus, etat })];
}

/** « Ask main to repair it ». On dit que c'est demandé, jamais que c'est réparé : Berlioz ne le vérifie pas. */
export function Reparer({ fichier, service }: { fichier: string; service: Service }) {
  const [refus, setRefus] = useRefusPrincipal(service);
  const chef = principal(service);
  const demander = async () => setRefus(await service.reparer(fichier));
  const a = service.reparations[fichier];
  if (a) return <span role="status" data-reparation="">Asked {service.agents?.filter((x) => x.nom === a).map(nomDe)[0] ?? a} to repair it.</span>;
  if (refus)
    return (
      <RefusPrincipal refus={refus} service={service}>
        <Regler data-action="reparer" enCours="Asking…" onRegler={demander}>Retry</Regler>
      </RefusPrincipal>
    );
  return (
    <Regler data-action="reparer" enCours="Asking…" onRegler={demander}>
      Ask {chef ? nomDe(chef) : "the main agent"} to repair it
    </Regler>
  );
}
