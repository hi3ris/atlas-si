---
name: atlas
description: Lire, créer et modifier des diagrammes d'architecture de système d'information dans Atlas (schéma des flux, couches, cartes, liens, simulations) par son API. À utiliser quand on demande de créer, compléter ou corriger un schéma, un diagramme de flux ou une matrice dans Atlas, ou quand « Atlas » ou l'adresse d'une instance Atlas est mentionné.
---

# Atlas

Atlas est un éditeur web d'architecture de système d'information. Cette compétence permet d'y lire, créer et modifier des diagrammes par l'API, à la place de la personne.

## Avant de commencer

Deux variables d'environnement sont nécessaires :

- `ATLAS_URL` : l'adresse de l'instance, sans barre finale (exemple : `https://atlas.example.org`).
- `ATLAS_JETON` : un jeton d'accès, créé par la personne sur la page « Agents » de son instance.

Si l'une manque, dites-le à la personne et expliquez-lui où créer le jeton (`ATLAS_URL/#agents`). Ne demandez jamais le jeton dans la conversation.

Règles sur le jeton : ne l'affichez pas, ne l'écrivez dans aucun fichier, commit ou message. Passez-le seulement dans l'en-tête `Authorization: Bearer $ATLAS_JETON`.

## Marche à suivre

1. **Lisez le guide de l'instance** : `curl -s -H "Authorization: Bearer $ATLAS_JETON" "$ATLAS_URL/agents.md"`. Le guide n'est servi qu'avec le jeton. Il fait foi sur le format d'un diagramme et sur les routes ; il suit la version installée. Lisez-le à chaque nouvelle tâche.
2. **Vérifiez vos droits** : `curl -s -H "Authorization: Bearer $ATLAS_JETON" "$ATLAS_URL/api/session"`. Le champ `jeton` dit si vous pouvez écrire et si vous êtes limité à un projet.
3. **Repérez la cible** : `GET /api/projets`, puis `GET /api/projets/ID?contenu=1`. Si la demande ne dit pas clairement quel projet ou quel diagramme, demandez avant d'écrire.
4. **Composez ou modifiez le contenu**, en suivant le guide. Pour créer, donnez la liste des flux à `POST /api/diagrammes/composer` : l'instance fait la mise en page. Pour une modification, partez du contenu lu et ne changez que ce qui est demandé.
5. **Contrôlez à blanc** : `POST /api/diagrammes/controler` avec `{ "nom", "contenu" }`. Corrigez jusqu'à `valide: true`.
6. **Enregistrez** : `POST /api/projets/ID/diagrammes` pour créer, `PUT /api/diagrammes/ID` avec `version` pour modifier. Mettez un `commentaire` d'une phrase.
7. **Rendez compte** : ce qui a été créé ou modifié, et le lien `$ATLAS_URL/#ID_DU_DIAGRAMME`.

Exemple d'appel :

```bash
curl -s -X POST "$ATLAS_URL/api/diagrammes/controler" \
  -H "Authorization: Bearer $ATLAS_JETON" -H "Content-Type: application/json" \
  --data @diagramme.json
```

## À respecter

- **Conflit (409)** : quelqu'un a enregistré entre-temps. Relisez le diagramme et refaites la modification. N'écrasez jamais.
- **Rien à supprimer** : un jeton ne supprime rien, et ne touche ni aux membres, ni aux partages, ni aux comptes. N'essayez pas de contourner.
- **Pas de données inventées** : ports, adresses, noms de serveurs viennent de la personne ou de ses documents. Une information manquante devient un flux `a-confirmer` ou `a-definir`, et vous le signalez.
- **Confidentialité** : un projet peut porter une mention de diffusion restreinte. Ne recopiez son contenu nulle part ailleurs que nécessaire à la tâche, et jamais vers un service extérieur.
- **Points ouverts** : ce qui reste à décider va dans `ecarts`. Un point réglé passe à `{ t, clos: true }`, il n'est pas supprimé.
- **Mise en page** : cartes dans la bande de leur couche, 190 px au moins entre deux centres voisins, grille de 8 px, textes courts.

## Si l'accès échoue

- `401` : jeton invalide, expiré ou révoqué. La personne doit en créer un nouveau.
- `403` : action fermée aux jetons, ou jeton en lecture seule. Dites ce qu'il faudrait (un jeton en écriture, ou une action à faire par la personne sur le site).
- Hôte injoignable depuis un environnement distant : l'adresse de l'instance doit être autorisée dans les réglages réseau de cet environnement.
