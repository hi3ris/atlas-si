#!/usr/bin/env node
// Importe des fichiers de projet (projets/*.js ou *.json) dans une instance Atlas en ligne, par son API.
// Les fichiers restent sur votre poste : ils sont lus ici puis envoyés à votre instance, nulle part ailleurs.
//
//   node tools/importer-projets.mjs --site https://atlas.example.org --courriel moi@example.org \
//        --dossier ../mon-depot/projets [--projet "Mes architectures"] [--essai]
//
// Le mot de passe et le code de double authentification sont demandés au clavier (ou lus dans ATLAS_MOT_DE_PASSE et ATLAS_CODE). --essai contrôle les fichiers sans rien envoyer.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { controler } = require('../lib/regles.js');

const args = process.argv.slice(2);
const opt = nom => { const i = args.indexOf('--' + nom); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const dossier = opt('dossier'), site = String(opt('site') || '').replace(/\/$/, ''), courriel = opt('courriel'), essai = !!opt('essai');
const nomProjet = opt('projet') === true ? null : opt('projet');
if (!dossier || (!essai && (!site || !courriel))) {
  console.error('Usage : node tools/importer-projets.mjs --site <adresse> --courriel <compte> --dossier <dossier> [--projet <nom>] [--essai]');
  process.exit(2);
}

// Un fichier .js de projet appelle window.PROJETS.push({...}) : on l'exécute dans un bac à sable sans accès au système.
function lireFichier(chemin) {
  const texte = readFileSync(chemin, 'utf8');
  if (extname(chemin) === '.json') { const j = JSON.parse(texte); return Array.isArray(j) ? j : [j]; }
  const fenetre = { PROJETS: [] };
  vm.runInNewContext(texte, { window: fenetre }, { timeout: 2000, filename: basename(chemin) });
  return fenetre.PROJETS;
}

const fichiers = (statSync(dossier).isDirectory() ? readdirSync(dossier).map(f => join(dossier, f)) : [dossier])
  .filter(f => ['.js', '.json'].includes(extname(f)) && !basename(f).startsWith('_')).sort();
const projets = [];
let refus = 0;
for (const f of fichiers) {
  let lus;
  try { lus = lireFichier(f); } catch (x) { console.error(`✗ ${basename(f)} : illisible (${x.message})`); refus++; continue; }
  for (const p of lus) {
    const propre = JSON.parse(JSON.stringify(p));
    const r = controler(JSON.parse(JSON.stringify(propre)), { corriger: false });
    if (r.erreurs.length) { console.error(`✗ ${basename(f)} : ${r.erreurs.length} erreur(s)\n   · ${r.erreurs.slice(0, 5).join('\n   · ')}`); refus++; continue; }
    console.log(`✓ ${basename(f)} : « ${propre.nom || propre.slug} », ${propre.N.length} composants, ${propre.E.length} flux${r.avertissements.length ? `, ${r.avertissements.length} avertissement(s)` : ''}`);
    projets.push(propre);
  }
}
if (!projets.length) { console.error('Aucun projet valide à importer.'); process.exit(1); }
if (essai) { console.log(`Essai : ${projets.length} projet(s) valide(s), ${refus} refusé(s). Rien n'a été envoyé.`); process.exit(refus ? 1 : 0); }

function demander(question, variable) {
  if (process.env[variable]) return Promise.resolve(process.env[variable]);
  return new Promise(resoudre => { const rl = createInterface({ input: process.stdin, output: process.stdout }); rl.question(question, r => { rl.close(); resoudre(r.trim()); }); });
}
function demanderMotDePasse() {
  if (process.env.ATLAS_MOT_DE_PASSE) return Promise.resolve(process.env.ATLAS_MOT_DE_PASSE);
  return new Promise(resoudre => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl._writeToOutput = s => { if (s.includes('Mot de passe')) process.stdout.write(s); };   // la saisie n'est pas affichée
    rl.question(`Mot de passe de ${courriel} : `, m => { rl.close(); process.stdout.write('\n'); resoudre(m); });
  });
}

let cookie = '';
async function api(methode, chemin, corps) {
  const r = await fetch(site + chemin, { method: methode, headers: Object.assign({ origin: site }, cookie ? { cookie } : {}, corps !== undefined ? { 'content-type': 'application/json' } : {}), body: corps !== undefined ? JSON.stringify(corps) : undefined });
  const pose = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (pose.length) cookie = pose.map(c => c.split(';')[0]).join('; ');
  const t = await r.text(); let j = null;
  try { j = t ? JSON.parse(t) : null; } catch (x) {}
  if (!r.ok) throw new Error(`${methode} ${chemin} : ${(j && j.erreur) || 'erreur ' + r.status}`);
  return j;
}

try {
  const session = await api('POST', '/api/session', { email: courriel, motDePasse: await demanderMotDePasse() });
  if (session.a2f === 'configurer') throw new Error('ce compte n’a pas encore configuré sa double authentification : connectez-vous une fois sur le site, puis relancez.');
  if (session.a2f === 'verifier') await api('POST', '/api/a2f/verifier', { code: await demander('Code à 6 chiffres de votre application d’authentification : ', 'ATLAS_CODE') });
  const { projets: existants } = await api('GET', '/api/projets');
  const nom = nomProjet || 'Projets importés';
  let cible = existants.find(p => p.nom === nom);
  if (!cible) cible = (await api('POST', '/api/projets', { nom })).projet;
  const deja = new Set(((await api('GET', `/api/projets/${cible.id}`)).diagrammes || []).map(d => d.nom));
  let faits = 0;
  for (const p of projets) {
    const n = p.nom || p.slug;
    if (deja.has(n)) { console.log(`= « ${n} » existe déjà dans « ${nom} » : laissé tel quel`); continue; }
    await api('POST', `/api/projets/${cible.id}/diagrammes`, { nom: n, contenu: p, commentaire: 'Import en ligne de commande' });
    console.log(`→ « ${n} » importé`); faits++;
  }
  await api('DELETE', '/api/session');
  console.log(`Terminé : ${faits} diagramme(s) ajouté(s) au projet « ${nom} » sur ${site}.`);
} catch (x) { console.error('Import interrompu : ' + x.message); process.exit(1); }
