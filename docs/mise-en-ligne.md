# Mettre Atlas en ligne (Fly.io + Neon)

Le site tourne dans une machine Fly.io. La base PostgreSQL est chez Neon. Comptez un quart d'heure.

Aucun secret ne va dans le dépôt : l'adresse de la base et le jeton de déploiement restent chez Fly.io et dans les secrets GitHub.

## 1. La base : Neon

1. Créer un compte sur [neon.tech](https://neon.tech), puis un projet. Choisir une région proche (Francfort).
2. Copier l'adresse de connexion (« Connection string »), version **directe**, pas « pooled ». Elle finit par `?sslmode=require`.

Les tables sont créées toutes seules au premier démarrage.

## 2. L'application : Fly.io

Installer `flyctl` ([fly.io/docs/flyctl/install](https://fly.io/docs/flyctl/install/)), puis, dans le dossier du dépôt :

```bash
fly auth login
```

```bash
fly launch --no-deploy --copy-config --name MON-APPLICATION --region cdg
```

`MON-APPLICATION` est un nom libre, unique sur Fly.io. Répondre non aux propositions de base de données.

```bash
fly secrets set DATABASE_URL="ADRESSE-NEON" ATLAS_ORIGINE="https://MON-APPLICATION.fly.dev" --app MON-APPLICATION
```

```bash
fly deploy --app MON-APPLICATION
```

## 3. Le premier compte

Ouvrir `https://MON-APPLICATION.fly.dev` **tout de suite** et créer le premier compte : il devient administrateur. Ensuite les inscriptions sont fermées ; c'est l'administrateur qui crée les autres comptes, avec une durée de validité s'il le souhaite (bouton « Comptes »).

La double authentification est obligatoire. À la première connexion, chaque personne :

1. scanne un code QR avec une application d'authentification (Aegis, FreeOTP, Google Authenticator, Microsoft Authenticator…) ;
2. saisit le code à 6 chiffres ;
3. range ses dix codes de secours, qui ne sont affichés qu'une fois.

Téléphone perdu : un code de secours remplace le code de l'application. Sans code de secours, un administrateur remet le second facteur à zéro depuis « Comptes ». Si le seul administrateur est bloqué, la commande se lance sur le serveur :

```bash
fly ssh console --app MON-APPLICATION -C "node serveur/reinitialiser-a2f.mjs moi@example.org"
```

## 4. Déploiement automatique

Le fichier `.github/workflows/deployer.yml` redéploie à chaque fusion sur `main`. Il lui faut deux réglages dans GitHub, *Settings → Secrets and variables → Actions* :

| Type | Nom | Valeur |
|---|---|---|
| Variable | `FLY_APP` | `MON-APPLICATION` |
| Secret | `FLY_API_TOKEN` | le jeton donné par la commande ci-dessous |

```bash
fly tokens create deploy --app MON-APPLICATION
```

Tant que la variable `FLY_APP` n'existe pas, le déploiement est sauté sans erreur.

## 5. Importer des projets existants

L'outil `tools/importer-projets.mjs` envoie des fichiers de projet (`*.js` au format `window.PROJETS.push({…})`, ou `*.json`) dans votre instance. Les fichiers sont lus sur votre poste et envoyés à votre instance seulement.

Contrôler d'abord, sans rien envoyer :

```bash
node tools/importer-projets.mjs --dossier ../mon-depot/projets --essai
```

Puis importer. Le mot de passe et le code à 6 chiffres sont demandés au clavier. Le compte doit avoir déjà configuré sa double authentification sur le site.

```bash
node tools/importer-projets.mjs --site https://MON-APPLICATION.fly.dev --courriel moi@example.org --dossier ../mon-depot/projets --projet "Mes architectures"
```

Chaque fichier devient un diagramme du projet nommé. Relancer la commande ne crée pas de doublon : un diagramme du même nom est laissé tel quel.

## 6. Inscriptions et courriels

`ATLAS_INSCRIPTION` se règle dans `fly.toml` :

- `fermee` : seuls les administrateurs créent des comptes ;
- `ouverte` : chacun peut demander un compte, et un administrateur le valide avant la première connexion ;
- `libre` : chacun crée son compte. Il s'ouvre dès que la personne a confirmé son adresse par courriel, sans administrateur. Il faut donc que les courriels soient configurés : sans eux, `libre` se comporte comme `ouverte`.

Un site ouvert à tous garde des garde-fous. Un compte non administrateur crée au plus 10 projets (`ATLAS_MAX_PROJETS`), 20 diagrammes par projet (`ATLAS_MAX_DIAGRAMMES`), et ses projets pèsent au plus 20 Mo, historique compris (`ATLAS_QUOTA_MO`). Il envoie au plus 10 messages par jour à l'assistant (`ATLAS_ASSISTANT_PAR_JOUR`). Un administrateur peut changer les plafonds d'un compte depuis « Comptes ». Chacun voit les siens dans « Mon compte ». Un compte dont l'adresse n'est jamais confirmée est effacé au bout de sept jours.

Pour confirmer les adresses et permettre « Mot de passe oublié », Atlas envoie des courriels par SMTP. Avec un compte Google :

1. Activez la validation en deux étapes du compte Google, puis créez un **mot de passe d'application** (Compte Google › Sécurité › Mots de passe des applications).
2. Donnez-le à l'application, comme secret. Ne l'écrivez jamais dans un fichier ni dans une conversation :

```bash
fly secrets set ATLAS_SMTP_UTILISATEUR="vous@gmail.com" ATLAS_SMTP_MOT_DE_PASSE="LE-MOT-DE-PASSE-D-APPLICATION" --app MON-APPLICATION
```

Les liens envoyés partent de `ATLAS_ORIGINE` : vérifiez qu'elle porte bien votre nom de domaine.

| Variable | Rôle | Défaut |
|---|---|---|
| `ATLAS_SMTP_UTILISATEUR` | Compte d'envoi | aucun |
| `ATLAS_SMTP_MOT_DE_PASSE` | Mot de passe d'application (secret) | aucun |
| `ATLAS_SMTP_EXPEDITEUR` | Adresse d'expédition | le compte d'envoi |
| `ATLAS_SMTP_HOTE`, `ATLAS_SMTP_PORT` | Serveur SMTP, TLS dès la connexion (le port 587 avec STARTTLS n'est pas pris en charge) | `smtp.gmail.com`, `465` |

Sans ces secrets, rien n'est envoyé : l'adresse n'est pas confirmée (la validation par un administrateur reste exigée) et « Mot de passe oublié » n'apparaît pas.

## 7. Support et avis

En bas de chaque écran, « Aide et avis » propose d'écrire au support par WhatsApp et de laisser un avis.

- **WhatsApp** : donnez le numéro au format international. Il n'est montré qu'aux personnes connectées. Sans lui, le lien n'apparaît pas.

```bash
fly secrets set ATLAS_SUPPORT_WHATSAPP="+228XXXXXXXX" --app MON-APPLICATION
```

- **Avis** : ils sont enregistrés dans la base. Un administrateur les lit dans « Avis reçus » (barre de gauche de « Mes projets ») et les marque traités avec une note. Un agent branché par MCP avec le compte d'un administrateur peut les lire (`lire_avis`) et les marquer traités (`traiter_avis`).

## 8. Assistant

L'assistant converse avec les personnes connectées et agit sur Atlas avec leurs droits : créer un projet, composer un diagramme, retoucher une fiche. Il a les bornes d'un agent : rien ne se supprime, et les projets TLP:RED lui sont fermés.

Un administrateur le règle dans « Mes projets » › Administration › Assistant : fournisseur, modèle, clé d'API, activation.

| Fournisseur | Appel |
|---|---|
| Anthropic (Claude) | SDK officiel. Modèle par défaut : `claude-opus-5-5` |
| OpenAI | API « chat/completions » d'OpenAI |
| xAI (Grok) | API « chat/completions » de xAI |
| Autre service compatible OpenAI | L'adresse que vous donnez (https) |

La clé d'API se donne de deux façons. Elle n'est jamais affichée, seulement ses quatre derniers caractères.

- **Par le site** : elle est chiffrée en base. Le serveur doit avoir une clé de chiffrement, à poser une fois :

```bash
fly secrets set ATLAS_CLE_SECRETS="$(openssl rand -base64 32)" --app MON-APPLICATION
```

- **Par la configuration du serveur** : `ATLAS_ASSISTANT_CLE_API`. Elle prime sur celle du site.

`ATLAS_ASSISTANT_ADRESSE` impose l'adresse d'un service compatible (un modèle local, un relais).

À savoir : les messages et les contenus que l'assistant lit partent chez le fournisseur choisi. Chaque personne est limitée à 40 messages par heure.

## 9. Webhooks

Les webhooks se règlent par projet (voir le guide). Ils demandent `ATLAS_CLE_SECRETS`, comme la clé de l'assistant : leur secret de signature est chiffré en base.

Le serveur n'appelle que des adresses `https` sur un nom de domaine public. Il vérifie la résolution DNS avant l'envoi, ne suit aucune redirection et attend cinq secondes au plus. Un envoi qui échoue n'est pas rejoué : l'état du dernier envoi est visible dans les paramètres du projet.

## Bon à savoir

- **Nom de domaine** : `fly certs add atlas.example.org --app MON-APPLICATION`, créer l'enregistrement DNS indiqué, puis mettre `ATLAS_ORIGINE` à la nouvelle adresse avec `fly secrets set`.
- **Veille** : la machine s'arrête sans visiteur et redémarre à la première visite (quelques secondes). Neon fait de même pour la base.
- **Sauvegardes** : Neon garde un historique de la base ; sa durée dépend de l'offre. Chaque diagramme garde aussi ses versions dans Atlas, et « Données JSON » l'exporte.
- **Coût** : vérifier les offres en cours de Fly.io et de Neon avant de créer les comptes ; elles changent.
- **Ailleurs que Fly.io** : la même image Docker tourne partout, voir `docker-compose.yml`.
