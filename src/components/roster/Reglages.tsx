// REGLAGES - la porte des surfaces rares.
//
// Elles vivaient au bas de la colonne laterale, sous la liste des agents, avec
// laquelle elles n'avaient aucun rapport. L'arbitrage du 25/07 les regroupe
// ici : ce sont des surfaces qu'on ouvre rarement, et les ranger ensemble les
// rend TROUVABLES au lieu de les rendre discretes.
//
// LE RISQUE DE CE LOT EST ICI. Le 22/07, le connecteur Telegram et les rituels
// etaient entiers, testes, et declenchables par aucun geste : le moteur
// repondait, personne ne pouvait lui parler. Une refonte de navigation est
// exactement le moment ou ca se reproduit, et le danger n'est pas de supprimer
// une surface mais de DEPLACER SA PORTE sans s'en apercevoir. Chaque porte
// d'origine a donc son entree ici, et le vecteur de capture les atteint toutes.

interface Porte {
  id: string;
  titre: string;
  quoi: string;
  onOuvrir: () => void;
}

export function Reglages({
  onNouvelAgent,
  onCanaux,
  onRituels,
  onMobile,
  onActionsMachine,
}: {
  onNouvelAgent: () => void;
  onCanaux: () => void;
  onRituels: () => void;
  onMobile: () => void;
  onActionsMachine: () => void;
}) {
  const portes: Porte[] = [
    {
      id: "agent",
      titre: "Nouvel agent",
      quoi: "Créer un agent, ou importer un dossier Claude Code existant. L'import analyse d'abord, sans rien écrire.",
      onOuvrir: onNouvelAgent,
    },
    {
      id: "canaux",
      titre: "Canaux",
      quoi: "Les liaisons Telegram : créer un canal d'un tap, appairer une conversation, désigner un approbateur, éditer le nom d'affichage.",
      onOuvrir: onCanaux,
    },
    {
      // id interne conserve ("rituels") : la navigation et le vecteur de capture
      // s'y appuient. Seul le libelle affiche change (refonte 30/08).
      id: "rituels",
      titre: "Automatisations",
      quoi: "Confie une mission en français à un ou plusieurs agents, à échéance programmée. L'IA lit l'horaire, tu confirmes, elle tourne. Les rapports brief/digest gardent leur surface.",
      onOuvrir: onRituels,
    },
    {
      id: "mobile",
      titre: "Vue mobile",
      quoi: "Appairage d'un téléphone par code, exposition sur le tailnet, droit d'agir accordé ou retiré.",
      onOuvrir: onMobile,
    },
    {
      id: "poste",
      titre: "Actions machine",
      quoi: "Le journal des actions du poste de travail des agents : web, fenêtres, saisie ciblée, shell. Lecture seule, dérivé du disque.",
      onOuvrir: onActionsMachine,
    },
  ];

  return (
    <main data-surface="reglages" className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-[860px] px-8 py-8">
        <div className="rk-libelle-fort mb-2">Réglages</div>
        <p className="rk-prose mb-7">
          Les surfaces qu'on ouvre rarement. Elles étaient dispersées au bas de la colonne des
          agents, où elles n'avaient rien à faire.
        </p>
        <div className="flex flex-col border-t border-rk-line">
          {portes.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={p.onOuvrir}
              data-porte={p.id}
              className="group grid grid-cols-[190px_1fr_auto] items-baseline gap-6 border-b border-rk-line px-2 py-5 text-left transition-colors duration-100 hover:bg-rk-sel"
            >
              <span className="text-[12px] font-bold tracking-[0.14em] text-rk-bright uppercase">
                {p.titre}
              </span>
              <span className="rk-prose text-[12.5px]">{p.quoi}</span>
              <span className="rk-libelle-fin flex-none">ouvrir</span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
