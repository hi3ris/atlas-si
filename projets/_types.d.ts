// Types des fichiers projets/*.js (aide à la saisie dans VS Code : chaque fichier commence par
// « // @ts-check » et une référence à ce fichier). Non chargé par le navigateur.

type StatutFlux = 'ferme' | 'demande' | 'a-confirmer' | 'a-definir' | 'optionnel' | 'prevu';

interface Tier { c: string; n: string }
interface Noeud { id: string; l: string; s: string; t: string; x: number; y: number; w?: number; h?: number; /** identifiant PHYS de l'équipement qui héberge ce composant */ hote?: string }
interface Flux {
  s: string; t: string; c: string; p: string; r: string;
  oidc?: 1 | true;
  /** protocole affiché dans la matrice calculée (défaut : TCP) */ proto?: string;
  /** @deprecated préférer statut:'ferme' */ ferme?: 1 | true;
  statut?: StatutFlux;
  /** points de passage [x, y] pour contourner des composants */ via?: [number, number][];
  /** false = flux volontairement absent de la matrice (pas d'avertissement) */ mx?: false;
  /** identifiant FWRULES du pare-feu traversé */ fw?: string;
}
interface Fiche { role?: string; ports?: string; flux?: string; note?: string }
interface Filtre { f: string; label: string; color?: string; cats?: string[]; flag?: string }
interface Etape { e: string[]; d: string; /** identifiants des cartes mises en alerte à cette étape */ n?: string[]; /** horodatage ISO UTC : la simulation respecte alors les écarts réels (compressés) */ t?: string }
interface Scenario { name: string; icon: string; steps: Etape[] }
interface Couche { tier?: string; title?: string; groups?: { n: string; ids: string[] }[]; fw?: string; sub?: string }
interface Serveur { tier: string; name: string; sub: string; rows: [string, string][]; local?: string[];
  /** type d'équipement : choisit la façade dessinée dans la baie */ type?: 'serveur' | 'switch' | 'parefeu' | 'routeur' | 'stockage' | 'hsm' | 'brassage' | 'passecables' | 'autre';
  /** nombre de ports réseau (switch, brassage) ; sert à signaler qu'il n'y a plus de port libre */ ports?: number;
  /** baie (id de BAIES), unité basse occupée, hauteur en U (1 par défaut). Sans position : rangé automatiquement de haut en bas. */ baie?: string; position?: number; u?: number;
  modele?: string; /** cages SFP+ d'un switch */ sfp?: number; /** cartes réseau d'un serveur */ nic?: number; /** ports nommés d'un pare-feu */ interfaces?: string[];
  /** ports en erreur ou désactivés, par identifiant de port */ etatPorts?: Record<string, 'off' | 'erreur'> }
interface Baie { id: string; nom: string; /** unité la plus haute (42 par défaut) */ haut?: number; bas?: number; salle?: string }
/** Câble (physLayout.liens, k: 'cable') : pa et pb sont des identifiants de port ('eth0', 'sfp1', '3') ; un numéro reste accepté.
 *  type : 'cuivre' (défaut), 'fibre' ou 'admin' ; longueur facultative. */
interface RegleFW { name: string; sub: string; segs: { h: string; rules: string[] }[]; note?: string }

interface Projet {
  slug: string; nom: string; titre: string; sousTitre: string;
  statut?: 'production' | 'cible' | 'archive'; maj?: string; sources?: string[]; ecarts?: (string | { t: string; clos?: boolean })[];
  diffusion?: string;
  /** Pages de partage à générer (tools/partage.mjs). 'timeline' : page autonome /partage/<slug>/ limitée au scénario rejeu, ouverte par un mot de passe propre (PARTAGE_<SLUG>_PASSWORD). */
  partage?: Array<'timeline'>;
  view: { w: number; h: number };
  filtres: Filtre[]; accentLabel?: string;
  TIER: Record<string, Tier>; N: Noeud[]; E: Flux[]; D: Record<string, Fiche>;
  BANDS: { t: string; y0: number; y1: number }[];
  FW: { n: string; y: number; sub: string }[];
  SCN: Record<string, Scenario>;
  caption?: string;
  ARCH: Couche[];
  PHYS: Record<string, Serveur>;
  FWRULES: Record<string, RegleFW>;
  physLayout: { viewBox: string; S: Record<string, { cx: number; cy: number; w: number; h: number }>; FB: { id: string; y: number; t: string; x?: number }[]; liens: { a: string; b: string; k: 'pair' | 'down' | 'adm' | 'cable'; /** câble : port côté a et côté b (numéros à partir de 1) */ pa?: number; pb?: number; note?: string }[] };
  matrixFile?: string;
  /** Zooms : l'intérieur d'un nœud, affiché à l'adresse #<slug>~<id du nœud>. Mêmes champs qu'un projet (N, E, D, SCN…), plus lib (nom affiché) et voisins (nœud du zoom → nœud du projet). */
  zooms?: Record<string, Partial<Projet> & { lib?: string; voisins?: Record<string, string> }>;
  /** Matrice sous forme de données (import d'un tableur) : lignes [port, protocole, source, destination, usage]. */
  matrice?: { sections: { titre: string; lignes: string[][] }[] };
  /** Facultatif : sans cette fonction, la matrice est calculée à partir des flux. */
  matrix?: (h: { mrow: (c: string[]) => string; mxSec: (titre: string, lignes: string[][]) => string; MXL: string; MXB: string }) => string;
}

interface Window { PROJETS: Projet[] }
