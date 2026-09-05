// VUE DOCUMENT (lot 1a). Ouvre un .md/.txt du dossier projet, RENDU en lecture
// seule. Le corps Markdown passe par Plate (readOnly) ; un .txt s'affiche BRUT.
// Le contenu vient du verbe moteur project.asset.read (contenu COMPLET, la ou
// project.asset.preview plafonne a 2000 car). Le frontmatter est CACHE (decision
// Matteo Q3) : detache par splitFrontmatter, jamais donne a Plate, jamais affiche.
//
// Pas d'edition (lot 2), pas de commentaires (lot 1b) : socle de lecture seule.
// Regle 11 : aucun emoji ni tiret long dans cette surface.

import { useEffect, useState } from "react";
import { createPlatePlugin, PlateElement, PlateLeaf } from "platejs/react";
import type { PlateElementProps, PlateLeafProps } from "platejs/react";
import { BasicBlocksPlugin, BasicMarksPlugin } from "@platejs/basic-nodes/react";
import { TableCellHeaderPlugin, TableCellPlugin, TablePlugin, TableRowPlugin } from "@platejs/table/react";
import { LinkPlugin } from "@platejs/link/react";
import { CodeBlockPlugin, CodeLinePlugin } from "@platejs/code-block/react";
import {
  BulletedListPlugin,
  ListItemContentPlugin,
  ListItemPlugin,
  NumberedListPlugin,
} from "@platejs/list-classic/react";
import { MarkdownPlugin } from "@platejs/markdown";
import remarkGfm from "remark-gfm";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { splitFrontmatter } from "@/lib/frontmatter.mjs";
import { CommentedMarkdown } from "./CommentedMarkdown";

// La forme rendue par project.asset.read (moteur). mode "text" = contenu complet ;
// mode "none" + missing = fichier disparu ; mode "none" + reason = type non textuel.
interface DocRead {
  mode: "text" | "none";
  kind?: string;
  size?: number;
  text?: string;
  missing?: boolean;
  reason?: string;
}

function nomFichier(p: string): string {
  const bouts = p.split(/[\\/]/);
  return bouts[bouts.length - 1] || p;
}

// Fabriques de composants read-only : chaque type de noeud MESURE (deserializeMd
// sur corpus reel) recoit un rendu HTML semantique + tokens rk-*. PlateElement /
// PlateLeaf portent les attributs Slate ; les cas a marqueur (listes) et a
// attribut (liens) sont ecrits a la main.
const bloc = (as: keyof HTMLElementTagNameMap, className: string) =>
  function Bloc(props: PlateElementProps) {
    return <PlateElement as={as} className={className} {...props} />;
  };
const marque = (as: keyof HTMLElementTagNameMap, className: string) =>
  function Marque(props: PlateLeafProps) {
    return <PlateLeaf as={as} className={className} {...props} />;
  };

function LinkElement(props: PlateElementProps) {
  const url = (props.element as { url?: string }).url;
  return (
    <PlateElement
      as="a"
      className="text-rk-accent-txt underline underline-offset-2 hover:text-rk-accent"
      {...props}
      attributes={{ ...props.attributes, href: url, target: "_blank", rel: "noreferrer" } as PlateElementProps["attributes"]}
    />
  );
}

// Les listes sont deserialisees en ul/ol/li/lic SEMANTIQUES : sans @platejs/list,
// le markdown produit des listes classiques (mesure Phase 0). Les marqueurs natifs
// du navigateur suffisent, aucun marqueur manuel a rendre - ce qui evite le doublon.
function ParagraphElement(props: PlateElementProps) {
  return <PlateElement as="p" className="my-2.5 leading-[1.7] text-rk-bright" {...props} />;
}

// Le modele de tableau de Plate est table > tr > (th|td) SANS noeud tbody. En HTML
// un <tr> ne peut pas etre enfant direct de <table> (React le signale), donc on
// insere un <tbody> reel autour des lignes rendues par Plate.
function TableElement(props: PlateElementProps) {
  return (
    <table {...props.attributes} className="my-4 w-full border-collapse text-[13px]">
      <tbody>{props.children}</tbody>
    </table>
  );
}

// Surlignage d'un commentaire = une DECORATION Slate (lot 1b, decision Q2), PAS une
// marque du document : rendue comme une feuille <mark> avec data-comment, elle ne
// touche JAMAIS editor.children (prouve au spike lot 1b).
function CommentLeaf(props: PlateLeafProps) {
  const id = (props.leaf as { comment?: string }).comment;
  return (
    <PlateLeaf
      as="mark"
      className="rounded-[2px] bg-rk-accent/25 text-rk-strong"
      {...props}
      attributes={{ ...props.attributes, "data-comment": id } as PlateLeafProps["attributes"]}
    />
  );
}

// Un plugin POSSEDE le type de feuille `comment` (isLeaf) et le rend via CommentLeaf.
// Mesure spike lot 1b : un composant du `components` map NE suffit PAS pour une
// decoration - une decoration doit etre portee par un plugin (comme FindReplacePlugin).
export const CommentLeafPlugin = createPlatePlugin({
  key: "comment",
  node: { isLeaf: true },
  render: { node: CommentLeaf },
});

export const COMPONENTS: Record<string, React.FC<PlateElementProps> | React.FC<PlateLeafProps>> = {
  h1: bloc("h1", "mt-6 mb-3 text-[22px] font-semibold tracking-tight text-rk-strong"),
  h2: bloc("h2", "mt-5 mb-2.5 text-[18px] font-semibold tracking-tight text-rk-strong"),
  h3: bloc("h3", "mt-4 mb-2 text-[15.5px] font-semibold text-rk-strong"),
  h4: bloc("h4", "mt-4 mb-2 text-[14px] font-semibold text-rk-strong"),
  h5: bloc("h5", "mt-3 mb-1.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-rk-faint"),
  h6: bloc("h6", "mt-3 mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-rk-faint"),
  p: ParagraphElement,
  ul: bloc("ul", "my-2.5 list-disc pl-6 text-rk-bright"),
  ol: bloc("ol", "my-2.5 list-decimal pl-6 text-rk-bright"),
  li: bloc("li", "my-1 pl-1"),
  lic: bloc("div", ""),
  blockquote: bloc("blockquote", "my-3 border-l-2 border-rk-line pl-4 text-rk-faint italic"),
  hr: bloc("hr", "my-6 border-0 border-t border-rk-line"),
  code_block: bloc("pre", "my-3 overflow-x-auto border border-rk-line bg-rk-field p-3 text-[12.5px] leading-[1.6]"),
  code_line: bloc("div", "font-mono whitespace-pre text-rk-bright"),
  table: TableElement,
  tr: bloc("tr", ""),
  th: bloc("th", "border border-rk-line bg-rk-header px-3 py-1.5 text-left font-semibold text-rk-strong"),
  td: bloc("td", "border border-rk-line px-3 py-1.5 align-top text-rk-bright"),
  a: LinkElement,
  bold: marque("strong", "font-semibold text-rk-strong"),
  italic: marque("em", ""),
  strikethrough: marque("del", "text-rk-faint"),
  code: marque("code", "border border-rk-line bg-rk-field px-1 py-0.5 font-mono text-[12.5px] text-rk-bright"),
};

export const PLUGINS = [
  BasicBlocksPlugin,
  BasicMarksPlugin,
  CommentLeafPlugin,
  TablePlugin,
  TableRowPlugin,
  TableCellPlugin,
  TableCellHeaderPlugin,
  LinkPlugin,
  BulletedListPlugin,
  NumberedListPlugin,
  ListItemPlugin,
  ListItemContentPlugin,
  CodeBlockPlugin,
  CodeLinePlugin,
  MarkdownPlugin.configure({ options: { remarkPlugins: [remarkGfm] } }),
];

export function DocumentView({
  projectSlug,
  asset,
  cheminRelatif,
  onBack,
}: {
  projectSlug: string;
  asset: AssetEntry;
  cheminRelatif: string;
  onBack: () => void;
}) {
  const [doc, setDoc] = useState<DocRead | null>(null);
  const [commentCount, setCommentCount] = useState(0);
  const [confirmFermeture, setConfirmFermeture] = useState(false);
  const label = nomFichier(asset.path);
  // Fermer la vue avec des remarques non envoyees (ephemeres) demande confirmation.
  const demanderRetour = () => (commentCount > 0 ? setConfirmFermeture(true) : onBack());

  useEffect(() => {
    let alive = true;
    // Deja signale disparu par le scan : on ne lit meme pas.
    if (asset.missing) {
      setDoc({ mode: "none", missing: true });
      return;
    }
    agentHost
      .request<DocRead>("project.asset.read", { slug: projectSlug, path: asset.path })
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setDoc({ mode: "none", reason: String(e?.message ?? e).slice(0, 120) }));
    return () => {
      alive = false;
    };
  }, [projectSlug, asset.path, asset.missing]);

  const estMarkdown = asset.kind === "md";

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* En-tete : la porte de retour (une vue sans retour n'est atteignable
          qu'une fois) + le nom du fichier + son type. */}
      <div className="flex flex-none items-center gap-3 border-b border-rk-line px-4 py-2.5">
        <button type="button" data-testid="retour" onClick={demanderRetour} className="rk-btn-3 flex-none" aria-label="Revenir au tableau de bord du projet">
          Retour
        </button>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-rk-strong" title={asset.path}>
          {label}
        </span>
        <span className="flex-none border border-rk-mute px-2 py-0.5 text-[9.5px] uppercase text-rk-faint">
          {asset.kind || "fichier"}
        </span>
      </div>

      {doc !== null && doc.mode === "text" && estMarkdown ? (
        // .md : editeur Plate read-only + commentaires ; frontmatter retire. Ce composant
        // gere sa propre hauteur (colonne document scrollable + volet file a droite).
        <CommentedMarkdown
          markdown={splitFrontmatter(doc.text ?? "").body}
          projectSlug={projectSlug}
          path={asset.path}
          cheminRelatif={cheminRelatif}
          onCount={setCommentCount}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {doc === null ? (
            <p className="rk-pulse-slow px-6 py-5 text-[12px] text-rk-ghost">chargement…</p>
          ) : doc.mode === "none" && doc.missing ? (
            <p className="px-6 py-5 text-[13px] text-rk-accent-txt">Fichier introuvable.</p>
          ) : doc.mode === "none" ? (
            <p className="px-6 py-5 text-[13px] text-rk-faint">
              Aperçu indisponible{doc.reason ? ` : ${doc.reason}` : ""}.
            </p>
          ) : (
            // .txt (et autres textes) : aucune interpretation, monospace brut.
            <pre className="overflow-x-auto px-6 py-5 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-rk-bright">
              {doc.text}
            </pre>
          )}
        </div>
      )}

      {/* Confirmation de fermeture : les remarques sont ephemeres (aucune persistance). */}
      {confirmFermeture && (
        <div
          data-testid="confirm-fermeture"
          className="flex flex-none items-center justify-between gap-3 border-t border-rk-accent bg-rk-field px-4 py-2.5"
        >
          <span className="text-[12.5px] text-rk-accent-txt">
            {commentCount} remarque{commentCount > 1 ? "s" : ""} non envoyee{commentCount > 1 ? "s" : ""} seront perdues.
          </span>
          <div className="flex flex-none gap-2">
            <button type="button" onClick={() => setConfirmFermeture(false)} className="rk-btn-3">
              Annuler
            </button>
            <button type="button" onClick={onBack} data-testid="fermer-quand-meme" className="rk-btn-3 text-rk-accent-txt">
              Fermer quand meme
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
