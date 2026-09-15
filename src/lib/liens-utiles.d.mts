export interface LienUtile {
  id: string;
  nom: string;
  url: string;
  icone: string;
  provisoire?: boolean;
}

export declare const LIENS_UTILES: readonly LienUtile[];
