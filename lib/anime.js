/* Atlas — simulation animée : un SVG autonome qui rejoue une simulation en boucle (animations SMIL, aucun script).
   Même fichier pour le site (window.AtlasAnime) et le serveur (require). Ce fichier ne rend que du texte SVG. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.AtlasAnime = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const HORLOGE = 'atlasHorloge', PAQUET = 0.9, HAUT_BANDEAU = 74;
  const ECHECS = { perdu: 'perdu', refuse: 'refusé' };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const s = n => (Math.round(n * 100) / 100) + 's';
  const p2 = n => String(n).padStart(2, '0');
  const heure = t => { const d = new Date(t); return isNaN(d) ? '' : p2(d.getUTCDate()) + '/' + p2(d.getUTCMonth() + 1) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ' UTC'; };

  // Le plan : quand chaque étape commence et finit. L'écart réel entre deux étapes datées est compressé, comme dans le lecteur.
  function plan(sc, opts) {
    const etapes = (sc && Array.isArray(sc.steps) ? sc.steps : []).filter(x => x && typeof x === 'object');
    const vitesse = Math.max(0.25, Math.min(8, Number(opts && opts.vitesse) || 1));
    let t = 0.6; const liste = [];
    etapes.forEach((st, i) => {
      const suivant = etapes[i + 1], ecart = suivant ? (Date.parse(suivant.t) - Date.parse(st.t)) / 36e5 : NaN;
      const duree = (!suivant ? 3.2 : ecart >= 0 ? Math.max(2.2, Math.min(7, 2.2 + Math.log2(1 + ecart * 60) * 0.42)) : 2.6) / vitesse;
      const x = st.x && typeof st.x === 'object' ? st.x : {};
      liste.push({ rang: i + 1, debut: t, fin: t + duree, flux: (Array.isArray(st.e) ? st.e : []).map(String), echecs: x, alertes: (Array.isArray(st.n) ? st.n : []).map(String), texte: String(st.d || ''), heure: st.t ? heure(st.t) : '', techniques: Array.isArray(st.m) ? st.m.map(String) : [] });
      t += duree;
    });
    return { nom: String((sc && sc.name) || 'Simulation'), duree: Math.round(t * 100) / 100, etapes: liste };
  }

  // L'horloge : une animation sans effet qui se relance à sa fin. Toutes les autres se calent sur elle : la simulation boucle.
  const horloge = duree => `<rect width="0" height="0" visibility="hidden"><animate id="${HORLOGE}" attributeName="x" from="0" to="0" begin="0s;${HORLOGE}.end" dur="${s(duree)}"/></rect>`;
  // Pose une valeur à partir de « debut » ; jusqu'à « fin », ou jusqu'à la fin de la boucle.
  const pose = (attribut, valeur, debut, fin) => `<set attributeName="${esc(attribut)}" to="${esc(valeur)}" begin="${HORLOGE}.begin+${s(debut)}" ${fin != null ? `dur="${s(fin - debut)}"` : `end="${HORLOGE}.end"`}/>`;
  // Un paquet qui suit le tracé d'un flux, une fois, au début de l'étape.
  const paquet = (trace, debut, couleur) => `<circle r="5" fill="${esc(couleur)}" visibility="hidden">${pose('visibility', 'visible', debut, debut + PAQUET)}<animateMotion path="${esc(trace)}" begin="${HORLOGE}.begin+${s(debut)}" dur="${s(PAQUET)}"/></circle>`;

  function couper(texte, large) {
    const mots = String(texte).split(/\s+/).filter(Boolean), lignes = [''];
    mots.forEach(m => { const l = lignes.length - 1; if ((lignes[l] + ' ' + m).trim().length <= large || !lignes[l]) lignes[l] = (lignes[l] + ' ' + m).trim(); else lignes.push(m); });
    if (lignes.length > 2) { lignes.length = 2; lignes[1] = lignes[1].slice(0, Math.max(1, large - 1)).replace(/\s+\S*$/, '') + '…'; }
    return lignes;
  }
  // Le bandeau du bas : le nom de la simulation, l'étape en cours, son texte. « noms » rend le nom d'un flux pour signaler un échec en toutes lettres.
  // « etape » (facultatif) : le bandeau figé sur cette étape, sans animation (une image d'un GIF).
  function bandeau(pl, o) {
    const x = o.x || 0, y = o.y, w = o.w, c = Object.assign({ fond: '#ffffff', trait: '#d5dbe5', texte: '#15243b', discret: '#566479', accent: '#1f5fbf', danger: '#b3261e' }, o.couleurs), large = Math.max(24, Math.floor((w - 48) / 7.6));
    const sortie = [`<g font-family="system-ui,-apple-system,Segoe UI,sans-serif"><rect x="${x}" y="${y}" width="${w}" height="${HAUT_BANDEAU}" fill="${c.fond}"/><line x1="${x}" y1="${y}" x2="${x + w}" y2="${y}" stroke="${c.trait}"/>`];
    const n = pl.etapes.length, pas = n > 1 ? Math.min(22, (w - 48) / (n - 1)) : 0, x0 = x + w - 24 - pas * (n - 1);
    pl.etapes.forEach((e, i) => {
      const dernier = i === n - 1, ko = Object.entries(e.echecs).map(([k, v]) => '✕ ' + (ECHECS[v] || v) + ' : ' + (o.noms ? o.noms(k) : k));
      const lignes = couper((ko.length ? ko.join(' ; ') + ' — ' : '') + e.texte, large);
      const fige = o.etape != null;
      sortie.push(`<g visibility="${fige && i === o.etape ? 'visible' : 'hidden'}">${fige ? '' : pose('visibility', 'visible', e.debut, dernier ? null : e.fin)}<text x="${x + 24}" y="${y + 21}" font-size="11.5" font-weight="600" fill="${c.discret}">${esc(pl.nom)} · étape ${e.rang} sur ${n}${e.heure ? ' · ' + esc(e.heure) : ''}${e.techniques.length ? ' · ' + esc(e.techniques.join(', ')) : ''}</text>` +
        lignes.map((l, j) => `<text x="${x + 24}" y="${y + 42 + j * 18}" font-size="14" fill="${ko.length ? c.danger : c.texte}">${esc(l)}</text>`).join('') + '</g>');
      sortie.push(`<circle cx="${Math.round((x0 + pas * i) * 10) / 10}" cy="${y + 17}" r="4" fill="${fige && i <= o.etape ? c.accent : c.fond}" stroke="${fige && i <= o.etape ? c.accent : c.discret}" stroke-width="1.5">${fige ? '' : pose('fill', c.accent, e.debut) + pose('stroke', c.accent, e.debut)}</circle>`);
    });
    sortie.push('</g>');
    return sortie.join('');
  }
  // Le titre et la description : le déroulé en texte, pour qui ne voit pas l'animation.
  const description = pl => `<title>${esc(pl.nom)} — simulation animée</title><desc>${esc(pl.etapes.map(e => e.rang + '. ' + (e.heure ? e.heure + ' : ' : '') + e.texte).join(' '))}</desc>`;

  return { plan, horloge, pose, paquet, bandeau, description, HAUT_BANDEAU, PAQUET };
});
