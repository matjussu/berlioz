// Le vrai terminal de l'agent, tel quel. Le service le garde : cette vue s'y
// attache, reçoit son tampon, puis suit ce qu'il écrit. La fermer n'arrête rien.

import { type ClipboardEvent, forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Terminal as Xterm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { ClientService, Liaison } from "./client";
import { effacer, saisiePorte } from "./saisie";

const POLICE = '"Space Mono", monospace';
const CORPS = 12.5;
const DELAI_TAILLE = 120;
const DELAI_ECHO = 400;
const MAC = /^Mac/.test(navigator.platform);
/** La taille que le service accepte (contrat, section 12) : au-delà de 16 Mio, la liaison se coupe sans réponse. */
const IMAGE_MAX = 10 << 20;
const TROP_GROSSE = "This image is too big: Berlioz takes up to 10 MB. Make it smaller, then paste it again.";

const enBase64 = (fichier: File) =>
  new Promise<string>((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(String(lecteur.result).replace(/^[^,]*,/, ""));
    lecteur.onerror = () => rejeter(new Error("This image can't be read. Copy it again, then paste it."));
    lecteur.readAsDataURL(fichier);
  });

/** Dans la fenêtre native seulement : le PNG du presse-papiers en base64, null s'il n'y en a pas, ou une phrase en refus. */
const lireImage = () => {
  const coque = (window as { __TAURI_INTERNALS__?: { invoke: (commande: string) => Promise<string | null> } }).__TAURI_INTERNALS__;
  return coque && !MAC ? () => coque.invoke("lire_image") : null;
};

/** Le texte d'une copie OSC 52 (« c;<base64> »). Rien pour une lecture (« ? »), un vide ou un base64 invalide. */
function texteCopie(donnees: string): string {
  try {
    const octets = Uint8Array.from(atob(donnees.slice(donnees.indexOf(";") + 1)), (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return "";
  }
}

export type PriseTerminal = {
  prendreLaMain: () => void;
  /** Tape une commande et la valide si la ligne de saisie ne porte qu'elle. */
  commander: (commande: string) => Promise<boolean>;
};

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const Terminal = forwardRef<
  PriseTerminal,
  {
    nom: string;
    client: ClientService;
    liaison: Liaison;
    /** Faux : l'utilisateur parcourt les onglets aux flèches, le terminal ne prend pas le focus en arrivant. */
    prendre: () => boolean;
    /** Ce qu'il faut dire sous le terminal ; null quand il n'y a plus rien à dire. */
    onAvis: (avis: string | null) => void;
  }
>(function Terminal({ nom, client, liaison, prendre, onAvis }, ref) {
  const refBoite = useRef<HTMLDivElement>(null);
  const refTerm = useRef<Xterm | null>(null);
  const refFit = useRef<FitAddon | null>(null);
  const [pret, setPret] = useState(false);
  /** Le terminal déjà attaché une fois : le retour de la liaison ne lui rend pas la main d'office. */
  const refVu = useRef<Xterm | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [colle, setColle] = useState(false);
  const refColle = useRef(false);
  const refPrendre = useRef(prendre);
  refPrendre.current = prendre;

  // Le terminal naît une fois les fontes là : xterm mesure sa cellule à
  // l'ouverture, une fonte arrivée après fausserait la grille.
  useEffect(() => {
    let vivant = true;
    const term = new Xterm({
      fontFamily: POLICE,
      fontSize: CORPS,
      lineHeight: 1.08,
      fontWeight: 400,
      fontWeightBold: 700,
      cursorBlink: false,
      minimumContrastRatio: 4.5,
      scrollback: 10_000,
      // Quand l'agent prend la souris, Maj force la sélection, sauf sur Mac où xterm attend Option, et ce réglage.
      macOptionClickForcesSelection: true,
      theme: {
        background: "#171614",
        foreground: "#ECECE8",
        cursor: "#FF4A00",
        cursorAccent: "#171614",
        selectionBackground: "#423E37",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    // Trois touches qu'un terminal de bureau règle lui-même et pas xterm.js : Maj+Entrée
    // (sinon confondue avec Entrée, donc le message part), la copie et le collage.
    // Et F6, qui en sort : Tab et Échap appartiennent à Claude Code.
    term.attachCustomKeyEventHandler((e) => {
      if (e.key === "F6") return false;
      const nouvelleLigne = e.key === "Enter" && e.shiftKey && !e.ctrlKey && !e.altKey;
      const copie = e.code === "KeyC" && e.ctrlKey && e.shiftKey && term.hasSelection();
      // Au navigateur de coller : xterm enverrait la touche à la place. Sur Mac on colle par Cmd+V.
      if (!MAC && e.code === "KeyV" && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) return false;
      if (!nouvelleLigne && !copie) return true;
      e.preventDefault();
      if (e.type === "keydown" && nouvelleLigne) term.input("\x1b\r");
      if (e.type === "keydown" && copie) void navigator.clipboard.writeText(term.getSelection());
      return false;
    });
    void Promise.all([
      document.fonts.load(`400 ${CORPS}px "Space Mono"`),
      document.fonts.load(`700 ${CORPS}px "Space Mono"`),
    ]).finally(() => {
      if (!vivant || !refBoite.current) return;
      term.open(refBoite.current);
      if (term.textarea) {
        term.textarea.setAttribute("aria-label", `Terminal of ${nom}. F6 to leave it.`);
        // Hors du parcours de Tab, qu'il ne rendrait pas : on y entre par F6, par son onglet ou d'un clic.
        term.textarea.tabIndex = -1;
      }
      fit.fit();
      refTerm.current = term;
      refFit.current = fit;
      setPret(true);
    });
    return () => {
      vivant = false;
      refTerm.current = null;
      refFit.current = null;
      setPret(false);
      term.dispose();
    };
  }, [nom]);

  // L'attache suit la liaison : une coupure la perd, le retour la refait.
  useEffect(() => {
    const term = refTerm.current;
    if (!pret || !term || liaison !== "branche") return;
    let vivant = true;
    // Muet tant que le tampon n'est pas rejoué : il contient d'anciennes
    // questions au terminal (position, couleurs) auxquelles xterm répondrait,
    // et ces réponses seraient tapées dans la saisie de l'agent.
    let ecoute = false;
    let attache = false;

    // Sans accès à l'écran, Claude Code confie sa copie au terminal (OSC 52). En écriture seulement : un
    // agent ne lit pas le presse-papiers. Ni au rejeu du tampon, ni quand l'utilisateur est ailleurs.
    const copie = term.parser.registerOscHandler(52, (donnees) => {
      const texte = ecoute && document.hasFocus() ? texteCopie(donnees) : "";
      if (texte) navigator.clipboard.writeText(texte).catch(() => {});
      return true;
    });

    const finSortie = client.ecouter(({ event, params }) => {
      if (attache && event === "terminal.sortie" && params.nom === nom) {
        term.write(String(params.donnees));
      }
    });
    const frappe = term.onData((donnees) => {
      // Entrée ferait partir le message sans l'image qui arrive.
      if (refColle.current && donnees === "\r") return;
      if (ecoute) client.demander("terminal.frappe", { nom, donnees }).catch(() => {});
    });

    client
      .demander<{ tampon: string }>("terminal.attacher", {
        nom,
        colonnes: term.cols,
        lignes: term.rows,
      })
      .then(({ tampon }) => {
        if (!vivant) return;
        setErreur(null);
        term.reset();
        attache = true;
        term.write(tampon, () => {
          // xterm écrit plus tard : la fiche a pu se fermer entre-temps, et son terminal avec.
          if (!vivant) return;
          ecoute = true;
          term.scrollToBottom();
          if (refVu.current !== term && refPrendre.current()) term.focus();
          refVu.current = term;
        });
      })
      .catch((e: Error) => vivant && setErreur(e.message));

    return () => {
      vivant = false;
      frappe.dispose();
      copie.dispose();
      finSortie();
      client.demander("terminal.detacher", { nom }).catch(() => {});
    };
  }, [pret, nom, client, liaison]);

  // La grille suit la place qu'on lui laisse, même coupée du service : le bandeau d'une coupure la resserre.
  useEffect(() => {
    const term = refTerm.current;
    const boite = refBoite.current;
    if (!pret || !term || !boite) return;
    let minuterie: number | undefined;
    const suivre = new ResizeObserver(() => {
      window.clearTimeout(minuterie);
      minuterie = window.setTimeout(() => {
        const avant = `${term.cols}x${term.rows}`;
        refFit.current?.fit();
        if (`${term.cols}x${term.rows}` === avant) return;
        client
          .demander("terminal.taille", { nom, colonnes: term.cols, lignes: term.rows })
          // Coupé, le service prendra la taille au retour, en s'attachant.
          .catch(() => {});
      }, DELAI_TAILLE);
    });
    suivre.observe(boite);
    return () => {
      window.clearTimeout(minuterie);
      suivre.disconnect();
    };
  }, [pret, nom, client]);

  useImperativeHandle(
    ref,
    () => ({
      prendreLaMain: () => refTerm.current?.focus(),
      async commander(commande) {
        const term = refTerm.current;
        if (!term) return false;
        const taper = (donnees: string) => client.demander("terminal.frappe", { nom, donnees });
        const ecran = () => {
          const b = term.buffer.active;
          return Array.from(
            { length: term.rows },
            (_, i) => b.getLine(b.baseY + i)?.translateToString(true) ?? "",
          );
        };
        term.scrollToBottom();
        term.focus();
        await taper(commande);
        await attendre(DELAI_ECHO);
        if (!saisiePorte(ecran(), commande)) {
          await taper(effacer(commande));
          return false;
        }
        await taper("\r");
        return true;
      },
    }),
    [client, nom],
  );

  /** Une image n'a pas de texte à coller : le service la range et la pose dans la saisie de l'agent. */
  const collerImage = async (e: ClipboardEvent) => {
    const image = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    // Sous Linux, la fenêtre native colle une image sans rien en dire, pas même un type : elle se demande à la coque.
    const lire = image ? () => enBase64(image) : e.clipboardData.types.length ? null : lireImage();
    if (e.clipboardData.getData("text/plain") || !lire) return;
    e.preventDefault();
    e.stopPropagation();
    if (refColle.current) return;
    if (image && image.size > IMAGE_MAX) return onAvis(TROP_GROSSE);
    onAvis(null);
    refColle.current = true;
    setColle(true);
    try {
      const base64 = await lire();
      if (base64) await client.demander("image.coller", { nom, base64 });
    } catch (e) {
      onAvis(e instanceof Error ? e.message : String(e));
    }
    refColle.current = false;
    setColle(false);
  };

  return (
    <div className="v2-terminal" data-surface="terminal" onPasteCapture={collerImage}>
      {colle && <p role="status" className="v2-terminal-colle">Pasting the image…</p>}
      {erreur && <p className="v2-terminal-erreur">The terminal isn't available. {erreur}</p>}
      <div ref={refBoite} className="v2-terminal-boite" />
    </div>
  );
});
