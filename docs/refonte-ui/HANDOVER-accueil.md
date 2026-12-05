# Handover — Connexion et « Mes projets » (version SaaS)

> Complète `HANDOVER.md` (lots **L13** et **L14**). Remplace la version « planche d'atlas » déjà intégrée en L10 et L11, archivée dans `maquettes/archive/planche/` (maquettes, CSS, captures). Réutiliser `lib/globe.js` existant ; retirer `.plate`, `.cartouche`, `.stamp` et la bande graduée une fois la version SaaS en place.

## Fichiers

| Fichier | Rôle |
|---|---|
| `maquettes/Connexion.dc.html` | Connexion. Propriétés dans l'adresse : `etat` (`connexion`, `inscription`, `premier`, `erreur`, `essais`, `envoi`), `ouvertes`, `accroche`, `sombre`, `animation` |
| `maquettes/Projets.dc.html` | Mes projets. `etat` (`liste`, `vide`, `aucun-resultat`, `un-seul`, `trente`), `vue` (`auto`, `cartes`, `liste`), `dialogue`, `renommer`, `menuCompte`, `admin`, `sombre` |
| `atlas-accueil.css` | **Ajouts isolés** à coller à la fin de `atlas.css` (bloc « AJOUTS — Accueil · version SaaS ») |
| `globe.js` | Globe orthographique (graticule, arcs, coordonnées tirées d'un identifiant), sans dépendance |
| `maquettes/rendus/connexion-*.png`, `projets-*.png` | Captures : tous les états, clair et sombre, 1440 / 1024 / 390 px |

## L'idée : un SaaS sobre, avec un clin d'œil cartographique

Look produit (surfaces douces, rayons de 10 à 16 px, barre latérale, aperçu du produit). L'identité Atlas tient en trois détails : **graticule en filigrane**, **coordonnées en chasse fixe**, **globe dans la vignette de chaque projet**.

## Connexion

- **Deux volets.** À gauche, le formulaire (logo, titre, champs de 42 px, bouton de 44 px). À droite, un **panneau de marque** encre (`--brand-panel`) : accroche, phrase, **aperçu du produit** (un schéma en couches avec une étape de simulation allumée, une fiche de l'Inspecteur), trois atouts (Import, Simulation, Partage), globe au trait qui tourne lentement derrière.
- Accroche par défaut « **Votre SI, cartographié.** » ; variantes « Cartographiez votre système d'information. », « Chaque flux a sa place sur la carte. ».
- Titre « Connectez-vous à Atlas » / « Créez votre compte ». Pied : « Atlas 0.1 · logiciel libre (AGPL-3.0) » et coordonnées.
- Premier lancement, inscriptions ouvertes, erreur, trop d'essais, envoi : mêmes règles que la note précédente (bandeau `role="alert"`, message générique, champs désactivés pendant l'attente, `aria-busy`, annonce `role="status"`). Ni mot de passe oublié, ni connexion par un tiers.
- **Adaptatif** : sous 1100 px le panneau se resserre ; **sous 860 px il disparaît**, le formulaire prend toute la largeur.

## Mes projets

- **Barre latérale** (248 px) : logo ; section **Projets** = les filtres (Tous les projets, Les miens, Partagés avec moi, avec leur nombre) ; **Démarrer** : Importer une matrice, Télécharger le modèle ; **Administration** : Comptes (administrateur seulement) ; carte du compte en bas (avatar, nom, e-mail, menu « ⋯ » : Administrateur, Thème sombre, Se déconnecter).
- **En-tête** : « Mes projets », compteur, « Importer une matrice » (secondaire, aide « Fichier Excel ou CSV. ») et **« Nouveau projet »** (principal).
- **Outils** : recherche (avec `Ctrl K`), tri, bascule Cartes / Liste.
- **Carte de projet** : couverture (trame de points, numéro, globe centré sur les coordonnées du projet, coordonnées, **badge de diffusion** avec cadenas), nom, description sur deux lignes, pastilles (diagrammes, date), pied : avatars des membres (+N au-delà de 3), rôle, menu « ⋯ » (propriétaire seulement : Renommer sur place, Paramètres du projet).
- **Vue liste** (par défaut au-delà de 12 projets) : Projet (numéro, nom, coordonnées), Rôle, Diagrammes, Membres, Diffusion, Modifié. Sous 1100 px : Projet, Rôle, Modifié ; sous 560 px : Projet, Rôle.
- **Nouveau projet** : Nom, Description (160 caractères), Mention de diffusion (suggestions Diffusion restreinte, Confidentiel, Interne), aperçu du globe du futur projet.
- **États** : vide (« Créez votre premier projet » + trois tuiles, l'import marqué « Recommandé »), recherche sans résultat, un seul projet (tuile « Ajoutez un projet »), trente projets.
- **Adaptatif** : sous 900 px, la barre latérale devient une barre du haut (menu, logo, avatar) et les filtres un contrôle segmenté.

## Ajouts à atlas.css (`atlas-accueil.css`)

- **Tokens** (clair / sombre) : `--brand-ink`, `--brand-ocre`, `--brand-panel`, `--on-brand`, `--on-brand-muted`, `--graticule`, `--graticule-strong`, `--neatline`, `--dot`, `--radius-2xl`, `--shadow-card`, `--ring`.
- **Composants** : `.sr`, `.coord`, `.dotgrid`, `.globe` (+ `.limb .grat .grat-strong .route .node .node-hole`), `.auth` `.auth-form` `.auth-aside` `.feat`, `.mock` (aperçu produit), `.alert`, `.fld.lg`, `.btn.xl`, `.pw`, `.spin`, `.linkbtn`, `.app` `.side` `.side-link` `.side-sec` `.side-user` `.avatar` `.topbar` `.content`, `.pgrid` `.pcard` (`.cover` `.mono-n` `.pname` `.pdesc` `.pmeta` `.pfoot` `.pmenu`, `.pcard.add`), `.chipm`, `.avatars`, `.badge-dif`, `.plist`, `.menu`, `.dlg`.

## Points d'attention

1. **Requêtes de conteneur** : la racine `.at` porte `container-type: inline-size` ; `.auth` et `.app` en sont les enfants (un conteneur ne peut pas s'interroger lui-même).
2. **Coordonnées par identifiant**, pas par nom (`AtlasGlobe.coordonnees(projet.id)`) : un renommage ne doit pas changer le globe.
3. **Animation** du globe : arrêtée si `prefers-reduced-motion: reduce` ; le panneau de marque est `aria-hidden="true"`.
4. **Lien étendu** de la carte (`.pname::after`) : le menu « ⋯ » et le champ de renommage passent au-dessus (`z-index: 1`).
5. **Vue liste** : intégrer en `<table>` avec `<caption>` (la maquette utilise des `div role="table"`).
6. **Thème** : bascule dans le menu du compte, persistée ; classe `.dark` sur la racine.
