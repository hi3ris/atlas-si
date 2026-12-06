# Architecture avant / après d'une PR

`tools/atlas-avant-apres.mjs` compare deux états d'un dépôt git : la branche de base et la PR. Il dessine les dossiers de code et leurs imports, comme « Importer un dépôt de code… », et marque ce qui change :

- ＋ les dossiers, les liens et les services ajoutés (bordure verte pleine) ;
- − ceux qui sont retirés (bordure rouge en pointillés) ;
- ⚠ les cycles de dépendances nouveaux, ✓ ceux qui sont résolus.

L'état est écrit sur chaque carte et chaque lien : la couleur n'est pas seule à le dire.

## En local

```bash
node tools/atlas-avant-apres.mjs --avant=origin/main --apres=HEAD
```

Le résumé s'affiche. Le dossier `atlas-avant-apres/` contient :

| Fichier | Contenu |
|---|---|
| `resume.md` | Le résumé en Markdown, avec un schéma Mermaid que GitHub affiche |
| `avant-apres.svg` | Le schéma dessiné |
| `avant-apres.json` | Le projet Atlas : « Importer » l'ouvre dans l'éditeur |

Autres options : `--depot=chemin` (dépôt à lire), `--sortie=dossier`, `--lien=URL` (ajoute un lien au résumé), `--avant-dossier=` et `--apres-dossier=` (deux dossiers sur le disque, sans git).

Rien n'est envoyé : l'outil lit git et écrit des fichiers. Seuls les imports sont lus ; les tests, les dépendances et la documentation sont ignorés.

## Dans GitHub Actions

Atlas l'utilise sur ses propres PR : `.github/workflows/avant-apres.yml`. Le résumé va dans le récapitulatif de l'exécution, et dans un commentaire de la PR, mis à jour à chaque poussée. Sans changement d'architecture, aucun commentaire n'est créé. Une PR venue d'un fork n'a que le récapitulatif.

Pour un autre dépôt, copiez ce workflow et remplacez l'étape « Comparer » par :

```yaml
      - uses: actions/checkout@v4
        with:
          repository: hi3ris/atlas-si
          path: .atlas
      - name: Comparer les deux états
        env:
          BASE: ${{ github.base_ref }}
        run: node .atlas/tools/atlas-avant-apres.mjs --avant="origin/$BASE" --apres=HEAD --sortie=atlas-avant-apres
```

Le premier `actions/checkout` (celui de votre dépôt) garde `fetch-depth: 0`, pour que la branche de base soit lisible.
