# Guide d'utilisation d'Atlas

Atlas est un éditeur d'architecture de système d'information. Vous lui donnez une matrice de flux ; il en tire un schéma, une matrice, une architecture logique et physique, un inventaire et une synthèse. Vous retouchez ensuite le résultat à la souris.

Ce guide est aussi dans le site : menu du compte, « Aide ».

Atlas est un logiciel libre (AGPL-3.0). Son code est sur [github.com/hi3ris/atlas-si](https://github.com/hi3ris/atlas-si) : on peut l'installer chez soi, le lire et y contribuer. Les idées et les bogues vont dans les issues du dépôt.

## 1. Démarrer

### Se connecter

1. Saisissez votre adresse et votre mot de passe.
2. À la première connexion, configurez la double authentification : scannez le code avec une application d'authentification, puis saisissez le code à six chiffres.
3. Notez vos dix codes de secours. Chacun sert une fois, si vous n'avez plus votre téléphone.

Un administrateur peut créer votre compte. Si l'instance le permet, vous pouvez aussi le demander vous-même : « Créer un compte » sur l'écran de connexion. Vous confirmez votre adresse par le lien reçu par courriel. Selon l'instance, le compte s'ouvre alors aussitôt, ou un administrateur le valide d'abord. Tant que ce n'est pas fait, la connexion est refusée.

**Mot de passe oublié** : « Mot de passe oublié ? » sur l'écran de connexion. Vous recevez un lien, valable une heure, pour en choisir un nouveau. Votre double authentification reste demandée.

Un compte peut avoir une date de fin de validité.

**Sans compte** : l'adresse `/?demo` ouvre la démonstration, un projet fictif, en lecture seule. On peut viser une vue : `/?demo#demo/architecture/physique` ouvre la baie.

### Créer un premier projet

Sur « Mes projets », trois chemins :

- **Importer une matrice de flux** : un classeur Excel, un CSV, un dessin draw.io, un organigramme Mermaid, une description d'infrastructure (Docker Compose, Kubernetes, Nmap, Terraform), ou un dépôt de code.
- **Télécharger le modèle à remplir** : un classeur d'exemple. Sa première feuille explique tout.
- **Explorer la démonstration** : un projet fictif, pour découvrir sans fichier.

« Créer un projet vide » ouvre un projet sans diagramme. Vous y importerez un fichier plus tard.

## 2. Importer

| Format | Extensions | Ce qui est repris |
|---|---|---|
| Classeur Excel | `.xlsx` | Flux, zones, équipements, câblage, points à vérifier |
| CSV | `.csv` | Une feuille de flux |
| draw.io | `.drawio`, `.xml` | Formes reliées, traits, groupes, ordre du dessin |
| Mermaid | `.mmd`, `.mermaid`, bloc dans un `.md` | Organigrammes `graph` et `flowchart` |
| Docker Compose | `.yml`, `.yaml` | Un service par carte ; liens de `depends_on`, `links` et des noms de service cités |
| Kubernetes | `.yaml`, `.yml` | Une charge par carte (Deployment, StatefulSet…) ; liens des Ingress et des Services |
| Nmap | `.xml` (`-oX`), `.gnmap` (`-oG`) | Un hôte par carte, avec ses ports ouverts |
| Terraform | `.tf`, `.tfstate` | Une ressource par carte ; un lien par dépendance |
| Dépôt de code | un dossier | Un dossier de code par carte ; un lien par import ; bases et services reconnus |
| Projet Atlas | `.json` | Tout, tel qu'exporté par « Données JSON » |

Avant de créer quoi que ce soit, Atlas montre un **aperçu** : nombre de flux, de cartes et de couches, colonnes reconnues, colonnes non lues, points à vérifier. Vous pouvez changer de fichier ou renommer le projet. Rien n'est créé avant « Créer le projet ».

### Le classeur

Seule la feuille **Flux** est obligatoire. Trois colonnes suffisent : Source, Destination, Port.

| Feuille | Ce qu'elle produit |
|---|---|
| Flux | Le schéma, la matrice, la synthèse, une simulation par catégorie |
| Zones | Le nom de chaque zone, son site (une couche par site), son équipement |
| Baies | Les baies de la salle et leur hauteur |
| Équipements | L'architecture physique et l'inventaire : type, modèle, baie, position, hauteur |
| Câblage | Les câbles de port à port, avec leur type (cuivre, fibre, hors bande) |
| À vérifier | Les points ouverts du dossier |

Valeurs comprises dans la colonne **Statut** d'un flux : vide (en service), Prévu, Demandé, Optionnel, À confirmer, À définir, Fermé.

Astuces :

- `Z-WEB / Z-APP` dans une case crée un flux vers chaque zone. `Z-*` désigne toutes les zones qui commencent par `Z-`.
- Dans « À vérifier », la colonne Flux cite des identifiants (`D04`) ou une plage (`A01–A03`). Ces flux passent « à confirmer ».
- Deux noms qui ne diffèrent que par la casse ou les accents donnent une seule carte. L'aperçu le signale.

### Un dessin draw.io ou Mermaid

Chaque forme reliée devient une carte, chaque trait un lien, chaque groupe une couche. Une étiquette de trait qui ressemble à un port (`443`, `TCP 5432`) va dans le port. Un dessin draw.io garde son ordre : couches de haut en bas, cartes de gauche à droite. Atlas aligne ensuite les cartes sur ses couches. Un organigramme Mermaid n'a pas de positions : Atlas range les cartes par couche.

### Une infrastructure : Docker Compose, Kubernetes, Nmap, Terraform

Atlas lit le fichier et en tire un premier schéma, à relire. L'aperçu dit ce qui a été compris.

- **Docker Compose** : chaque service est une carte, rangée par réseau. Un lien vient de `depends_on`, de `links`, ou d'un nom de service cité dans une variable d'environnement. Les ports publiés sont reliés à une carte « Extérieur ». Sans port déclaré, Atlas propose le port habituel de l'image (PostgreSQL, Redis…).
- **Kubernetes** : chaque charge (Deployment, StatefulSet, DaemonSet, Pod, Job, CronJob) est une carte, rangée par espace de noms. Un Ingress, un Service `LoadBalancer` ou `NodePort` relie « Extérieur » à ses charges. Une charge qui cite le nom d'un Service l'appelle. Plusieurs documents dans un même fichier sont lus.
- **Nmap** : chaque hôte ayant un port ouvert est une carte, rangée par réseau. Nmap montre ce qui écoute, pas qui appelle : les hôtes sont reliés à une carte « Scanner ». Remplacez ces liens par les vrais flux.
- **Terraform** : chaque bloc `resource` ou `module` est une carte, rangée par nature (réseau, calcul, données, identité). Un lien est tracé quand un bloc en cite un autre. Avec un état (`terraform.tfstate`), les liens viennent des dépendances.

Seuls les noms, les images et les ports sont lus. La valeur d'une variable d'environnement et les attributs d'un état Terraform ne sont jamais recopiés dans le diagramme. Le fichier est lu dans votre navigateur : il n'est pas envoyé au serveur. Trois mégaoctets au plus.

### Un dépôt de code

« Importer un dépôt de code… » (menu ⋯, ou la tuile de l'écran des projets) demande un dossier. Atlas lit le JavaScript, le TypeScript, le Python et le Go, et dessine :

- une carte par dossier de code (30 au plus : Atlas choisit la profondeur) ;
- un lien quand un dossier importe un autre dossier, avec le nombre d'imports ;
- une carte pour chaque base, file ou service tiers reconnu d'après les paquets importés (PostgreSQL, Redis, Kafka, S3, Stripe…), avec son port habituel ;
- un point ouvert par cycle de dépendances.

Les dépendances (`node_modules`, `vendor`…), les tests, la documentation et les fichiers de plus de 512 Ko sont ignorés. Seuls les imports sont lus : aucune valeur du code n'entre dans le diagramme. Le dossier est lu dans votre navigateur ; rien n'est envoyé avant la création du projet, et seul le diagramme l'est alors. 4 000 fichiers et 8 Mo au plus : choisissez un sous-dossier pour un gros dépôt.

Pour voir ce qu'une PR change à cette architecture, voir [l'outil avant / après](avant-apres.md).

## 3. Lire un diagramme

Cinq onglets, en haut :

- **Flux** : le schéma. Les cartes sont rangées par couche, les traits sont les flux.
- **Architecture** : la vue logique (cartes groupées par couche) et la vue physique (la baie, ses équipements et leurs câbles).
- **Matrice** : le tableau des flux, à copier ou à télécharger en `.txt` ou CSV.
- **Synthèse** : chiffres clés et graphiques en barres, calculés à partir du schéma.
- **Inventaire** : les équipements, avec leurs ports. Il compare avec le diagramme le plus récent.

### Sur le schéma

- **Cliquer une carte** isole ses flux et ouvre sa fiche dans l'Inspecteur, à droite.
- **Cliquer un trait** montre son port, son rôle et son statut.
- **La barre du haut a deux niveaux.** En haut : le projet, le diagramme, la recherche, « Partager », « Modifier » et le menu « ⋯ » (importer, historique, supprimer). En dessous : les vues à gauche ; « Filtres », « Affichage », « Exporter » et « Simuler » à droite.
- **« Filtres »** ouvre les catégories et les statuts. Une pastille compte les filtres actifs ; « Tout » les enlève.
- **« Affichage »** règle les ports, l'Inspecteur, le thème et le cadrage. **« Exporter »** donne le schéma (PNG, SVG, draw.io, Mermaid, Excalidraw, PowerPoint), les données (Excel, CSV, JSON) et l'impression.
- **Double-cliquer une zone** entre dans son détail, quand elle contient plusieurs composants.
- **Rechercher** : `Ctrl K`, puis un nom de carte, un port ou une adresse.

Chaque statut de flux a un signe sur le trait : l'information ne tient pas à la seule couleur.

### La baie (Architecture › Physique)

Chaque équipement est dessiné comme le vrai, à sa place dans une baie 19 pouces : switch, pare-feu, routeur, serveur, stockage, panneau de brassage.

- **Cliquer un équipement** ouvre sa fiche : sa position (« Baie A · U41 · 1U »), ses ports reliés et libres, ses alertes, ses câbles port par port. Les flèches haut et bas passent d'un équipement à l'autre.
- **Câblage / Face avant** : le côté des ports réseau, ou le côté des disques.
- **Liens déduits des flux** : si deux équipements hébergent des cartes qui échangent, et qu'aucun câble décrit ne les relie, Atlas trace entre eux un trait mixte (tiret-point). Il dit « ces deux machines se parlent », pas par où. Décrivez le câble et le trait disparaît au profit du câble.
- **Câbles** : tous (au départ), ceux de l'équipement choisi, ou aucun. Cuivre en trait plein, fibre en tirets, hors bande en pointillés.
- **Les LED** disent l'état d'un port : relié, trafic, erreur (avec une croix), désactivé. La fiche le répète en texte.
- **Simuler un flux** sur cette vue allume son chemin de câbles et liste les sauts, d'un port à l'autre.

### Simulations

« Simuler un flux » rejoue un parcours ou un incident, étape par étape. Un lecteur apparaît en bas : précédent, lecture ou pause, suivant, vitesse, chronologie. Une carte touchée à une étape est mise en alerte.

### Mode exposé

Pour une réunion : menu « Affichage », « Mode exposé ». Le schéma s'affiche seul, en plein écran si le navigateur l'accepte. Une barre, en haut à droite, lance une simulation ; le lecteur reste en bas, en plus grand. Les touches de la simulation marchent (flèches, Espace). Échap, ou « Quitter l'exposé », revient à l'éditeur.

### Zoom et déplacement

| Geste | Effet |
|---|---|
| Molette | Défiler |
| `Ctrl` + molette | Zoomer sur le curseur |
| Espace + glisser | Déplacer la vue |
| `+`, `-`, `0` | Zoomer, dézoomer, schéma entier |

## 4. Modifier

« Modifier » ouvre le mode modification. Une barre teintée et un liseré le signalent. Vos changements vont dans un **brouillon**, gardé dans l'onglet du navigateur : rien n'est publié tant que vous n'enregistrez pas.

### Outils

| Touche | Outil |
|---|---|
| `V` | Sélection |
| `H` | Main (déplacer la vue) |
| `C` | Nouvelle carte |
| `L` | Nouveau lien |
| `B` | Nouvelle couche |

Gestes courants :

- **Glisser une carte** pour la déplacer. Elle s'aligne sur une grille de 8 px.
- **Tirer la flèche** au bord d'une carte vers une autre carte pour créer un lien.
- **Glisser le rond** au milieu d'un trait pour le plier.
- **Double-cliquer un nom** pour le renommer. **Double-cliquer dans le vide** pour ajouter une carte.
- **`Maj` + clic**, ou un cadre tracé dans le vide, pour sélectionner plusieurs cartes. Une barre aligne et répartit.
- **`Ctrl D`** duplique la carte choisie, ou la sélection avec les liens entre ses cartes. **`Ctrl C`** puis **`Ctrl V`** copient et collent, y compris d'un diagramme à l'autre.
- **Guides d'alignement** : en glissant une carte près de l'axe d'une autre, elle s'y aligne et un trait tireté le montre. Tenez `Alt` pour l'éviter.
- **`Ctrl Z`** annule.

### L'Inspecteur

Chaque champ s'enregistre dans le brouillon quand vous le quittez. Il n'y a pas de bouton « Appliquer ».

- **Carte** : nom, sous-titre, couche, rôle, ports, vigilance, équipement qui l'héberge.
- **Lien** : catégorie, port, protocole, statut, tracé.
- **Équipement** (vue physique) : type (il choisit la façade), modèle, baie, position et hauteur en unités, ports, câbles. Un câble va d'un port précis à un port précis ; la liste ne propose que les ports libres. Sans position, l'équipement est rangé de haut en bas.

### Simulations

Dans le panneau, « ＋ Simulation » en crée une. Choisissez une étape, puis cliquez les liens du schéma pour les allumer et les cartes pour les mettre en alerte. Chaque étape a un texte et, si vous voulez, une date.

### Points ouverts

Le panneau liste les points du dossier. Vous pouvez en ajouter, les reformuler, les cocher **Clos** ou les retirer. Un point clos reste visible sur la fiche du diagramme, barré et marqué « clos ».

### Enregistrer

- **Enregistrer une version** publie le brouillon. Chaque enregistrement garde une version.
- **Terminer** quitte le mode modification. Atlas demande s'il faut enregistrer ou abandonner.
- **Historique** (icône horloge) liste les versions. Vous pouvez en restaurer une : la restauration crée une nouvelle version, rien n'est perdu.

Si quelqu'un a enregistré entre-temps, Atlas refuse votre enregistrement et vous le dit. Rechargez, puis refaites vos changements.

## 5. Projets et diagrammes

Un **projet** contient un ou plusieurs **diagrammes**.

- **Renommer un projet** : double-cliquez son nom sur sa carte, ou ouvrez « Paramètres du projet ».
- **Paramètres du projet** : nom, description, mention de diffusion (affichée sur la carte et sur les exports). « Vider le projet » (retire les diagrammes, garde le projet et ses membres) et « Supprimer le projet » sont là, confirmés par la saisie de son nom.
- **Diagrammes du projet** (icône liste dans la barre) : renommer un diagramme, le monter ou le descendre.
- **Ajouter un diagramme** : menu ⋯, « Importer ».
- **Supprimer un diagramme** : menu ⋯. Son historique part avec lui.

Sur « Mes projets », la barre de gauche filtre les projets : tous, les vôtres, ceux partagés avec vous. `Ctrl K` mène à la recherche. Le tri et l'affichage en cartes ou en liste sont gardés d'une visite à l'autre. Le menu ⋯ du compte, en bas à gauche, donne le thème sombre et la déconnexion.

## 6. Partager

« Partager » ouvre une fenêtre à deux onglets.

### Membres

Un membre a un compte Atlas. Trois rôles :

| Rôle | Peut |
|---|---|
| Lecteur | Consulter |
| Éditeur | Modifier les diagrammes |
| Propriétaire | Gérer le projet, ses membres et ses liens |

### Liens publics

Un lien montre le projet en lecture seule, sans compte. À la création, vous choisissez :

- **ce qu'il montre** : tout le projet, ou un seul diagramme ;
- **sa durée** : 7 jours, 30 jours ou sans fin ;
- **un mot de passe**, si vous voulez : le visiteur ne voit rien avant de l'avoir saisi. Transmettez-le par un autre canal que le lien ;
- **une simulation jouée à l'arrivée**, si vous voulez.

Le lien n'est affiché qu'une fois : copiez-le tout de suite. Vous pouvez le révoquer à tout moment. Vous pouvez aussi fixer, changer ou retirer son mot de passe ensuite : le lien lui-même ne change pas.

### À plusieurs

Dans la barre, une pastille par autre personne ouverte sur le diagramme. Un crayon marque celles qui le modifient. Quand quelqu'un enregistre, votre schéma se recharge, ou Atlas vous prévient si vous étiez en train de modifier. Deux personnes ne fusionnent pas leurs modifications : le premier enregistrement l'emporte.

## 7. Exporter

Dans le menu « Exporter » :

| Export | Contenu |
|---|---|
| PNG, SVG | Le schéma affiché |
| Page HTML autonome | Le diagramme dans un seul fichier `.html`, interactif : vues, fiches, filtres, simulations, baie. Il s'ouvre hors ligne, sans compte ni serveur. Refusé pour un projet TLP:RED |
| Simulation animée (SVG) | Une simulation qui se rejoue seule, en boucle : un seul fichier, sans script, à ouvrir dans un navigateur ou à poser dans une page |
| Simulation animée (GIF) | La même simulation en image animée : une image par étape, avec le texte de l'étape, en boucle. À coller dans un message, un ticket ou une présentation |
| Tout en Excel | Un classeur : projet, flux, cartes, matrice, simulations, équipements, câblage, zones détaillées, points ouverts |
| Flux en CSV | Une ligne par lien, pour un tableur |
| Dessin draw.io | Le schéma pour draw.io : cartes à leur place, couches, liens |
| Organigramme Mermaid | Le schéma en texte `.mmd` : une couche par sous-graphe |
| Dessin Excalidraw | Le schéma pour Excalidraw : cartes, couches, flèches accrochées aux cartes. Ouvrez le fichier `.excalidraw` depuis excalidraw.com ou l'extension VS Code |
| Présentation PowerPoint | Une diapositive pour le schéma, en formes modifiables : les liens sont des connecteurs qui suivent les cartes. Puis les flux et les points à vérifier en tableaux. S'ouvre aussi dans Keynote, LibreOffice et Google Slides |
| Données JSON | Le diagramme complet, réimportable |
| Imprimer | Le dossier : page de garde (chiffres, sommaire, cartes les plus exposées), schéma, architecture, matrice. Choisissez « Enregistrer en PDF » dans la fenêtre d'impression pour un fichier |

La simulation animée exporte la simulation en cours, ou la première du diagramme ; le bouton « SVG animé » du panneau de simulation fait de même. Chaque étape affiche son texte, son heure et ses techniques ATT&CK ; un flux en échec est en pointillé rouge et son nom est écrit. Le fichier contient aussi le déroulé en texte.

Le GIF montre le schéma figé à chaque étape : ce qui est déjà passé reste allumé, le reste est atténué, et le bandeau du bas donne le texte de l'étape. Une image d'ouverture précède la première étape ; chaque image dure le temps de l'étape dans le lecteur. Le GIF n'a pas les paquets en mouvement : pour eux, prenez le SVG animé. 1 280 pixels de large au plus.

Le classeur Excel reprend les titres du modèle : vous pouvez le corriger et le réimporter. Les exports draw.io et Mermaid se réimportent aussi. La matrice et l'inventaire ont aussi leurs propres exports, dans leur onglet. Les exports et l'impression se font toujours en thème clair.

## 8. Compte et sécurité

**Mon compte**, dans le menu du compte :

- changer de mot de passe (vos autres appareils sont alors déconnectés) ;
- refaire vos codes de secours, avec un code de votre application ;
- voir vos plafonds et ce que vous en avez consommé : projets créés, diagrammes de votre plus gros projet, espace utilisé (historique compris), messages à l'assistant aujourd'hui.

Quand un plafond est atteint ou presque, « Mes projets » vous le signale. Au-delà, Atlas refuse de créer ou d'enregistrer, sans rien perdre. Pour plus de place, écrivez à un administrateur. Un administrateur n'a pas de plafond.

Téléphone perdu et plus de code de secours : un administrateur réinitialise votre double authentification.

### Pour les administrateurs

« Comptes » liste les comptes. Pour chacun, « Gérer » permet de :

- fixer ou retirer une date de fin de validité ;
- désactiver ou réactiver le compte ;
- valider ou refuser une demande de compte (les demandes sont en tête de liste, marquées « En attente ») ;
- fixer un mot de passe provisoire, ou envoyer à la personne un lien pour qu'elle choisisse le sien ;
- donner ou retirer le rôle d'administrateur ;
- voir la consommation du compte et fixer ses plafonds. Un champ vide suit la valeur de l'instance ; « Valeurs de l'instance » efface tous les réglages du compte ;
- réinitialiser la double authentification ;
- supprimer le compte. S'il est seul propriétaire de projets, Atlas vous propose de les reprendre.

## 9. Agents

Un agent (Claude ou un autre) peut lire, créer et modifier vos diagrammes à votre place.

1. Page « Agents » : créez un **jeton d'accès**. Choisissez lecture seule ou écriture, un projet ou tous, et une durée. Le jeton n'est affiché qu'une fois.
2. Donnez le jeton à l'agent dans la variable d'environnement `ATLAS_JETON`, jamais dans la conversation.
3. Copiez le **prompt** de la page et donnez-le à l'agent.

**Ou par un connecteur (MCP), sans jeton à copier :**

1. Page « Agents » : copiez l'**adresse du connecteur** (elle finit par `/mcp`).
2. Dans Claude ou une autre application compatible MCP, ajoutez un connecteur personnalisé avec cette adresse.
3. Atlas vous demande votre accord. Choisissez lecture seule ou écriture, tous vos projets ou un seul.

Une présentation courte pour les agents est publique, à l'adresse `/llms.txt` : elle donne l'adresse du connecteur et la marche à suivre.

L'accès accordé apparaît dans la liste des jetons, marqué « Connecteur ». Il se renouvelle seul tant qu'il sert, et s'éteint après 90 jours sans usage.

**Accès « propositions seulement »** : à la création du jeton, ou sur l'écran d'accord du connecteur, vous pouvez choisir un accès qui ne fait que proposer. L'agent ne modifie alors rien : ses changements attendent. Quand il y en a, un bouton « N propositions » apparaît dans la barre du diagramme. Vous y lisez ce qui changerait, puis vous acceptez ou refusez. Une proposition faite sur une version dépassée est marquée « Périmée » : refusez-la et redemandez-la.

Un agent ne peut rien supprimer ni partager. Chaque modification crée une version marquée de son nom : vous pouvez toujours revenir en arrière. Vous révoquez un jeton d'un clic.

## Webhooks

Dans les paramètres d'un projet, son propriétaire peut ajouter jusqu'à cinq webhooks : Atlas prévient une adresse `https` quand une version est créée, qu'un point ouvert est clos, qu'un flux passe « à confirmer », qu'une proposition est déposée ou qu'une dérive est détectée.

- Le message porte l'événement, le nom du projet et du diagramme, le numéro de version et un lien. Jamais le contenu.
- Il est signé : l'en-tête `X-Atlas-Signature` vaut `sha256=` suivi du HMAC-SHA256 du corps avec le secret donné à la création. Ce secret n'est affiché qu'une fois.
- « Essayer » envoie un message d'essai et montre la réponse.
- Pas de webhook sur un projet TLP:RED.

## Projets TLP:RED

Écrivez « TLP:RED » dans la mention de diffusion d'un projet (ses paramètres) : Atlas applique alors ses contrôles les plus stricts.

- **Pas de lien de partage.** Les liens déjà distribués cessent de fonctionner. On donne l'accès en ajoutant un membre.
- **Fermé aux agents.** Un jeton ou un connecteur ne voit pas le projet, sauf si vous cochez « Inclure mes projets TLP:RED » à sa création.
- **Lectures journalisées.** Le journal du projet note qui a ouvert quel diagramme, et par quel jeton.
- **Filigrane.** Votre nom, votre adresse et la date couvrent l'écran et l'impression : une capture dit d'où elle vient.

## Dupliquer un diagramme

Dans la fenêtre « Diagrammes du projet » (icône de liste, dans la barre), « Dupliquer » crée une copie du diagramme dans le même projet. C'est le moyen de partir d'un modèle : dupliquez, renommez, adaptez. La copie a son propre historique.

## Analyser la sécurité

Sur la vue Flux, cliquez une carte. Sa fiche propose deux analyses et un score.

- **Chemins d'attaque** : tout ce que la carte peut joindre si elle est compromise. Les cartes atteintes ressortent, avec le nombre de sauts. La liste donne le flux et le port empruntés.
- **Si elle tombe** : les cartes qui perdent ce service, directement puis par ricochet. Les flux de repli qui peuvent prendre le relais sont listés à part.
- **Exposition** : une note de 0 à 100, avec ses raisons (joignable depuis Internet, port sensible en entrée, flux à confirmer…). « Scores d'exposition », dans le menu « Affichage », pose la note sur chaque carte.

Seuls les flux ouverts comptent : en service, optionnels et replis. Rien n'est écrit dans le diagramme. `Échap` ferme l'analyse. La note aide à trier les cartes à regarder ; ce n'est pas une mesure de risque.

## Suivre la dérive

Un schéma juste aujourd'hui sera faux dans six mois si personne ne le compare au terrain. Atlas le fait pour vous.

1. Créez un jeton d'accès en écriture (menu du compte).
2. Planifiez un script qui dépose un export de journaux réseau : `POST /api/diagrammes/ID/derive` avec `{ "csv": "…" }`. Colonnes : source ; destination ; port ; protocole ; action.
3. Atlas compare et garde le résultat, jamais le fichier.

Il y a dérive si les journaux montrent un flux absent du schéma, un flux fermé encore vu, ou un flux dessiné mais refusé. Le bouton « ⚠ Dérive » apparaît alors en haut du diagramme : il ouvre le détail, l'historique des dépôts et la commande à planifier.

Pour être prévenu : paramètres du projet, webhook « Dérive détectée ». Il ne sonne que lorsque l'écart change, pas à chaque dépôt.

## Pare-feu en direct

La dérive peut suivre le pare-feu lui-même, sans export à la main. Le script `tools/atlas-parefeu.mjs` (Node 20 ou plus, aucune dépendance) se pose sur une machine qui voit le pare-feu. Il lit ses règles par son API, puis les dépose dans Atlas. **Le serveur Atlas ne contacte jamais le pare-feu.**

| Pare-feu | Ce qui est lu | Clé |
|---|---|---|
| FortiGate | politiques (`firewall/policy`) et services maison (`firewall.service/custom`) | jeton d'API REST, en lecture |
| OPNsense | règles du filtre (`filter/searchRule`) | clé et secret d'un utilisateur d'API |
| pfSense | règles (`firewall/rules`, paquet REST API) | clé d'API |

Variables : `PAREFEU_TYPE` (`fortigate`, `opnsense` ou `pfsense`), `PAREFEU_URL` (en `https`), `PAREFEU_CLE`, `PAREFEU_SECRET` (OPNsense), `PAREFEU_VDOM` (FortiGate, facultatif), puis `ATLAS_URL`, `ATLAS_DIAGRAMME` et `ATLAS_JETON` (jeton en écriture).

```bash
node atlas-parefeu.mjs --essai
```

- `--essai` compare sans rien garder ni prévenir.
- `--fichier=regles.json` écrit l'export sans contacter Atlas : pour le relire avant.
- Le code de sortie vaut 2 quand une dérive nouvelle apparaît : une tâche planifiée peut alerter dessus.
- Certificat signé par une autorité interne : `NODE_EXTRA_CA_CERTS=/chemin/ac.pem`. La vérification TLS n'est jamais coupée.

Seuls les champs utiles partent vers Atlas : source, destination, service, action, nom, état. Les règles désactivées sont ignorées et comptées.

Le même JSON se colle aussi dans « Pare-feu » (Diagrammes du projet) : Atlas reconnaît sa forme. Une extrémité nommée par un objet d'adresse du pare-feu est reconnue si une carte porte ce nom ou cet identifiant.

## Commentaires

Tout membre d'un projet, même en lecture seule, peut épingler un commentaire.

- Cliquez une carte ou un flux : le bas du panneau montre ses commentaires et un champ pour en écrire un. `Ctrl Entrée` envoie.
- Sans sélection, le panneau montre les commentaires du diagramme entier.
- Sur le schéma, une bulle jaune donne le nombre de commentaires ouverts d'une carte ou d'un flux.
- « Résoudre » clôt un commentaire sans l'effacer ; « Voir les résolus » le retrouve. L'auteur et les éditeurs peuvent le résoudre ou le supprimer.

Commenter ne modifie pas le schéma et ne crée pas de version. Les commentaires n'apparaissent pas dans les liens publics ni dans les exports.

## Voir ce qui a changé entre deux versions

Menu « ⋯ », « Historique ». Sur chaque version :

- « Voir ses changements » (version actuelle) : ce que le dernier enregistrement a modifié.
- « Comparer à l'actuelle » (version plus ancienne) : tout ce qui a changé depuis.

Le schéma marque les cartes et les flux ajoutés d'un « + », modifiés d'un « ~ ». Le panneau liste le détail : champ, ancienne valeur, nouvelle valeur. Les cartes et les flux supprimés ne sont plus dessinés : ils sont listés. `Échap` ferme le calque.

## Revue périodique des flux

Un flux ouvert il y a deux ans est-il encore utile ? Atlas garde la date de la dernière revue de chaque flux.

- En modification, ouvrez un flux, section « Revue », puis « Marquer comme revu ».
- Menu « Affichage », « Flux à revoir » : le schéma montre les flux jamais revus (« ? ») et ceux dont la revue a plus de six mois (« ! »). Le panneau les liste, les plus anciens d'abord.
- La fiche d'un flux affiche « Dernière revue ».

Les flux fermés et les appels internes ne sont pas suivis.

## MITRE ATT&CK dans une simulation

Une étape de simulation peut citer ses techniques MITRE ATT&CK. En modification, ouvrez la simulation et remplissez « Techniques MITRE ATT&CK » : `T1190`, `T1566.001`… La liste propose les techniques courantes.

À la lecture, le panneau montre pour l'étape en cours l'identifiant et le nom de chaque technique, avec un lien vers attack.mitre.org. Sous l'étape, « MITRE ATT&CK » liste les tactiques couvertes par la simulation et les étapes concernées. La tactique de l'étape en cours est marquée d'une flèche.

## Règles pare-feu prêtes à coller

Menu « Exporter », « Règles pare-feu… ». Atlas écrit les flux à ouvrir pour nftables, iptables, FortiGate (CLI) ou pfSense (easyrule).

- Par défaut : les flux prévus et demandés. Cochez d'autres statuts au besoin.
- L'adresse d'une carte est la première adresse IP de son sous-titre ou de sa fiche. Une carte Internet vaut « partout ».
- Sans adresse, le texte porte `A_RENSEIGNER` : la règle ne passe pas tant que vous ne l'avez pas complétée.
- « Copier » ou « Télécharger ». Relisez toujours avant d'appliquer : Atlas n'ouvre rien.

## Nouveautés

Une annonce apparaît en bas à gauche quand Atlas reçoit une nouvelle fonction. « Voir » ouvre la liste. Vous la retrouvez dans le menu « ⋯ », « Nouveautés ».

## Langue de l'interface

Atlas parle français par défaut. Pour passer en anglais : « EN · English » sur l'écran de connexion, dans le menu de votre compte, ou dans le menu « Affichage » de l'éditeur. « FR · Français » ramène le français. Le choix est gardé sur votre navigateur.

Seule l'interface change : boutons, menus, messages, aide en ligne. Vos diagrammes, leurs noms et leurs notes restent tels que vous les avez écrits. Les courriels, ce guide et le guide des agents restent en français.

## Mode icônes

En bas à droite du schéma, à côté du zoom, un sélecteur propose trois habillages : « Cartes », « Icônes » (au trait) et « 3D » (en couleur). Le choix est gardé sur votre navigateur ; il ne change pas le diagramme.

Atlas choisit l'icône d'après le nom et le sous-titre de la carte. Pour en imposer une, ouvrez la carte en mode modification : « Icône (mode icônes) », dans « Identité ». Le pack compte 181 icônes au trait, dont 16 de réseaux sociaux et de messageries (Facebook, Instagram, X, LinkedIn, YouTube, TikTok, WhatsApp, Telegram, Signal…), et 77 icônes 3D, dont une tuile aux couleurs de chaque réseau social ; une icône sans version 3D prend la plus proche (un WAF devient un pare-feu). Les couleurs des icônes 3D sont fixes : elles ne suivent pas le thème.

## Comparer un schéma au pare-feu

Dans « Diagrammes du projet », « Pare-feu » compare un diagramme à ce que dit le terrain. Collez un export de règles, ou choisissez un fichier CSV : une ligne par règle, avec `source;destination;port;protocole;action`. Les journaux de connexions se lisent de la même façon (choisissez « Journaux de connexions »). Le JSON de l'API d'un FortiGate, d'un OPNsense ou d'un pfSense se colle tel quel (voir « Pare-feu en direct »).

Une extrémité est reconnue par l'identifiant ou le nom d'une carte, ou par une adresse IPv4 écrite dans son sous-titre ou sa fiche. Une plage (`10.0.2.0/24`) vaut pour les cartes dont l'adresse y tombe.

Atlas range le résultat : flux confirmés, flux en service sans règle, flux refusés, flux fermés mais encore autorisés, flux prévus déjà ouverts, et ce qui passe sans être dessiné. Il propose ensuite des retouches, à cocher. **Aucune ne change un statut** : un flux hors schéma entre « à confirmer », le reste devient un point ouvert. C'est vous qui tranchez.

Limite : l'ordre des règles n'est pas rejoué. Une règle large placée avant une règle fine peut la masquer.

## Référentiel du projet

Dans la même fenêtre, « Référentiel du projet » liste les cartes de tous les diagrammes du projet. Une carte est la même d'un diagramme à l'autre quand elle porte le même identifiant. Atlas signale ce qui ne concorde pas : un identifiant sous deux noms, un nom sous deux identifiants, un flux dont les ports ou le statut changent selon le diagramme.

## Ce que les schémas savent dire en plus

- **Statut « repli »** : un secours qui prend le relais quand le chemin principal tombe. Signe ↺.
- **Appel interne** : un appel sans port, dans le même processus ou la même plate-forme. Il reste sur le schéma, mais sort de la matrice.
- **Simulation** : une étape peut nommer ce qu'un flux transporte à ce moment-là, et marquer un flux « perdu » ou « refusé » : le trait est alors barré.
- **Code décrit** : la fiche du diagramme peut indiquer le dépôt et le commit que le schéma décrit, et des sources cliquables.

## Assistant

Si l'administrateur l'a activé, un bouton « Assistant » apparaît en bas à droite. Décrivez ce que vous voulez : « crée un projet pour la paie », « fais un schéma à partir de ces flux », « ajoute un flux 443 du portail vers l'API ». L'assistant agit avec vos droits et vous donne le lien de ce qu'il crée.

**Un schéma depuis une photo.** Le bouton d'image, à gauche de la saisie, joint la photo d'un tableau blanc, un croquis ou la capture d'un schéma. Vous pouvez aussi coller une capture dans la saisie. L'assistant lit les boîtes, les flèches et les zones, puis crée le diagramme dans le projet ouvert. Un port n'est repris que s'il est écrit ; ce qui se lit mal passe « à confirmer », avec un point ouvert. L'image est réduite dans votre navigateur (ses métadonnées sont retirées), envoyée au fournisseur du modèle, et n'est pas conservée par Atlas. Le modèle choisi par l'administrateur doit savoir lire les images.

- Il ne peut rien supprimer, ni gérer les membres ou les partages.
- Il ne voit pas les projets TLP:RED.
- Chaque modification crée une version marquée « agent · Assistant » : vous pouvez revenir en arrière.
- Vos messages, l'image jointe et les contenus qu'il lit partent chez le fournisseur du modèle. N'y mettez pas de secret, ni la photo d'un schéma confidentiel.
- Relisez ce qu'il produit.

## Aide et avis

En bas à droite de chaque écran, « Aide et avis » permet d'écrire au support par WhatsApp, de laisser un avis (un problème, une idée) et d'ouvrir ce guide. N'écrivez ni mot de passe ni donnée sensible dans un avis.

## 10. Confort et accessibilité

- **Thème sombre** : menu du compte, ou menu « Affichage » dans l'éditeur. Le choix est gardé.
- **Clavier** : tout se fait sans souris. `Tab` parcourt, `Échap` revient d'un niveau, le premier arrêt de tabulation mène au contenu.
- **Masquer l'Inspecteur** : menu « Affichage », pour présenter.
- **Afficher les ports** : menu « Affichage », sur tous les traits visibles.

Raccourcis :

| Touche | Effet |
|---|---|
| `Ctrl K` | Rechercher |
| `Échap` | Revenir d'un niveau, fermer |
| `←` `→` | Étape précédente, suivante (simulation) |
| Espace | Lecture ou pause (simulation) |
| `Ctrl Z` | Annuler (mode modification) |
| `Ctrl D` | Dupliquer (mode modification) |
| `Ctrl C`, `Ctrl V` | Copier, coller des cartes (mode modification) |

## 11. En cas de souci

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| « Données refusées » à l'import | Le message liste les incohérences. Corrigez le fichier et réimportez. |
| « Aucune feuille de flux trouvée » | Il faut des colonnes Source, Destination et Port. |
| « Ce diagramme a été modifié entre-temps » | Quelqu'un a enregistré avant vous. Rechargez, puis refaites vos changements. |
| « Ce compte a expiré » | Demandez à un administrateur de le prolonger. |
| « Trop d'essais » | Attendez un quart d'heure. |
| Lien de partage indisponible | Il est expiré ou révoqué. Demandez-en un nouveau. |

## Tableau de bord

Dans « Mes projets », la barre de gauche mène au **Tableau de bord**. Il rassemble tous vos projets, les plus urgents d'abord. Pour chaque diagramme :

- **Dérive** : le résultat du dernier dépôt de journaux (« dérive », « conforme » ou « aucun dépôt ») ;
- **Flux à revoir** : jamais revus, ou revus il y a plus de 180 jours (90 jours ou un an au choix) ;
- **Commentaires** ouverts ;
- **Exposition** : la carte la plus exposée, son niveau et son score, et le nombre de cartes à 50 ou plus ;
- **Points ouverts** de la fiche.

Le nom d'un diagramme ouvre son éditeur. Un agent lit le même état avec l'outil `tableau_de_bord`.
