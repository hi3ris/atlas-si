# Handover — Refonte de l'interface d'Atlas

> Pour Claude Code. Lire ce fichier en entier avant de toucher au code.

## 1. Contexte

Atlas = éditeur web d'architecture SI (flux, architecture logique/physique, matrice, simulations). Open source AGPL-3.0, interface en français.
Retour utilisateur : « l'UX est un peu bizarre ». Une refonte a été maquettée ; ce lot de fichiers est la référence à implémenter.

- Canevas de maquettes (propriétaire seulement) : https://claude.ai/artifact/Qv5NsXtaVhYaUDoVDY8N19
- Système de design (propriétaire seulement) : https://claude.ai/artifact/HRtMgZXy9wDzvBWWeCrKd3
- Ce dossier contient tout ce qu'il faut sans y accéder.

## 2. Contenu de `docs/refonte-ui/`

| Fichier | Rôle |
|---|---|
| `HANDOVER.md` | Ce document : décisions, plan par lots, critères d'acceptation |
| `atlas.css` | **Source de vérité des tokens** (clair + sombre) et des composants (boutons, champs, pastilles, segmenté, cartes du schéma, bandes de couches). Polices pointées sur `/fonts/*.woff2` déjà présentes dans le dépôt |
| `logo/` | **Logo officiel** : `atlas-logo*.svg` (lockups), `atlas-icone*.svg` + PNG 512/192/180/32/16, `favicon.svg`, monochromes, `planche.png` (aperçu). Mot vectorisé, aucune police requise |
| `maquettes/*.dc.html` | Maquettes des écrans. Format d'un outil de design : lire le **balisage et les styles inline**, ignorer `support.js`, `<x-dc>`, `<helmet>`, `<sc-for>`/`<sc-if>`, `{{…}}` et le bloc `data-dc-script` (données de démo). Les icônes SVG inline sont réutilisables telles quelles |

Correspondance maquettes :

1. `Main.dc.html` — diagramme en consultation (+ lecteur de simulation via la variable `sim`)
2. `Edition.dc.html` — diagramme en modification (rail d'outils, sélection multiple, poignées légendées, création de lien, renommage sur place)
3. `Structure.dc.html` — architecture d'écran + table « où vont les 18 boutons » + menu « ⋯ »
4. `Inspecteur.dc.html` — Inspecteur carte / lien / équipement (ports, câbles)
5. `Simulation.dc.html` — éditeur de simulation (étapes datées, liens allumés, chronologie)
6. `Projets.dc.html` — Mes projets
7. `Partage.dc.html` — dialogue de partage (onglets Membres / Liens publics)
8. `PremierUsage.dc.html` — parcours premier usage + états vides
9. `Systeme.dc.html` — système de design (couleurs, typo, boutons, champs, cartes, icônes d'équipement)

## 3. Contraintes non négociables

- HTML, CSS, JS simples. **Aucun framework**, aucune dépendance front ajoutée.
- **Aucune ressource tierce** : polices dans `/fonts`, icônes en SVG inline ou sprite local.
- Schéma en SVG, cartes rangées en couches horizontales (inchangé).
- Thème clair par défaut obligatoire, sombre en option.
- Accessibilité : tout au clavier, focus visible, contraste ≥ 4.5:1, **aucune info portée par la seule couleur** (catégories de flux = couleur + motif de trait).
- Textes en français, phrases courtes.
- Tablette : lecture utilisable (cibles ≥ 44 px, barres qui passent à la ligne).
- Ne pas casser : `npm test`, `npm run valider`, `tests/smoke.mjs`, `tests/serveur.e2e.mjs`.

## 4. Décisions de design

**Tokens** — voir `atlas.css`. Attention : l'app actuelle est sombre par défaut (`:root`) avec `body.light`. La cible inverse : **clair par défaut**, classe `dark` pour le sombre. Garder les noms existants (`--bg`, `--line`, `--text`, `--muted`, `--accent`, `--internet`, `--edge`, `--app`, `--data`, `--ad`, `--fw`, `--sel`…) et ajouter `--surface`, `--surface2`, `--line2`, `--primary`, `--primary-soft`, `--on-primary`, `--accent-soft`, `--ok/--warn/--danger` (+ `-soft`).

- **Une seule couleur d'action** : `--primary` (bleu). Un seul bouton principal par zone.
- **Ocre (`--accent`)** réservé à la simulation (éléments allumés) et à l'attention.
- **Typo** : Plus Jakarta Sans = titres ; IBM Plex Sans = texte **et boutons** ; JetBrains Mono = **valeurs techniques uniquement** (ports, IP, dates, identifiants). Fin du mono sur les boutons.
- **Catégories de flux** : Entrant plein · Admin tirets 5/3 · Interne fin · Données tirets 9/3 · Services communs points · Attaque gros points ocre · Fermé croix rouge · Allumé épais ocre.
- **Cartes** : rayon 10, bordure 1 px, ombre légère ; la couche est portée par la couleur de l'icône + le libellé de bande (plus de liseré coloré). États : survol (édition), sélectionnée (contour bleu décalé), allumée (halo ocre), atténuée (opacité .4), externe (bordure tiretée), avec intérieur (loupe + nombre), avec vigilance (badge).

## 5. Architecture d'écran cible

Quatre barres → deux.

**Barre d'application (56 px)** : logo · fil d'Ariane `Projets › Projet › Diagramme ▾ › Zone` (chaque segment cliquable ; le sélecteur de diagramme remplace `#projSel`) · pastille statut (`#pbadge`) · segmenté **Flux | Architecture | Matrice** au centre (remplace `#tabbar`) · Recherche (`Ctrl K`) · Historique (icône) · Partager · **Modifier** (principal) · `⋯` · avatar (Comptes, thème, Déconnexion).

**Barre de contexte (48 px)** : filtres de catégories (pastilles avec motif de trait) + statut · « Simuler un flux ▾ » à droite (remplace `#scnbar`). Masquée en modification.

**Canevas** : contrôles de zoom en bas à gauche (−, %, +, Ajuster), minicarte en bas à droite, lecteur de simulation flottant en bas au centre.

**Inspecteur** : 340 px à droite, repliable (croix + touche `I`).

**Échap** remonte d'un niveau : sélection → zone → diagramme. L'URL reflète projet/diagramme/vue/zone.

### Où vont les boutons actuels

| Actuel (id) | Cible |
|---|---|
| `#q` recherche | Barre d'application, `Ctrl K` |
| `#btnRetour` | Fil d'Ariane + Échap + « Revenir à la vue d'ensemble » dans les contrôles de zoom |
| `#btnPorts` | Interrupteur dans la Légende |
| `#btnFit` | Contrôles de zoom |
| `#btnPanel` | Croix de l'Inspecteur + touche `I` |
| `#btnPng`, `#btnSvg`, `#btnJson` | Menu `⋯` › Exporter |
| `#btnImport`, `#btnModele` | Menu `⋯` (et premier usage) |
| `#btnPrint` | Menu `⋯` › Imprimer (`Ctrl P`) |
| `#btnReset` | Paramètres du projet |
| `#btnSuppr` | Paramètres du projet › Zone de danger (confirmation par saisie du nom) |
| `#outilsEdition` (Modifier, ＋ Composant, annuler, rétablir, Enregistrer, Quitter) | Mode modification : rail d'outils + annuler/rétablir + « Enregistrer une version » + « Terminer » |
| Partager (barre de session) | Barre d'application ; dialogue à onglets |
| Historique | Icône barre d'application + menu `⋯` |

## 6. Mode modification

- Signal visuel : liseré `--primary` 3 px en haut + barre teintée `--primary-soft` + pastille « Mode modification ».
- Droite de la barre : annuler, rétablir, état du brouillon (« Brouillon · N modifications »), « Enregistrer une version », **Terminer** (principal).
- Rail d'outils vertical à gauche : Sélection `V`, Déplacer `H`, Carte `C`, Lien `L`, Couche `B`, Texte `T`, Bibliothèque `+`.
- Poignées **légendées** au survol : « Ouvrir » (loupe), flèche bord droit + infobulle « Tirer vers une carte pour créer un lien », rond de milieu de trait + « Glisser pour plier ».
- Double-clic dans le vide : nouvelle carte (fantôme tireté en indice).
- Renommage sur place (double-clic sur le nom ; Entrée valide, Échap annule).
- Sélection multiple : `Maj` + clic et cadre de sélection ; barre flottante d'alignement (gauche, centre, haut, répartir, supprimer) ; Inspecteur « N cartes ».
- Barre d'aide en bas avec raccourcis.
- Un lecteur ne voit jamais « Modifier » mais « Lecture seule ».

## 7. Plan par lots (une PR par lot)

> Ordre conseillé. Chaque lot doit laisser l'app fonctionnelle et les tests verts.

**L0 — Tokens et polices**
Intégrer les variables d'`atlas.css` dans `index.html`, inverser le thème (clair par défaut, `.dark`), appliquer Plex sur les boutons, mono restreint.
✅ Aucune régression visuelle majeure ; contraste vérifié sur texte secondaire.

**L0 bis — Logo**
Copier `logo/favicon.svg` et les PNG dans un dossier servi (ex. `/assets/`), ajouter `<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">`, `apple-touch-icon` (180), et remplacer le pictogramme provisoire des maquettes par `atlas-icone.svg` (28 px) + mot « Atlas ». README du dépôt : `atlas-logo-signature.svg`.

**L1 — Barre d'application**
Fusionner barre de session + en-tête + `#tabbar` ; fil d'Ariane ; sélecteur de diagramme ; segmenté de vues ; menu `⋯` (contenu : voir `Structure.dc.html`) ; menu compte.
✅ Tous les anciens boutons accessibles ; navigation clavier complète des menus (flèches, Échap).

**L2 — Barre de contexte**
Filtres avec motif de trait, filtre statut, « Simuler un flux ▾ » qui remplace `#scnbar`.
✅ Légende lisible en niveaux de gris.

**L3 — Mode modification**
Liseré, barre teintée, rail d'outils, état du brouillon, Terminer ; masquer la barre de contexte.
✅ On ne peut pas confondre les deux modes sur une capture d'écran.

**L4 — Canevas**
Zoom/pan (molette = défilement, `Ctrl` + molette = zoom, espace + glisser, via `viewBox`), contrôles de zoom, minicarte, sélection multiple + cadre, alignement/répartition, grille magnétique 8 px, poignées légendées.
✅ Zoom centré sur le curseur ; performances OK sur le projet démo.

**L5 — Inspecteur**
Sections repliables avec résumé ; édition sur place, **suppression du bouton « Appliquer »** (enregistrement au blur dans le brouillon, annulable) ; vues carte, lien (catégorie, port/protocole, statut segmenté, tracé), équipement (face avant des ports, câbles). Voir `Inspecteur.dc.html`.
✅ Plus aucun formulaire long avec Appliquer.

**L6 — Simulation**
Lecteur flottant (précédent/lecture/suivant, titre d'étape, date, vitesse, chronologie) ; éditeur : liste des simulations, étapes réordonnables, liens allumés par clic sur le canevas, cartes en alerte, chronologie datée.
✅ Créer une simulation de 3 étapes sans quitter le canevas.

**L7 — Projets et partage**
Mes projets (grille, recherche, filtres Tous/Les miens/Partagés) ; dialogue de partage à onglets (Membres avec rôle, Liens publics avec expiration/portée/révocation) ; page Paramètres du projet (réinitialiser, supprimer).
✅ La suppression n'est plus dans le dialogue de partage.

**L8 — Premier usage et états vides**
Écran d'accueil vide (Importer / Modèle / Démo) ; **aperçu d'import** avant création (compteurs, colonnes reconnues, avertissements, fusion des doublons) — brancher sur `lib/import.js` ; trois repères au premier schéma ; états vides (Inspecteur, simulations, vue physique, recherche).
✅ Nouveau compte → schéma en moins de 2 minutes avec le modèle.

**L9 — Sombre et accessibilité**
Bascule de thème persistée ; passe a11y (rôles ARIA des onglets/menus/dialogues, focus piégé dans les dialogues, `aria-label` sur icônes seules, `aria-live` pour la simulation).

**L13 — Connexion, version SaaS** (remplace la « planche d'atlas » livrée en L10 ; voir `HANDOVER-accueil.md`)
Deux volets : formulaire à gauche, panneau de marque à droite (aperçu du produit, globe animé `globe.js`) ; variantes premier lancement et inscriptions ouvertes ; états erreur, trop d'essais, envoi.
✅ Tout au clavier ; animation coupée avec `prefers-reduced-motion` ; 1440, 1024, 390 px, clair et sombre.

**L14 — Mes projets, version SaaS** (remplace la « table des planches » livrée en L11 ; voir `HANDOVER-accueil.md`)
Barre latérale (filtres, Démarrer, Administration, compte), cartes avec globe tiré de l'identifiant du projet, badge de diffusion, vue liste en `<table>`, dialogue « Nouveau projet », renommage sur place (propriétaire), états vide / sans résultat / un seul / trente.
✅ Un renommage ne change pas la vignette ; recherche, filtres et tri fonctionnent ; 1440, 1024, 390 px.

**L12 — Architecture physique réaliste** (voir `HANDOVER-physique.md`)
Baie 19" avec façades réelles (`faces.js`) : switchs, routeur, pare-feu, serveurs, stockage, brassage ; câbles de port à port (cuivre, fibre, hors bande) ; LED d'état ; simulation = chemin physique allumé ; Inspecteur des ports et câbles.
✅ Chaque câble relie deux ports qui existent sur la façade ; états répétés en texte ; clignotement coupé avec `prefers-reduced-motion`.

## 8. Points d'attention

- **Le dépôt a des modifications non commitées** (`README.md`, `index.html`, `lib/editeur.js`, `tests/serveur.e2e.mjs`). Ne rien écraser : demander à l'utilisateur de commiter ou travailler sur une branche dédiée (`feat/refonte-ui-l0`…).
- Le code est en français (identifiants, commentaires) : garder cette convention.
- Données de démo : `projets/demo.js` (boutique en ligne fictive) — utilisée dans les maquettes.
- Les noms de projets/membres dans les maquettes (Réseau du siège, Afi Kodjo…) sont fictifs.

## 9. Prompt de démarrage suggéré

```
Lis docs/refonte-ui/HANDOVER.md, puis docs/refonte-ui/atlas.css et les maquettes concernées.
Commence par le lot L0 sur une branche feat/refonte-ui-l0. Ne touche pas aux modifications
non commitées sans me demander. Présente-moi ton plan pour L0 avant d'écrire du code.
```
