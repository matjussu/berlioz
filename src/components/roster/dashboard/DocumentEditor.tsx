// MODE EDITION (lot 2b). Le MEME editeur Plate que la vue Document, mais EDITABLE
// (readOnly=false, memes plugins list-classic), une barre d'outils minimale, un
// indicateur "modifie, non enregistre", Enregistrer + Ctrl+S. La SAUVEGARDE passe
// par la garde de FIDELITE (perteAuRoundTrip) : jamais de perte silencieuse. Le
// frontmatter est invisible ici (detache a l'ouverture) et re-prefixe VERBATIM a la
// sauvegarde. Modes EXCLUSIFS : aucune surface de commentaire ici (c'est la vue
// Document read-only qui les porte). Regle 11 : aucun emoji ni tiret long.
import { useEffect, useRef, useState } from "react";
import { Plate, PlateContent, usePlateEditor } from "platejs/react";
import { MarkdownPlugin } from "@platejs/markdown";
import { upsertLink } from "@platejs/link";
import { COMPONENTS, PLUGINS } from "./DocumentView";
import { reattachFrontmatter, splitFrontmatter } from "@/lib/frontmatter.mjs";
import { perteAuRoundTrip, serialiserCorps } from "@/lib/fidelite-md.mjs";
import { agentHost } from "@/lib/agentHost";

interface WriteRes {
  ok: boolean;
  hash?: string;
  conflict?: boolean;
  current?: string;
}
type Message = { ton: "ok" | "alerte"; texte: string } | null;
type DiffPart = { value: string; added?: boolean; removed?: boolean };
type Conflit = { current: string; hash: string; parts: DiffPart[] } | null;

export function DocumentEditor({
  body,
  frontmatter,
  baseTexte,
  projectSlug,
  path,
  baseHash,
  evExterne,
  onDirty,
  onExit,
}: {
  body: string;
  frontmatter: string;
  // Texte COMPLET (frontmatter + corps) a l'ouverture ou a la derniere sauvegarde,
  // garde en memoire pour le diff de l'ecran de conflit (base vs disque).
  baseTexte: string;
  projectSlug: string;
  path: string;
  baseHash: string;
  // Evenement externe remonte par la vue Document (lot 2c) : en Edition -> bandeau.
  evExterne?: { n: number; disparu: boolean };
  onDirty?: (dirty: boolean) => void;
  onExit: () => void;
}) {
  const editor = usePlateEditor({ plugins: PLUGINS, components: COMPONENTS });
  // Transforms de barre d'outils, VERIFIES au runtime (probe du 06/09 sur l'editeur
  // Plate v53 : h1/h2/h3.toggle, ul/ol.toggle, toggleMark, insert.table existent ;
  // `tf.insertTable` du doc context7 n'existe PAS, c'est `tf.insert.table`). Cast
  // localise a la barre d'outils : l'inference de types ne surface pas ces transforms
  // lies aux plugins, mais ils sont bien la (regle 13 : mesure, pas supposition).
  const tf = editor.tf as unknown as {
    toggleMark: (key: string) => void;
    h1: { toggle: () => void };
    h2: { toggle: () => void };
    h3: { toggle: () => void };
    ul: { toggle: () => void };
    ol: { toggle: () => void };
    insert: { table: (options?: { rows?: number; columns?: number }) => void };
  };
  const [dirty, setDirty] = useState(false);
  const [base, setBase] = useState(baseHash);
  const [message, setMessage] = useState<Message>(null);
  const [lienOuvert, setLienOuvert] = useState(false);
  const [lienUrl, setLienUrl] = useState("");
  const [confirmQuitter, setConfirmQuitter] = useState(false);
  // Base COURANTE pour le diff de conflit + frontmatter courant (peut changer si on
  // "Reprend la version du disque"). conflit = ecran de conflit (diff + 2 choix).
  const [baseTexteEtat, setBaseTexteEtat] = useState(baseTexte);
  const [frontmatterActuel, setFrontmatterActuel] = useState(frontmatter);
  const [conflit, setConflit] = useState<Conflit>(null);
  const [banniereExterne, setBanniereExterne] = useState(false);
  const initialise = useRef(false);
  // Drapeau ecriture EN VOL : un 2e Ctrl+S / clic pendant un write en cours est ignore
  // (sinon deux writes concurrents -> faux conflit sur le 2e).
  const enEcriture = useRef(false);

  // Charge le corps dans l'editeur (une fois). Le 1er onChange (setValue) ne doit PAS
  // salir : on n'arme le drapeau initialise qu'apres la peinture.
  useEffect(() => {
    initialise.current = false;
    editor.tf.reset();
    editor.tf.setValue(editor.getApi(MarkdownPlugin).markdown.deserialize(body));
    (window as unknown as { __docEditorEdition?: unknown }).__docEditorEdition = editor;
    const raf = requestAnimationFrame(() => {
      initialise.current = true;
    });
    return () => cancelAnimationFrame(raf);
  }, [body, editor]);

  const marquerModifie = () => {
    if (!dirty) {
      setDirty(true);
      onDirty?.(true);
    }
  };

  const enregistrer = async (baseForcee?: string) => {
    if (enEcriture.current) return; // ecriture en vol : on ignore (pas de double write)
    setMessage(null);
    // GARDE DE FIDELITE (regle 9, seam de red-demo __fideliteDesarmee) : serialiser ->
    // re-deserialiser -> comparer le TEXTE PLAT ; different = perte -> on BLOQUE.
    const desarmee = (window as unknown as { __fideliteDesarmee?: boolean }).__fideliteDesarmee;
    if (!desarmee && perteAuRoundTrip(editor)) {
      setMessage({
        ton: "alerte",
        texte:
          "Sauvegarde bloquee : une structure de ce document ne peut pas etre reecrite sans perte, probablement un bloc de code dans une liste.",
      });
      return;
    }
    const texte = reattachFrontmatter(frontmatterActuel, serialiserCorps(editor));
    enEcriture.current = true;
    let res: WriteRes;
    try {
      res = await agentHost.request<WriteRes>("project.asset.write", { slug: projectSlug, path, text: texte, baseHash: baseForcee ?? base });
    } catch (e) {
      setMessage({ ton: "alerte", texte: "Enregistrement impossible : " + String((e as Error)?.message ?? e).slice(0, 90) });
      return;
    } finally {
      enEcriture.current = false;
    }
    if (res.ok && res.hash) {
      setBase(res.hash);
      setBaseTexteEtat(texte);
      setConflit(null);
      setDirty(false);
      onDirty?.(false);
      setMessage({ ton: "ok", texte: "Enregistre." });
    } else if (res.conflict) {
      // ECRAN DE CONFLIT (lot 2c, Q2 Matteo) : le fichier a change sur le disque. On
      // calcule le diff base vs disque et on laisse Matteo trancher. Son texte RESTE
      // dans l'editeur (aucun reset), le conflit reste visible tant qu'aucun choix.
      const { diffLines } = await import("diff");
      const parts = diffLines(baseTexteEtat, res.current ?? "") as DiffPart[];
      setConflit({ current: res.current ?? "", hash: res.hash ?? "", parts });
    } else {
      setMessage({ ton: "alerte", texte: "Enregistrement refuse." });
    }
  };

  // Garder ma version : re-ecrire en FORCANT la base sur le hash du disque -> la garde
  // de conflit passe, le disque est ecrase par le texte de Matteo.
  const garderMaVersion = async () => {
    if (!conflit) return;
    const h = conflit.hash;
    setBase(h);
    setConflit(null);
    await enregistrer(h);
  };
  // Reprendre la version du disque : recharger l'editeur avec le contenu du disque,
  // nouvelle base = hash disque, dirty a zero, AUCUN write. Le texte de Matteo est
  // abandonne SUR SON CHOIX explicite.
  const reprendreDisque = () => {
    if (!conflit) return;
    const { frontmatter: fmD, body: bodyD } = splitFrontmatter(conflit.current);
    editor.tf.reset();
    editor.tf.setValue(editor.getApi(MarkdownPlugin).markdown.deserialize(bodyD));
    setFrontmatterActuel(fmD);
    setBaseTexteEtat(conflit.current);
    setBase(conflit.hash);
    setDirty(false);
    onDirty?.(false);
    setConflit(null);
    setMessage({ ton: "ok", texte: "Version du disque reprise." });
  };

  // Ctrl+S / Cmd+S -> enregistrer. Listener pose une fois, appelle la derniere version.
  const enregistrerRef = useRef(enregistrer);
  enregistrerRef.current = enregistrer;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        void enregistrerRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Bandeau externe (lot 2c) : un agent a modifie le fichier pendant l'edition. NON
  // bloquant, ne touche PAS au texte de Matteo. Le conflit sera tranche au save.
  useEffect(() => {
    if (evExterne && evExterne.n > 0) setBanniereExterne(true);
  }, [evExterne?.n]);

  const quitter = () => (dirty ? setConfirmQuitter(true) : onExit());

  const appliquerLien = () => {
    const url = lienUrl.trim();
    if (url) {
      upsertLink(editor, { url });
      marquerModifie();
    }
    setLienOuvert(false);
    setLienUrl("");
  };

  // Une action de barre d'outils. onMouseDown preventDefault : le bouton ne vole pas
  // le focus a l'editeur, la selection survit (meme motif que le bouton Commenter).
  const outil = (testid: string, titre: string, action: () => void, contenu: React.ReactNode) => (
    <button
      type="button"
      data-testid={testid}
      title={titre}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
      className="rk-btn-3 min-w-[30px] px-2"
    >
      {contenu}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="mode-edition">
      <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-rk-line bg-rk-header px-4 py-2">
        {outil("tb-h1", "Titre 1", () => tf.h1.toggle(), "H1")}
        {outil("tb-h2", "Titre 2", () => tf.h2.toggle(), "H2")}
        {outil("tb-h3", "Titre 3", () => tf.h3.toggle(), "H3")}
        <span className="mx-1 h-4 w-px bg-rk-line" />
        {outil("tb-bold", "Gras", () => tf.toggleMark("bold"), <strong>G</strong>)}
        {outil("tb-italic", "Italique", () => tf.toggleMark("italic"), <em>I</em>)}
        {outil("tb-code", "Code", () => tf.toggleMark("code"), <span className="font-mono text-[12px]">{"</>"}</span>)}
        <span className="mx-1 h-4 w-px bg-rk-line" />
        {outil("tb-ul", "Liste a puces", () => tf.ul.toggle(), "Liste")}
        {outil("tb-ol", "Liste numerotee", () => tf.ol.toggle(), "1.")}
        <button
          type="button"
          data-testid="tb-lien"
          title="Lien"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setLienOuvert((o) => !o)}
          className="rk-btn-3 min-w-[30px] px-2"
        >
          Lien
        </button>
        {outil("tb-table", "Tableau", () => tf.insert.table({ rows: 2, columns: 2 }), "Tableau")}
        <div className="ml-auto flex items-center gap-2">
          {dirty && (
            <span data-testid="dirty" className="text-[11.5px] text-rk-accent-txt">
              Modifie, non enregistre
            </span>
          )}
          <button type="button" data-testid="enregistrer" onClick={() => void enregistrer()} className="rk-btn-3 text-rk-accent-txt">
            Enregistrer
          </button>
          <button type="button" data-testid="quitter-edition" onClick={quitter} className="rk-btn-3">
            Quitter l'edition
          </button>
        </div>
      </div>

      {lienOuvert && (
        <div className="flex flex-none items-center gap-2 border-b border-rk-line bg-rk-field px-4 py-1.5">
          <input
            autoFocus
            data-testid="lien-url"
            value={lienUrl}
            onChange={(e) => setLienUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                appliquerLien();
              }
              if (e.key === "Escape") {
                setLienOuvert(false);
                setLienUrl("");
              }
            }}
            placeholder="https://..."
            className="w-[280px] border border-rk-line bg-rk-field px-2 py-1 text-[12.5px] text-rk-bright outline-none"
          />
          <button type="button" data-testid="lien-appliquer" onClick={appliquerLien} className="rk-btn-3">
            Appliquer
          </button>
        </div>
      )}

      {message && (
        <div
          data-testid={message.ton === "alerte" ? "message-alerte" : "message-ok"}
          className={
            "flex-none border-b px-4 py-1.5 text-[12px] " +
            (message.ton === "alerte" ? "border-rk-accent bg-rk-field text-rk-accent-txt" : "border-rk-line text-rk-faint")
          }
        >
          {message.texte}
        </div>
      )}

      {banniereExterne && (
        <div
          data-testid="banniere-externe"
          className="flex-none border-b border-rk-accent bg-rk-field px-4 py-1.5 text-[12px] text-rk-accent-txt"
        >
          Un agent a modifie ce fichier pendant ton edition.
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="edition-scroll">
        <div className="max-w-[74ch] px-6 py-5 text-[14px] text-rk-bright">
          <Plate
            editor={editor}
            onChange={() => {
              // Dirty seulement sur un vrai changement de CONTENU : un simple deplacement
              // de curseur (set_selection) ne salit pas. Le setValue initial est ignore
              // par le drapeau initialise.
              if (initialise.current && editor.operations.some((o) => o.type !== "set_selection")) {
                marquerModifie();
              }
            }}
          >
            <PlateContent data-testid="edition-content" className="outline-none" placeholder="Ecrivez..." />
          </Plate>
        </div>
      </div>

      {conflit && (
        <div data-testid="ecran-conflit" className="flex flex-none flex-col border-t border-rk-accent bg-rk-field">
          <div className="flex items-center justify-between gap-3 px-4 py-2">
            <span className="text-[12.5px] text-rk-accent-txt">
              Le fichier a change sur le disque. Comparez et choisissez (base -&gt; disque) :
            </span>
            <div className="flex flex-none gap-2">
              <button type="button" data-testid="garder-ma-version" onClick={() => void garderMaVersion()} className="rk-btn-3 text-rk-accent-txt">
                Garder ma version
              </button>
              <button type="button" data-testid="reprendre-disque" onClick={reprendreDisque} className="rk-btn-3">
                Reprendre la version du disque
              </button>
            </div>
          </div>
          <div data-testid="conflit-diff" className="max-h-[240px] overflow-y-auto border-t border-rk-line py-1 font-mono text-[12px] leading-relaxed">
            {conflit.parts.flatMap((part, pi) => {
              const lignes = part.value.replace(/\n$/, "").split("\n");
              // MEMES JETONS QUE LE DIFF DE LA VUE LECTURE (lot 4d). C'etait le SECOND
              // exemplaire des memes couleurs Tailwind brutes : deux ecrans montrant un
              // diff, deux definitions de "ajout" et "retrait", qui auraient fini par
              // diverger. Un seul jeu de jetons, lu par les deux.
              const cls = part.added
                ? "rk-diff-add"
                : part.removed
                  ? "rk-diff-del"
                  : "rk-diff-ctx";
              return lignes.map((ln, li) => (
                <div key={pi + "-" + li} className={"min-h-[1.5em] whitespace-pre-wrap px-4 " + cls} data-diff={part.added ? "add" : part.removed ? "del" : "ctx"}>
                  {ln}
                </div>
              ));
            })}
          </div>
        </div>
      )}

      {confirmQuitter && (
        <div
          data-testid="confirm-quitter"
          className="flex flex-none items-center justify-between gap-3 border-t border-rk-accent bg-rk-field px-4 py-2.5"
        >
          <span className="text-[12.5px] text-rk-accent-txt">
            Modifications non enregistrees. Quitter l'edition les perd.
          </span>
          <div className="flex flex-none gap-2">
            <button type="button" onClick={() => setConfirmQuitter(false)} className="rk-btn-3">
              Annuler
            </button>
            <button type="button" data-testid="quitter-quand-meme" onClick={onExit} className="rk-btn-3 text-rk-accent-txt">
              Quitter quand meme
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
