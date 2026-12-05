#!/usr/bin/env node
// Atlas — lit les règles d'un pare-feu par son API et les dépose dans Atlas pour suivre la dérive.
// À poser sur une machine qui voit le pare-feu (Node 20 ou plus, aucune dépendance). Atlas ne contacte jamais le pare-feu.
//
// Variables d'environnement :
//   PAREFEU_TYPE     fortigate | opnsense | pfsense
//   PAREFEU_URL      https://adresse-du-pare-feu (HTTPS obligatoire)
//   PAREFEU_CLE      FortiGate : jeton d'API (Bearer). OPNsense : clé. pfSense : clé d'API (X-API-Key).
//   PAREFEU_SECRET   OPNsense seulement : le secret associé à la clé.
//   PAREFEU_VDOM     FortiGate, facultatif : le VDOM à lire.
//   ATLAS_URL        https://atlas.exemple.tg
//   ATLAS_JETON      jeton Atlas en écriture (rôle éditeur sur le projet)
//   ATLAS_DIAGRAMME  identifiant du diagramme à comparer
//
// Options :
//   --essai            compare sans rien enregistrer ni prévenir (route de comparaison, en lecture)
//   --fichier=chemin   écrit l'export réduit dans ce fichier, sans contacter Atlas
//   --origine=journaux par défaut : parefeu
//
// Certificat du pare-feu signé par une autorité interne : NODE_EXTRA_CA_CERTS=/chemin/ac.pem. La vérification TLS n'est jamais coupée.
// Les clés ne sont jamais écrites dans la sortie.

const TYPES = ['fortigate', 'opnsense', 'pfsense'];

// Garde seulement les champs utiles : l'envoi reste petit et ne transporte rien d'autre.
const garder = (o, champs) => Object.fromEntries(champs.filter(k => o && o[k] !== undefined).map(k => [k, o[k]]));
const noms = v => (Array.isArray(v) ? v.map(x => ({ name: x && x.name })) : v);
export function reduire(type, brut) {
  if (type === 'fortigate') return {
    politiques: { results: (brut.politiques.results || []).map(r => ({ ...garder(r, ['policyid', 'name', 'action', 'status']), srcaddr: noms(r.srcaddr), dstaddr: noms(r.dstaddr), service: noms(r.service) })) },
    services: { results: ((brut.services || {}).results || []).map(s => garder(s, ['name', 'protocol', 'tcp-portrange', 'udp-portrange'])) },
  };
  if (type === 'opnsense') return { rows: (brut.rows || []).map(r => garder(r, ['enabled', 'action', 'source_net', 'destination_net', 'destination_port', 'protocol', 'description'])) };
  return { data: (brut.data || []).map(r => garder(r, ['type', 'protocol', 'source', 'destination', 'destination_port', 'descr', 'disabled'])) };
}

// Lit l'API du pare-feu. « appel » vaut fetch ; les tests en passent un faux.
export async function lirePareFeu(cfg, appel = fetch) {
  const type = String(cfg.type || '').toLowerCase();
  if (!TYPES.includes(type)) throw new Error('PAREFEU_TYPE : ' + TYPES.join(', ') + '.');
  let base;
  try { base = new URL(cfg.url); } catch (x) { throw new Error('PAREFEU_URL illisible.'); }
  if (base.protocol !== 'https:') throw new Error('PAREFEU_URL doit commencer par https://.');
  if (base.username || base.password) throw new Error('PAREFEU_URL ne doit pas contenir d’identifiants.');
  if (!cfg.cle) throw new Error('PAREFEU_CLE manquant.');
  const racine = base.origin + base.pathname.replace(/\/+$/, '');
  const lire = async (chemin, entetes) => {
    const r = await appel(racine + chemin, { headers: { accept: 'application/json', ...entetes } });
    if (!r.ok) throw new Error('Pare-feu : ' + chemin.split('?')[0] + ' a répondu ' + r.status + '.');
    return r.json();
  };
  if (type === 'fortigate') {
    const auth = { authorization: 'Bearer ' + cfg.cle }, vdom = cfg.vdom ? '?vdom=' + encodeURIComponent(cfg.vdom) : '';
    const politiques = await lire('/api/v2/cmdb/firewall/policy' + vdom, auth);
    // Les services maison sont facultatifs : sans droit de lecture, on continue avec les noms.
    let services = { results: [] };
    try { services = await lire('/api/v2/cmdb/firewall.service/custom' + vdom, auth); } catch (x) { /* noms laissés tels quels */ }
    return reduire(type, { politiques, services });
  }
  if (type === 'opnsense') {
    if (!cfg.secret) throw new Error('PAREFEU_SECRET manquant (OPNsense).');
    const auth = { authorization: 'Basic ' + Buffer.from(cfg.cle + ':' + cfg.secret).toString('base64') };
    return reduire(type, await lire('/api/firewall/filter/searchRule?current=1&rowCount=-1', auth));
  }
  return reduire(type, await lire('/api/v2/firewall/rules?limit=0', { 'x-api-key': cfg.cle }));
}

// Dépose l'export dans Atlas. essai : comparaison seule, rien n'est gardé.
export async function deposer(cfg, type, exportJson, appel = fetch) {
  let base;
  try { base = new URL(cfg.atlas); } catch (x) { throw new Error('ATLAS_URL illisible.'); }
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('ATLAS_URL doit commencer par https://.');
  if (!cfg.jeton) throw new Error('ATLAS_JETON manquant.');
  if (!/^[\w-]{1,64}$/.test(String(cfg.diagramme || ''))) throw new Error('ATLAS_DIAGRAMME illisible : l’identifiant du diagramme, tel qu’il figure dans son adresse.');
  const chemin = '/api/diagrammes/' + encodeURIComponent(cfg.diagramme) + (cfg.essai ? '/regles/comparaison' : '/derive');
  const r = await appel(base.origin + chemin, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.jeton },
    body: JSON.stringify({ csv: JSON.stringify(exportJson), format: type, origine: cfg.origine || 'parefeu' }),
  });
  const corps = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Atlas a répondu ' + r.status + ' : ' + (corps.erreur || 'erreur inconnue') + (corps.details ? ' ' + JSON.stringify(corps.details).slice(0, 300) : ''));
  return corps;
}

// Une ligne lisible pour un journal de tâches planifiées.
export function resumer(r, essai) {
  const s = (essai ? r.resume : r.derive && r.derive.resume) || {};
  const etat = essai ? 'essai' : r.derive && r.derive.derive ? (r.nouveau ? 'dérive nouvelle' : 'dérive connue') : 'conforme';
  return `${etat} · format ${r.format} · ${s.hors_schema || 0} hors schéma · ${s.ouverts_a_tort || 0} ouverts à tort · ${s.refuses || 0} refusés · ${s.sans_regle || 0} sans règle · ${r.desactivees || 0} règle(s) désactivée(s) ignorée(s)`;
}

async function principal() {
  const opt = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
  const e = process.env;
  const type = String(e.PAREFEU_TYPE || '').toLowerCase();
  const exportJson = await lirePareFeu({ type, url: e.PAREFEU_URL, cle: e.PAREFEU_CLE, secret: e.PAREFEU_SECRET, vdom: e.PAREFEU_VDOM });
  if (typeof opt.fichier === 'string') {
    (await import('node:fs')).writeFileSync(opt.fichier, JSON.stringify(exportJson, null, 2));
    console.log('Export écrit dans ' + opt.fichier + '.');
    return;
  }
  const essai = opt.essai === true;
  const r = await deposer({ atlas: e.ATLAS_URL, jeton: e.ATLAS_JETON, diagramme: e.ATLAS_DIAGRAMME, essai, origine: typeof opt.origine === 'string' ? opt.origine : 'parefeu' }, type, exportJson);
  console.log(resumer(r, essai));
  // Code de sortie 2 sur une dérive nouvelle : une tâche planifiée peut alerter dessus.
  if (!essai && r.nouveau) process.exitCode = 2;
}

if (import.meta.url === 'file://' + process.argv[1]) principal().catch(x => { console.error(x.message); process.exitCode = 1; });
