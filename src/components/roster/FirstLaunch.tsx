// PREMIER LANCEMENT (design 2d) - l'espace ne contient encore aucun agent.
//
// RESERVE, portee au registre : cet etat est aujourd'hui INATTEIGNABLE en
// usage, parce que le superviseur recree un agent `main` a CHAQUE demarrage
// (mesure : suppression du dossier puis reboot -> il revient). L'ecran existe
// et se rend sur la vraie condition "agent.list a repondu []", mais tant que
// l'agent par defaut est recree, personne ne le verra. C'est pourquoi la meme
// porte est aussi ouverte depuis "+ Nouvel agent" de la colonne laterale.

import { useState } from "react";
import { AgentSetup } from "./AgentSetup";

export function FirstLaunch({
  onCree,
  onCanaux,
}: {
  onCree: (slug: string) => void;
  onCanaux: () => void;
}) {
  const [vue, setVue] = useState<"hub" | "creer" | "importer">("hub");

  return (
    <main data-surface="premier-lancement" className="flex min-w-0 flex-1 items-center justify-center px-12">
      {vue === "hub" ? (
        <div className="rk-fade flex max-w-[70ch] flex-col items-start">
          {/* Alignement a GAUCHE, pas centre : une prose centree se relit mal,
              et en monospace le decalage des lignes devient franchement
              desagreable. Le vide autour suffit a poser l'ecran. */}
          <div className="mb-4 text-[13px] font-bold tracking-[0.18em] text-rk-bright uppercase">
            Créez votre premier agent
          </div>
          <div className="rk-prose mb-7">
            Un agent vit dans son propre dossier, avec sa personnalité, sa mémoire et ses outils.
            Il peut être{" "}
            {/* La promesse porte son chemin : la surface Canaux (fusion du 28/08,
                l'ancien assistant a disparu). Sans ce lien, l'accueil promettait
                un parcours qui n'existait pas (registre du 22/07). */}
            <button
              type="button"
              onClick={onCanaux}
              className="text-rk-text underline underline-offset-2 transition-colors hover:text-rk-accent-txt"
            >
              joint depuis Telegram
            </button>
            {". Rien ne quitte cette machine."}
          </div>
          <button
            type="button"
            onClick={() => setVue("creer")}
            className="rk-btn"
          >
            Nouvel agent
          </button>
          <button
            type="button"
            onClick={() => setVue("importer")}
            className="mt-4 text-[11px] tracking-[0.12em] text-rk-dim uppercase underline-offset-4 transition-colors hover:text-rk-bright hover:underline"
          >
            ou importer un dossier d'agent existant
          </button>
        </div>
      ) : (
        <AgentSetup depart={vue} onDone={onCree} onCancel={() => setVue("hub")} />
      )}
    </main>
  );
}
