// COMMENTAIRES DE REVIEW (lot 1b). Sur la vue Document Plate readOnly : selectionner
// un passage (souris) ou un mot (double-clic), y attacher une remarque, le voir
// SURLIGNE (decoration Slate, jamais une marque du document - prouve au spike), et la
// remarque rejoint une FILE a droite. Tout est EPHEMERE (etat en memoire, aucun verbe
// moteur, aucune persistance - decision Matteo Q2). Pas d'envoi (lot 1c), pas d'edition.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plate, PlateContent, usePlateEditor } from "platejs/react";
import { RangeApi } from "platejs";
import { MarkdownPlugin } from "@platejs/markdown";
import { COMPONENTS, PLUGINS } from "./DocumentView";
import { extraireContexte } from "@/lib/commentaire-contexte.mjs";

type Point = { path: number[]; offset: number };
type Plage = { anchor: Point; focus: Point };

interface Commentaire {
  id: string;
  range: Plage;
  passage: string;
  contexte: string;
  remarque: string;
}

interface EnAttente {
  range: Plage;
  passage: string;
  contexte: string;
  rect: { top: number; left: number } | null;
}

export function CommentedMarkdown({
  markdown,
  onCount,
}: {
  markdown: string;
  onCount?: (n: number) => void;
}) {
  const editor = usePlateEditor({ plugins: PLUGINS, components: COMPONENTS });
  const [comments, setComments] = useState<Commentaire[]>([]);
  const [pending, setPending] = useState<EnAttente | null>(null);
  const [saisie, setSaisie] = useState(false);
  const [brouillon, setBrouillon] = useState("");
  const nextId = useRef(0);

  useEffect(() => {
    editor.tf.reset();
    editor.tf.setValue(editor.getApi(MarkdownPlugin).markdown.deserialize(markdown));
    // Sonde de verification (regle 9) : expose l'editeur pour prouver que commenter ne
    // mute pas editor.children. Inerte en prod (l'app ne lit jamais cette propriete).
    (window as unknown as { __docEditor?: unknown }).__docEditor = editor;
  }, [markdown, editor]);

  useEffect(() => {
    onCount?.(comments.length);
  }, [comments.length, onCount]);

  // DECORATE : pour chaque noeud texte, renvoie l'intersection avec chaque plage de
  // commentaire, portant la prop de feuille `comment`. Ne touche jamais editor.children.
  const decorate = useCallback(
    ({ entry }: { entry: [unknown, number[]] }) => {
      const [node, path] = entry;
      const text = (node as { text?: string }).text;
      if (typeof text !== "string") return [];
      const nodeRange: Plage = { anchor: { path, offset: 0 }, focus: { path, offset: text.length } };
      const out: Array<Plage & { comment: string }> = [];
      for (const c of comments) {
        const inter = RangeApi.intersection(c.range as never, nodeRange as never) as Plage | null;
        if (inter) out.push({ ...inter, comment: c.id });
      }
      return out;
    },
    [comments],
  );

  // Selection : apres un mouse-up ou un double-clic, si la selection n'est pas vide,
  // on prepare un commentaire (passage + contexte + position ecran du bouton flottant).
  const onSelectionSettle = useCallback(() => {
    // Slate synchronise editor.selection APRES l'evenement (via selectionchange) ;
    // un rAF lit trop tot. Un court delai laisse la selection se poser (mesure spike 1b).
    window.setTimeout(() => {
      const sel = editor.selection as Plage | null;
      if (!sel || RangeApi.isCollapsed(sel as never)) {
        setPending((p) => (saisie ? p : null));
        return;
      }
      const passage = editor.api.string(sel as never);
      if (!passage.trim()) {
        setPending(null);
        return;
      }
      let contexte = passage;
      try {
        const blockEntry = editor.api.block({ at: (sel as Plage).anchor as never }) as [unknown, number[]] | undefined;
        const blocTexte = blockEntry ? editor.api.string(blockEntry[1] as never) : passage;
        contexte = extraireContexte(blocTexte, passage);
      } catch {
        contexte = passage;
      }
      const domSel = window.getSelection();
      const rect = domSel && domSel.rangeCount ? domSel.getRangeAt(0).getBoundingClientRect() : null;
      setPending({
        range: { anchor: (sel as Plage).anchor, focus: (sel as Plage).focus },
        passage,
        contexte,
        rect: rect ? { top: rect.top, left: rect.left } : null,
      });
    }, 40);
  }, [editor, saisie]);

  const ouvrirSaisie = () => setSaisie(true);
  const annuler = () => {
    setSaisie(false);
    setBrouillon("");
    setPending(null);
  };
  const valider = () => {
    if (!pending || !brouillon.trim()) return;
    const c: Commentaire = {
      id: "c" + ++nextId.current,
      range: pending.range,
      passage: pending.passage,
      contexte: pending.contexte,
      remarque: brouillon.trim(),
    };
    setComments((cs) => [...cs, c]);
    setSaisie(false);
    setBrouillon("");
    setPending(null);
  };
  const supprimer = (id: string) => setComments((cs) => cs.filter((c) => c.id !== id));

  const boutonPos = useMemo(() => {
    if (!pending) return null;
    if (pending.rect) return { top: Math.max(8, pending.rect.top - 40), left: pending.rect.left };
    return { top: 96, left: 96 };
  }, [pending]);

  return (
    <div className="flex min-h-0 flex-1">
      {/* Colonne document : editeur read-only + detection de selection */}
      <div
        className="min-h-0 min-w-0 flex-1 overflow-y-auto"
        data-testid="doc-scroll"
        onMouseUp={onSelectionSettle}
        onDoubleClick={onSelectionSettle}
      >
        <div className="max-w-[74ch] px-6 py-5 text-[14px] text-rk-bright">
          <Plate editor={editor}>
            <PlateContent readOnly decorate={decorate as never} className="outline-none" />
          </Plate>
        </div>
      </div>

      {/* Volet FILE des remarques (a droite). Toujours visible : son etat vide guide. */}
      <aside
        data-testid="file-remarques"
        className="flex w-[300px] flex-none flex-col border-l border-rk-line bg-rk-header"
      >
        <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-4 py-2.5">
          <span className="rk-libelle">Remarques</span>
          <span className="rk-libelle" data-testid="compteur">{comments.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {comments.length === 0 ? (
            <p className="px-4 py-4 text-[12px] text-rk-faint">
              Selectionnez un passage (ou double-cliquez un mot) pour le commenter.
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} data-testid="remarque" className="border-b border-rk-line px-4 py-3">
                <blockquote className="border-l-2 border-rk-accent pl-2 text-[12px] text-rk-faint italic" title={c.contexte}>
                  {c.passage}
                </blockquote>
                <p className="mt-1.5 text-[13px] text-rk-bright">{c.remarque}</p>
                <button
                  type="button"
                  onClick={() => supprimer(c.id)}
                  data-testid="supprimer"
                  className="mt-1.5 text-[11px] text-rk-faint underline underline-offset-2 hover:text-rk-accent-txt"
                >
                  Supprimer
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Bouton flottant "Commenter" pres de la selection */}
      {pending && !saisie && boutonPos && (
        <button
          type="button"
          data-testid="commenter"
          onMouseDown={(e) => e.preventDefault()}
          onClick={ouvrirSaisie}
          style={{ position: "fixed", top: boutonPos.top, left: boutonPos.left, zIndex: 50 }}
          className="rk-btn-3 shadow-md"
        >
          Commenter
        </button>
      )}

      {/* Saisie de la remarque */}
      {pending && saisie && boutonPos && (
        <div
          style={{ position: "fixed", top: boutonPos.top, left: boutonPos.left, zIndex: 50 }}
          className="flex items-center gap-2 border border-rk-line bg-rk-field p-2 shadow-md"
        >
          <input
            autoFocus
            data-testid="saisie-remarque"
            value={brouillon}
            onChange={(e) => setBrouillon(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); valider(); }
              if (e.key === "Escape") { e.preventDefault(); annuler(); }
            }}
            placeholder="Votre remarque"
            className="w-[220px] border border-rk-line bg-rk-field px-2 py-1 text-[12.5px] text-rk-bright outline-none"
          />
          <button type="button" data-testid="valider" onClick={valider} className="rk-btn-3">
            Ajouter
          </button>
        </div>
      )}
    </div>
  );
}
