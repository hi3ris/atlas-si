// Lecture d'un classeur .xlsx sans dépendance (navigateur et Node 18+).
// lireXlsx(ArrayBuffer) renvoie [{ nom, lignes: string[][] }] ; lireCsv(texte) renvoie la même forme, une feuille.
(function (racine) {
  'use strict';
  const LIMITE = 40 * 1024 * 1024; // taille maximale d'un fichier décompressé
  const dec = new TextDecoder('utf-8');

  async function gonfler(octets) {
    const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  }

  function ouvrirZip(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let p = u.length - 22;
    while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--;
    if (p < 0) throw new Error("Ce fichier n'est pas un classeur .xlsx");
    const n = v.getUint16(p + 10, true);
    let o = v.getUint32(p + 16, true);
    const entrees = {};
    for (let i = 0; i < n; i++) {
      if (o + 46 > u.length || v.getUint32(o, true) !== 0x02014b50) throw new Error('Classeur .xlsx abîmé');
      const nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true);
      entrees[dec.decode(u.subarray(o + 46, o + 46 + nl))] = { methode: v.getUint16(o + 10, true), taille: v.getUint32(o + 20, true), brut: v.getUint32(o + 24, true), debut: v.getUint32(o + 42, true) };
      o += 46 + nl + xl + cl;
    }
    return {
      noms: Object.keys(entrees),
      async lire(nom) {
        const e = entrees[nom];
        if (!e) return null;
        if (e.brut > LIMITE) throw new Error('Classeur trop volumineux');
        const d0 = e.debut + 30 + v.getUint16(e.debut + 26, true) + v.getUint16(e.debut + 28, true);
        const d = u.subarray(d0, d0 + e.taille);
        if (e.methode !== 0 && e.methode !== 8) throw new Error('Compression non prise en charge');
        const out = e.methode === 0 ? d : await gonfler(d);
        if (out.length > LIMITE) throw new Error('Classeur trop volumineux');
        return dec.decode(out);
      },
    };
  }

  const ENT = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  const xml = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi, (m, c) => {
    if (c[0] !== '#') return ENT[c.toLowerCase()];
    const n = c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/_x000D_/g, '');
  const attr = (balise, n) => { const m = new RegExp('(?:^|\\s)' + n + '="([^"]*)"').exec(balise); return m ? xml(m[1]) : null; };
  const texte = bloc => { let t = ''; bloc.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<t\b[^>]*>([\s\S]*?)<\/t>/g, (m, x) => { t += xml(x); return ''; }); return t; };
  const colonne = ref => { let n = 0; for (const c of ref) { if (c < 'A' || c > 'Z') break; n = n * 26 + c.charCodeAt(0) - 64; } return n - 1; };

  async function lireXlsx(buf) {
    const zip = ouvrirZip(buf);
    const classeur = await zip.lire('xl/workbook.xml');
    if (!classeur) throw new Error("Ce fichier n'est pas un classeur .xlsx");
    const rels = {};
    ((await zip.lire('xl/_rels/workbook.xml.rels')) || '').replace(/<Relationship\b[^>]*>/g, b => { rels[attr(b, 'Id')] = attr(b, 'Target'); return ''; });
    const chaines = [];
    ((await zip.lire('xl/sharedStrings.xml')) || '').replace(/<si\b[^>]*>([\s\S]*?)<\/si>/g, (m, x) => { chaines.push(texte(x)); return ''; });
    const feuilles = [];
    for (const b of classeur.match(/<sheet\b[^>]*>/g) || []) {
      const cible = rels[attr(b, 'r:id')];
      if (!cible) continue;
      const src = await zip.lire(cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible);
      if (src == null) continue;
      const lignes = [];
      let li = -1;
      src.replace(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, (m, ra, contenu) => {
        const r = attr(ra, 'r');
        li = r ? parseInt(r, 10) - 1 : li + 1;
        const ligne = lignes[li] = lignes[li] || [];
        let ci = -1;
        (contenu || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m2, ca, cc) => {
          const ref = attr(ca, 'r');
          ci = ref ? colonne(ref) : ci + 1;
          if (cc == null) return '';
          const t = attr(ca, 't'), mv = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cc);
          let val = '';
          if (t === 'inlineStr') val = texte(cc);
          else if (mv) val = t === 's' ? (chaines[+mv[1]] || '') : xml(mv[1]);
          if (val !== '') ligne[ci] = val;
          return '';
        });
        return '';
      });
      feuilles.push({ nom: attr(b, 'name') || 'Feuille', lignes: Array.from(lignes, l => Array.from(l || [], c => c == null ? '' : String(c))) });
    }
    if (!feuilles.length) throw new Error('Classeur sans feuille lisible');
    return feuilles;
  }

  function lireCsv(txt, nom) {
    txt = String(txt).replace(/^﻿/, '');
    const premiere = txt.split(/\r?\n/, 1)[0] || '';
    const sep = [';', '\t', ','].sort((a, b) => premiere.split(b).length - premiere.split(a).length)[0];
    const lignes = [];
    let ligne = [], champ = '', guil = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (guil) { if (c === '"') { if (txt[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c; }
      else if (c === '"') guil = true;
      else if (c === sep) { ligne.push(champ); champ = ''; }
      else if (c === '\n') { ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; }
      else if (c !== '\r') champ += c;
    }
    if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
    return [{ nom: nom || 'Flux', lignes }];
  }

  // ---------- Écriture : classeur .xlsx minimal (texte seul, en-tête en gras), archive ZIP sans compression ----------
  const TABLE_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = TABLE_CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const echapper = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lettre = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

  // ecrireXlsx([{ nom, lignes: [[…]], largeurs?: [n…], entete?: numéro de la ligne d'en-tête (1 par défaut) }]) renvoie un Uint8Array.
  function ecrireXlsx(feuilles) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const noms = feuilles.map((f, i) => (String(f.nom || 'Feuille' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31)) || 'Feuille' + (i + 1));
    const fichiers = [
      ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + feuilles.map((f, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'],
      ['_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + noms.map((n, i) => `<sheet name="${echapper(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + feuilles.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>'],
    ];
    feuilles.forEach((f, i) => {
      const gras = f.entete == null ? 1 : f.entete;
      const cols = f.largeurs ? '<cols>' + f.largeurs.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : '';
      const rangs = (f.lignes || []).map((l, r) => `<row r="${r + 1}">` + (l || []).map((v, c) => v == null || v === '' ? '' : `<c r="${lettre(c)}${r + 1}" t="inlineStr"${r + 1 === gras ? ' s="1"' : ''}><is><t xml:space="preserve">${echapper(v)}</t></is></c>`).join('') + '</row>').join('');
      fichiers.push([`xl/worksheets/sheet${i + 1}.xml`, X + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rangs}</sheetData></worksheet>`]);
    });
    return ecrireZip(fichiers);
  }

  // ecrireZip([[nom, texte ou Uint8Array]…]) : archive ZIP sans compression, lue par Office, LibreOffice et les navigateurs.
  function ecrireZip(fichiers) {
    const enc = new TextEncoder();
    const morceaux = [], centre = []; let pos = 0;
    const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    for (const [nom, texte] of fichiers) {
      const n = enc.encode(nom), d = typeof texte === 'string' ? enc.encode(texte) : texte, crc = crc32(d);
      const tete = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
      centre.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos)]), n);
      morceaux.push(new Uint8Array(tete), n, d); pos += tete.length + n.length + d.length;
    }
    const tailleCentre = centre.reduce((a, b) => a + b.length, 0);
    const fin = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(fichiers.length), ...u16(fichiers.length), ...u32(tailleCentre), ...u32(pos), ...u16(0)]);
    const tout = [...morceaux, ...centre, fin], out = new Uint8Array(tout.reduce((a, b) => a + b.length, 0));
    let o = 0; for (const m of tout) { out.set(m, o); o += m.length; }
    return out;
  }

  const API = { lireXlsx, lireCsv, ecrireXlsx, ecrireZip };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasXlsx = API;
})(typeof window !== 'undefined' ? window : globalThis);
