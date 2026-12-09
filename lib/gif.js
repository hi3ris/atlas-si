// Atlas — encodeur GIF animé, sans dépendance.
// encoder(largeur, hauteur, images) → Uint8Array. Chaque image : { pixels (RGBA, Uint8ClampedArray), delai (centièmes de seconde) }.
// Une palette commune de 256 couleurs au plus : les couleurs les plus fréquentes de toutes les images, puis la plus proche pour le reste.
// Un schéma n'a que quelques couleurs franches ; les bords lissés du texte prennent la couleur voisine.
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.AtlasGif = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  // Couleur réduite à 5 bits par canal : 32 768 cases.
  const cle = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

  function palette(images) {
    // Par case : le nombre de pixels et la somme de leurs couleurs, pour garder la couleur exacte et non le centre de la case.
    const compte = new Uint32Array(32768), somme = new Float64Array(32768 * 3);
    for (const im of images) { const p = im.pixels; for (let i = 0; i < p.length; i += 4) { const k = cle(p[i], p[i + 1], p[i + 2]); compte[k]++; somme[k * 3] += p[i]; somme[k * 3 + 1] += p[i + 1]; somme[k * 3 + 2] += p[i + 2]; } }
    const vues = []; for (let k = 0; k < 32768; k++) if (compte[k]) vues.push(k);
    vues.sort((a, b) => compte[b] - compte[a]);
    const choisies = vues.slice(0, 256).map(k => [0, 1, 2].map(c => Math.round(somme[k * 3 + c] / compte[k])));
    while (choisies.length < 2) choisies.push([0, 0, 0]);
    // Index de chaque case : la couleur choisie la plus proche.
    const index = new Int16Array(32768).fill(-1);
    const proche = k => {
      if (index[k] >= 0) return index[k];
      const r = ((k >> 10) & 31) * 8 + 4, g = ((k >> 5) & 31) * 8 + 4, b = (k & 31) * 8 + 4;
      let m = 0, d = Infinity;
      for (let i = 0; i < choisies.length; i++) { const c = choisies[i], e = (c[0] - r) ** 2 * 3 + (c[1] - g) ** 2 * 4 + (c[2] - b) ** 2 * 2; if (e < d) { d = e; m = i; } }
      return (index[k] = m);
    };
    return { couleurs: choisies, proche };
  }

  // Compression LZW du format GIF, codes de longueur variable (12 bits au plus).
  function lzw(indices, taille) {
    const sortie = [], effacer = 1 << taille, fin = effacer + 1;
    let bits = taille + 1, suivant = fin + 1, acc = 0, nb = 0;
    const ecrire = code => { acc |= code << nb; nb += bits; while (nb >= 8) { sortie.push(acc & 255); acc >>>= 8; nb -= 8; } };
    let table = new Map();
    ecrire(effacer);
    let prefixe = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const c = indices[i], k = prefixe * 4096 + c, v = table.get(k);
      if (v !== undefined) { prefixe = v; continue; }
      ecrire(prefixe);
      if (suivant < 4096) { table.set(k, suivant++); if (suivant > (1 << bits) && bits < 12) bits++; }
      else { ecrire(effacer); table = new Map(); bits = taille + 1; suivant = fin + 1; }
      prefixe = c;
    }
    ecrire(prefixe); ecrire(fin);
    if (nb > 0) sortie.push(acc & 255);
    return sortie;
  }

  function encoder(largeur, hauteur, images) {
    if (!images.length) throw new Error('Aucune image à encoder.');
    const pal = palette(images), n = pal.couleurs.length;
    let taille = 1; while ((1 << taille) < n) taille++;
    const o = [];
    const octets = (...v) => v.forEach(x => o.push(x & 255));
    const mot = v => octets(v, v >> 8);
    const texte = s => { for (const ch of s) o.push(ch.charCodeAt(0)); };
    texte('GIF89a'); mot(largeur); mot(hauteur); octets(0x80 | ((taille - 1) << 4) | (taille - 1), 0, 0);
    for (let i = 0; i < (1 << taille); i++) octets(...(pal.couleurs[i] || [0, 0, 0]));
    // Boucle sans fin (extension NETSCAPE2.0).
    octets(0x21, 0xff, 11); texte('NETSCAPE2.0'); octets(3, 1, 0, 0, 0);
    const indices = new Uint8Array(largeur * hauteur);
    for (const im of images) {
      const p = im.pixels;
      for (let i = 0, j = 0; i < indices.length; i++, j += 4) indices[i] = pal.proche(cle(p[j], p[j + 1], p[j + 2]));
      octets(0x21, 0xf9, 4, 0); mot(Math.max(2, Math.round(im.delai || 100))); octets(0, 0);
      octets(0x2c); mot(0); mot(0); mot(largeur); mot(hauteur); octets(0);
      const minimum = Math.max(2, taille);
      octets(minimum);
      const donnees = lzw(indices, minimum);
      for (let i = 0; i < donnees.length; i += 255) { const bloc = donnees.slice(i, i + 255); octets(bloc.length); o.push(...bloc); }
      octets(0);
    }
    octets(0x3b);
    return Uint8Array.from(o);
  }

  return { encoder };
});
