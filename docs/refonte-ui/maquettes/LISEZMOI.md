# Maquettes de la refonte

Ouvrir `index.html` : la table de toutes les maquettes, avec capture et lien vers la version interactive.

```
# depuis la racine du dépôt (les polices sont servies depuis /fonts)
python -m http.server 8000
# puis http://localhost:8000/docs/refonte-ui/maquettes/
```

- `*.dc.html` : maquettes interactives. `support.js` (lecteur minimal, documentation seulement) les rend dans n'importe quel navigateur.
- Propriétés dans l'adresse : `Connexion.dc.html?etat=premier&sombre=true`, `Projets.dc.html?etat=trente`.
  - Connexion : `etat` = connexion, inscription, premier, erreur, essais, envoi · `ouvertes` · `sombre` · `animation`.
  - Projets : `etat` = liste, vide, aucun-resultat, un-seul, trente · `vue` = auto, cartes, liste · `dialogue` · `renommer` · `menuCompte` · `admin` · `sombre`.
  - Physique : `face` = cablage, avant · `cables` = selection, tous, aucun · `selection` = swc, swd, fw, rt, web, db, nas · `simulation` · `sombre`.
  - Éditeur : `Main.dc.html?simulation=true`, `sombre=true` sur la plupart des écrans.
- `archive/planche/` : première version de la connexion et de Mes projets (« planche d'atlas »), remplacée par la version SaaS.
- `rendus/*.png` : captures (1440, 1024 et 390 px, clair et sombre).

Ces fichiers sont des références visuelles : le code de l'application ne doit pas en dépendre.
