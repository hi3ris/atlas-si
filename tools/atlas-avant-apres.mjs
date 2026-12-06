#!/usr/bin/env node
// Atlas — architecture avant / après d'une modification de code (une PR, une branche).
// Lit deux états d'un dépôt git, en tire le schéma des dossiers et de leurs imports, et marque ce qui change :
// dossiers et liens ajoutés ou retirés, services nouveaux, cycles nouveaux.
// Node 20 ou plus, aucune dépendance. Rien n'est envoyé nulle part : tout est écrit dans le dossier de sortie.
//
// Usage :
//   node tools/atlas-avant-apres.mjs --avant=origin/main --apres=HEAD [--depot=.] [--sortie=atlas-avant-apres]
//   node tools/atlas-avant-apres.mjs --avant-dossier=ancien/ --apres-dossier=nouveau/
//
// Sortie :
//   resume.md          résumé en Markdown, avec un schéma Mermaid (GitHub l'affiche dans un commentaire de PR)
//   avant-apres.svg    le schéma dessiné, changements marqués en texte et en couleur
//   avant-apres.json   le projet Atlas, à importer (« Importer », fichier .json)
//
// Code de sortie : 0, même quand l'architecture change. 2 si une lecture échoue.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { apercuSvg } from '../serveur/contenu.mjs';

const exiger = createRequire(import.meta.url);
const DEPOT = exiger('../lib/depot.js');
const { tableurVersProjet } = exiger('../lib/import.js');
const { versMermaid } = exiger('../lib/export.js');

export const MARQUE = '<!-- atlas-avant-apres -->';
const AJOUT = '＋ ajouté', RETRAIT = '− retiré';
// Un nom de tête fixe : versFeuilles retire le dossier commun à tous les chemins, il doit être le même des deux côtés.
const TETE = 'depot/';

// ---------- Lecture d'un état du dépôt ----------
export function lireRef(depot, ref) {
  const git = (args, entree) => execFileSync('git', ['-C', depot, ...args], { input: entree, maxBuffer: 256 * 1024 * 1024 });
  const lignes = git(['ls-tree', '-r', '-z', '--long', ref]).toString('utf8').split('\0').filter(Boolean);
  const choisis = [];
  for (const l of lignes) {
    const m = /^\d+ blob ([0-9a-f]+)\s+(\d+)\t(.+)$/s.exec(l); if (!m) continue;
    if (DEPOT.garder('/' + m[3], Number(m[2]))) choisis.push({ sha: m[1], chemin: m[3] });
  }
  if (!choisis.length) return [];
  // Un seul appel à git pour tous les contenus.
  const sortie = git(['cat-file', '--batch'], choisis.map(f => f.sha).join('\n') + '\n');
  const fichiers = []; let pos = 0;
  for (const f of choisis) {
    const fin = sortie.indexOf(10, pos), tete = sortie.subarray(pos, fin).toString('utf8').split(' '), taille = Number(tete[2]);
    fichiers.push({ chemin: TETE + f.chemin, texte: sortie.subarray(fin + 1, fin + 1 + taille).toString('utf8') });
    pos = fin + 1 + taille + 1;
  }
  return fichiers;
}

export function lireDossier(racine) {
  const fichiers = [];
  const parcourir = d => {
    for (const nom of readdirSync(d)) {
      const plein = join(d, nom), rel = relative(racine, plein).split(sep).join('/'), st = statSync(plein);
      if (st.isDirectory()) { if (DEPOT.garder('/' + rel + '/x.js', 1)) parcourir(plein); }
      else if (st.isFile() && DEPOT.garder('/' + rel, st.size)) fichiers.push({ chemin: TETE + rel, texte: readFileSync(plein, 'utf8') });
    }
  };
  parcourir(racine);
  return fichiers;
}

// ---------- Comparaison ----------
// Le schéma dessiné est l'union des deux états : chaque carte garde sa place, ce qui part reste visible, barré.
export function comparer(fichiersAvant, fichiersApres) {
  const vide = { feuilles: [{ nom: 'Flux', lignes: [['ID', 'Source', 'Destination', 'Port', 'Application']] }, { nom: 'Zones', lignes: [['Zone', 'Nom', 'Site', 'Contenu']] }], notes: [] };
  const lire = (f, cadre) => { try { return DEPOT.versFeuilles(f, cadre); } catch (x) { if (/Aucun fichier/.test(x.message)) return null; throw x; } };
  const apres = lire(fichiersApres) || vide, avant = lire(fichiersAvant, apres.cadre) || vide;
  const feuille = (r, nom) => (r.feuilles.find(f => f.nom === nom) || { lignes: [[]] }).lignes.slice(1);
  const fluxA = new Map(feuille(avant, 'Flux').map(l => [l[1] + '>' + l[2], l])), fluxB = new Map(feuille(apres, 'Flux').map(l => [l[1] + '>' + l[2], l]));
  const zonesA = new Map(feuille(avant, 'Zones').map(l => [l[0], l])), zonesB = new Map(feuille(apres, 'Zones').map(l => [l[0], l]));
  const etat = (k, A, B) => (A.has(k) && B.has(k) ? 'egal' : B.has(k) ? 'ajoute' : 'retire');
  const marquer = (texte, e) => (e === 'ajoute' ? AJOUT + (texte ? ' · ' + texte : '') : e === 'retire' ? RETRAIT + (texte ? ' · ' + texte : '') : texte);

  const zones = [...new Set([...zonesB.keys(), ...zonesA.keys()])].map(k => { const l = (zonesB.get(k) || zonesA.get(k)).slice(), e = etat(k, zonesA, zonesB); l[1] = marquer(l[1], e); return { k, e, l }; });
  const flux = [...new Set([...fluxB.keys(), ...fluxA.keys()])].map((k, i) => { const l = (fluxB.get(k) || fluxA.get(k)).slice(), e = etat(k, fluxA, fluxB); l[0] = 'L' + String(i + 1).padStart(2, '0'); l[4] = marquer(l[4], e); return { k, e, l }; });
  const verif = r => feuille(r, 'À vérifier').map(l => l[0]);
  const cyclesA = new Set(verif(avant)), cyclesB = verif(apres);
  const feuilles = [{ nom: 'Flux', lignes: [['ID', 'Source', 'Destination', 'Port', 'Application'], ...flux.map(x => x.l)] }, { nom: 'Zones', lignes: [['Zone', 'Nom', 'Site', 'Contenu'], ...zones.map(x => x.l)] }];
  // Les cycles sont dits dans le résumé : le schéma ne marque que ce qui change.
  const nom = (apres.nom || avant.nom || 'Dépôt de code') + ' : avant / après';
  if (!zones.length) return { nom, vide: true, zones, flux, cyclesNouveaux: [], cyclesResolus: [] };
  const { projet } = tableurVersProjet(feuilles, { nom, fichier: nom, dessin: 'Dépôt de code', notes: apres.notes });
  const contenu = JSON.parse(JSON.stringify(projet, (k, v) => (k.startsWith('_') || typeof v === 'function' ? undefined : v)));
  // Un import n'a pas de port : pas de « — » sur le trait.
  for (const e of contenu.E) if (e.p === '—') delete e.p;
  return { nom, contenu, zones, flux, cyclesNouveaux: cyclesB.filter(c => !cyclesA.has(c)), cyclesResolus: [...cyclesA].filter(c => !cyclesB.includes(c)) };
}

// Couleurs : vert et rouge foncés, contraste ≥ 4.5:1 sur blanc. L'état est aussi écrit sur la carte et le lien.
const VERT = '#1E7B3A', ROUGE = '#B3261E', FOND_VERT = '#E6F4EA', FOND_ROUGE = '#FCE8E6';
const idDe = (contenu, nom) => (contenu.N.find(n => n.l === nom) || {}).id;

export function svg(r) {
  if (r.vide) return '';
  const ids = new Map(r.zones.map(z => [idDe(r.contenu, z.k), z.e]));
  const fluxEtat = new Map(r.flux.map(f => { const [a, b] = f.k.split('>'); return [idDe(r.contenu, a) + '>' + idDe(r.contenu, b), f.e]; }));
  return apercuSvg(r.contenu)
    .replace(/<polyline data-flux="([^"]+)"([^>]*?) stroke="[^"]+" stroke-width="[^"]+"/g, (m, k, milieu) => {
      const e = fluxEtat.get(k.replace(/&gt;/g, '>'));
      return e === 'ajoute' ? `<polyline data-flux="${k}"${milieu} stroke="${VERT}" stroke-width="2.6"` : e === 'retire' ? `<polyline data-flux="${k}"${milieu} stroke="${ROUGE}" stroke-width="2" stroke-dasharray="6 4"` : m;
    })
    .replace(/<g data-carte="([^"]+)">(<rect [^>]*?)fill="#FFFFFF" stroke="#C5CEDB"/g, (m, id, debut) => {
      const e = ids.get(id);
      return e === 'ajoute' ? `<g data-carte="${id}">${debut}fill="${FOND_VERT}" stroke="${VERT}" stroke-width="2.5"` : e === 'retire' ? `<g data-carte="${id}">${debut}fill="${FOND_ROUGE}" stroke="${ROUGE}" stroke-width="2" stroke-dasharray="6 4"` : m;
    });
}

export function mermaid(r) {
  if (r.vide) return '';
  const N = r.contenu.N, cle = new Map(N.map((n, i) => [n.id, 'n' + (i + 1)])), etats = new Map(r.zones.map(z => [idDe(r.contenu, z.k), z.e]));
  const L = versMermaid(r.contenu).trimEnd().split('\n');
  L.push(`  classDef ajoute fill:${FOND_VERT},stroke:${VERT},stroke-width:3px,color:#15243B`, `  classDef retire fill:${FOND_ROUGE},stroke:${ROUGE},stroke-width:2px,stroke-dasharray:6 4,color:#15243B`);
  for (const e of ['ajoute', 'retire']) { const l = N.filter(n => etats.get(n.id) === e).map(n => cle.get(n.id)); if (l.length) L.push(`  class ${l.join(',')} ${e}`); }
  // Les liens sont numérotés dans l'ordre où versMermaid les écrit.
  const fluxEtat = new Map(r.flux.map(f => { const [a, b] = f.k.split('>'); return [idDe(r.contenu, a) + '>' + idDe(r.contenu, b), f.e]; }));
  const traces = r.contenu.E.filter(e => cle.has(e.s) && cle.has(e.t));
  traces.forEach((e, i) => { const x = fluxEtat.get(e.s + '>' + e.t); if (x === 'ajoute') L.push(`  linkStyle ${i} stroke:${VERT},stroke-width:3px`); else if (x === 'retire') L.push(`  linkStyle ${i} stroke:${ROUGE},stroke-width:2px,stroke-dasharray:6 4`); });
  return L.join('\n') + '\n';
}

const pluriel = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');
export function resume(r, { lien } = {}) {
  const cartes = { ajoute: r.zones.filter(z => z.e === 'ajoute'), retire: r.zones.filter(z => z.e === 'retire') };
  const liens = { ajoute: r.flux.filter(f => f.e === 'ajoute'), retire: r.flux.filter(f => f.e === 'retire') };
  const services = cartes.ajoute.filter(z => z.l[2] !== 'Code' && !/^Code/.test(z.l[2]));
  const change = cartes.ajoute.length + cartes.retire.length + liens.ajoute.length + liens.retire.length + r.cyclesNouveaux.length + r.cyclesResolus.length > 0;
  const o = [MARQUE, '### Atlas : architecture avant / après', ''];
  if (!change) { o.push('Aucun changement d’architecture : mêmes dossiers, mêmes imports entre dossiers, mêmes services.'); }
  else {
    const parts = [cartes.ajoute.length && '＋ ' + pluriel(cartes.ajoute.length, 'carte'), cartes.retire.length && '− ' + pluriel(cartes.retire.length, 'carte'),
      liens.ajoute.length && '＋ ' + pluriel(liens.ajoute.length, 'lien'), liens.retire.length && '− ' + pluriel(liens.retire.length, 'lien'),
      r.cyclesNouveaux.length && '⚠ ' + pluriel(r.cyclesNouveaux.length, 'cycle') + ' nouveau' + (r.cyclesNouveaux.length > 1 ? 'x' : ''),
      r.cyclesResolus.length && '✓ ' + pluriel(r.cyclesResolus.length, 'cycle') + ' résolu' + (r.cyclesResolus.length > 1 ? 's' : '')].filter(Boolean);
    o.push('**' + parts.join(' · ') + '**', '');
    if (services.length) o.push('Nouveaux services : ' + services.map(z => z.k + (z.l[1].match(/port \d+/) ? ' (' + z.l[1].match(/port \d+/)[0] + ')' : '')).join(', ') + '.', '');
    const liste = (titre, l, f) => { if (!l.length) return; o.push('**' + titre + '**', ''); l.slice(0, 15).forEach(x => o.push('- ' + f(x))); if (l.length > 15) o.push('- … et ' + (l.length - 15) + ' de plus'); o.push(''); };
    const fl = x => { const [a, b] = x.k.split('>'); return `\`${a}\` → \`${b}\`` + (x.l[4] ? ' : ' + x.l[4].replace(/^[＋−] (ajouté|retiré) · /, '') : ''); };
    liste('Cartes ajoutées', cartes.ajoute, z => '`' + z.k + '`'); liste('Cartes retirées', cartes.retire, z => '`' + z.k + '`');
    liste('Liens ajoutés', liens.ajoute, fl); liste('Liens retirés', liens.retire, fl);
    liste('Cycles de dépendances nouveaux', r.cyclesNouveaux, c => c); liste('Cycles résolus', r.cyclesResolus, c => c);
    o.push('<details open><summary>Schéma (' + AJOUT + ', ' + RETRAIT + ')</summary>', '', '```mermaid', mermaid(r).trimEnd(), '```', '', '</details>', '');
  }
  o.push('<sub>Lu par [Atlas](https://github.com/hi3ris/atlas-si) : dossiers de code et imports entre eux, sans les tests ni les dépendances.' + (lien ? ' [Schéma complet](' + lien + ').' : '') + ' Le fichier `avant-apres.json` s’importe dans Atlas.</sub>');
  return o.join('\n') + '\n';
}

// ---------- Ligne de commande ----------
const direct = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href;
if (direct) {
  const opt = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([\w-]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
  if (opt.aide || opt.help || (!opt.avant && !opt['avant-dossier'])) {
    console.log('Usage : node tools/atlas-avant-apres.mjs --avant=origin/main --apres=HEAD [--depot=.] [--sortie=atlas-avant-apres] [--lien=URL]\n        node tools/atlas-avant-apres.mjs --avant-dossier=A --apres-dossier=B');
    process.exit(opt.aide || opt.help ? 0 : 2);
  }
  try {
    const depot = opt.depot || '.';
    const avant = opt['avant-dossier'] ? lireDossier(opt['avant-dossier']) : lireRef(depot, opt.avant);
    const apres = opt['apres-dossier'] ? lireDossier(opt['apres-dossier']) : lireRef(depot, opt.apres || 'HEAD');
    const r = comparer(avant, apres), sortie = opt.sortie || 'atlas-avant-apres';
    mkdirSync(sortie, { recursive: true });
    const md = resume(r, { lien: typeof opt.lien === 'string' ? opt.lien : '' });
    writeFileSync(join(sortie, 'resume.md'), md);
    if (!r.vide) { writeFileSync(join(sortie, 'avant-apres.svg'), svg(r)); writeFileSync(join(sortie, 'avant-apres.json'), JSON.stringify(Object.assign({ nom: r.nom }, r.contenu), null, 1)); }
    process.stdout.write(md);
  } catch (x) { console.error('Atlas avant / après : ' + (x.message || x)); process.exit(2); }
}
