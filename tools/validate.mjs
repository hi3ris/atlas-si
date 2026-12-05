#!/usr/bin/env node
// Validation des données du site (aucune dépendance). Usage : node tools/validate.mjs [--strict] [--infos]
// Code de sortie 1 si une erreur bloquante est trouvée (ou un avertissement, avec --strict).
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');
const voirInfos = process.argv.includes('--infos');
const erreurs = [], avertissements = [], infos = [];

const html = readFileSync(join(racine, 'index.html'), 'utf8');
const charges = [...html.matchAll(/<script\s+src="(projets\/[^"]+\.js)"/g)].map(m => m[1]);
const presents = readdirSync(join(racine, 'projets')).filter(f => f.endsWith('.js') && !f.startsWith('_')).map(f => 'projets/' + f);
presents.filter(f => !charges.includes(f)).forEach(f => erreurs.push(`${f} existe mais n'est pas chargé par index.html`));
charges.filter(f => !presents.includes(f)).forEach(f => erreurs.push(`index.html charge ${f}, qui n'existe pas`));
if (!/<script\s+src="lib\/regles\.js"/.test(html)) erreurs.push('index.html ne charge pas lib/regles.js');

const ctx = { console };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const charger = f => {
  try { vm.runInContext(readFileSync(join(racine, f), 'utf8'), ctx, { filename: f }); return true; }
  catch (x) { erreurs.push(`${f} : erreur de syntaxe ou d'exécution : ${x.message}`); return false; }
};
charger('lib/icones.js');
charger('lib/icones-3d.js');
charger('lib/analyse.js');
charger('lib/nouveautes.js');
charger('lib/attack.js');
charger('lib/anime.js');
charger('lib/consignes.js');
charger('lib/regles.js');
const regles = ctx.ArchRegles;
if (!regles) { console.error('lib/regles.js illisible'); process.exit(1); }

const slugs = new Map();
for (const f of charges) {
  const avant = (ctx.PROJETS || []).length;
  if (!charger(f)) continue;
  const ajoutes = (ctx.PROJETS || []).slice(avant);
  if (ajoutes.length !== 1) { erreurs.push(`${f} doit ajouter exactement un projet à window.PROJETS (${ajoutes.length} ajouté(s))`); continue; }
  const P = ajoutes[0];
  if (slugs.has(P.slug)) erreurs.push(`slug « ${P.slug} » en double (${slugs.get(P.slug)} et ${f})`);
  slugs.set(P.slug, f);
  const r = regles.controler(P, { corriger: false });
  erreurs.push(...r.erreurs.map(m => `${f} — ${m}`));
  avertissements.push(...r.avertissements.map(m => `${f} — ${m}`));
  infos.push(...r.infos.map(m => `${f} — ${m}`));
  for (const z of regles.deplier(P)) {
    const rz = regles.controler(z, { corriger: false });
    erreurs.push(...rz.erreurs.map(m => `${f} — zoom — ${m}`));
    avertissements.push(...rz.avertissements.map(m => `${f} — zoom — ${m}`));
  }
}

const titre = (t, l) => l.length && console.log(`\n${t} (${l.length})\n` + l.map(m => '  · ' + m).join('\n'));
titre('ERREURS', erreurs);
titre('AVERTISSEMENTS', avertissements);
if (voirInfos) titre('INFOS', infos);
console.log(`\n${slugs.size} projet(s) · ${erreurs.length} erreur(s) · ${avertissements.length} avertissement(s)${strict ? ' · mode strict' : ''}`);
process.exit(erreurs.length || (strict && avertissements.length) ? 1 : 0);
