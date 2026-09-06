// VUE DOCUMENT (lot 1a). Ouvre un .md/.txt du dossier projet, RENDU en lecture
// seule. Le corps Markdown passe par Plate (readOnly) ; un .txt s'affiche BRUT.
// Le contenu vient du verbe moteur project.asset.read (contenu COMPLET, la ou
// project.asset.preview plafonne a 2000 car). Le frontmatter est CACHE (decision
// Matteo Q3) : detache par splitFrontmatter, jamais donne a Plate, jamais affiche.
//
// Pas d'edition (lot 2), pas de commentaires (lot 1b) : socle de lecture seule.
// Regle 11 : aucun emoji ni tiret long dans cette surface.

import { useEffect, useState } from "react";
import { DocumentEditor } from "./DocumentEditor";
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
  // baseHash rendu par project.asset.read (lot 2a) : sert de base au write (conflit).
  hash?: string;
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
  const [mode, setMode] = useState<"lecture" | "edition">("lecture");
  const [commentCount, setCommentCount] = useState(0);
  // Lecture seule FORCEE (decision Matteo) : un document dont le round-trip perd du
  // contenu (fence dans une liste) n'est PAS editable - pas de bouton Modifier.
  const [lectureSeule, setLectureSeule] = useState(false);
  const [editionDirty, setEditionDirty] = useState(false);
  const [confirm, setConfirm] = useState<null | "retour-comments" | "retour-edition" | "passer-edition">(null);
  // Lot 2c : evenement externe sur le document ouvert (n incremente a chaque
  // project.asset.changed origine externe ; disparu = fichier supprime), et etat
  // "surveillance indisponible" si le verbe watch n'a pas pu s'armer.
  const [evExterne, setEvExterne] = useState({ n: 0, disparu: false });
  const [surveillanceIndispo, setSurveillanceIndispo] = useState(false);
  const label = nomFichier(asset.path);
  const estMarkdown = asset.kind === "md";

  useEffect(() => {
    let alive = true;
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

  // SOUSCRIPTION a la surveillance du document ouvert (lot 2c). Arme a l'ouverture,
  // DESARME a la fermeture / changement de document / demontage (cleanup). Un seul
  // document surveille a la fois cote moteur. Si le verbe echoue -> surveillance
  // indisponible (le bouton manuel "Voir les changements" prend le relais).
  useEffect(() => {
    if (!estMarkdown || asset.missing) return;
    setSurveillanceIndispo(false);
    setEvExterne({ n: 0, disparu: false });
    let vivant = true;
    agentHost
      .request<{ ok?: boolean }>("project.asset.watch", { slug: projectSlug, path: asset.path, on: true })
      .then((r) => vivant && !r?.ok && setSurveillanceIndispo(true))
      .catch(() => vivant && setSurveillanceIndispo(true));
    return () => {
      vivant = false;
      agentHost.request("project.asset.watch", { slug: projectSlug, path: asset.path, on: false }).catch(() => undefined);
    };
  }, [projectSlug, asset.path, estMarkdown, asset.missing]);

  // CONSOMMATION de project.asset.changed (lot 2c) : filtree sur le chemin ouvert.
  // Origine "berlioz" (sa propre sauvegarde) IGNOREE. Origine "externe" -> on
  // incremente evExterne (relecture+diff en Lecture, bandeau en Edition, via les
  // enfants). hash null = fichier disparu.
  useEffect(() => {
    const off = agentHost.onEvent((msg) => {
      if (msg.event !== "project.asset.changed") return;
      const p = msg.params as { path: string; origine: "berlioz" | "externe"; hash: string | null };
      if (p.path !== asset.path || p.origine !== "externe") return;
      setEvExterne((e) => ({ n: e.n + 1, disparu: p.hash === null }));
    });
    return off;
  }, [asset.path]);

  const { frontmatter, body } = splitFrontmatter(doc?.text ?? "");

  // Retour : selon le contexte, confirmer (edition modifiee OU remarques non envoyees).
  const demanderRetour = () => {
    if (mode === "edition" && editionDirty) setConfirm("retour-edition");
    else if (mode === "lecture" && commentCount > 0) setConfirm("retour-comments");
    else onBack();
  };
  // Modifier : passer en edition ; les remarques non envoyees (ephemeres) sont perdues.
  const demanderModifier = () => (commentCount > 0 ? setConfirm("passer-edition") : setMode("edition"));
  const passerEnEdition = () => {
    setConfirm(null);
    setCommentCount(0);
    setMode("edition");
  };
  // Quitter l'edition : relire le disque pour que la lecture reflete la sauvegarde (ou
  // toute ecriture externe), puis repasser en lecture. La re-lecture change doc.hash,
  // donc la cle de CommentedMarkdown, donc il remonte sur le contenu a jour.
  const quitterEdition = () => {
    setEditionDirty(false);
    agentHost
      .request<DocRead>("project.asset.read", { slug: projectSlug, path: asset.path })
      .then((d) => setDoc(d))
      .catch(() => undefined)
      .finally(() => setMode("lecture"));
  };

  const peutModifier = estMarkdown && mode === "lecture" && doc?.mode === "text" && !lectureSeule;
  const confirmTexte =
    confirm === "retour-edition"
      ? "Modifications non enregistrees. Revenir les perd."
      : confirm === "passer-edition"
        ? `${commentCount} remarque${commentCount > 1 ? "s" : ""} non envoyee${commentCount > 1 ? "s" : ""} seront perdues en passant en edition.`
        : `${commentCount} remarque${commentCount > 1 ? "s" : ""} non envoyee${commentCount > 1 ? "s" : ""} seront perdues.`;
  const confirmAction = confirm === "passer-edition" ? passerEnEdition : onBack;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* En-tete : retour + nom + bouton Modifier (lecture seulement) + type. */}
      <div className="flex flex-none items-center gap-3 border-b border-rk-line px-4 py-2.5">
        <button type="button" data-testid="retour" onClick={demanderRetour} className="rk-btn-3 flex-none" aria-label="Revenir au tableau de bord du projet">
          Retour
        </button>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-rk-strong" title={asset.path}>
          {label}
        </span>
        {peutModifier && (
          <button type="button" data-testid="modifier" onClick={demanderModifier} className="rk-btn-3 flex-none text-rk-accent-txt">
            Modifier
          </button>
        )}
        <span className="flex-none border border-rk-mute px-2 py-0.5 text-[9.5px] uppercase text-rk-faint">
          {asset.kind || "fichier"}
        </span>
      </div>

      {/* Lecture seule forcee : on dit POURQUOI, on ne cache pas l'absence de Modifier. */}
      {lectureSeule && mode === "lecture" && (
        <div data-testid="lecture-seule" className="flex-none border-b border-rk-accent bg-rk-field px-4 py-1.5 text-[12px] text-rk-accent-txt">
          Ce document contient une structure que l'editeur ne sait pas reecrire sans perte (bloc de code dans une liste). Ouvert en lecture seule.
        </div>
      )}

      {doc !== null && doc.mode === "text" && estMarkdown ? (
        mode === "edition" ? (
          <DocumentEditor
            body={body}
            frontmatter={frontmatter}
            baseTexte={doc.text ?? ""}
            projectSlug={projectSlug}
            path={asset.path}
            baseHash={doc.hash ?? ""}
            evExterne={evExterne}
            onDirty={setEditionDirty}
            onExit={quitterEdition}
          />
        ) : (
          // .md lecture : editeur Plate read-only + commentaires ; frontmatter retire.
          // La cle inclut doc.hash pour remonter sur le contenu a jour apres edition.
          <CommentedMarkdown
            key={"lecture-" + (doc.hash ?? "")}
            markdown={body}
            projectSlug={projectSlug}
            path={asset.path}
            cheminRelatif={cheminRelatif}
            onCount={setCommentCount}
            onFidelite={setLectureSeule}
            evExterne={evExterne}
            surveillanceIndispo={surveillanceIndispo}
          />
        )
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

      {/* Confirmation unique, texte + action selon le contexte. */}
      {confirm && (
        <div
          data-testid={confirm === "retour-edition" ? "confirm-retour-edition" : confirm === "passer-edition" ? "confirm-passer-edition" : "confirm-fermeture"}
          className="flex flex-none items-center justify-between gap-3 border-t border-rk-accent bg-rk-field px-4 py-2.5"
        >
          <span className="text-[12.5px] text-rk-accent-txt">{confirmTexte}</span>
          <div className="flex flex-none gap-2">
            <button type="button" onClick={() => setConfirm(null)} className="rk-btn-3">
              Annuler
            </button>
            <button
              type="button"
              onClick={confirmAction}
              data-testid={confirm === "passer-edition" ? "passer-quand-meme" : "fermer-quand-meme"}
              className="rk-btn-3 text-rk-accent-txt"
            >
              {confirm === "passer-edition" ? "Passer quand meme" : "Fermer quand meme"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
