// Génère les pages de partage : pour chaque projet qui déclare `partage:['timeline']`,
// une page autonome partage/<slug>/index.html qui ne contient QUE la timeline (scénario « rejeu »).
// La page n'importe aucun autre fichier du site : ni les projets, ni le moteur, ni les fiches.
// L'accès est filtré par netlify/edge-functions/auth.js (mot de passe de partage propre au projet).
// Usage : node tools/partage.mjs
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const bac = { window: { PROJETS: [] } };
vm.createContext(bac);
for (const f of readdirSync(join(racine, 'projets')).filter(f => f.endsWith('.js') && !f.startsWith('_'))) {
  vm.runInContext(readFileSync(join(racine, 'projets', f), 'utf8'), bac, { filename: f });
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CATS = { acces: 'Accès et identifiants', exec: 'Exécution de code', lat: 'Mouvement latéral', vol: 'Vol de secrets et de données', exfil: 'Exfiltration', reponse: 'Réponse' };
const COUL = { acces: '#2f6fed', exec: '#d1242f', lat: '#b7791f', vol: '#7c3aed', exfil: '#0f766e', reponse: '#475569' };

rmSync(join(racine, 'partage'), { recursive: true, force: true });
let n = 0;
for (const p of bac.window.PROJETS) {
  if (!Array.isArray(p.partage) || !p.partage.includes('timeline')) continue;
  const etapes = p.SCN?.rejeu?.steps;
  if (!etapes?.length) throw new Error(`${p.slug} : partage « timeline » demandé mais pas de scénario rejeu`);
  const nom = Object.fromEntries(p.N.map(x => [x.id, x.l]));
  const cat = Object.fromEntries(p.E.map(e => [`${e.s}>${e.t}`, e.s === 'SOC' ? 'reponse' : e.c]));
  const lignes = etapes.map(s => {
    if (!s.t) throw new Error(`${p.slug} : étape du rejeu sans date (${s.d.slice(0, 40)})`);
    const flux = (s.e || []).map(k => { const [a, b] = k.split('>'); return `${nom[a] || a} → ${nom[b] || b}`; });
    const cats = [...new Set((s.e || []).map(k => cat[k]).filter(Boolean))];
    return { t: s.t, d: s.d, flux, cats };
  });
  const jours = [...new Set(lignes.map(l => l.t.slice(0, 10)))];
  const fmtJ = j => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
  const corps = jours.map(j => `<section class="jour"><h2>${fmtJ(j)}</h2>` + lignes.filter(l => l.t.startsWith(j)).map(l =>
    `<article class="ev" data-c="${l.cats.join(' ')}"><time>${l.t.slice(11, 16)}</time><div><p>${esc(l.d)}</p>` +
    `<p class="meta">${l.cats.map(c => `<span class="tag" style="--c:${COUL[c] || '#475569'}">${esc(CATS[c] || c)}</span>`).join('')}` +
    `${l.flux.map(f => `<span class="flux">${esc(f)}</span>`).join('')}</p></div></article>`).join('') + '</section>').join('\n');
  const presentes = [...new Set(lignes.flatMap(l => l.cats))];
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(p.nom)} · timeline</title>
<style>
:root{--bg:#f6f7f9;--carte:#fff;--txt:#14181f;--doux:#5b6472;--trait:#d9dee6;--rouge:#8b0000}
@media (prefers-color-scheme:dark){:root{--bg:#0f1318;--carte:#171c23;--txt:#e7ebf0;--doux:#9aa4b2;--trait:#2a323d;--rouge:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{position:sticky;top:0;background:var(--carte);border-bottom:1px solid var(--trait);padding:12px 16px;z-index:2}
.tlp{display:inline-block;background:var(--rouge);color:#fff;font-weight:700;font-size:12px;padding:2px 8px;border-radius:3px;letter-spacing:.04em}
@media (prefers-color-scheme:dark){.tlp{color:#1a0000}}
h1{font-size:19px;margin:6px 0 2px}.sous{color:var(--doux);font-size:13px;margin:0}
.filtres{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.filtres button{font:inherit;font-size:13px;border:1px solid var(--trait);background:transparent;color:var(--txt);border-radius:999px;padding:3px 11px;cursor:pointer}
.filtres button[aria-pressed="true"]{background:var(--txt);color:var(--bg);border-color:var(--txt)}
main{max-width:920px;margin:0 auto;padding:8px 16px 60px}
.jour h2{font-size:14px;color:var(--doux);margin:26px 0 8px;font-variant-numeric:tabular-nums;border-bottom:1px solid var(--trait);padding-bottom:4px}
.ev{display:grid;grid-template-columns:56px 1fr;gap:12px;background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:10px 12px;margin:8px 0}
.ev time{font-variant-numeric:tabular-nums;font-weight:600;color:var(--doux)}
.ev p{margin:0}.meta{margin-top:6px!important;display:flex;flex-wrap:wrap;gap:6px}
.tag{font-size:12px;border-left:3px solid var(--c);padding:0 8px;background:color-mix(in srgb,var(--c) 12%,transparent);border-radius:0 4px 4px 0}
.flux{font-size:12px;color:var(--doux);border:1px solid var(--trait);border-radius:4px;padding:0 6px}
.ev[hidden]{display:none}footer{color:var(--doux);font-size:12px;text-align:center;padding:20px 16px}
@media print{header{position:static}.filtres{display:none}.ev{break-inside:avoid}}
</style></head><body>
<header><span class="tlp">${esc((p.diffusion || '').split(' ')[0] || 'DIFFUSION RESTREINTE')}</span>
<h1>${esc(p.nom)} · timeline</h1>
<p class="sous">${esc(p.diffusion || '')} · ${lignes.length} étapes · du ${fmtJ(jours[0])} au ${fmtJ(jours[jours.length - 1])} · heures UTC · mise à jour ${esc(p.maj || '')}</p>
<div class="filtres" role="group" aria-label="Filtrer par type"><button data-f="" aria-pressed="true">Tout</button>${presentes.map(c => `<button data-f="${c}" aria-pressed="false">${esc(CATS[c] || c)}</button>`).join('')}</div>
</header>
<main>
${corps}
</main>
<footer>Lien de partage limité à cette timeline. Ne pas transférer. Faits reconstitués à partir des preuves ; les hypothèses sont signalées dans le texte.</footer>
<script>
document.querySelectorAll('.filtres button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.filtres button').forEach(x=>x.setAttribute('aria-pressed',x===b));
  const f=b.dataset.f;document.querySelectorAll('.ev').forEach(e=>{e.hidden=!!f&&!e.dataset.c.split(' ').includes(f)});
  document.querySelectorAll('.jour').forEach(j=>{j.hidden=![...j.querySelectorAll('.ev')].some(e=>!e.hidden)});
}));
</script>
</body></html>
`;
  if (/src=|href=|@import|url\(/.test(html)) throw new Error(`${p.slug} : la page de partage ne doit charger aucune ressource externe`);
  mkdirSync(join(racine, 'partage', p.slug), { recursive: true });
  writeFileSync(join(racine, 'partage', p.slug, 'index.html'), html);
  console.log(`partage/${p.slug}/index.html : ${lignes.length} étapes, ${jours.length} jours, ${html.length} octets`);
  n++;
}
console.log(`${n} page(s) de partage générée(s)`);
