# Handover — Architecture physique : vraies façades, vrais câbles

> Remplace la vue physique actuelle (`construirePhysique()` dans `index.html`, icônes isométriques de `lib/assets.js`, câbles entre boîtes). Lot **L12** du plan.

## Fichiers

| Fichier | Rôle |
|---|---|
| `faces.js` | **Moteur de dessin** des façades 19" et des câbles, sans dépendance (navigateur et Node). À copier dans `lib/` |
| `maquettes/Physique.dc.html` | Écran Architecture › Physique. Propriétés : `face` (`cablage`, `avant`), `cables` (`selection`, `tous`, `aucun`), `selection` (`swc`, `swd`, `fw`, `rt`, `web`, `db`, `nas`), `simulation`, `sombre` |
| `atlas-physique.css` | Ajouts isolés : LED qui clignotent, câbles allumés, zones cliquables, lignes de l'Inspecteur |
| `maquettes/rendus/physique-*.png` | Captures |

## Ce que ça change

Avant : des boîtes avec une petite icône isométrique, des courbes entre boîtes et « p3 » écrit au bout.
Après : **une baie 19 pouces** (unités numérotées 42 → 24) où chaque équipement est **dessiné comme le vrai** :

| Type (`PHYS.type`) | Façade dessinée |
|---|---|
| `switch` | 24 ou 48 ports RJ45 par paires haut/bas, LED par port, cages SFP+, LED SYS/PWR |
| `brassage` | panneau de brassage 24 prises numérotées |
| `routeur` | WAN 0/1, LAN 1-4, SFP, console |
| `parefeu` | ports nommés (WAN, DMZ, LAN…), HA, MGMT, petit écran d'état |
| `serveur` | face avant : baies de disques, bouton ; face câblage : eth0…ethN, BMC, deux alimentations |
| `stockage` | face avant : 12 baies 3,5" ; face câblage : deux contrôleurs (SFP+, gestion) |
| `hsm` | lecteur de carte, deux ports |
| `passecables`, `vide` | organiseur 1U, obturateur |

- **Câbles = cordons de brassage** d'un port précis à un port précis. Couleur **et** motif : cuivre bleu plein, fibre jaune tiretée, hors bande gris pointillé.
- **États de port** (LED) : relié (vert), trafic (ambre clignotant), erreur (rouge + croix), désactivé (croix grise), libre (éteint). La croix évite que la couleur porte seule l'information ; l'Inspecteur le dit en texte.
- **Câbles affichés** : Sélection (ceux de l'équipement choisi, par défaut, lisible), Tous, Aucun.
- **Face** : Câblage (côté ports réseau : switchs de face, serveurs de dos) ou Face avant (disques).
- **Simulation** : le flux logique rejoué devient un **chemin physique** : seuls ses câbles s'allument (ocre), les LED des ports traversés clignotent, l'Inspecteur liste les sauts dans l'ordre (pp-a1 Prise 1 → rt-01 WAN 0 → fw-01 WAN → … → api-01 eth0).
- **Inspecteur** d'un équipement : type, modèle, position (« Baie A · U31–U32 · 2U »), état, compteurs Reliés / Libres, alerte (port en erreur ou désactivé), liste des câbles (port local → équipement et port distants, type).
- Les façades gardent des **couleurs physiques fixes** (anthracite, oreilles alu) dans les deux thèmes : un switch reste un switch.

## API de `faces.js`

```js
AtlasFaces.dessiner(eq, { face: 'cablage' | 'avant', etat: { '3': 'actif', '12': 'erreur' } })
// → { svg, w, h, u, ports: { '3': { x, y, label: 'Gi0/3', cote: 'haut' | 'bas' } } }
AtlasFaces.baie({ nom, haut: 42, bas: 24, equipements: [{ id, type, nom, modele, position, u, ports, sfp, nic, etat }] }, { face })
// → { svg, w, h, places: { id: { y, h, ports: { … en coordonnées de la baie } } } }
AtlasFaces.cable(A, B, couloir, 'gauche' | 'droite')   // → attribut d d'un <path>
AtlasFaces.U   // 34 px par unité · AtlasFaces.L  // 600 px de large
```

Identifiants de ports : switch `1`…`48`, `sfp1`… ; routeur `wan0 wan1 lan1…lan4 sfp1 console` ; pare-feu `wan dmz lan1…lan4 ha mgmt` (ou `eq.interfaces`) ; serveur `eth0…`, `bmc` ; stockage `c1p1 c1p2 c2p1 c2p2 c1mgmt c2mgmt` ; brassage `1`…`24` ; hsm `eth0 eth1`.

## Modèle de données à étendre (`projets/_types.d.ts`)

```ts
interface Serveur {            // PHYS
  …existant…
  type?: 'serveur' | 'switch' | 'parefeu' | 'routeur' | 'stockage' | 'hsm' | 'brassage' | 'passecables' | 'autre';
  baie?: string;               // id de baie
  position?: number;           // unité basse (U)
  u?: number;                  // hauteur en U (défaut 1)
  modele?: string;
  ports?: number; sfp?: number; nic?: number; interfaces?: string[];
  etatPorts?: Record<string, 'off' | 'erreur'>;
}
interface Baie { id: string; nom: string; haut: number; bas?: number; salle?: string }
// physLayout.liens, k: 'cable' : pa / pb deviennent des identifiants de port (string) : 'sfp1', 'eth0'…
// nouveau champ : type: 'cuivre' | 'fibre' | 'admin', longueur?: string
```

Rétrocompatibilité : un `pa` numérique reste accepté (port `String(n)`). Un équipement sans `position` est rangé automatiquement de haut en bas.

## Classeur « modèle à remplir »

Ajouter deux onglets : **Baies** (id, nom, salle, hauteur) et **Câblage** (équipement A, port A, équipement B, port B, type, longueur). `lib/import.js` vérifie que chaque port existe sur la façade du type choisi et signale les ports utilisés deux fois.

## Accessibilité

- La baie est un dessin (`aria-hidden`) ; chaque équipement a une **zone cliquable** `<button>` avec `aria-label` « web-01, Serveur, U35 » et `aria-pressed`.
- Tout ce que montrent les LED est **répété en texte** dans l'Inspecteur.
- Clignotement des LED coupé avec `prefers-reduced-motion`.
- Clavier : flèches haut/bas pour passer d'un équipement à l'autre dans la baie (à implémenter).

## Plus tard (hors lot)

- **Plusieurs baies** côte à côte et **vue Topologie** (façades réduites placées librement, câbles inter-baies).
- Glisser d'un port vers un autre en mode modification pour tirer un câble (bulle « Gi0/7 → db-01 eth0 · cuivre »).
- Face arrière complète des switchs (alimentations, ventilation).
