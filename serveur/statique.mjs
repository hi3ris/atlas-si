// Fichiers du site : en-têtes de cache et réponse 304.
// Les scripts de lib/ ne portent pas de numéro de version : le navigateur les garde mais revérifie à chaque chargement.
// Une page inchangée répond alors 304, sans corps. Polices et images changent rarement : gardées une semaine.
export const DUREES = { '/fonts/': 'public, max-age=604800', '/assets/': 'public, max-age=604800' };
export const REVALIDER = 'no-cache';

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
