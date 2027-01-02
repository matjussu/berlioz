// Le client du service : enveloppe et méthodes de la section 12 du contrat.
// Aucune dépendance au DOM : la prise (WebSocket) est fournie, donc testable par node.

import type { Evenement } from "./types.ts";

export type Prise = {
  send(texte: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
};

export type Liaison = "connexion" | "branche" | "coupe";

type Attente = {
  resoudre: (v: unknown) => void;
  rejeter: (e: Error) => void;
  minuterie: ReturnType<typeof setTimeout>;
};

type Options = {
  /** Relu à chaque essai : le jeton change quand le service redémarre. */
  adresse: () => Promise<string>;
  creer: (adresse: string) => Prise;
  delais?: number[];
  delaiReponse?: number;
  delaiOuverture?: number;
  /** Un essai n'a pas abouti, la liaison n'étant pas établie. */
  surEchec?: () => void;
};

const DELAIS = [300, 800, 2000, 4000];
const DELAI_REPONSE = 30_000;
/** Un autre programme peut tenir le port sans jamais répondre. */
const DELAI_OUVERTURE = 5_000;
/** Lire une phrase ou essayer une boîte : le service se donne lui-même jusqu'à une minute. */
export const DELAI_LONG = 90_000;

function messageErreur(e: unknown): string {
  if (typeof e === "string") return e;
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" ? m : "Berlioz refused, without saying why. Try again.";
}

export class ClientService {
  liaison: Liaison = "connexion";
  private options: Options;
  private prise: Prise | null = null;
  private suivant = 1;
  private echecs = 0;
  private arrete = true;
  /** Un arrêt suivi d'un départ pendant qu'on lit l'adresse : l'ancien essai se tait. */
  private tour = 0;
  private essai: ReturnType<typeof setTimeout> | null = null;
  private patience: ReturnType<typeof setTimeout> | undefined;
  private attentes = new Map<number, Attente>();
  private surEvt = new Set<(e: Evenement) => void>();
  private surLiaison = new Set<(l: Liaison) => void>();

  constructor(options: Options) {
    this.options = options;
  }

  demarrer(): void {
    if (!this.arrete) return;
    this.arrete = false;
    void this.ouvrir();
  }

  arreter(): void {
    this.arrete = true;
    this.tour += 1;
    if (this.essai) clearTimeout(this.essai);
    this.essai = null;
    clearTimeout(this.patience);
    const p = this.prise;
    this.prise = null;
    p?.close();
    this.rejeterTout();
  }

  ecouter(fn: (e: Evenement) => void): () => void {
    this.surEvt.add(fn);
    return () => void this.surEvt.delete(fn);
  }

  suivreLiaison(fn: (l: Liaison) => void): () => void {
    this.surLiaison.add(fn);
    return () => void this.surLiaison.delete(fn);
  }

  demander<T = unknown>(method: string, params: Record<string, unknown> = {}, delai = this.options.delaiReponse ?? DELAI_REPONSE): Promise<T> {
    const prise = this.prise;
    if (!prise || this.liaison !== "branche") {
      return Promise.reject(new Error("Berlioz isn't answering. Try again in a moment."));
    }
    const id = this.suivant++;
    return new Promise<T>((resoudre, rejeter) => {
      const minuterie = setTimeout(() => {
        this.attentes.delete(id);
        rejeter(new Error("Berlioz took too long to answer. Try again."));
      }, delai);
      this.attentes.set(id, { resoudre: resoudre as (v: unknown) => void, rejeter, minuterie });
      prise.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Une réponse est attendue : recharger la page la perdrait. */
  get occupe(): boolean {
    return this.attentes.size > 0;
  }

  private poserLiaison(l: Liaison): void {
    if (this.liaison === l) return;
    this.liaison = l;
    for (const fn of this.surLiaison) fn(l);
  }

  private async ouvrir(): Promise<void> {
    const tour = this.tour;
    let prise: Prise;
    try {
      const adresse = await this.options.adresse();
      if (tour !== this.tour) return;
      prise = this.options.creer(adresse);
    } catch {
      if (tour === this.tour) this.perdue(null);
      return;
    }
    this.prise = prise;
    this.patience = setTimeout(() => {
      this.perdue(prise);
      prise.close();
    }, this.options.delaiOuverture ?? DELAI_OUVERTURE);
    prise.onopen = () => {
      if (this.prise !== prise) return;
      clearTimeout(this.patience);
      this.echecs = 0;
      this.poserLiaison("branche");
    };
    prise.onmessage = (e) => {
      if (this.prise === prise) this.recevoir(e.data);
    };
    prise.onerror = () => {};
    prise.onclose = () => this.perdue(prise);
  }

  private perdue(prise: Prise | null): void {
    if (this.arrete || this.prise !== prise) return;
    clearTimeout(this.patience);
    this.prise = null;
    this.rejeterTout();
    if (this.liaison !== "branche") this.options.surEchec?.();
    this.poserLiaison("coupe");
    const delais = this.options.delais ?? DELAIS;
    const attente = delais[Math.min(this.echecs, delais.length - 1)];
    this.echecs += 1;
    this.essai = setTimeout(() => {
      this.essai = null;
      if (!this.arrete) void this.ouvrir();
    }, attente);
  }

  private rejeterTout(): void {
    for (const a of this.attentes.values()) {
      clearTimeout(a.minuterie);
      a.rejeter(new Error("The connection to Berlioz was lost. Try again once it is back."));
    }
    this.attentes.clear();
  }

  private recevoir(brut: unknown): void {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(String(brut));
    } catch {
      return;
    }
    if (typeof m.event === "string") {
      const evt = { event: m.event, params: (m.params ?? {}) as Record<string, unknown> };
      for (const fn of this.surEvt) fn(evt);
      return;
    }
    const a = this.attentes.get(m.id as number);
    if (!a) return;
    this.attentes.delete(m.id as number);
    clearTimeout(a.minuterie);
    if (m.ok === true) a.resoudre(m.result);
    else a.rejeter(new Error(messageErreur(m.error)));
  }
}
