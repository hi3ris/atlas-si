import { scrypt, randomBytes, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const N = 1 << 15, R = 8, P = 1, LONGUEUR = 32, MAXMEM = 96 * 1024 * 1024;

// Mot de passe : scrypt, sel aléatoire. Format : scrypt$N$r$p$sel$empreinte (base64url).
export async function hacher(motDePasse) {
  const sel = randomBytes(16);
  const h = await scryptAsync(String(motDePasse).normalize('NFKC'), sel, LONGUEUR, { N, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', N, R, P, sel.toString('base64url'), h.toString('base64url')].join('$');
}

export async function verifier(motDePasse, stocke) {
  const [algo, n, r, p, sel, attendu] = String(stocke || '').split('$');
  if (algo !== 'scrypt' || !sel || !attendu) return false;
  const a = Buffer.from(attendu, 'base64url');
  const h = await scryptAsync(String(motDePasse).normalize('NFKC'), Buffer.from(sel, 'base64url'), a.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM });
  return h.length === a.length && timingSafeEqual(h, a);
}

// Jetons (sessions, liens de partage) : 256 bits aléatoires ; seule leur empreinte SHA-256 est stockée.
export const nouveauJeton = () => randomBytes(32).toString('base64url');
export const empreinte = jeton => createHash('sha256').update(String(jeton)).digest('hex');

// Limite les essais de connexion : 8 échecs par quart d'heure pour un couple adresse IP + e-mail.
export function limiteur({ max = 8, fenetreMs = 15 * 60 * 1000 } = {}) {
  const essais = new Map();
  return {
    bloque(cle) { const e = essais.get(cle); return !!e && e.n >= max && Date.now() - e.t < fenetreMs; },
    echec(cle) {
      const e = essais.get(cle), t = Date.now();
      if (!e || t - e.t >= fenetreMs) essais.set(cle, { n: 1, t }); else e.n++;
      if (essais.size > 10000) for (const [k, v] of essais) if (t - v.t >= fenetreMs) essais.delete(k);
    },
    succes(cle) { essais.delete(cle); },
  };
}

// ---------- Double authentification : codes à usage unique fondés sur l'heure (TOTP, RFC 6238) ----------
// HMAC-SHA1, 6 chiffres, pas de 30 secondes : ce que lisent toutes les applications d'authentification.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(octets) {
  let bits = 0, valeur = 0, s = '';
  for (const o of octets) { valeur = (valeur << 8) | o; bits += 8; while (bits >= 5) { s += B32[(valeur >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) s += B32[(valeur << (5 - bits)) & 31];
  return s;
}
export function deBase32(texte) {
  let bits = 0, valeur = 0; const octets = [];
  for (const c of String(texte).toUpperCase().replace(/[^A-Z2-7]/g, '')) { valeur = (valeur << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { octets.push((valeur >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(octets);
}
export const PAS_TOTP = 30;
export const pasCourant = (ms = Date.now()) => Math.floor(ms / 1000 / PAS_TOTP);
export function totp(secret, pas = pasCourant()) {
  const compteur = Buffer.alloc(8); compteur.writeBigUInt64BE(BigInt(pas));
  const h = createHmac('sha1', deBase32(secret)).update(compteur).digest(), d = h[h.length - 1] & 15;
  return String((((h[d] & 127) << 24) | (h[d + 1] << 16) | (h[d + 2] << 8) | h[d + 3]) % 1e6).padStart(6, '0');
}
// Renvoie le pas du code reconnu, ou null. Tolère 30 secondes d'écart d'horloge ; un code déjà utilisé (pas ≤ dernierPas) est refusé.
export function verifierTotp(secret, code, dernierPas = 0, ms = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return null;
  const maintenant = pasCourant(ms), saisi = Buffer.from(c);
  for (const pas of [maintenant, maintenant - 1, maintenant + 1]) {
    if (pas > dernierPas && timingSafeEqual(Buffer.from(totp(secret, pas)), saisi)) return pas;
  }
  return null;
}
export const nouveauSecretTotp = () => base32(randomBytes(20));
export const adresseTotp = (secret, compte, emetteur = 'Atlas') =>
  `otpauth://totp/${encodeURIComponent(emetteur)}:${encodeURIComponent(compte)}?secret=${secret}&issuer=${encodeURIComponent(emetteur)}&algorithm=SHA1&digits=6&period=${PAS_TOTP}`;
// Codes de secours : dix codes de 50 bits, à usage unique. Seule leur empreinte est stockée.
export const nouveauxCodesSecours = (n = 10) => Array.from({ length: n }, () => { const c = base32(randomBytes(7)).slice(0, 10).toLowerCase(); return c.slice(0, 5) + '-' + c.slice(5); });
export const normaliserCodeSecours = code => String(code || '').toLowerCase().replace(/[^a-z2-7]/g, '');
