// CREATION / ADOPTION DE PROJET - le geste qui manquait a project.create.
//
// Registre du 21/07 : "Creation d'un projet : AUCUN geste dans l'interface"
// (4e cas du motif "moteur complet, injoignable par l'humain"). Ce modal
// ferme la ligne.
//
// ADOPTER un projet existant n'est pas un verbe a part : c'est project.create
// avec des depots lies. L'activite git du depot se remplit immediatement
// (elle est lue en direct) ; l'historique d'AVANT Roster (maquettes,
// decisions passees) s'importe ensuite depuis le tableau de bord, etiquete
// "importee" - il ne se fond jamais dans l'activite native.

import { useState } from "react";
import { agentHost } from "@/lib/agentHost";

export function ProjectSetup({
  onDone,
  onClose,
}: {
  onDone: (slug: string) => void;
  onClose: () => void;
}) {
  const [slug, setSlug] = useState("");
  const [nom, setNom] = useState("");
  const [depots, setDepots] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const creer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const repos = depots
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      await agentHost.request("project.create", {
        slug: slug.trim(),
        name: nom.trim() || slug.trim(),
        repos,
      });
      onDone(slug.trim());
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const champ =
    "rounded-lg border border-[#2a2a2a] bg-[#141414] px-3 py-2 text-[13px] text-rk-bright outline-none focus:border-[#3a3a3a]";

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-8">
      <div className="flex w-[520px] flex-col overflow-hidden rounded-[14px] border border-[#232323] bg-[#0f0f0f]">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[15px] font-semibold text-rk-bright">Nouveau projet</span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>
        <div className="flex flex-col gap-3 px-6 py-5">
          <p className="text-[12.5px] leading-relaxed text-rk-dim">
            Pour adopter un projet existant, liez son dépôt : l’activité git apparaît
            immédiatement. L’historique d’avant Roster s’importe ensuite depuis le tableau de
            bord, étiqueté comme importé.
          </p>
          <div className="flex gap-2">
            <input
              className={`${champ} w-[170px]`}
              value={slug}
              placeholder="slug-du-projet"
              aria-label="Slug du projet"
              onChange={(e) => setSlug(e.target.value)}
            />
            <input
              className={`${champ} flex-1`}
              value={nom}
              placeholder="nom affiché"
              aria-label="Nom du projet"
              onChange={(e) => setNom(e.target.value)}
            />
          </div>
          <textarea
            className={`${champ} min-h-[64px] font-mono text-[12px]`}
            value={depots}
            placeholder={"chemins des dépôts liés, un par ligne (vide : aucun)"}
            aria-label="Dépôts liés"
            onChange={(e) => setDepots(e.target.value)}
          />
          <button
            type="button"
            className="self-start rounded-lg bg-rk-accent px-[18px] py-2 text-[13px] font-semibold text-rk-accent-fg transition-all hover:bg-rk-accent-hi disabled:opacity-40"
            disabled={!slug.trim() || occupe}
            onClick={creer}
          >
            {occupe ? "…" : "Créer le projet"}
          </button>
          {erreur && <div className="text-[12.5px] text-rk-accent">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}
