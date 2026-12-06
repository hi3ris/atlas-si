import { createHash } from 'node:crypto';

// Fichiers du site : en-têtes de cache et réponse 304.
// Les scripts de lib/ ne portent pas de numéro de version : le navigateur les garde mais revérifie à chaque chargement.
// Une page inchangée répond alors 304, sans corps. Polices et images changent rarement : gardées une semaine.
export const DUREES = { '/fonts/': 'public, max-age=604800', '/assets/': 'public, max-age=604800' };
export const REVALIDER = 'no-cache';

// Aperçu des liens : LinkedIn et les messageries veulent une adresse d'image absolue.
// L'origine vient de la configuration (ATLAS_ORIGINE), sinon de l'en-tête Host, s'il a la forme d'un nom d'hôte.
const HOTE = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i;
export function origineDe(config, hote) {
  if (config && config.origine) return config.origine;
  return HOTE.test(String(hote || '')) ? 'https://' + hote : '';
}
export function rendreAccueil(html, origine) {
  if (!origine) return html;
  return html.replace(/(<meta property="og:image" content=")([^"]+)(")/, (_, a, image, b) => a + origine + '/' + image.replace(/^\/+/, '') + b)
    .replace('<meta property="og:type"', '<meta property="og:url" content="' + origine + '/">\n<meta property="og:type"');
}

// En-têtes de sécurité, sur toutes les réponses.
// HSTS : le navigateur n'emploie plus que HTTPS pour ce site. Permissions-Policy : la caméra n'est permise qu'au site lui-même (photo d'un croquis).
export const ENTETES_SECURITE = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
};
// Politique de contenu de la page : rien ne vient d'ailleurs. Les scripts en ligne de la page sont permis par leur empreinte, calculée au démarrage.
export function politiqueContenu(html) {
  const empreintes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => "'sha256-" + createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
  return ["default-src 'self'", "script-src 'self' " + empreintes.join(' '), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "font-src 'self'", "connect-src 'self'", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
}

export function cacheStatique() {
  return async (c, next) => {
    await next();
    if (c.res.status !== 200) return;
    const chemin = c.req.path;
    const regle = Object.keys(DUREES).find(p => chemin.startsWith(p));
    c.header('Cache-Control', regle ? DUREES[regle] : REVALIDER);
    c.header('X-Content-Type-Options', 'nosniff');
    // Fichier inchangé depuis la copie du navigateur : 304, sans corps.
    const modifie = c.res.headers.get('Last-Modified'), demande = c.req.header('If-Modified-Since');
    if (!modifie || !demande || c.req.header('If-None-Match')) return;
    const m = Date.parse(modifie), d = Date.parse(demande);
    if (Number.isNaN(m) || Number.isNaN(d) || m > d) return;
    if (c.res.body) await c.res.body.cancel().catch(() => {});
    const entetes = new Headers(c.res.headers);
    for (const h of ['Content-Length', 'Content-Type', 'Content-Encoding']) entetes.delete(h);
    c.res = new Response(null, { status: 304, headers: entetes });
  };
}
