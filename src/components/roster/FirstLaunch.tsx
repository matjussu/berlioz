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
  onCanalWizard,
}: {
  onCree: (slug: string) => void;
  onCanalWizard: () => void;
}) {
  const [vue, setVue] = useState<"hub" | "creer" | "importer">("hub");

  return (
    <main className="flex min-w-0 flex-1 items-center justify-center px-12">
      {vue === "hub" ? (
        <div className="rk-fade flex max-w-[420px] flex-col items-center text-center">
          <span className="mb-7 flex size-11 items-center justify-center rounded-[11px] border border-rk-line-soft">
            <span className="size-2 rounded-full bg-rk-accent" />
          </span>
          <div className="mb-3 text-[22px] font-semibold tracking-[-0.01em] text-rk-bright">
            Créez votre premier agent
          </div>
          <div className="mb-8 text-[14px] leading-[1.6] text-balance text-rk-dim">
            Un agent vit dans son propre dossier, avec sa personnalité, sa mémoire et ses outils.
            Il peut être{" "}
            {/* La promesse porte enfin son chemin : l'assistant canal. Sans ce
                lien, l'accueil promettait un parcours qui n'existait pas
                (registre du 22/07). */}
            <button
              type="button"
              onClick={onCanalWizard}
              className="text-rk-mid underline underline-offset-2 transition-colors hover:text-rk-bright"
            >
              joint depuis Telegram
            </button>
            . Rien ne quitte cette machine.
          </div>
          <button
            type="button"
            onClick={() => setVue("creer")}
            className="rounded-[9px] bg-rk-accent px-[22px] py-2.5 text-[14px] font-semibold text-rk-accent-fg transition-all duration-150 hover:bg-rk-accent-hi active:scale-[0.98]"
          >
            Nouvel agent
          </button>
          <button
            type="button"
            onClick={() => setVue("importer")}
            className="mt-4 text-[12.5px] text-rk-ghost underline-offset-4 transition-colors hover:text-rk-dim hover:underline"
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
