# Contribuer à Atlas

Merci de votre intérêt. Atlas est un éditeur d'architecture SI, écrit en français, sous licence AGPL-3.0.

## Avant de commencer

- Un bogue, une idée : ouvrez une issue avec le bon modèle.
- Une faille de sécurité : **pas d'issue publique**, voir [SECURITY.md](SECURITY.md).
- Un changement important (nouvelle vue, modèle de données, API) : ouvrez d'abord une issue pour en parler.

## Installer

Node 20 ou plus, PostgreSQL 14 ou plus.

```bash
npm ci
```

Il faut une base PostgreSQL, par exemple `postgres://atlas:atlas@127.0.0.1:5432/atlas`. Les migrations s'appliquent au démarrage.

```bash
DATABASE_URL=postgres://atlas:atlas@127.0.0.1:5432/atlas npm start
```

Ouvrez `http://localhost:8080` et créez le premier compte. Pour tout lancer dans Docker, voir le [README](README.md).

L'interface seule s'ouvre aussi sans serveur : ouvrez `index.html` dans un navigateur.

## Tester

Tout doit rester vert avant une PR :

```bash
npm run valider
```

```bash
node tests/smoke.mjs
```

```bash
DATABASE_URL_TEST=postgres://atlas:atlas@127.0.0.1:5432/atlas_test npm test
```

```bash
DATABASE_URL_TEST=postgres://atlas:atlas@127.0.0.1:5432/atlas_test node tests/serveur.e2e.mjs
```

La base de test est **vidée** à chaque lancement : n'utilisez jamais une base qui compte.

## Règles du code

- **Aucun framework, aucune ressource tierce** dans l'interface : HTML, CSS et JavaScript simples. Les polices sont dans `fonts/`.
- Le serveur n'ajoute une dépendance que si elle est indispensable.
- Identifiants, commentaires et textes d'interface **en français**, phrases courtes.
- Tout nouveau texte d'interface a sa traduction dans `lib/langue-en.js` (un test le vérifie).
- Accessibilité : clavier, focus visible, contraste 4.5:1 au moins, jamais d'information portée par la seule couleur.
- Une fonction visible ajoute une entrée dans `lib/nouveautes.js` et une section dans `docs/guide.md`.
- Un changement du modèle, de l'API ouverte aux jetons ou des outils MCP met à jour `docs/agents.md` dans la même PR (un test le vérifie).

## Données

**Jamais de données réelles** dans le dépôt : ni schéma d'une vraie organisation, ni adresse IP de production, ni nom de machine réel, ni secret. Les exemples sont fictifs (`projets/demo.js`, `tests/fixtures/`).

## Proposer une PR

1. Une branche par sujet, à partir de `main`.
2. Des commits clairs, en français.
3. Une PR qui dit pourquoi, ce qui change, et comment vous l'avez testé.
4. La CI doit être verte.

En contribuant, vous acceptez que votre code soit publié sous AGPL-3.0.

## Comportement

Ce projet suit un [code de conduite](CODE_OF_CONDUCT.md).
