// Démarrage : applique les migrations, puis sert l'API et les fichiers du site.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { lireConfig } from './config.mjs';
import { ouvrir, migrer } from './bd.mjs';
import { creerApp } from './app.mjs';
import { cacheStatique, origineDe, rendreAccueil, politiqueContenu } from './statique.mjs';

const config = lireConfig();
const sql = ouvrir(config.baseDeDonnees);
const faites = await migrer(sql);
if (faites.length) console.log('Migrations appliquées : ' + faites.join(', '));

const app = creerApp({ sql, config });
app.get('/sante', c => c.text('ok'));
// Seuls les fichiers du site sont servis : pas le code du serveur, ni les tests, ni la configuration.
const racine = relative(process.cwd(), join(dirname(fileURLToPath(import.meta.url)), '..')) || '.';
for (const chemin of ['/lib/*', '/fonts/*', '/projets/*', '/assets/*']) app.get(chemin, cacheStatique(), serveStatic({ root: racine }));
// La page ne transmet pas son adresse aux autres sites : un lien de partage (/?partage=…) ne fuit pas par l'en-tête Referer.
// Guide d'utilisation : public, sans secret. La page « Aide » du site le lit.
const guide = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'guide.md'), 'utf8');
app.get('/guide.md', c => c.body(guide, 200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }));
app.use('/', async (c, next) => { await next(); c.header('Referrer-Policy', 'no-referrer'); c.header('Cache-Control', 'no-cache'); c.header('X-Frame-Options', 'DENY'); });
// Page d'accueil : lue une fois, l'image d'aperçu des liens y prend une adresse absolue.
const accueil = readFileSync(join(racine, 'index.html'), 'utf8'), csp = politiqueContenu(accueil);
app.get('/', c => { c.header('Content-Security-Policy', csp); return c.html(rendreAccueil(accueil, origineDe(config, c.req.header('host')))); });

const serveur = serve({ fetch: app.fetch, port: config.port }, i => console.log(`Atlas écoute sur le port ${i.port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { serveur.close(); sql.end({ timeout: 5 }).then(() => process.exit(0)); });
