// Langue de l'interface : traducteur et dictionnaire anglais (lib/langue.js, lib/langue-en.js).
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const L = require('../lib/langue.js'); require('../lib/langue-en.js');
const D = globalThis.AtlasLangueEN;

// Le traducteur : exact, espaces gardés, symbole en tête, morceau connu dans un texte plus long, inconnu intact.
const tr = L.traducteur({ 'Fermer': 'Close', 'Enregistrer une version': 'Save a version', 'Composant sélectionné :': 'Selected component:', 'Serveur': 'Server' });
assert.equal(tr.texte('Fermer'), 'Close');
assert.equal(tr.texte('  Fermer\n'), '  Close\n');
assert.equal(tr.texte('✕ Fermer'), '✕ Close');
assert.equal(tr.texte('Composant sélectionné : Portail'), 'Selected component: Portail');
assert.equal(tr.texte('Mon serveur à moi'), 'Mon serveur à moi', 'un mot court n’est pas cherché dans un texte');
assert.equal(L.traducteur({ 'Statut': 'Status', 'à confirmer': 'to confirm' }).texte('Statut : à confirmer'), 'Status: to confirm');
assert.equal(tr.texte('Inconnu'), 'Inconnu'); assert.equal(tr.texte('42'), '42'); assert.equal(tr.texte(''), '');
assert.equal(L.choisie(), 'fr', 'sans choix : français');
// Modèles à trous : {} garde un nom, {n} un nombre, {t} un texte traduit à son tour ; {0}, {t2} désignent un trou par son rang.
const trm = L.traducteur({ 'Monter « {} »': 'Move “{}” up', '{n} étape(s)': '{n} step(s)', 'Les {n} premiers sur {n} {t}.': 'First {0} of {1} {t2}.', 'cartes reliées': 'connected cards', 'Clients': 'Customers' });
assert.equal(trm.texte('Monter « Clients »'), 'Move “Clients” up', 'un nom dans un modèle n’est pas traduit');
assert.equal(trm.texte('12 étape(s)'), '12 step(s)');
assert.equal(trm.texte('Les 8 premiers sur 17 cartes reliées.'), 'First 8 of 17 connected cards.');
assert.equal(trm.texte('Les huit premiers'), 'Les huit premiers', 'un modèle qui ne correspond pas laisse le texte');

// Le dictionnaire : des chaînes, aucune balise, et les écrans d'accès traduits.
assert.ok(Object.keys(D).length > 1500, 'dictionnaire trop court');
for (const [fr, en] of Object.entries(D)) {
  assert.equal(typeof en, 'string', fr); assert.ok(en.trim(), fr);
  assert.ok(!/<[a-z/!]/i.test(en), 'balise dans la traduction de « ' + fr + ' »');
}
for (const [fr, en] of [['Connectez-vous à Atlas', 'Sign in to Atlas'], ['Se déconnecter', 'Sign out'], ['Nouveautés', "What's new"], ['Mode exposé', 'Presentation mode']]) assert.equal(D[fr], en);

// Chaque entrée vient d'un texte encore présent dans le code : pas d'entrée orpheline.
const sources = ['index.html', ...fs.readdirSync('lib').filter(f => f.endsWith('.js') && !f.startsWith('langue')).map(f => 'lib/' + f), ...fs.readdirSync('serveur').filter(f => f.endsWith('.mjs')).map(f => 'serveur/' + f)]
  .map(f => fs.readFileSync(f, 'utf8')).join('\n').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\\'/g, "'").replace(/\s+/g, ' ');
// Pour un modèle, chaque morceau fixe doit se trouver dans le code.
const present = k => /\{[nt]?\d*\}/.test(k) ? k.split(/\{[nt]?\d*\}/).map(x => x.trim()).filter(x => x.length > 3).every(x => sources.includes(x)) : sources.includes(k.replace(/\s+/g, ' '));
const orphelines = Object.keys(D).filter(k => !present(k));
assert.ok(orphelines.length < Object.keys(D).length * 0.02, 'entrées sans texte source : ' + orphelines.slice(0, 10).join(' | '));

// Couverture : les textes d'interface écrits en français doivent avoir leur traduction.
// Balisage de index.html, infobulles, libellés et indications du code, textes des éléments construits avec h().
const tous = L.traducteur(D);
const FR = /[éèêàçùâîôû]|\b(le|la|les|des|du|une|pour|avec|dans|sur|est|vous|votre|aucun|cette)\b/i;
const textes = new Set();
const balisage = fs.readFileSync('index.html', 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ');
for (const m of balisage.matchAll(/>([^<>]+)</g)) textes.add(m[1]);
for (const m of balisage.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)) textes.add(m[1]);
for (const f of fs.readdirSync('lib').filter(f => f.endsWith('.js') && !f.startsWith('langue'))) {
  const s = fs.readFileSync('lib/' + f, 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  for (const m of s.matchAll(/(?:title|'aria-label'|placeholder)\s*:\s*'((?:[^'\\]|\\.)+)'\s*[,}]/g)) textes.add(m[1]);
  if (/^(client|editeur)\.js$/.test(f)) {
    for (const m of s.matchAll(/h\('[a-z0-9]+',[^\n]*?,\s*'((?:[^'\\]|\\.){3,})'\s*[,)]/g)) textes.add(m[1]);
    for (const m of s.matchAll(/(?:annoncer|alert|confirm|textContent\s*=)\s*\(?\s*'((?:[^'\\]|\\.){3,})'/g)) textes.add(m[1]);
  }
}
const net = t => t.replace(/\\n/g, ' ').replace(/\\'/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, '’').replace(/\s+/g, ' ').trim().replace(/ ·$/, ' · x');
const absents = [...textes].map(net).filter(t => t.length > 2 && !/\$\{/.test(t) && FR.test(t) && tous.texte(t) === t);
assert.deepEqual(absents, [], 'textes d’interface sans traduction dans lib/langue-en.js');
console.log('langue : OK (' + Object.keys(D).length + ' textes, ' + orphelines.length + ' sans source exacte, ' + textes.size + ' textes d’interface couverts)');
