// Vignette d'asset. "Un asset doit se VOIR, pas se lire" : l'apercu est le
// CONTENU REEL du fichier (octets pour une image, texte pour un md), lu via
// project.asset.preview - liste blanche cote moteur (ce que le scan surface).
//
// Depuis le chantier reflet-du-dossier (27/08), l'asset est un DOCUMENT DU
// DOSSIER reference en place : son libelle est son nom de fichier, sa date est
// sa derniere modification, il n'a plus d'agent ni de provenance. CLIQUER
// l'OUVRE dans l'application du systeme (bureau uniquement, via le plugin
// opener) - un fichier du PC ne s'ouvre pas depuis le telephone.
//
// Ce qui ne peut pas etre montre est DIT, jamais remplace par un joli faux :
// fichier disparu -> "introuvable" ; image trop lourde -> on l'annonce ;
// type sans apercu -> pastille de type.

import { useEffect, useState } from "react";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { nomAsset } from "@/lib/assets-vue.mjs";

interface Preview {
  mode: "image" | "text" | "none";
  kind?: string;
  data_url?: string;
  text?: string;
  missing?: boolean;
  too_large?: boolean;
  reason?: string;
}

// Le nom de fichier vient de `nomAsset` (lib/assets-vue.mjs) depuis le 10/09,
// il n'est plus redit ici : la recherche d'assets du tableau de bord filtre sur
// le nom que CETTE vignette affiche, et deux definitions du "nom" finiraient un
// jour par diverger - une recherche qui ne trouve pas ce qu'elle montre.

export function AssetCard({
  projectSlug,
  asset,
  onOpen,
}: {
  projectSlug: string;
  asset: AssetEntry;
  /** Ouvrir dans la vue Document en lecture seule (lot 1a) plutot que dans
   *  l'application du systeme. Fourni uniquement la ou une vue Document existe. */
  onOpen?: (asset: AssetEntry) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const label = nomAsset(asset.path);
  // Un document texte s'ouvre RENDU dans Berlioz ; les autres types (image, pdf)
  // s'ouvrent dans l'application du systeme comme avant.
  const ouvrableDansBerlioz = Boolean(onOpen) && (asset.kind === "md" || asset.kind === "txt");

  useEffect(() => {
    let alive = true;
    // Un asset signale manquant par le moteur : on ne demande meme pas
    // l'apercu, et on affiche l'absence.
    if (asset.missing) {
      setPreview({ mode: "none", missing: true, reason: "fichier introuvable" });
      return;
    }
    agentHost
      .request<Preview>("project.asset.preview", { slug: projectSlug, path: asset.path })
      .then((p) => alive && setPreview(p))
      .catch((e) =>
        alive && setPreview({ mode: "none", reason: String(e?.message ?? e).slice(0, 80) }),
      );
    return () => {
      alive = false;
    };
  }, [projectSlug, asset.path, asset.missing]);

  // OUVRIR LE FICHIER dans l'application du systeme. Import DYNAMIQUE : le plugin
  // n'a aucun sens en mode navigateur, et l'echec (ex: webview mobile) reste
  // silencieux plutot que de casser la carte - au pire, le clic ne fait rien.
  const ouvrir = async () => {
    try {
      const { openPath } = await import("@tauri-apps/plugin-opener");
      await openPath(asset.path);
    } catch {
      /* pas de bureau (navigateur/mobile) : le clic n'ouvre rien, sans erreur */
    }
  };

  return (
    <button
      type="button"
      onClick={ouvrableDansBerlioz ? () => onOpen!(asset) : ouvrir}
      title={ouvrableDansBerlioz ? `Ouvrir ${label} dans Berlioz` : `Ouvrir ${asset.path}`}
      className="rk-fade flex flex-col overflow-hidden border border-rk-line bg-rk-header text-left transition-colors hover:border-rk-accent"
    >
      <div className="flex h-[104px] items-center justify-center overflow-hidden bg-rk-field">
        {preview === null ? (
          <span className="rk-pulse-slow text-[11px] text-rk-ghost">chargement…</span>
        ) : preview.mode === "image" ? (
          <img
            src={preview.data_url}
            alt={label}
            className="max-h-full max-w-full object-contain"
          />
        ) : preview.mode === "text" ? (
          <pre className="h-full w-full overflow-hidden px-4 py-3 text-[9.5px] leading-[1.5] whitespace-pre-wrap text-rk-faint">
            {preview.text}
          </pre>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <span className=" border border-rk-mute px-2 py-1 text-[9.5px] text-rk-faint uppercase">
              {asset.kind || "fichier"}
            </span>
            {(preview.missing || preview.reason) && (
              <span className="px-3 text-center text-[10px] text-rk-accent-txt">
                {preview.missing ? "fichier introuvable" : preview.reason}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-[5px] border-t border-rk-line px-3 py-2.5">
        <span className="truncate text-[12.5px] font-medium text-rk-strong">{label}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-rk-faint">
          <span className="size-[5px] flex-none bg-rk-dim" />
          <span className="truncate uppercase">{asset.kind}</span>
          <span className="truncate normal-case">· {formatRelative(asset.mtime)}</span>
        </span>
      </div>
    </button>
  );
}
