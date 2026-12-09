<p><img src="docs/refonte-ui/logo/atlas-logo-signature.svg" alt="Atlas" width="320"></p>

# Atlas

*[English](README.md) · Français*

Éditeur de schémas d'architecture, de flux réseau et de timelines, dans le navigateur.

[![Licence AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE) [![CI](https://github.com/hi3ris/atlas-si/actions/workflows/validate.yml/badge.svg)](https://github.com/hi3ris/atlas-si/actions/workflows/validate.yml) [![Serveur MCP](https://img.shields.io/badge/MCP-serveur-6b4fbb)](#branchez-votre-agent) [![Démo sans compte](https://img.shields.io/badge/d%C3%A9mo-sans%20compte-2ea44f)](https://atlas.dagban.tg/?demo) [![Étoiles](https://img.shields.io/github/stars/hi3ris/atlas-si?style=flat)](https://github.com/hi3ris/atlas-si/stargazers)

**[Essayer en ligne : atlas.dagban.tg](https://atlas.dagban.tg)** · **[Code source : github.com/hi3ris/atlas-si](https://github.com/hi3ris/atlas-si)** · Logiciel libre, AGPL-3.0

- **Sans compte** : la [démonstration publique](https://atlas.dagban.tg/?demo), en lecture seule.
- **Pour votre agent** : Atlas est un serveur MCP, voir [Branchez votre agent](#branchez-votre-agent).
- **Chez vous** : `docker compose up -d`, voir [Installer chez soi](#installer-chez-soi-docker).
- **Contribuer** : idées, bogues et retours dans les [issues](https://github.com/hi3ris/atlas-si/issues), en français ou en anglais. Si Atlas vous sert, une étoile sur GitHub aide à le faire connaître.

<p><img src="docs/images/atlas-demo.gif" alt="Démonstration d'Atlas sur un projet fictif : vue des flux, fiche d'un composant, simulation d'une commande pas à pas, architecture logique, matrice, synthèse, puis les icônes 3D et les chemins d'attaque, le thème sombre avec la baie physique, et l'interface en anglais." width="960"></p>

## Galerie

Chaque image ouvre la vue correspondante de la démonstration, sans compte.

| | |
|---|---|
| [![Vue des flux : composants par couches, flux colorés par catégorie, pare-feu entre les couches](docs/images/galerie-flux.png)](https://atlas.dagban.tg/?demo#demo) | [![Chemins d'attaque depuis le serveur web : six cartes joignables, en deux sauts au plus](docs/images/galerie-attaque.png)](https://atlas.dagban.tg/?demo#demo?sel=WEB) |
| **Flux** : couches, pare-feu, catégories de flux | **Chemins d'attaque** : ce qu'une carte compromise peut joindre (bouton « Chemins d'attaque » de la fiche) |
| [![Baie physique en thème sombre : équipements, ports et câbles cuivre et fibre](docs/images/galerie-baie.png)](https://atlas.dagban.tg/?demo#demo/architecture/physique) | [![Synthèse en thème sombre : chiffres clés et graphiques en barres](docs/images/galerie-synthese.png)](https://atlas.dagban.tg/?demo#demo/synthese) |
| **Baie physique** : équipements, ports, câbles | **Synthèse** : chiffres et graphiques calculés du schéma |

## Branchez votre agent

Atlas est un serveur MCP (OAuth 2.1, rien à copier). Dans Claude Code :

```bash
claude mcp add --transport http atlas https://atlas.dagban.tg/mcp
```

Dans Claude, Cursor ou un autre client MCP : ajoutez `https://atlas.dagban.tg/mcp` comme connecteur distant, puis autorisez l'accès sur le site. Ou dites simplement à votre agent :

> Lis https://atlas.dagban.tg/llms.txt et branche-toi sur Atlas.

L'agent lit, crée et retouche des diagrammes ; il ne peut rien supprimer. Le guide complet est servi par l'outil `lire_guide`.

> **État : utilisable.** Atlas importe, affiche, simule, se modifie à l'écran, enregistre des versions sur un serveur, se partage et s'exporte. L'édition simultanée fusionnée n'est pas faite : deux personnes ne fusionnent pas leurs modifications.

**Documentation** : le [guide d'utilisation](docs/guide.md) (aussi dans le site, menu du compte › Aide), la [mise en ligne](docs/mise-en-ligne.md) et le [guide des agents](docs/agents.md).

## Ce qui fonctionne

- **Vue Flux** : composants rangés par couches, flux colorés par catégorie, filtres, recherche, inspecteur.
- **Vue Architecture** : logique (cartes par couche) et physique (serveurs et pare-feu).
- **Matrice de flux** : calculée à partir des flux du schéma, export `.txt` et CSV.
- **Simulation** : scénarios pas à pas ; avec des étapes datées (UTC), le rejeu respecte les écarts réels, compressés.
- **Page de partage** : une page autonome limitée à la timeline d'un projet, avec son propre mot de passe.
- **Import d'une matrice de flux** (`.xlsx` ou `.csv`) : le bouton « Importer » la transforme en schéma, simulations, matrice et vues Architecture. Le fichier est lu dans le navigateur et le projet y reste (localStorage) : rien n'est envoyé.
- **Points ouverts** : en mode modification, on les ajoute, on les reformule, on les coche « clos » ou on les retire. La fiche du diagramme montre les ouverts puis les clos.
- **Import d'un dépôt de code** (menu ⋯) : choisissez un dossier JavaScript, TypeScript, Python ou Go. Chaque dossier de code devient une carte, chaque import un lien ; les bases et services tiers sont reconnus d'après les paquets importés.
- **Architecture avant / après d'une PR** : `tools/atlas-avant-apres.mjs` compare la branche de base et la PR, et commente la PR avec le schéma des dossiers ajoutés, retirés et des cycles nouveaux. Voir [`docs/avant-apres.md`](docs/avant-apres.md).
- **Formats ouverts** (menu ⋯) : flux en CSV, dessin draw.io (cartes à leur place), organigramme Mermaid, données JSON. Les exports draw.io et Mermaid se réimportent.
- **Tout en Excel** (menu ⋯) : un classeur avec les flux, les cartes, la matrice, les simulations, les équipements, le câblage et les points ouverts. Les feuilles reprennent les titres du modèle : le classeur peut être réimporté.
- **Synthèse** : chiffres clés et graphiques en barres calculés à partir du schéma (liens par catégorie et par statut, cartes par couche, cartes les plus reliées, ports les plus utilisés, ports occupés par équipement).
- **Import d'un dessin** : un fichier draw.io (`.drawio`, `.xml`) ou un organigramme Mermaid (`.mmd`, ou un bloc ` ```mermaid ` dans un `.md`). Chaque forme reliée devient une carte, chaque trait un lien, chaque groupe une couche. Une étiquette de trait qui ressemble à un port (`443`, `TCP 5432`) va dans le port. Les positions du dessin ne sont pas reprises.
- **Modèle à remplir** : le bouton « Modèle à remplir » télécharge un classeur d'exemple (flux, zones, équipements, câblage). Seule la feuille des flux est obligatoire.
- **Architecture physique** : équipements typés avec une icône en perspective (serveur, switch, pare-feu, routeur, stockage, HSM), nombre de ports, câbles de port à port. La fiche d'un équipement liste ses câbles, ses ports libres et tout ce qui tourne dessus. Atlas refuse un câble quand il n'y a plus de port libre, et le signale à l'import.
- **Import et export JSON** d'un projet.
- **Éditeur** : tout se fait sur le schéma. Glisser une carte la déplace (le mode modification s'ouvre tout seul), tirer la flèche de son bord droit vers une autre carte crée un lien, glisser le rond d'un trait le plie, un double-clic dans le vide ajoute un composant. « ✎ Modifier » permet aussi de glisser les composants, d'en ajouter, de modifier leur fiche, de créer, inverser ou supprimer des liens, avec annulation. On y modifie aussi les simulations (étapes, dates en UTC, liens allumés, tri chronologique) les couches (nom, couleur, hauteur, ajout, suppression) et l'architecture physique (serveurs, pare-feu et leurs règles, liens, glisser-déposer). Le travail reste un brouillon dans l'onglet jusqu'à « Enregistrer » : nouvelle version sur le serveur, ou dans le navigateur pour un projet importé sans serveur.
- **Exports** : PNG, SVG, page HTML autonome (un seul fichier interactif, lisible hors ligne), simulation animée en SVG ou en GIF, impression.

Aucune dépendance, aucune ressource chargée chez un tiers : les polices sont dans `fonts/`.

## Essayer

Ouvrir `index.html` dans un navigateur. Le projet de démonstration (`projets/demo.js`) est fictif.

```bash
node tools/validate.mjs
```

Ce contrôle doit afficher 0 erreur. Les règles sont dans `lib/regles.js`, partagées par le navigateur et la CI.

## Importer une matrice de flux

Atlas reconnaît les feuilles à leurs en-têtes, quel que soit leur ordre :

| Feuille | Colonnes attendues | Ce qu'Atlas en fait |
|---|---|---|
| Flux (obligatoire) | Source, Destination, Port ; au choix : Source (zone), Destination (zone), ID, Plan, Protocole, Application, Statut | un lien par couple de zones, une simulation par plan, la matrice |
| Zones | Zone, Nom ; au choix : Site, Hôte, Contenu | un composant par zone, une couche par site, un serveur par hôte (vue physique) |
| Équipements | Équipement, Type ; au choix : Site, Ports, Description | l'icône de l'équipement, son nombre de ports |
| Câblage | Équipement A, Port A, Équipement B, Port B ; au choix : Usage | un câble de port à port ; sans cette feuille, les liens physiques sont déduits des flux |
| À vérifier | une colonne « Flux » qui cite des identifiants (`D04`, `A01–A03`) | les liens concernés passent en « à confirmer » |

**Zoom.** Avec des colonnes de zone, la vue d'ensemble montre les zones. Un clic sur la loupe d'une zone (ou un double-clic sur la zone, ou le bouton « Zoomer » de l'Inspecteur) ouvre son intérieur : ses composants, ses flux internes et ses échanges avec les zones voisines. Le nom du diagramme dans le fil d'Ariane, ou la touche Échap, revient en arrière ; un double-clic sur une zone voisine y entre directement. Chaque zoom a sa propre adresse (`#<projet>~<zone>`).

Limites actuelles : deux zones ne portent qu'un seul trait, même si plusieurs plans les relient. Un flux dont la source et la destination portent le même nom, ou sans destination, n'a pas de trait ; il reste dans la matrice et les simulations.

Un classeur d'exemple fictif est dans `tests/fixtures/matrice-exemple.xlsx`.

## Serveur : comptes, projets partagés, liens publics

Le dossier `serveur/` contient l'API (Node.js, Hono, PostgreSQL). Quand la page est servie par ce serveur, l'interface l'utilise : écran de connexion, liste des projets, import enregistré dans le projet, bouton « Partager » (membres et liens publics), « Historique » des versions. Ouverte comme simple fichier ou sur un hébergement statique, la page fonctionne comme avant, en local.

- **Comptes** : le premier compte créé devient administrateur. Ensuite, seuls les administrateurs créent des comptes, sauf si `ATLAS_INSCRIPTION` vaut `ouverte` (un administrateur valide chaque demande) ou `libre` (l'adresse confirmée par courriel suffit). Un administrateur gère les comptes mais ne voit pas les projets dont il n'est pas membre.
- **Double authentification obligatoire** : à la première connexion, chaque personne lie une application d'authentification (code QR, codes à 6 chiffres) et reçoit dix codes de secours. Le mot de passe seul ne donne accès à rien.
- **Comptes** : créés par un administrateur, ou demandés par la personne (inscription ouverte) : adresse confirmée par courriel, puis validation par un administrateur. Mot de passe oublié par lien à usage unique. Les courriels partent par SMTP (compte Google avec mot de passe d'application, ou autre) ; voir la [mise en ligne](docs/mise-en-ligne.md).
- **Assistant** : une conversation, dans le site, qui agit avec les outils d'Atlas (créer un projet, composer un diagramme, retoucher). Réglé par un administrateur ; fonctionne avec Anthropic (SDK officiel), OpenAI, xAI et tout service compatible OpenAI. Mêmes bornes qu'un agent ; voir la [mise en ligne](docs/mise-en-ligne.md).
- **Agents** : la page « Agents » du site crée des jetons d'accès (lecture seule ou écriture, un projet ou tous, durée limitée, révocables) et donne un prompt à copier. Un agent lit, crée et modifie des diagrammes par l'API, sans jamais pouvoir supprimer. Il peut aussi faire composer un diagramme à partir d'une liste de flux, de Mermaid ou de draw.io (`POST /api/diagrammes/composer`) : l'instance fait la mise en page. Le guide est servi à `/agents.md`, seulement avec un jeton ou à une personne connectée ; une compétence pour Claude est fournie dans `agents/atlas/`. L'instance est aussi un **serveur MCP** (`/mcp`) : on l'ajoute comme connecteur dans Claude, et l'accès s'accorde sur le site par OAuth 2.1 (code + PKCE), sans jeton à copier. Les mêmes bornes s'appliquent.
- **Validité des comptes** : l'administrateur peut fixer une date de fin à un compte qu'il crée, la prolonger, désactiver le compte ou remettre à zéro son second facteur.
- **Projets** : chaque projet a des membres, avec un rôle : propriétaire, éditeur ou lecteur.
- **Diagrammes** : plusieurs par projet. Chaque enregistrement garde une version ; une ancienne version se restaure sans effacer l'historique. Si deux personnes enregistrent en même temps, la seconde est prévenue et rien n'est écrasé.
- **Liens de partage publics** : lecture seule, sans compte, sur un projet ou un seul diagramme, avec date de fin facultative et révocation.
- **Sécurité** : mots de passe hachés (scrypt), sessions par cookie `HttpOnly`, jetons stockés sous forme d'empreinte, essais de connexion limités, contenu des diagrammes contrôlé par `lib/regles.js`.

### Installer chez soi (Docker)

```bash
cp .env.exemple .env
```

Renseigner `POSTGRES_PASSWORD` dans `.env`, puis :

```bash
docker compose up -d
```

Ouvrir `http://localhost:8080` et créer le premier compte.

### Déployer sur Fly.io

Le fichier `fly.toml` est prêt ; la base est externe (Neon ou tout PostgreSQL). Le pas-à-pas est dans [`docs/mise-en-ligne.md`](docs/mise-en-ligne.md) : base, application, premier compte, déploiement automatique à chaque fusion, import de projets existants.

### Développer

```bash
npm install
```

```bash
DATABASE_URL=postgres://atlas:atlas@127.0.0.1:5432/atlas npm start
```

```bash
DATABASE_URL_TEST=postgres://atlas:atlas@127.0.0.1:5432/atlas_test npm test
```

La base des tests est vidée à chaque lancement : ne jamais y mettre de vraies données.

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | adresse de la base PostgreSQL (obligatoire) |
| `PORT` | port d'écoute (8080 par défaut) |
| `ATLAS_ORIGINE` | adresse publique du site, pour les liens de partage et le contrôle des requêtes |
| `ATLAS_INSCRIPTION` | `fermee` (défaut), `ouverte` ou `libre` |
| `ATLAS_DEPOT` | adresse du code source montrée sur le site (`https://github.com/hi3ris/atlas-si` par défaut). Une instance modifiée met la sienne : l'AGPL le demande |
| `ATLAS_COOKIE_SECURE` | `1` en HTTPS (défaut en production) |
| `ATLAS_MAX_PROJETS` | projets qu'un compte non administrateur peut créer (10 par défaut) |
| `ATLAS_MAX_DIAGRAMMES` | diagrammes par projet, hors administrateurs (20 par défaut) |
| `ATLAS_QUOTA_MO` | volume des projets d'un compte, historique compris, en Mo (20 par défaut) |
| `ATLAS_ASSISTANT_PAR_JOUR` | messages à l'assistant par jour et par compte, hors administrateurs (10 par défaut) |

## Organisation

| Chemin | Rôle |
|---|---|
| `index.html` | moteur : rendu SVG, inspecteur, simulation |
| `lib/regles.js` | règles de validation et matrice calculée |
| `lib/xlsx.js` | lecture et écriture des fichiers `.xlsx`, lecture des `.csv`, sans dépendance |
| `lib/export.js` | export complet d'un diagramme en feuilles de classeur ; lecture des points ouverts |
| `lib/diagrammes.js` | lecture des dessins draw.io et des organigrammes Mermaid, sans dépendance |
| `tools/atlas-avant-apres.mjs` | architecture avant / après d'une PR |
| `lib/import.js` | transforme une matrice de flux en projet ; contient le modèle à remplir |
| `lib/assets.js` | icônes d'équipement en perspective isométrique (SVG) |
| `lib/editeur.js` | éditeur de schéma : brouillon, annulation, formulaires de l'Inspecteur |
| `lib/client.js` | liaison avec le serveur : connexion, projets, partage, historique |
| `projets/<slug>.js` | données d'un projet ; `projets/_types.d.ts` décrit les champs |
| `tools/validate.mjs` | validation des données |
| `tools/contraste.mjs` | contrôle du contraste des couleurs de texte, en clair et en sombre |
| `assets/` | favicon et icônes de l'application |
| `docs/refonte-ui/` | référence de la refonte de l'interface : décisions, maquettes, logo |
| `tools/partage.mjs` | génère `partage/<slug>/index.html` |
| `tests/smoke.mjs` | test de bout en bout (Playwright) |
| `tests/import.test.mjs` | test de l'import |
| `tests/serveur.e2e.mjs` | test de bout en bout avec le serveur et une base |
| `serveur/` | API : `app.mjs` (routes), `bd.mjs` et `migrations/` (base), `securite.mjs`, `tests/` |
| `Dockerfile`, `docker-compose.yml`, `fly.toml` | déploiement |
| `netlify/edge-functions/auth.js` | authentification HTTP simple pour un déploiement Netlify |

## Feuille de route

Fait : import de matrices, draw.io, Mermaid, Docker Compose, Kubernetes, Nmap, Terraform et dépôts de code ; serveur, comptes et versions ; éditeur sur le schéma ; vue physique en baie ; connecteur MCP ; assistant ; analyses de sécurité ; dérive face aux journaux et aux pare-feu ; exports Excel, PowerPoint, Excalidraw, PDF ; interface en anglais.

Reste :
- édition simultanée fusionnée (deux personnes sur le même diagramme) ;
- plusieurs liens entre deux mêmes cartes.

Les idées se proposent dans les issues.

## Contribuer

Lisez [CONTRIBUTING.md](CONTRIBUTING.md) : installation, tests, règles du code. Une faille se signale en privé : [SECURITY.md](SECURITY.md). Le projet suit un [code de conduite](CODE_OF_CONDUCT.md).

## Historique des étoiles

[![Historique des étoiles](https://api.star-history.com/svg?repos=hi3ris/atlas-si&type=Date)](https://star-history.com/#hi3ris/atlas-si&Date)

## Licence

[AGPL-3.0](LICENSE). Si vous hébergez une version modifiée, vous devez publier vos modifications.
Les polices de `fonts/` sont sous licence SIL OFL 1.1 (voir `fonts/OFL-*.txt`).
