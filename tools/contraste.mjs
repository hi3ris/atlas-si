#!/usr/bin/env node
// Contrôle le contraste des couleurs de texte du système de design (WCAG : 4.5:1 pour du texte normal).
// Les variables sont lues dans index.html : thème clair (:root) et thème sombre (body.dark).
// Usage : node tools/contraste.mjs — code de sortie 1 si un couple est sous le seuil.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const bloc = selecteur => { const m = new RegExp(selecteur.replace(/[.:]/g, '\\$&') + '\\{([^}]*)\\}').exec(html); if (!m) throw new Error('Bloc introuvable : ' + selecteur); return m[1]; };
const variables = texte => Object.fromEntries([...texte.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(m => [m[1], m[2]]));
const clair = variables(bloc(':root')), sombre = { ...clair, ...variables(bloc('body.dark')) };

const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Couples texte / fond réellement utilisés. Les couleurs de couche (internet, edge…) ne servent pas de couleur de texte.
const COUPLES = [
  ['text', 'bg'], ['text', 'surface'], ['text', 'surface2'],
  ['muted', 'bg'], ['muted', 'surface'], ['muted', 'surface2'], ['muted', 'sunken'],
  ['faint', 'bg'], ['faint', 'surface'], ['faint', 'surface2'],
  ['on-primary', 'primary'], ['primary', 'surface'], ['primary', 'primary-soft'],
  ['accent', 'surface'], ['accent', 'accent-soft'],
  ['ok', 'ok-soft'], ['warn', 'warn-soft'], ['danger', 'danger-soft'], ['danger', 'surface'],
  ['sel', 'surface'],
];
let echecs = 0;
for (const [nom, t] of [['clair', clair], ['sombre', sombre]]) {
  for (const [a, b] of COUPLES) {
    if (!t[a] || !t[b]) { console.error(`  ✗ thème ${nom} : variable --${t[a] ? b : a} absente`); echecs++; continue; }
    const r = ratio(t[a], t[b]);
    if (r < 4.5) { console.error(`  ✗ thème ${nom} : --${a} sur --${b} = ${r.toFixed(2)}:1`); echecs++; }
  }
}
console.log(echecs ? `\n${echecs} couple(s) sous 4.5:1` : `contraste : ${COUPLES.length} couples vérifiés dans chaque thème, tous à 4.5:1 ou plus`);
process.exit(echecs ? 1 : 0);
