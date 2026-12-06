// Test de l'outil « avant / après » : deux états d'un petit dépôt, lus dans git, comparés.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { lireRef, lireDossier, comparer, resume, svg, mermaid, MARQUE } from '../tools/atlas-avant-apres.mjs';

const racine = mkdtempSync(join(tmpdir(), 'atlas-aa-'));
const git = (...a) => execFileSync('git', ['-C', racine, '-c', 'user.name=test', '-c', 'user.email=test@exemple.tg', ...a]).toString().trim();
const poser = fichiers => { for (const [chemin, texte] of Object.entries(fichiers)) { if (texte === null) { rmSync(join(racine, chemin)); continue; } mkdirSync(join(racine, dirname(chemin)), { recursive: true }); writeFileSync(join(racine, chemin), texte); } };

git('init', '-q');
poser({ 'package.json': '{"name":"boutique"}', 'src/api/index.js': "import { lire } from '../db/client.js';", 'src/db/client.js': "import pg from 'pg';", 'src/ancien/vieux.js': "import { lire } from '../db/client.js';", 'tests/api.test.js': "import '../src/api/index.js';" });
git('add', '-A'); git('commit', '-q', '-m', 'avant');
poser({ 'src/ancien/vieux.js': null, 'src/api/index.js': "import { lire } from '../db/client.js';\nimport { garder } from '../cache/redis.js';", 'src/cache/redis.js': "import Redis from 'ioredis';\nimport { lire } from '../db/client.js';", 'src/db/client.js': "import pg from 'pg';\nimport '../api/index.js';" });
git('add', '-A'); git('commit', '-q', '-m', 'après');

const avant = lireRef(racine, 'HEAD~1'), apres = lireRef(racine, 'HEAD');
assert.ok(avant.some(f => f.chemin.endsWith('src/ancien/vieux.js')) && !avant.some(f => f.chemin.includes('tests/')), 'les tests ne sont pas lus');
const r = comparer(avant, apres);
const etat = k => (r.zones.find(z => z.k === k) || {}).e;
assert.equal(etat('cache'), 'ajoute'); assert.equal(etat('Redis'), 'ajoute'); assert.equal(etat('ancien'), 'retire'); assert.equal(etat('api'), 'egal'); assert.equal(etat('PostgreSQL'), 'egal');
assert.equal(r.flux.find(f => f.k === 'api>cache').e, 'ajoute'); assert.equal(r.flux.find(f => f.k === 'ancien>db').e, 'retire');
assert.equal(r.cyclesNouveaux.length, 1, 'le cycle api ↔ db est nouveau');
// Toutes les cartes des deux états sont dessinées, à une place chacune.
assert.equal(r.contenu.N.length, r.zones.length);
assert.ok(r.contenu.N.find(n => n.l === 'cache').s.startsWith('＋ ajouté') && r.contenu.N.find(n => n.l === 'ancien').s.startsWith('− retiré'), 'l’état est écrit, pas seulement en couleur');

const md = resume(r);
assert.ok(md.startsWith(MARQUE) && /＋ 2 cartes/.test(md) && /− 1 carte/.test(md) && /⚠ 1 cycle nouveau/.test(md) && /Nouveaux services : Redis \(port 6379\)/.test(md), md);
assert.ok(md.includes('```mermaid') && /classDef ajoute/.test(md) && /class n\d+(,n\d+)* ajoute/.test(md) && /linkStyle \d+ stroke:#B3261E/.test(md));
const dessin = svg(r);
assert.ok(dessin.startsWith('<svg') && dessin.includes('stroke="#1E7B3A"') && dessin.includes('stroke-dasharray="6 4"') && dessin.includes('＋ ajouté'));
assert.ok(mermaid(r).split('\n')[1] === 'flowchart TB');

// Aucun changement : une phrase, pas de schéma.
const pareil = resume(comparer(apres, apres));
assert.ok(pareil.includes('Aucun changement d’architecture') && !pareil.includes('mermaid'));

// Dépôt créé par la PR : tout est ajouté. Dossiers sur le disque : même lecture que git.
const nouveau = comparer([], apres);
assert.ok(nouveau.zones.every(z => z.e === 'ajoute'));
const disque = lireDossier(racine);
assert.deepEqual(disque.map(f => f.chemin).sort(), apres.map(f => f.chemin).sort());

// La ligne de commande écrit les trois fichiers.
const sortie = join(racine, '..', 'aa-sortie-' + Date.now());
execFileSync('node', [new URL('../tools/atlas-avant-apres.mjs', import.meta.url).pathname, '--depot=' + racine, '--avant=HEAD~1', '--apres=HEAD', '--sortie=' + sortie]);
assert.ok(readFileSync(join(sortie, 'resume.md'), 'utf8').startsWith(MARQUE) && JSON.parse(readFileSync(join(sortie, 'avant-apres.json'), 'utf8')).N.length === r.zones.length && readFileSync(join(sortie, 'avant-apres.svg'), 'utf8').startsWith('<svg'));
if (process.env.GARDER) console.log(sortie); else rmSync(racine, { recursive: true, force: true }); if (!process.env.GARDER) rmSync(sortie, { recursive: true, force: true });
console.log('avant / après : OK');
