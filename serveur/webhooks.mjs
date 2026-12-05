// Webhooks d'un projet : Atlas envoie un court message signé à une adresse quand une version est créée,
// qu'un point ouvert est clos, qu'un flux passe « à confirmer », qu'une proposition est déposée ou qu'une dérive est détectée.
// Le message porte l'événement et un lien vers le diagramme : jamais son contenu.
//
// L'adresse est fournie par une personne : le serveur ne doit pas pouvoir être envoyé vers un réseau interne.
// D'où : https seulement, nom public, résolution DNS vérifiée avant l'envoi, aucune redirection suivie, délai court.
import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { nouveauJeton } from './securite.mjs';
import { chiffrer, dechiffrer } from './assistant.mjs';
import { differ } from './contenu.mjs';
import { estRouge } from './app.mjs';

export const EVENEMENTS = ['version.creee', 'ecart.clos', 'flux.a_confirmer', 'proposition.deposee', 'derive.detectee'];
const MAX_PAR_PROJET = 5;

// Une adresse IP qui n'est pas sur l'internet public : locale, privée, de lien local, réservée.
export function adresseInterne(ip) {
  const v = String(ip || '').toLowerCase();
  if (v.includes(':')) {
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v); if (m) return adresseInterne(m[1]);
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('64:ff9b:') || v.startsWith('2001:db8');
  }
  const p = v.split('.').map(Number); if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
// Forme de l'adresse : https, un nom de domaine (pas une IP écrite en dur), pas d'identifiants, port par défaut.
export function urlWebhook(v) {
  let u; try { u = new URL(String(v || '').trim()); } catch (x) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || u.hash) return null;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || u.href.length > 500) return null;
  return u.href;
}

export function brancherWebhooks(app, { sql, config, aides, reseau = {} }) {
  const { refus, corps, exigerPersonne, role, journal, id } = aides;
  const resoudre = reseau.resoudre || (async hote => (await lookup(hote, { all: true })).map(x => x.address));
  const requete = reseau.requete || fetch;
  const site = config.origine || '';

  // Un envoi. Rend { statut, message } ; ne lève jamais.
  async function envoyer(h, charge) {
    try {
      const hote = new URL(h.url).hostname, adresses = await resoudre(hote);
      if (!adresses.length || adresses.some(adresseInterne)) return { statut: 0, message: 'Adresse refusée : elle ne mène pas à l’internet public.' };
      const corpsTexte = JSON.stringify(charge), secret = dechiffrer(h.secret_chiffre, config.cleSecrets);
      const r = await requete(h.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(5000), body: corpsTexte,
        headers: { 'content-type': 'application/json', 'user-agent': 'Atlas-Webhook', 'x-atlas-evenement': charge.evenement, 'x-atlas-signature': 'sha256=' + createHmac('sha256', secret).update(corpsTexte).digest('hex') } });
      if (r.body && r.body.cancel) await r.body.cancel().catch(() => {});
      return { statut: r.status, message: r.status >= 200 && r.status < 300 ? '' : r.status >= 300 && r.status < 400 ? 'Redirection non suivie.' : 'Réponse ' + r.status + '.' };
    } catch (x) { return { statut: 0, message: x && x.name === 'TimeoutError' ? 'Pas de réponse en 5 secondes.' : 'Envoi impossible.' }; }
  }
  const noter = (h, r) => sql`update webhooks set dernier_le = now(), dernier_statut = ${r.statut}, dernier_message = ${r.message} where id = ${h.id}`.catch(() => {});

  // Ce qui vient de se passer sur un diagramme → les webhooks du projet qui s'y intéressent. Sans attendre, sans jamais lever.
  async function notifier(did, evenements) {
    try {
      if (!config.cleSecrets) return;
      const [d] = await sql`select d.id, d.nom, d.version, p.id as projet_id, p.nom as projet_nom, p.diffusion from diagrammes d join projets p on p.id = d.projet_id where d.id = ${did}`;
      if (!d || estRouge(d.diffusion)) return;
      const hooks = await sql`select id, url, secret_chiffre, evenements from webhooks where projet_id = ${d.projet_id} and actif`;
      if (!hooks.length) return;
      const liste = new Set(evenements);
      // Une nouvelle version peut aussi clore un point ouvert ou mettre un flux « à confirmer » : on compare à la précédente.
      if (liste.has('version.creee') && d.version > 1 && hooks.some(h => h.evenements.includes('ecart.clos') || h.evenements.includes('flux.a_confirmer'))) {
        const v = await sql`select numero, contenu from versions where diagramme_id = ${did} and numero in ${sql([d.version - 1, d.version])}`;
        const avant = (v.find(x => x.numero === d.version - 1) || {}).contenu, apres = (v.find(x => x.numero === d.version) || {}).contenu;
        if (avant && apres) {
          if (differ(avant, apres).ecarts.clos.length) liste.add('ecart.clos');
          const doute = P => new Set((Array.isArray(P.E) ? P.E : []).filter(e => e && e.statut === 'a-confirmer').map(e => e.s + '>' + e.t)), da = doute(avant);
          if ([...doute(apres)].some(k => !da.has(k))) liste.add('flux.a_confirmer');
        }
      }
      for (const evenement of liste) for (const h of hooks.filter(x => x.evenements.includes(evenement)))
        envoyer(h, { evenement, date: new Date().toISOString(), projet: { id: d.projet_id, nom: d.projet_nom }, diagramme: { id: d.id, nom: d.nom }, version: d.version, lien: site + '/#' + d.id }).then(r => noter(h, r));
    } catch (x) { console.error('Webhook : ' + (x && x.message)); }
  }

  const exigerProprietaire = async (c, pid) => { const u = await exigerPersonne(c); await role(u, pid, 'proprietaire'); return u; };
  const vue = h => ({ id: h.id, url: h.url, evenements: h.evenements, actif: h.actif, cree_le: h.cree_le, dernier_le: h.dernier_le, dernier_statut: h.dernier_statut, dernier_message: h.dernier_message });
  app.get('/api/projets/:id/webhooks', async c => {
    const pid = id(c); await exigerProprietaire(c, pid);
    return c.json({ webhooks: (await sql`select * from webhooks where projet_id = ${pid} order by cree_le`).map(vue), evenements: EVENEMENTS, disponible: !!config.cleSecrets });
  });
  app.post('/api/projets/:id/webhooks', async c => {
    const pid = id(c), u = await exigerProprietaire(c, pid), b = await corps(c);
    if (!config.cleSecrets) refus(400, 'Les webhooks demandent que le serveur ait ATLAS_CLE_SECRETS (leur secret de signature est chiffré).');
    const [p] = await sql`select diffusion from projets where id = ${pid}`;
    if (estRouge(p.diffusion)) refus(403, 'Projet TLP:RED : pas de webhook.');
    const url = urlWebhook(b.url); if (!url) refus(400, 'Adresse : https, sur un nom de domaine public, sans identifiants ni port particulier.');
    const evenements = Array.isArray(b.evenements) && b.evenements.length ? [...new Set(b.evenements)] : ['version.creee'];
    if (evenements.some(e => !EVENEMENTS.includes(e))) refus(400, 'Événements : ' + EVENEMENTS.join(', ') + '.');
    const [{ n }] = await sql`select count(*)::int as n from webhooks where projet_id = ${pid}`;
    if (n >= MAX_PAR_PROJET) refus(400, 'Cinq webhooks au plus par projet.');
    const secret = 'whsec_' + nouveauJeton();
    const [h] = await sql`insert into webhooks (projet_id, url, secret_chiffre, evenements, cree_par) values (${pid}, ${url}, ${chiffrer(secret, config.cleSecrets)}, ${evenements}, ${u.id}) returning *`;
    await journal(sql, u.id, pid, 'webhook.cree', { url, evenements });
    // Le secret n'est donné qu'ici, une seule fois.
    return c.json({ webhook: vue(h), secret }, 201);
  });
  const trouver = async c => { const u = await exigerPersonne(c), wid = id(c); const [h] = await sql`select * from webhooks where id = ${wid}`; if (!h) refus(404, 'Introuvable.'); await role(u, h.projet_id, 'proprietaire'); return { u, h }; };
  app.delete('/api/webhooks/:id', async c => {
    const { u, h } = await trouver(c);
    await sql`delete from webhooks where id = ${h.id}`; await journal(sql, u.id, h.projet_id, 'webhook.supprime', { url: h.url });
    return c.body(null, 204);
  });
  // Essai : un message « essai », et sa réponse rendue tout de suite.
  app.post('/api/webhooks/:id/essai', async c => {
    const { h } = await trouver(c);
    const [p] = await sql`select id, nom from projets where id = ${h.projet_id}`;
    const r = await envoyer(h, { evenement: 'essai', date: new Date().toISOString(), projet: p, lien: site + '/#projet/' + p.id });
    await noter(h, r);
    return c.json({ statut: r.statut, message: r.message, reussi: r.statut >= 200 && r.statut < 300 });
  });
  return { notifier };
}
