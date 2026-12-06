// Configuration lue dans l'environnement. Aucun secret n'a de valeur par défaut.
// Entier positif lu dans l’environnement, sinon la valeur par défaut.
const entier = (v, defaut) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : defaut; };

export function lireConfig(env = process.env) {
  const prod = env.NODE_ENV === 'production';
  return {
    baseDeDonnees: env.DATABASE_URL || '',
    port: Number(env.PORT) || 8080,
    // 'fermee' : après le premier compte (administrateur), seuls les administrateurs créent des comptes. 'ouverte' : chacun peut s'inscrire.
    // fermee : comptes créés par un administrateur. ouverte : demande validée par un administrateur. libre : ouvert dès l'adresse confirmée.
    inscription: ['ouverte', 'libre'].includes(env.ATLAS_INSCRIPTION) ? env.ATLAS_INSCRIPTION : 'fermee',
    cookieSecure: env.ATLAS_COOKIE_SECURE ? env.ATLAS_COOKIE_SECURE !== '0' : prod,
    // Origine publique du site (https://atlas.example.org) : sert au contrôle des requêtes et aux liens de partage.
    origine: (env.ATLAS_ORIGINE || '').replace(/\/$/, ''),
    // Courriels (confirmation d'adresse, réinitialisation du mot de passe). Par défaut : Gmail avec un mot de passe d'application.
    // Le mot de passe n'a pas de valeur par défaut ; les espaces d'affichage de Google sont retirés.
    courriel: {
      hote: env.ATLAS_SMTP_HOTE || 'smtp.gmail.com', port: Number(env.ATLAS_SMTP_PORT) || 465, tls: env.ATLAS_SMTP_TLS !== '0',
      utilisateur: (env.ATLAS_SMTP_UTILISATEUR || '').trim(), motDePasse: (env.ATLAS_SMTP_MOT_DE_PASSE || '').replace(/\s+/g, ''),
      expediteur: (env.ATLAS_SMTP_EXPEDITEUR || env.ATLAS_SMTP_UTILISATEUR || '').trim(),
    },
    // Support : numéro WhatsApp à joindre, au format international, chiffres seuls (les autres signes sont retirés). Vide : pas de lien.
    // Dépôt du code source, montré sur le site (AGPL : qui utilise l'instance doit pouvoir obtenir le code). Une instance modifiée met le sien.
    depot: /^https:\/\/[^\s"<>]{4,200}$/.test(env.ATLAS_DEPOT || '') ? env.ATLAS_DEPOT : 'https://github.com/hi3ris/atlas-si',
    supportWhatsapp: (env.ATLAS_SUPPORT_WHATSAPP || '').replace(/\D/g, '').slice(0, 15),
    // Assistant : la clé d'API du fournisseur, donnée par l'environnement (prioritaire), ou enregistrée par un administrateur
    // dans le site : elle est alors chiffrée avec ATLAS_CLE_SECRETS, que seul le serveur connaît.
    assistantCle: (env.ATLAS_ASSISTANT_CLE_API || '').trim(),
    cleSecrets: (env.ATLAS_CLE_SECRETS || '').trim(),
    // Adresse imposée par l'opérateur pour un service compatible OpenAI (un modèle local, un relais). Elle prime sur le réglage du site.
    assistantAdresse: (env.ATLAS_ASSISTANT_ADRESSE || '').trim().replace(/\/+$/, ''),
    dureeSessionJours: 14,
    tailleMaxCorps: 3 * 1024 * 1024,
    // Plafonds d'un compte qui n'est pas administrateur : le site peut être ouvert à tous sans qu'un compte remplisse la base.
    quotas: { projets: entier(env.ATLAS_MAX_PROJETS, 10), diagrammes: entier(env.ATLAS_MAX_DIAGRAMMES, 20), mo: entier(env.ATLAS_QUOTA_MO, 20) },
    // Messages à l'assistant par jour et par compte (hors administrateurs) : la clé d'API est celle de l'instance.
    assistantParJour: entier(env.ATLAS_ASSISTANT_PAR_JOUR, 10),
  };
}
