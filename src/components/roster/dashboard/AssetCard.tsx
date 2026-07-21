// Vignette d'asset. "Un asset doit se VOIR, pas se lire" : l'apercu est le
// CONTENU REEL du fichier (octets pour une image, texte pour un md), lu via
// project.asset.preview - liste blanche cote moteur.
//
// Ce qui ne peut pas etre montre est DIT, jamais remplace par un joli faux :
// fichier disparu -> "introuvable" ; image trop lourde -> on l'annonce ;
// type sans apercu -> pastille de type. Un asset absent qui afficherait une
// vignette serait exactement le mensonge que ce projet s'interdit.

import { useEffect, useState } from "react";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";

interface Preview {
  mode: "image" | "text" | "none";
  kind?: string;
  data_url?: string;
  text?: string;
  missing?: boolean;
  too_large?: boolean;
  reason?: string;
}

export function AssetCard({
  projectSlug,
  asset,
  agentColor,
  agentName,
}: {
  projectSlug: string;
  asset: AssetEntry;
  agentColor: string;
  agentName: string;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);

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

  return (
    <div className="rk-fade overflow-hidden rounded-[10px] border border-[#222] bg-rk-header transition-colors hover:border-[#2e2e2e]">
      <div className="flex h-[104px] items-center justify-center overflow-hidden bg-[#0e0e0e]">
        {preview === null ? (
          <span className="rk-pulse-slow text-[11px] text-rk-ghost">chargement…</span>
        ) : preview.mode === "image" ? (
          <img
            src={preview.data_url}
            alt={asset.label}
            className="max-h-full max-w-full object-contain"
          />
        ) : preview.mode === "text" ? (
          <pre className="h-full w-full overflow-hidden px-4 py-3 font-mono text-[9.5px] leading-[1.5] whitespace-pre-wrap text-rk-faint">
            {preview.text}
          </pre>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <span className="rounded-[5px] border border-rk-mute px-2 py-1 font-mono text-[9.5px] text-rk-faint uppercase">
              {asset.kind || "fichier"}
            </span>
            {(preview.missing || preview.reason) && (
              <span className="px-3 text-center text-[10px] text-rk-accent">
                {preview.missing ? "fichier introuvable" : preview.reason}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-[5px] border-t border-rk-line px-3 py-2.5">
        <span className="truncate text-[12.5px] font-medium text-rk-strong">{asset.label}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-rk-faint">
          <span className="size-[5px] flex-none rounded-full" style={{ background: agentColor }} />
          <span className="truncate">
            {agentName} · {formatRelative(asset.attached_at)}
          </span>
        </span>
      </div>
    </div>
  );
}
