// Atlas — code QR, sans dépendance. Sert à afficher l'adresse otpauth:// de la double authentification :
// le secret reste dans la page, il n'est envoyé à aucun service de génération d'images.
// Mode octet, correction d'erreurs de niveau L, versions 1 à 10 (271 octets au plus).
// matrice(texte) renvoie un tableau de lignes de booléens (true = module sombre) ; svg(texte) renvoie le dessin.
(function (racine) {
  'use strict';
  // Par version : nombre total de codewords, codewords de correction par bloc, nombre de blocs (niveau L).
  const VERSIONS = [null, [26, 7, 1], [44, 10, 1], [70, 15, 1], [100, 20, 1], [134, 26, 1], [172, 18, 2], [196, 20, 2], [242, 24, 2], [292, 30, 2], [346, 18, 4]];
  const ALIGNEMENTS = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // Corps fini GF(256), polynôme 0x11D : tables d'exponentielles et de logarithmes.
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const fois = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  // Reste de la division du bloc par le polynôme générateur de Reed-Solomon de degré n.
  function correction(donnees, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const suivant = new Array(gen.length + 1).fill(0); gen.forEach((g, j) => { suivant[j] ^= g; suivant[j + 1] ^= fois(g, EXP[i]); }); gen = suivant; }
    const reste = new Array(n).fill(0);
    for (const o of donnees) { const f = o ^ reste.shift(); reste.push(0); for (let j = 0; j < n; j++) reste[j] ^= fois(gen[j + 1], f); }
    return reste;
  }

  function octetsDe(texte) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(texte));
    return Array.from(Buffer.from(texte, 'utf8'));
  }

  function matrice(texte) {
    const octets = octetsDe(String(texte));
    let version = 0;
    for (let v = 1; v <= 10; v++) { const [total, ec, blocs] = VERSIONS[v]; if (octets.length + (v < 10 ? 2 : 3) <= total - ec * blocs) { version = v; break; } }
    if (!version) throw new Error('Texte trop long pour un code QR (271 octets au plus).');
    const [total, ecParBloc, nbBlocs] = VERSIONS[version], nbDonnees = total - ecParBloc * nbBlocs;

    // 1. Flux de bits : mode octet (0100), longueur, données, terminateur, bourrage.
    const bits = [];
    const pousser = (valeur, n) => { for (let i = n - 1; i >= 0; i--) bits.push((valeur >>> i) & 1); };
    pousser(4, 4); pousser(octets.length, version < 10 ? 8 : 16); octets.forEach(o => pousser(o, 8));
    pousser(0, Math.min(4, nbDonnees * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const donnees = [];
    for (let i = 0; i < bits.length; i += 8) donnees.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    for (let p = 0xEC; donnees.length < nbDonnees; p ^= 0xEC ^ 0x11) donnees.push(p);

    // 2. Blocs et correction d'erreurs, puis entrelacement (les blocs courts d'abord).
    const courte = Math.floor(nbDonnees / nbBlocs), nbCourts = nbBlocs - nbDonnees % nbBlocs, blocs = [];
    for (let i = 0, k = 0; i < nbBlocs; i++) { const d = donnees.slice(k, k + courte + (i < nbCourts ? 0 : 1)); k += d.length; blocs.push({ d, e: correction(d, ecParBloc) }); }
    const flux = [];
    for (let i = 0; i <= courte; i++) blocs.forEach(b => { if (i < b.d.length) flux.push(b.d[i]); });
    for (let i = 0; i < ecParBloc; i++) blocs.forEach(b => flux.push(b.e[i]));

    // 3. Motifs fixes.
    const n = version * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(false)), fixe = Array.from({ length: n }, () => new Array(n).fill(false));
    const poser = (x, y, sombre) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y][x] = !!sombre; fixe[y][x] = true; };
    const repere = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); poser(cx + dx, cy + dy, d !== 2 && d !== 4); } };
    repere(3, 3); repere(n - 4, 3); repere(3, n - 4);
    for (let i = 8; i < n - 8; i++) { poser(i, 6, i % 2 === 0); poser(6, i, i % 2 === 0); }
    const pos = ALIGNEMENTS[version];
    pos.forEach((cy, i) => pos.forEach((cx, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) poser(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    // Informations de format (niveau L = 01, masque) : code BCH sur 15 bits, posé deux fois.
    const format = masque => {
      const d = (1 << 3) | masque; let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) poser(8, i, bit(i));
      poser(8, 7, bit(6)); poser(8, 8, bit(7)); poser(7, 8, bit(8));
      for (let i = 9; i < 15; i++) poser(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) poser(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) poser(8, n - 15 + i, bit(i));
      poser(8, n - 8, true);
    };
    format(0);
    // Informations de version (à partir de la version 7) : code BCH sur 18 bits, posé deux fois.
    if (version >= 7) {
      let r = version;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const b = (version << 12) | r;
      for (let i = 0; i < 18; i++) { const s = ((b >>> i) & 1) === 1, a = n - 11 + i % 3, c = Math.floor(i / 3); poser(a, c, s); poser(c, a, s); }
    }

    // 4. Données en zigzag, de bas en haut puis de haut en bas, deux colonnes à la fois.
    let k = 0;
    for (let droite = n - 1; droite >= 1; droite -= 2) {
      if (droite === 6) droite = 5;
      for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
        const x = droite - j, monte = ((droite + 1) & 2) === 0, y = monte ? n - 1 - v : v;
        if (!fixe[y][x] && k < flux.length * 8) { m[y][x] = ((flux[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
      }
    }

    // 5. Masque : on essaie les huit et on garde celui qui pénalise le moins la lecture.
    const MASQUES = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
      (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const masquer = i => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixe[y][x] && MASQUES[i](x, y)) m[y][x] = !m[y][x]; };
    const penalite = () => {
      let p = 0, sombres = 0;
      const ligne = lire => { for (let a = 0; a < n; a++) { let suite = 1; for (let b = 1; b < n; b++) { if (lire(a, b) === lire(a, b - 1)) { suite++; if (suite === 5) p += 3; else if (suite > 5) p++; } else suite = 1; }
        for (let b = 0; b + 10 < n; b++) { const s = []; for (let c = 0; c < 11; c++) s.push(lire(a, b + c) ? 1 : 0); const t = s.join(''); if (t === '10111010000' || t === '00001011101') p += 40; } } };
      ligne((y, x) => m[y][x]); ligne((x, y) => m[y][x]);
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) sombres++;
      return p + Math.floor(Math.abs(sombres * 20 - n * n * 10) / (n * n)) * 10;
    };
    let meilleur = 0, mini = Infinity;
    for (let i = 0; i < 8; i++) { masquer(i); format(i); const p = penalite(); if (p < mini) { mini = p; meilleur = i; } masquer(i); }
    masquer(meilleur); format(meilleur);
    return m;
  }

  // Dessin : toujours sombre sur blanc, avec la marge de quatre modules que demandent les lecteurs.
  function svg(texte, { marge = 4, titre = 'Code QR' } = {}) {
    const m = matrice(texte), n = m.length, t = n + marge * 2;
    let d = '';
    m.forEach((ligne, y) => { for (let x = 0; x < n; x++) { if (!ligne[x]) continue; let l = 1; while (x + l < n && ligne[x + l]) l++; d += `M${x + marge} ${y + marge}h${l}v1h-${l}z`; x += l - 1; } });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" role="img" aria-label="${titre}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  const API = { matrice, svg };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasQr = API;
})(typeof window !== 'undefined' ? window : globalThis);
