# Atlas — notes pour Claude Code

Éditeur web d'architecture SI (flux, architecture logique/physique, matrice, simulations). AGPL-3.0, interface et code en français.

## Stack
- Front : `index.html` + `lib/*.js`, HTML/CSS/JS simples. **Aucun framework, aucune ressource tierce** (polices dans `fonts/`).
- Serveur : Node ≥ 20, Hono, PostgreSQL (`serveur/`).
- Tests : `npm test`, `npm run valider`, `tests/smoke.mjs`, `tests/serveur.e2e.mjs`. Tout doit rester vert.

## Chantier en cours : refonte de l'interface
**Lire d'abord `docs/refonte-ui/HANDOVER.md`.** Il contient les décisions, la correspondance des anciens boutons et le plan par lots (L0 → L9), une PR par lot.

Références :
- `docs/refonte-ui/atlas.css` : tokens (clair par défaut, `.dark`) et composants, source de vérité.
- `docs/refonte-ui/maquettes/*.dc.html` : maquettes des écrans (lire le balisage et les styles inline ; ignorer `support.js`, `<x-dc>`, `{{…}}`, `data-dc-script`).
- `docs/refonte-ui/HANDOVER-accueil.md` : connexion et « Mes projets » (version SaaS), avec `atlas-accueil.css` et `globe.js`.
- `docs/refonte-ui/HANDOVER-physique.md` : vue physique réaliste (baie, façades, câbles), avec `faces.js` et `atlas-physique.css`.
- `docs/refonte-ui/logo/` : logo officiel, favicon, icônes PNG.

## Règles
- **Guide des agents** : `docs/agents.md` est ce qu'un agent sait d'Atlas (servi par `/agents.md` et par l'outil MCP `lire_guide`). Tout changement du modèle, de l'API ouverte aux jetons ou des outils MCP s'accompagne de sa mise à jour, dans la même PR. Un test de `serveur/tests/api.test.mjs` le vérifie.
- Une branche par lot : `feat/refonte-ui-l0`, `feat/refonte-ui-l1`…
- Présenter le plan d'un lot avant de coder.
- Identifiants, commentaires et textes d'interface en français, phrases courtes.
- Accessibilité : clavier, focus visible, contraste ≥ 4.5:1, jamais d'information portée par la seule couleur.
