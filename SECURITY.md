# Sécurité

## Signaler une faille

**N'ouvrez pas d'issue publique.** Passez par le signalement privé de GitHub : onglet « Security », bouton « Report a vulnerability ». Seuls les mainteneurs le voient.

Décrivez :
- la version (ou le commit) concernée ;
- comment reproduire, pas à pas ;
- ce qu'un attaquant obtient.

N'envoyez ni données réelles ni secrets, même les vôtres.

## Ce qui suit

- Accusé de réception sous 7 jours.
- Premier avis (faille confirmée ou non, gravité) sous 30 jours.
- Correctif publié dans `main`, puis avis de sécurité GitHub. Vous êtes cité si vous le souhaitez.

Merci de laisser 90 jours entre le signalement et toute publication, ou moins si le correctif est sorti.

## Versions suivies

Seule la branche `main` reçoit des correctifs. Il n'y a pas encore de version numérotée.

## Périmètre

Dans le périmètre : le serveur (`serveur/`), l'interface (`index.html`, `lib/`), le connecteur MCP, le script `tools/atlas-parefeu.mjs`.

Hors périmètre : une instance mal configurée (secret faible, TLS absent), les dénis de service par volume, les dépendances sans correctif disponible (signalez-les en amont).

## Ce qu'Atlas fait déjà

- Mots de passe hachés (scrypt), double authentification TOTP, jetons d'API stockés hachés.
- Requêtes qui modifient : contrôle d'origine. Cookies `HttpOnly`, `SameSite`.
- Webhooks : adresses publiques seulement, contrôle DNS contre les requêtes vers le réseau interne, corps signé HMAC.
- Clés des assistants chiffrées en base (`ATLAS_CLE_SECRETS`).
- Projets et diagrammes marqués TLP:RED : invisibles pour un jeton d’API qui n’en a pas reçu le droit explicite.
- En-têtes de sécurité sur toutes les réponses : HSTS, `X-Content-Type-Options`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`. La page porte une politique de contenu stricte : aucun script venu d'ailleurs, scripts en ligne permis par leur seule empreinte, aucune mise en cadre.
- Site ouvert à l'inscription : plafonds par compte non administrateur (projets, diagrammes par projet, volume stocké), plafond quotidien de messages à l'assistant, comptes jamais confirmés effacés après sept jours.
- Dépendances surveillées par `npm audit`.
