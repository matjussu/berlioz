// SPIKE lot 1b : une decoration Slate tient-elle sur l'editeur Plate readOnly du 1a
// SANS muter le document ? Reutilise les VRAIS plugins + composants de DocumentView
// (editeur reel), pose 2 decorations fixes sur le 1er noeud texte, expose l'editeur
// pour le temoin de non-mutation. Aucun moteur, aucun 8790.
import { useEffect, useState } from "react";
import { Plate, PlateContent, usePlateEditor } from "platejs/react";
import { MarkdownPlugin } from "@platejs/markdown";
import { COMPONENTS, PLUGINS } from "@/components/roster/dashboard/DocumentView";

const DOC = [
  "Le renard brun rapide saute par-dessus le chien paresseux, et cette premiere phrase est assez longue pour porter deux surlignages distincts et separes.",
  "",
  "Paragraphe de remplissage pour rendre le document defilable et verifier que les decorations survivent au scroll. ".repeat(15),
].join("\n");

// 2 decorations FIXES sur le 1er noeud texte (path [0,0]) : prouve affichage + coexistence.
const RANGES = [
  { id: "c1", start: 3, end: 14 },
  { id: "c2", start: 30, end: 45 },
];

export function Spike() {
  const [tick, setTick] = useState(0);
  const editor = usePlateEditor({ plugins: PLUGINS, components: COMPONENTS });

  useEffect(() => {
    editor.tf.reset();
    editor.tf.setValue(editor.getApi(MarkdownPlugin).markdown.deserialize(DOC));
    (window as unknown as { __spikeEditor: unknown }).__spikeEditor = editor;
  }, [editor]);

  // decorate : pour le 1er noeud texte, renvoie 2 plages avec la prop de feuille
  // `comment`. Slate consomme ces plages au RENDU ; il ne modifie pas editor.children.
  const decorate = ({ entry }: { entry: [unknown, number[]] }) => {
    const [, path] = entry;
    if (!(path.length === 2 && path[0] === 0 && path[1] === 0)) return [];
    return RANGES.map((r) => ({
      anchor: { path, offset: r.start },
      focus: { path, offset: r.end },
      comment: r.id,
    }));
  };

  return (
    <div className="flex h-screen flex-col">
      <div className="flex-none border-b border-rk-line p-2">
        <button type="button" data-testid="rerender" onClick={() => setTick((t) => t + 1)} className="rk-btn-3">
          re-render ({tick})
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-6 text-[14px] text-rk-bright">
        <Plate editor={editor}>
          <PlateContent readOnly decorate={decorate as never} className="outline-none" />
        </Plate>
      </div>
    </div>
  );
}
