// API d'Atlas : comptes, projets partagés entre utilisateurs, diagrammes versionnés, liens de partage publics.
// creerApp({ sql, config }) renvoie une application Hono, sans écouter de port (voir index.mjs).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ENTETES_SECURITE } from './statique.mjs';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { compress } from 'hono/compress';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { brancherMcp } from './mcp.mjs';
import { creerCourriel } from './courriel.mjs';
import { brancherAssistant } from './assistant.mjs';
import { lireTerrain, comparerRegles, actifsCommuns, MAX_CSV, MAX_LIGNES } from './parefeu.mjs';
import { brancherWebhooks } from './webhooks.mjs';
import { placer, conseils, retoucher, differ, apercuSvg, HABILLAGES_APERCU, resumeSimulation, lisibilite, reglesACreer, chercher } from './contenu.mjs';
import { hacher, verifier, nouveauJeton, empreinte, limiteur, verifierTotp, nouveauSecretTotp, adresseTotp, nouveauxCodesSecours, normaliserCodeSecours } from './securite.mjs';

const { controler, deplier, STATUTS: STATUTS_FLUX } = createRequire(import.meta.url)('../lib/regles.js');
const { tableurVersProjet } = createRequire(import.meta.url)('../lib/import.js');
const ANALYSE = createRequire(import.meta.url)('../lib/analyse.js');
const CONSIGNES_PF = createRequire(import.meta.url)('../lib/consignes.js');
const { pointsDe } = createRequire(import.meta.url)('../lib/export.js');
const { drawioVersFeuilles, mermaidVersFeuilles } = createRequire(import.meta.url)('../lib/diagrammes.js');
const INFRA = createRequire(import.meta.url)('../lib/infra.js');
const DEPOT = createRequire(import.meta.url)('../lib/depot.js');
// Guide des agents : le seul fichier de documentation servi, et seulement à qui est authentifié.
const LLMS = (() => { try { return readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8'); } catch (x) { return '# Atlas\n'; } })();
const GUIDE_AGENTS = (() => { try { return readFileSync(new URL('../docs/agents.md', import.meta.url), 'utf8'); } catch (x) { return '# Atlas pour les agents\n\nGuide indisponible sur cette instance.\n'; } })();
const VERSION = createRequire(import.meta.url)('../package.json').version.replace(/\.0$/, '');

const COOKIE = 'atlas_session';
// Un projet est TLP:RED quand sa mention de diffusion le dit. Les contrôles les plus stricts s'y appliquent.
export const estRouge = diffusion => /TLP\s*:?\s*(RED|ROUGE)\b/i.test(String(diffusion || ''));
const RANG = { lecteur: 1, editeur: 2, proprietaire: 3 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}$/;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class Refus extends Error { constructor(statut, message, details) { super(message); this.statut = statut; this.details = details; } }
const refus = (statut, message, details) => { throw new Refus(statut, message, details); };
const texte = (v, champ, { min = 1, max = 200, defaut } = {}) => {
  if (v == null && defaut !== undefined) return defaut;
  if (typeof v !== 'string') refus(400, `Champ « ${champ} » manquant.`);
  const t = v.trim();
  if (t.length < min || t.length > max) refus(400, `Champ « ${champ} » : entre ${min} et ${max} caractères.`);
  return t;
};

// Date de fin de validité d'un compte : null (sans limite) ou une date à venir, au plus dans dix ans. Un jour seul vaut jusqu'à sa dernière seconde.
const dateValidite = v => {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') refus(400, 'Date de fin de validité invalide.');
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T23:59:59Z' : v);
  if (isNaN(d)) refus(400, 'Date de fin de validité invalide.');
  if (d <= new Date()) refus(400, 'La date de fin de validité doit être à venir.');
  if (d > new Date(Date.now() + 3660 * 86400000)) refus(400, 'Date de fin de validité trop lointaine (dix ans au plus).');
  return d;
};

// Contrôle le contenu d'un diagramme avec les mêmes règles que le navigateur. Renvoie la liste des erreurs.
function erreursContenu(nom, contenu) {
  if (!contenu || typeof contenu !== 'object' || Array.isArray(contenu)) return ['Le contenu doit être un objet.'];
  let copie;
  try { copie = JSON.parse(JSON.stringify(contenu)); } catch (x) { return ['Contenu illisible.']; }
  const P = Object.assign({ nom, titre: esc(nom), TIER: {}, N: [], E: [], filtres: [], view: { w: 1240, h: 600 } }, copie, { slug: 'diagramme' });
  try {
    const erreurs = [...controler(P, { corriger: false }).erreurs];
    // Une carte sans position ne peut pas être dessinée.
    const sansPlace = (Array.isArray(copie.N) ? copie.N : []).filter(n => n && (!Number.isFinite(n.x) || !Number.isFinite(n.y))).map(n => n.id);
    if (sansPlace.length) erreurs.push(`cartes sans position (x, y) : ${sansPlace.slice(0, 8).join(', ')}${sansPlace.length > 8 ? '…' : ''}. Donnez-les, ou demandez « placer: true ».`);
    for (const z of deplier(P)) erreurs.push(...controler(z, { corriger: false }).erreurs);
    return erreurs.map(m => m.replace(/^diagramme(~\S+)? : /, ''));
  } catch (x) { return ['Contenu invalide : ' + x.message]; }
}
// Remarques qui ne bloquent pas l'enregistrement : avertissements des règles, puis conseils de lisibilité.
function avertissementsContenu(nom, contenu) {
  if (!contenu || typeof contenu !== 'object' || Array.isArray(contenu)) return [];
  try {
    const P = Object.assign({ nom, titre: esc(nom), TIER: {}, N: [], E: [], filtres: [], view: { w: 1240, h: 600 } }, JSON.parse(JSON.stringify(contenu)), { slug: 'diagramme' });
    return [...controler(P, { corriger: false }).avertissements.map(m => m.replace(/^diagramme(~\S+)? : /, '')), ...conseils(contenu)].slice(0, 50);
  } catch (x) { return []; }
}

// Ce qu'un jeton peut appeler. Tout le reste lui est fermé : suppressions, membres, partages, comptes, jetons, journal.
export const ROUTES_JETON = [
  ['GET', /^\/api\/session$/], ['GET', /^\/api\/moi\/quotas$/], ['GET', /^\/api\/projets$/], ['GET', /^\/api\/projets\/[^/]+$/],
  ['GET', /^\/api\/diagrammes\/[^/]+$/], ['GET', /^\/api\/diagrammes\/[^/]+\/versions(\/\d+)?$/],
  ['POST', /^\/api\/diagrammes\/controler$/], ['POST', /^\/api\/diagrammes\/composer$/],
  ['POST', /^\/api\/projets$/, 'ecriture'], ['PATCH', /^\/api\/projets\/[^/]+$/, 'ecriture'],
  ['POST', /^\/api\/projets\/[^/]+\/diagrammes$/, 'ecriture'], ['PATCH', /^\/api\/diagrammes\/[^/]+$/, 'ecriture'], ['PUT', /^\/api\/diagrammes\/[^/]+$/, 'ecriture'],
  ['POST', /^\/api\/diagrammes\/[^/]+\/versions\/\d+\/restaurer$/, 'ecriture'],
  ['POST', /^\/api\/diagrammes\/apercu$/], ['GET', /^\/api\/diagrammes\/[^/]+\/(apercu|regles)$/], ['GET', /^\/api\/recherche$/],
  ['POST', /^\/api\/diagrammes\/[^/]+\/copie$/, 'ecriture'],
  ['GET', /^\/api\/diagrammes\/[^/]+\/propositions$/],
  ['GET', /^\/api\/avis$/], ['PATCH', /^\/api\/avis\/[^/]+$/, 'ecriture'],
  ['POST', /^\/api\/diagrammes\/[^/]+\/regles\/comparaison$/], ['GET', /^\/api\/projets\/[^/]+\/actifs$/],
  ['GET', /^\/api\/diagrammes\/[^/]+\/derive$/], ['POST', /^\/api\/diagrammes\/[^/]+\/derive$/, 'ecriture'],
  ['GET', /^\/api\/diagrammes\/[^/]+\/commentaires$/], ['POST', /^\/api\/diagrammes\/[^/]+\/commentaires$/, 'ecriture'], ['PATCH', /^\/api\/commentaires\/[^/]+$/, 'ecriture'],
  ['GET', /^\/api\/tableau-de-bord$/], ['GET', /^\/api\/diagrammes\/[^/]+\/analyse$/], ['GET', /^\/api\/diagrammes\/[^/]+\/diff$/], ['POST', /^\/api\/diagrammes\/[^/]+\/retouches$/, 'ecriture'],
];
export function creerApp({ sql, config, courriel = creerCourriel(config.courriel), modele = null, reseau = {} }) {
  const app = new Hono();
  // Réponses compressées (gzip) au-delà de 1 Ko : pages, scripts, JSON. Les flux continus (SSE) ne le sont jamais.
  app.use('*', compress());
  // En-têtes de sécurité sur toutes les réponses (HSTS, nosniff, isolation de la fenêtre).
  app.use('*', async (c, next) => { await next(); for (const [k, v] of Object.entries(ENTETES_SECURITE)) if (!c.res.headers.has(k)) c.header(k, v); });
  const essais = limiteur();
  const aidesAssistant = { assistantPret: async () => false };
  // Webhooks : branchés plus bas ; d'ici là, prévenir ne fait rien.
  let prevenir = () => {};
  // Courriels : envoyés sans attendre (la réponse ne dit jamais, par sa durée, si un compte existe). Un échec est noté, sans plus.
  const poster = (a, sujet, lignes) => { if (!courriel.actif) return; Promise.resolve().then(() => courriel.envoyer({ a, sujet, texte: lignes.join('\n') + '\n\n— Atlas\n' })).catch(e => console.error('Courriel non envoyé : ' + e.message)); };
  // Adresse du site dans les liens envoyés : celle de la configuration, pour ne pas dépendre de la requête.
  const site = c => config.origine || (() => { const u = new URL(c.req.url); return ((c.req.header('x-forwarded-proto') || '').split(',')[0].trim() || u.protocol.slice(0, -1)) + '://' + (c.req.header('host') || u.host); })();
  const adresseIp = c => c.req.header('fly-client-ip') || (c.req.header('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  const demandesCourriel = limiteur({ max: 5, fenetreMs: 15 * 60 * 1000 });
  async function lienCourriel(q, utilisateurId, usage, minutes) {
    const jeton = nouveauJeton();
    await q`delete from jetons_courriel where expire_le < now() - interval '7 days' or (utilisateur_id = ${utilisateurId} and usage = ${usage})`;
    await q`insert into jetons_courriel (jeton_hash, utilisateur_id, usage, expire_le) values (${empreinte(jeton)}, ${utilisateurId}, ${usage}, now() + ${minutes + ' minutes'}::interval)`;
    return jeton;
  }
  const prevenirAdmins = async (nom, email, c) => { for (const a of await sql`select email from utilisateurs where admin and actif and valide_le is not null`) poster(a.email, 'Atlas : un compte attend votre validation', [`${nom} (${email}) a créé un compte et confirmé son adresse.`, '', 'Pour le valider ou le refuser : ' + site(c) + '/#projets, puis « Comptes ».']); };
  // Plafonds d'un compte non administrateur. Le volume compte toutes les versions des projets qu'il a créés.
  // Un administrateur peut fixer ceux d'une personne (colonne plafonds) ; ce qu'il ne fixe pas suit l'instance.
  const Q = config.quotas || { projets: 10, diagrammes: 20, mo: 20 };
  const DEFAUTS = { projets: Q.projets, diagrammes: Q.diagrammes, mo: Q.mo, assistant: config.assistantParJour || 10 };
  const CLES_PLAFONDS = Object.keys(DEFAUTS);
  const plafondsDe = l => !l || l.admin ? null : Object.fromEntries(CLES_PLAFONDS.map(k => [k, Number.isInteger(l.plafonds && l.plafonds[k]) ? l.plafonds[k] : DEFAUTS[k]]));
  async function quotaVolume(q, diagrammeId) {
    const [l] = await q`select u.admin, u.plafonds, coalesce(sum(pg_column_size(v.contenu)), 0)::bigint as octets
      from diagrammes d0 join projets p0 on p0.id = d0.projet_id join utilisateurs u on u.id = p0.cree_par
      join projets p on p.cree_par = p0.cree_par join diagrammes d on d.projet_id = p.id join versions v on v.diagramme_id = d.id
      where d0.id = ${diagrammeId} group by u.admin, u.plafonds`;
    const P = plafondsDe(l);
    if (P && Number(l.octets) > P.mo * 1024 * 1024) refus(413, 'Espace plein : les projets de ce compte dépassent ' + P.mo + ' Mo, historique compris. Videz ou supprimez un projet, ou demandez plus d’espace à un administrateur.', { quota: 'mo', plafond: P.mo });
  }
  async function quotaDiagrammes(q, projetId) {
    const [l] = await q`select u.admin, u.plafonds, (select count(*)::int from diagrammes where projet_id = ${projetId}) as n from projets p left join utilisateurs u on u.id = p.cree_par where p.id = ${projetId}`;
    const P = plafondsDe(l);
    if (P && l.n >= P.diagrammes) refus(409, 'Ce projet compte déjà ' + P.diagrammes + ' diagrammes : c’est le plafond.', { quota: 'diagrammes', plafond: P.diagrammes });
  }
  async function quotaProjets(q, uid) {
    const [l] = await q`select admin, plafonds, (select count(*)::int from projets where cree_par = ${uid}) as n from utilisateurs where id = ${uid}`;
    const P = plafondsDe(l);
    if (P && l.n >= P.projets) refus(409, 'Vous avez déjà créé ' + P.projets + ' projets : c’est le plafond. Supprimez-en un, ou demandez-en plus à un administrateur.', { quota: 'projets', plafond: P.projets });
  }
  // Consommation de chaque compte (ou d'un seul) : projets créés, plus gros projet, volume, messages du jour à l'assistant.
  async function consommations(q, uid = null) {
    const lignes = await q`select u.id, u.admin, u.plafonds,
        (select count(*)::int from projets p where p.cree_par = u.id) as projets,
        (select coalesce(max(n), 0)::int from (select count(d.id) as n from projets p join diagrammes d on d.projet_id = p.id where p.cree_par = u.id group by p.id) t) as diagrammes,
        (select coalesce(sum(pg_column_size(v.contenu)), 0)::bigint from projets p join diagrammes d on d.projet_id = p.id join versions v on v.diagramme_id = d.id where p.cree_par = u.id) as octets,
        (select coalesce(n, 0) from usage_assistant a where a.utilisateur_id = u.id and a.jour = current_date) as assistant
      from utilisateurs u ${uid ? q`where u.id = ${uid}` : q``}`;
    return new Map(lignes.map(l => [l.id, { illimite: !!l.admin, plafonds: plafondsDe(l), personnalises: l.plafonds || {}, defauts: DEFAUTS,
      usage: { projets: l.projets, diagrammes: l.diagrammes, mo: Math.round(Number(l.octets) / 1024 / 102.4) / 10, assistant: l.assistant || 0 } }]));
  }
  // Un message à l'assistant : compté d'un coup, refusé au-delà du plafond du jour.
  async function consommerAssistant(u) {
    const [l] = await sql`select admin, plafonds from utilisateurs where id = ${u.id}`;
    const P = plafondsDe(l); if (!P) return;
    const [r] = await sql`insert into usage_assistant (utilisateur_id, n) values (${u.id}, 1) on conflict (utilisateur_id, jour) do update set n = usage_assistant.n + 1 where usage_assistant.n < ${P.assistant} returning n`;
    if (!r) refus(429, 'Vous avez envoyé vos ' + P.assistant + ' messages du jour à l’assistant. Le compteur repart à minuit (UTC).', { quota: 'assistant', plafond: P.assistant });
  }
  // Plafonds envoyés par un administrateur : entiers positifs, ou null pour revenir à la valeur de l'instance.
  function lirePlafonds(b) {
    if (b === null) return null;
    if (typeof b !== 'object' || Array.isArray(b)) refus(400, 'Plafonds invalides.');
    const o = {};
    for (const [k, v] of Object.entries(b)) {
      if (!CLES_PLAFONDS.includes(k)) refus(400, 'Plafond inconnu : ' + k + '.');
      if (v === null || v === '') continue;
      if (!Number.isInteger(v) || v < 0 || v > 100000) refus(400, 'Plafond « ' + k + ' » : un entier entre 0 et 100 000.');
      o[k] = v;
    }
    return Object.keys(o).length ? o : null;
  }
  const journal = (q, utilisateurId, projetId, action, details = {}) => q`insert into journal (utilisateur_id, projet_id, action, details) values (${utilisateurId}, ${projetId}, ${action}, ${q.json(details)})`;

  app.onError((err, c) => {
    if (err instanceof Refus) return c.json({ erreur: err.message, details: err.details }, err.statut);
    if (err instanceof SyntaxError) return c.json({ erreur: 'Requête illisible (JSON attendu).' }, 400);
    console.error(err);
    return c.json({ erreur: 'Erreur interne.' }, 500);
  });
  app.notFound(c => c.json({ erreur: 'Introuvable.' }, 404));

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    // Une requête qui modifie quelque chose doit venir du site lui-même (protection contre les requêtes forgées).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origine = c.req.header('origin');
      if (origine) {
        let hote = '';
        try { hote = new URL(origine).host; } catch (x) {}
        if (origine !== config.origine && hote !== c.req.header('host')) refus(403, 'Origine refusée.');
      }
    }
    await next();
  });
  app.use('/api/*', bodyLimit({ maxSize: config.tailleMaxCorps, onError: c => c.json({ erreur: 'Contenu trop volumineux.' }, 413) }));

  const corps = async c => { const b = await c.req.json(); if (!b || typeof b !== 'object' || Array.isArray(b)) refus(400, 'Objet JSON attendu.'); return b; };
  const id = (c, nom = 'id') => { const v = c.req.param(nom); if (!UUID.test(v)) refus(404, 'Introuvable.'); return v.toLowerCase(); };

  // ---------- Session ----------
  // Jeton d'accès (agents, scripts) : en-tête « Authorization: Bearer atlas_… ». Il vaut une session complète, mais bornée :
  // voir ROUTES_JETON. Il porte les droits de son propriétaire, jamais plus.
  async function utilisateurParJeton(c) {
    const m = /^Bearer (atlas_[A-Za-z0-9_-]{20,})$/.exec(c.req.header('authorization') || '');
    if (!m) return null;
    const [u] = await sql`select u.id, u.email, u.nom, u.admin, j.id as jeton_id, j.nom as jeton_nom, j.ecriture, j.projet_id, j.tlp_rouge, j.proposition, j.dernier_usage_le
      from jetons j join utilisateurs u on u.id = j.utilisateur_id
      where j.jeton_hash = ${empreinte(m[1])} and j.revoque_le is null and j.expire_le > now() and u.actif and (u.expire_le is null or u.expire_le > now())`;
    if (!u) refus(401, 'Jeton d’accès invalide, expiré ou révoqué.');
    if (!u.dernier_usage_le || Date.now() - new Date(u.dernier_usage_le).getTime() > 60000) await sql`update jetons set dernier_usage_le = now() where id = ${u.jeton_id}`;
    return { id: u.id, email: u.email, nom: u.nom, admin: false, a2f: true, a2f_active: true, jeton: { id: u.jeton_id, nom: u.jeton_nom, ecriture: u.ecriture, projet: u.projet_id, admin: u.admin === true, tlpRouge: u.tlp_rouge === true, proposition: u.proposition === true } };
  }
  async function controlerJeton(c, u) {
    const route = ROUTES_JETON.find(([methode, chemin]) => methode === c.req.method && chemin.test(c.req.path));
    if (!route) refus(403, 'Cette action n’est pas ouverte aux jetons d’accès.');
    if (route[2] === 'ecriture') {
      if (!u.jeton.ecriture) refus(403, 'Ce jeton est en lecture seule.');
      // « Proposition seulement » : il ne peut que proposer une modification d'un diagramme existant.
      if (u.jeton.proposition && !(c.req.method === 'PUT' && /^\/api\/diagrammes\/[^/]+$/.test(c.req.path)) && !/^\/api\/diagrammes\/[^/]+\/retouches$/.test(c.req.path))
        refus(403, 'Ce jeton ne fait que proposer : il peut modifier un diagramme existant (sa modification attendra un accord), rien d’autre.');
      await journal(sql, u.id, u.jeton.projet, 'jeton.usage', { jeton: u.jeton.nom, methode: c.req.method, chemin: c.req.path });
    }
  }
  async function utilisateurCourant(c) {
    const parJeton = await utilisateurParJeton(c);
    if (parJeton) return parJeton;
    const jeton = getCookie(c, COOKIE);
    if (!jeton) return null;
    const [u] = await sql`select u.id, u.email, u.nom, u.admin, s.a2f, (u.a2f_active_le is not null) as a2f_active from sessions s join utilisateurs u on u.id = s.utilisateur_id
      where s.jeton_hash = ${empreinte(jeton)} and s.expire_le > now() and u.actif and (u.expire_le is null or u.expire_le > now())`;
    return u || null;
  }
  // Double authentification obligatoire. Le mot de passe seul ouvre une session « partielle », qui ne donne accès
  // qu'aux routes /api/a2f/* et à /api/session. Étape restante : 'configurer' (jamais fait) ou 'verifier' (saisir un code).
  const etapeA2f = u => u.a2f ? 'ok' : (u.a2f_active ? 'verifier' : 'configurer');
  const publicDe = u => ({ id: u.id, email: u.email, nom: u.nom, admin: u.admin });
  const exigerPartiel = async c => (await utilisateurCourant(c)) || refus(401, 'Connexion requise.');
  const exigerSansJeton = async c => { const u = await exigerPartiel(c); if (u.jeton) refus(403, 'Cette action n’est pas ouverte aux jetons d’accès.'); return u; };
  const exiger = async c => {
    const u = await exigerPartiel(c);
    if (!u.a2f) refus(403, 'Double authentification requise.', { a2f: etapeA2f(u) });
    if (u.jeton) { await controlerJeton(c, u); return { ...publicDe(u), jeton: u.jeton }; }
    return publicDe(u);
  };
  // Réservé à une personne connectée sur le site (jamais à un jeton).
  const exigerPersonne = async c => { const u = await exiger(c); if (u.jeton) refus(403, 'Cette action n’est pas ouverte aux jetons d’accès.'); return u; };
  const validerSession = c => sql`update sessions set a2f = true where jeton_hash = ${empreinte(getCookie(c, COOKIE))}`;
  async function ouvrirSession(c, utilisateurId) {
    const jeton = nouveauJeton();
    await sql`insert into sessions (jeton_hash, utilisateur_id, expire_le) values (${empreinte(jeton)}, ${utilisateurId}, now() + ${config.dureeSessionJours + ' days'}::interval)`;
    setCookie(c, COOKIE, jeton, { httpOnly: true, sameSite: 'Lax', secure: config.cookieSecure, path: '/', maxAge: config.dureeSessionJours * 86400 });
  }
  // Rôle de l'utilisateur sur un projet ; 404 s'il n'en est pas membre (on ne révèle pas l'existence du projet).
  async function role(u, projetId, minimum = 'lecteur') {
    if (u.jeton && u.jeton.projet && u.jeton.projet !== projetId) refus(404, 'Introuvable.');
    const [m] = await sql`select m.role, p.diffusion from membres m join projets p on p.id = m.projet_id where m.projet_id = ${projetId} and m.utilisateur_id = ${u.id}`;
    if (!m) refus(404, 'Introuvable.');
    // TLP:RED : fermé aux jetons et aux connecteurs, sauf accord explicite donné à leur création.
    if (u.jeton && !u.jeton.tlpRouge && estRouge(m.diffusion)) refus(404, 'Introuvable.');
    if (RANG[m.role] < RANG[minimum]) refus(403, minimum === 'proprietaire' ? 'Réservé au propriétaire du projet.' : 'Vous ne pouvez que consulter ce projet.');
    return m.role;
  }

  const inscriptionLibre = () => config.inscription === 'libre' && courriel.actif;
  app.get('/api/etat', async c => {
    const [{ n }] = await sql`select count(*)::int as n from utilisateurs`;
    return c.json({ initialise: n > 0, inscription: n === 0 ? 'ouverte' : config.inscription === 'libre' && !courriel.actif ? 'ouverte' : config.inscription, version: VERSION, courriel: courriel.actif, depot: config.depot || 'https://github.com/hi3ris/atlas-si' });
  });

  // Création de compte. Le premier compte devient administrateur. Ensuite : réservée aux administrateurs, ou libre si l'inscription est ouverte.
  // Un compte créé par la personne elle-même n'ouvre rien tout de suite : elle confirme son adresse (si les courriels sont configurés),
  // puis un administrateur valide le compte. Inscription « libre » : l'adresse confirmée suffit.
  // Sans courriels, « libre » se comporte comme « ouverte » : personne n'entre sans adresse vérifiée ou sans administrateur.
  app.post('/api/comptes', async c => {
    const b = await corps(c);
    const email = texte(b.email, 'email', { max: 320 }).toLowerCase(), nom = texte(b.nom, 'nom', { max: 80 });
    if (!EMAIL.test(email)) refus(400, 'Adresse e-mail invalide.');
    if (typeof b.motDePasse !== 'string' || b.motDePasse.length < 10 || b.motDePasse.length > 200) refus(400, 'Mot de passe : 10 caractères au moins.');
    // Comptes jamais confirmés depuis une semaine : effacés, l'adresse redevient libre. Hors transaction : un refus plus bas ne l'annule pas.
    await sql`delete from utilisateurs where email_verifie_le is null and valide_le is null and not admin and cree_le < now() - interval '7 days'`;
    const courant = await utilisateurCourant(c), moi = courant && courant.a2f ? courant : null;
    // Demandes de compte : cinq par quart d'heure et par adresse IP.
    if (!(moi && moi.admin)) { if (demandesCourriel.bloque('compte|' + adresseIp(c))) refus(429, 'Trop de demandes. Réessayez dans un quart d’heure.'); demandesCourriel.echec('compte|' + adresseIp(c)); }
    const mdp = await hacher(b.motDePasse);
    // Durée de validité : seul un administrateur la fixe, pour un compte qu'il crée.
    const expire = moi && moi.admin ? dateValidite(b.expireLe) : null;
    const cree = await sql.begin(async tx => {
      await tx`lock table utilisateurs in share row exclusive mode`;
      const [{ n }] = await tx`select count(*)::int as n from utilisateurs`;
      const premier = n === 0;
      if (!premier && config.inscription === 'fermee' && !(moi && moi.admin)) refus(403, 'Les inscriptions sont fermées : demandez un compte à un administrateur.');
      const [existe] = await tx`select 1 from utilisateurs where email = ${email}`;
      if (existe) refus(409, 'Un compte existe déjà avec cette adresse.');
      const libre = !premier && !(moi && moi.admin);
      const [u] = await tx`insert into utilisateurs (email, nom, mdp_hash, admin, expire_le, email_verifie_le, valide_le) values (${email}, ${nom}, ${mdp}, ${premier}, ${premier ? null : expire}, ${libre && courriel.actif ? null : sql`now()`}, ${libre ? null : sql`now()`}) returning id, email, nom, admin, expire_le`;
      await journal(tx, moi && !libre ? moi.id : u.id, null, libre ? 'compte.demande' : 'compte.cree', { email });
      return Object.assign(u, { premier, libre, jeton: libre && courriel.actif ? await lienCourriel(tx, u.id, 'confirmation', 48 * 60) : null });
    });
    const { premier, libre, jeton } = cree; delete cree.premier; delete cree.libre; delete cree.jeton;
    if (libre) {
      if (jeton) poster(cree.email, 'Atlas : confirmez votre adresse', [`Bonjour ${cree.nom},`, '', inscriptionLibre() ? 'Pour confirmer votre adresse et ouvrir votre compte Atlas, ouvrez ce lien (valable 48 heures) :' : 'Pour confirmer votre adresse et demander l’ouverture de votre compte Atlas, ouvrez ce lien (valable 48 heures) :', site(c) + '/?confirmer=' + jeton, '', inscriptionLibre() ? 'Vous pourrez ensuite vous connecter. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.' : 'Un administrateur validera ensuite votre compte. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.']);
      else await prevenirAdmins(cree.nom, cree.email, c);
      return c.json({ attente: jeton ? 'confirmation' : 'validation' }, 201);
    }
    if (premier) await ouvrirSession(c, cree.id);
    return c.json({ utilisateur: cree, a2f: premier ? 'configurer' : undefined }, 201);
  });
  // Confirmation de l'adresse : le lien reçu par courriel. Le compte attend ensuite la validation d'un administrateur,
  // sauf en inscription libre : il s'ouvre aussitôt.
  app.post('/api/comptes/confirmer', async c => {
    const b = await corps(c);
    const [u] = await sql`update utilisateurs u set email_verifie_le = coalesce(u.email_verifie_le, now()) from jetons_courriel j
      where j.jeton_hash = ${empreinte(String(b.jeton || ''))} and j.usage = 'confirmation' and j.utilise_le is null and j.expire_le > now() and u.id = j.utilisateur_id returning u.id, u.nom, u.email, (u.valide_le is not null) as valide`;
    if (!u) refus(400, 'Ce lien n’est plus valable : il a déjà servi ou il a expiré.');
    await sql`update jetons_courriel set utilise_le = now() where utilisateur_id = ${u.id} and usage = 'confirmation'`;
    if (!u.valide && inscriptionLibre()) {
      await sql`update utilisateurs set valide_le = now() where id = ${u.id} and valide_le is null`;
      await journal(sql, u.id, null, 'compte.valide', { email: u.email, auto: true });
      return c.json({ attente: null });
    }
    if (!u.valide) await prevenirAdmins(u.nom, u.email, c);
    return c.json({ attente: u.valide ? null : 'validation' });
  });
  // Mot de passe oublié. La réponse est la même que le compte existe ou non.
  app.post('/api/mot-de-passe/oubli', async c => {
    const b = await corps(c), email = String(b.email || '').trim().toLowerCase();
    if (!courriel.actif) refus(503, 'L’envoi de courriels n’est pas configuré : demandez à un administrateur de fixer un mot de passe provisoire.');
    if (demandesCourriel.bloque(adresseIp(c)) || demandesCourriel.bloque('@' + email)) refus(429, 'Trop de demandes. Réessayez dans un quart d’heure.');
    demandesCourriel.echec(adresseIp(c)); demandesCourriel.echec('@' + email);
    const [u] = EMAIL.test(email) ? await sql`select id, nom, email from utilisateurs where email = ${email} and actif and valide_le is not null and (expire_le is null or expire_le > now())` : [];
    if (u) poster(u.email, 'Atlas : réinitialisez votre mot de passe', [`Bonjour ${u.nom},`, '', 'Pour choisir un nouveau mot de passe, ouvrez ce lien (valable une heure, un seul usage) :', site(c) + '/?reinitialiser=' + await lienCourriel(sql, u.id, 'reinitialisation', 60), '', 'Votre double authentification reste demandée à la connexion. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : rien ne change.']);
    return c.body(null, 204);
  });
  app.post('/api/mot-de-passe/reinitialiser', async c => {
    const b = await corps(c);
    if (typeof b.motDePasse !== 'string' || b.motDePasse.length < 10 || b.motDePasse.length > 200) refus(400, 'Mot de passe : 10 caractères au moins.');
    const mdp = await hacher(b.motDePasse);
    await sql.begin(async tx => {
      const [j] = await tx`update jetons_courriel set utilise_le = now() where jeton_hash = ${empreinte(String(b.jeton || ''))} and usage = 'reinitialisation' and utilise_le is null and expire_le > now() returning utilisateur_id`;
      if (!j) refus(400, 'Ce lien n’est plus valable : il a déjà servi ou il a expiré.');
      // Le lien est arrivé par courriel : l'adresse est donc bien celle de la personne. Toutes ses sessions sont fermées.
      const [u] = await tx`update utilisateurs set mdp_hash = ${mdp}, email_verifie_le = coalesce(email_verifie_le, now()) where id = ${j.utilisateur_id} returning email`;
      await tx`delete from sessions where utilisateur_id = ${j.utilisateur_id}`;
      await journal(tx, j.utilisateur_id, null, 'compte.mot_de_passe_reinitialise', { email: u.email });
    });
    return c.body(null, 204);
  });

  // ---------- Comptes, côté administrateur : liste, validité, activation, double authentification ----------
  const exigerAdmin = async c => { const u = await exiger(c); if (!u.admin) refus(403, 'Réservé aux administrateurs.'); return u; };
  app.get('/api/comptes', async c => {
    await exigerAdmin(c);
    const comptes = await sql`select id, email, nom, admin, actif, expire_le, cree_le, (a2f_active_le is not null) as a2f,
        (expire_le is not null and expire_le <= now()) as expire, (valide_le is null) as en_attente, (email_verifie_le is not null) as email_verifie from utilisateurs order by (valide_le is null) desc, cree_le`;
    const conso = await consommations(sql);
    return c.json({ comptes: comptes.map(x => ({ ...x, quotas: conso.get(x.id) })), courriel: courriel.actif, plafondsParDefaut: DEFAUTS });
  });
  app.patch('/api/comptes/:id', async c => {
    const moi = await exigerAdmin(c), uid = id(c), b = await corps(c);
    const [cible] = await sql`select id, email, nom, admin, actif, expire_le, (valide_le is null) as en_attente from utilisateurs where id = ${uid}`;
    if (!cible) refus(404, 'Introuvable.');
    if (b.valide !== undefined && b.valide !== true) refus(400, 'Pour refuser une demande, supprimez le compte.');
    const valider = b.valide === true && cible.en_attente;
    if (uid === moi.id && (b.expireLe !== undefined || b.actif === false)) refus(400, 'Vous ne pouvez pas limiter ou désactiver votre propre compte.');
    // On ne se retire pas soi-même le rôle d'administrateur : il en reste ainsi toujours un.
    if (uid === moi.id && b.admin === false) refus(400, 'Un autre administrateur doit vous retirer ce rôle.');
    if (b.admin !== undefined && typeof b.admin !== 'boolean') refus(400, 'Rôle invalide.');
    const expire = b.expireLe === undefined ? cible.expire_le : dateValidite(b.expireLe);
    const actif = b.actif === undefined ? cible.actif : b.actif === true;
    const admin = b.admin === undefined ? cible.admin : b.admin;
    const nom = b.nom === undefined ? cible.nom : texte(b.nom, 'nom', { max: 80 });
    const plafonds = b.plafonds === undefined ? undefined : lirePlafonds(b.plafonds);
    const [compte] = await sql.begin(async tx => {
      if (plafonds !== undefined) await tx`update utilisateurs set plafonds = ${plafonds === null ? null : tx.json(plafonds)} where id = ${uid}`;
      // Valider un compte, c'est aussi répondre de son adresse.
      const r = await tx`update utilisateurs set expire_le = ${expire}, actif = ${actif}, admin = ${admin}, nom = ${nom}${valider ? sql`, valide_le = now(), email_verifie_le = coalesce(email_verifie_le, now())` : sql``} where id = ${uid} returning id, email, nom, admin, actif, expire_le`;
      // Un compte désactivé ou expiré perd ses sessions tout de suite.
      if (!actif || (expire && expire <= new Date())) await tx`delete from sessions where utilisateur_id = ${uid}`;
      await journal(tx, moi.id, null, valider ? 'compte.valide' : 'compte.modifie', { email: cible.email, expire_le: expire, actif, admin, ...(plafonds !== undefined ? { plafonds } : {}) });
      return r;
    });
    if (valider) poster(cible.email, 'Atlas : votre compte est ouvert', [`Bonjour ${cible.nom},`, '', 'Un administrateur a validé votre compte. Vous pouvez vous connecter :', site(c) + '/', '', 'À la première connexion, Atlas vous fera configurer la double authentification.']);
    return c.json({ compte: { ...compte, quotas: (await consommations(sql, uid)).get(uid) } });
  });
  // L'administrateur envoie à la personne un lien pour choisir elle-même un nouveau mot de passe.
  app.post('/api/comptes/:id/reinitialisation', async c => {
    const moi = await exigerAdmin(c), uid = id(c);
    if (!courriel.actif) refus(400, 'L’envoi de courriels n’est pas configuré : fixez un mot de passe provisoire.');
    const [cible] = await sql`select id, nom, email from utilisateurs where id = ${uid} and actif and valide_le is not null`;
    if (!cible) refus(404, 'Compte introuvable, désactivé ou en attente de validation.');
    const jeton = await lienCourriel(sql, cible.id, 'reinitialisation', 60);
    poster(cible.email, 'Atlas : réinitialisez votre mot de passe', [`Bonjour ${cible.nom},`, '', 'Un administrateur vous invite à choisir un nouveau mot de passe. Ouvrez ce lien (valable une heure, un seul usage) :', site(c) + '/?reinitialiser=' + jeton, '', 'Votre double authentification reste demandée à la connexion.']);
    await journal(sql, moi.id, null, 'compte.reinitialisation_envoyee', { email: cible.email });
    return c.body(null, 204);
  });
  // Mot de passe oublié : l'administrateur en fixe un provisoire. Les sessions de la personne sont fermées.
  app.post('/api/comptes/:id/mot-de-passe', async c => {
    const moi = await exigerAdmin(c), uid = id(c), b = await corps(c);
    if (uid === moi.id) refus(400, 'Changez votre propre mot de passe depuis « Mon compte ».');
    if (typeof b.motDePasse !== 'string' || b.motDePasse.length < 10 || b.motDePasse.length > 200) refus(400, 'Mot de passe : 10 caractères au moins.');
    const [cible] = await sql`select email from utilisateurs where id = ${uid}`;
    if (!cible) refus(404, 'Introuvable.');
    const mdp = await hacher(b.motDePasse);
    await sql.begin(async tx => {
      await tx`update utilisateurs set mdp_hash = ${mdp} where id = ${uid}`;
      await tx`delete from sessions where utilisateur_id = ${uid}`;
      await journal(tx, moi.id, null, 'compte.mot_de_passe', { email: cible.email });
    });
    return c.body(null, 204);
  });
  // Suppression d'un compte. Un projet ne reste jamais sans propriétaire : l'administrateur doit dire qu'il les reprend.
  app.delete('/api/comptes/:id', async c => {
    const moi = await exigerAdmin(c), uid = id(c);
    if (uid === moi.id) refus(400, 'Vous ne pouvez pas supprimer votre propre compte.');
    const [cible] = await sql`select email from utilisateurs where id = ${uid}`;
    if (!cible) refus(404, 'Introuvable.');
    const reprendre = c.req.query('projets') === 'reprendre';
    await sql.begin(async tx => {
      const seuls = await tx`select p.id, p.nom from projets p join membres m on m.projet_id = p.id and m.utilisateur_id = ${uid} and m.role = 'proprietaire'
        where not exists (select 1 from membres o where o.projet_id = p.id and o.role = 'proprietaire' and o.utilisateur_id <> ${uid}) order by p.nom`;
      if (seuls.length && !reprendre) refus(409, 'Ce compte est le seul propriétaire de ' + seuls.length + ' projet' + (seuls.length > 1 ? 's' : '') + '.', { projets: seuls.map(p => p.nom) });
      for (const p of seuls) await tx`insert into membres (projet_id, utilisateur_id, role) values (${p.id}, ${moi.id}, 'proprietaire') on conflict (projet_id, utilisateur_id) do update set role = 'proprietaire'`;
      await tx`delete from utilisateurs where id = ${uid}`;
      await journal(tx, moi.id, null, 'compte.supprime', { email: cible.email, projets_repris: seuls.length });
    });
    return c.body(null, 204);
  });

  // ---------- Mon compte : mot de passe, codes de secours ----------
  // Mes plafonds et ce que j'en ai consommé. Ouvert aux jetons : un agent sait ce qui lui reste.
  app.get('/api/moi/quotas', async c => { const u = await exiger(c); return c.json((await consommations(sql, u.id)).get(u.id)); });
  app.post('/api/moi/mot-de-passe', async c => {
    const u = await exigerPersonne(c), b = await corps(c);
    if (typeof b.nouveau !== 'string' || b.nouveau.length < 10 || b.nouveau.length > 200) refus(400, 'Nouveau mot de passe : 10 caractères au moins.');
    if (essais.bloque('mdp|' + u.id)) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    const [{ mdp_hash: actuel }] = await sql`select mdp_hash from utilisateurs where id = ${u.id}`;
    if (!(await verifier(String(b.actuel || ''), actuel))) { essais.echec('mdp|' + u.id); refus(400, 'Mot de passe actuel incorrect.'); }
    essais.succes('mdp|' + u.id);
    const mdp = await hacher(b.nouveau);
    await sql.begin(async tx => {
      await tx`update utilisateurs set mdp_hash = ${mdp} where id = ${u.id}`;
      // Les autres appareils sont déconnectés ; celui-ci reste connecté.
      await tx`delete from sessions where utilisateur_id = ${u.id} and jeton_hash <> ${empreinte(getCookie(c, COOKIE))}`;
      await journal(tx, u.id, null, 'compte.mot_de_passe', { email: u.email, soi: true });
    });
    return c.body(null, 204);
  });
  // Nouveaux codes de secours : il faut un code de l'application. Les anciens codes ne valent plus.
  app.post('/api/moi/codes-secours', async c => {
    const u = await exigerPersonne(c), b = await corps(c);
    if (essais.bloque(cleA2f(u))) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    const [{ a2f_secret: secret, a2f_dernier_pas: dernier }] = await sql`select a2f_secret, a2f_dernier_pas from utilisateurs where id = ${u.id}`;
    const pas = verifierTotp(secret, String(b.code || '').trim(), Number(dernier));
    if (pas == null) { essais.echec(cleA2f(u)); refus(400, 'Code incorrect.'); }
    essais.succes(cleA2f(u));
    const codes = nouveauxCodesSecours();
    await sql.begin(async tx => {
      await tx`update utilisateurs set a2f_dernier_pas = ${pas} where id = ${u.id}`;
      await tx`delete from codes_secours where utilisateur_id = ${u.id}`;
      for (const code of codes) await tx`insert into codes_secours (utilisateur_id, code_hash) values (${u.id}, ${empreinte(normaliserCodeSecours(code))})`;
      await journal(tx, u.id, null, 'a2f.codes_renouveles', {});
    });
    return c.json({ codes });
  });
  // Téléphone perdu et plus de code de secours : l'administrateur remet le second facteur à zéro.
  app.post('/api/comptes/:id/a2f/reinitialiser', async c => {
    const moi = await exigerAdmin(c), uid = id(c);
    if (uid === moi.id) refus(400, 'Un autre administrateur doit réinitialiser votre double authentification.');
    const [cible] = await sql`select email from utilisateurs where id = ${uid}`;
    if (!cible) refus(404, 'Introuvable.');
    await sql.begin(async tx => {
      await tx`update utilisateurs set a2f_secret = null, a2f_active_le = null, a2f_dernier_pas = 0 where id = ${uid}`;
      await tx`delete from codes_secours where utilisateur_id = ${uid}`;
      await tx`delete from sessions where utilisateur_id = ${uid}`;
      await tx`update jetons set revoque_le = now() where utilisateur_id = ${uid} and revoque_le is null`;
      await journal(tx, moi.id, null, 'a2f.reinitialisee', { email: cible.email });
    });
    return c.body(null, 204);
  });

  app.post('/api/session', async c => {
    const b = await corps(c);
    const email = String(b.email || '').trim().toLowerCase();
    const cle = (c.req.header('fly-client-ip') || (c.req.header('x-forwarded-for') || '').split(',')[0].trim() || 'local') + '|' + email;
    if (essais.bloque(cle)) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    const [u] = await sql`select id, email, nom, admin, mdp_hash, actif, (expire_le is not null and expire_le <= now()) as expire, (email_verifie_le is not null) as email_verifie, (valide_le is not null) as valide from utilisateurs where email = ${email}`;
    // Même durée de calcul que le compte existe ou non.
    const ok = await verifier(String(b.motDePasse || ''), u ? u.mdp_hash : 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    if (!u || !ok || !u.actif) { essais.echec(cle); refus(401, 'Adresse ou mot de passe incorrect.'); }
    essais.succes(cle);
    // Le mot de passe est bon : on peut dire que le compte a expiré sans rien révéler à un inconnu.
    if (u.expire) refus(403, 'Ce compte a expiré. Demandez à un administrateur de le prolonger.');
    if (!u.email_verifie) refus(403, 'Confirmez d’abord votre adresse : ouvrez le lien reçu par courriel.', { attente: 'confirmation' });
    if (!u.valide) refus(403, 'Votre compte attend la validation d’un administrateur.', { attente: 'validation' });
    await ouvrirSession(c, u.id);
    const [{ active }] = await sql`select (a2f_active_le is not null) as active from utilisateurs where id = ${u.id}`;
    return c.json({ utilisateur: { id: u.id, email: u.email, nom: u.nom, admin: u.admin }, a2f: active ? 'verifier' : 'configurer' });
  });
  app.get('/api/session', async c => { const u = await exigerPartiel(c); return c.json({ utilisateur: publicDe(u), a2f: etapeA2f(u), jeton: u.jeton ? { nom: u.jeton.nom, ecriture: u.jeton.ecriture, projet: u.jeton.projet } : undefined, support: u.a2f && !u.jeton ? { whatsapp: config.supportWhatsapp || null } : undefined, assistant: u.a2f && !u.jeton ? await aidesAssistant.assistantPret() : undefined }); });

  // ---------- Double authentification ----------
  // Première connexion : le serveur propose un secret ; il n'est retenu qu'une fois confirmé par un premier code.
  app.get('/api/a2f/configuration', async c => {
    const u = await exigerSansJeton(c);
    if (u.a2f_active) refus(409, 'La double authentification est déjà configurée.');
    let [{ a2f_secret: secret }] = await sql`select a2f_secret from utilisateurs where id = ${u.id}`;
    if (!secret) { secret = nouveauSecretTotp(); await sql`update utilisateurs set a2f_secret = ${secret} where id = ${u.id}`; }
    return c.json({ secret, adresse: adresseTotp(secret, u.email) });
  });
  const cleA2f = u => 'a2f|' + u.id;
  app.post('/api/a2f/activer', async c => {
    const u = await exigerSansJeton(c), b = await corps(c);
    if (u.a2f_active) refus(409, 'La double authentification est déjà configurée.');
    if (essais.bloque(cleA2f(u))) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    const [{ a2f_secret: secret }] = await sql`select a2f_secret from utilisateurs where id = ${u.id}`;
    const pas = verifierTotp(secret, b.code);
    if (pas == null) { essais.echec(cleA2f(u)); refus(400, 'Code incorrect. Vérifiez l’heure de votre téléphone, puis saisissez le code affiché.'); }
    essais.succes(cleA2f(u));
    const codes = nouveauxCodesSecours();
    await sql.begin(async tx => {
      await tx`update utilisateurs set a2f_active_le = now(), a2f_dernier_pas = ${pas} where id = ${u.id}`;
      await tx`delete from codes_secours where utilisateur_id = ${u.id}`;
      for (const code of codes) await tx`insert into codes_secours (utilisateur_id, code_hash) values (${u.id}, ${empreinte(normaliserCodeSecours(code))})`;
      await journal(tx, u.id, null, 'a2f.activee', {});
    });
    await validerSession(c);
    return c.json({ codes });
  });
  // Connexions suivantes : un code de l'application, ou un code de secours (utilisable une seule fois).
  app.post('/api/a2f/verifier', async c => {
    const u = await exigerSansJeton(c), b = await corps(c);
    if (!u.a2f_active) refus(409, 'La double authentification n’est pas encore configurée.', { a2f: 'configurer' });
    if (essais.bloque(cleA2f(u))) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    const [{ a2f_secret: secret, a2f_dernier_pas: dernier }] = await sql`select a2f_secret, a2f_dernier_pas from utilisateurs where id = ${u.id}`;
    const saisi = String(b.code || '').trim();
    let secours = false;
    const pas = verifierTotp(secret, saisi, Number(dernier));
    if (pas != null) await sql`update utilisateurs set a2f_dernier_pas = ${pas} where id = ${u.id}`;
    else {
      const [pris] = await sql`update codes_secours set utilise_le = now() where utilisateur_id = ${u.id} and code_hash = ${empreinte(normaliserCodeSecours(saisi))} and utilise_le is null returning code_hash`;
      if (!pris) { essais.echec(cleA2f(u)); refus(400, 'Code incorrect.'); }
      secours = true;
      await journal(sql, u.id, null, 'a2f.code_secours', {});
    }
    essais.succes(cleA2f(u));
    await validerSession(c);
    const [{ n }] = await sql`select count(*)::int as n from codes_secours where utilisateur_id = ${u.id} and utilise_le is null`;
    return c.json({ utilisateur: publicDe(u), secours, codesRestants: n });
  });
  app.delete('/api/session', async c => {
    const jeton = getCookie(c, COOKIE);
    if (jeton) await sql`delete from sessions where jeton_hash = ${empreinte(jeton)}`;
    deleteCookie(c, COOKIE, { path: '/' });
    return c.body(null, 204);
  });

  // ---------- Projets ----------
  app.get('/api/projets', async c => {
    const u = await exiger(c);
    const projets = await sql`select p.id, p.nom, p.description, p.diffusion, p.cree_le, p.maj_le, m.role,
        (select count(*)::int from diagrammes d where d.projet_id = p.id) as diagrammes,
        (select count(*)::int from membres x where x.projet_id = p.id) as membres,
        (select coalesce(json_agg(t.nom), '[]'::json) from (select v.nom from membres x join utilisateurs v on v.id = x.utilisateur_id where x.projet_id = p.id order by x.ajoute_le limit 4) t) as premiers_membres
      from projets p join membres m on m.projet_id = p.id and m.utilisateur_id = ${u.id} order by p.maj_le desc`;
    // Un jeton ne voit que sa portée, et pas les projets TLP:RED sans accord explicite.
    return c.json({ projets: u.jeton ? projets.filter(p => (!u.jeton.projet || p.id === u.jeton.projet) && (u.jeton.tlpRouge || !estRouge(p.diffusion))) : projets });
  });

  app.post('/api/projets', async c => {
    const u = await exiger(c), b = await corps(c);
    if (u.jeton && u.jeton.projet) refus(403, 'Ce jeton est limité à un projet : il ne peut pas en créer d’autres.');
    const nom = texte(b.nom, 'nom', { max: 120 }), description = texte(b.description, 'description', { min: 0, max: 2000, defaut: '' }), diffusion = texte(b.diffusion, 'diffusion', { min: 0, max: 80, defaut: '' });
    const projet = await sql.begin(async tx => {
      await quotaProjets(tx, u.id);
      const [p] = await tx`insert into projets (nom, description, diffusion, cree_par) values (${nom}, ${description}, ${diffusion}, ${u.id}) returning id, nom, description, diffusion, maj_le`;
      await tx`insert into membres (projet_id, utilisateur_id, role) values (${p.id}, ${u.id}, 'proprietaire')`;
      await journal(tx, u.id, p.id, 'projet.cree', { nom });
      return p;
    });
    return c.json({ projet: { ...projet, role: 'proprietaire' } }, 201);
  });

  app.get('/api/projets/:id', async c => {
    const u = await exiger(c), pid = id(c), monRole = await role(u, pid);
    const [projet] = await sql`select id, nom, description, diffusion, cree_le, maj_le from projets where id = ${pid}`;
    // ?contenu=1 : joint le contenu des diagrammes (pour afficher le projet) ; sinon la liste reste légère.
    const diagrammes = await sql`select id, nom, type, position, version, maj_le ${c.req.query('contenu') === '1' ? sql`, contenu` : sql``} from diagrammes where projet_id = ${pid} order by position, cree_le`;
    const membres = await sql`select u.id, u.nom, u.email, m.role from membres m join utilisateurs u on u.id = m.utilisateur_id where m.projet_id = ${pid} order by m.ajoute_le`;
    return c.json({ projet: { ...projet, role: monRole }, diagrammes, membres });
  });

  app.patch('/api/projets/:id', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const b = await corps(c);
    const [p] = await sql`update projets set
        nom = ${b.nom == null ? sql`nom` : texte(b.nom, 'nom', { max: 120 })},
        description = ${b.description == null ? sql`description` : texte(b.description, 'description', { min: 0, max: 2000 })},
        diffusion = ${b.diffusion == null ? sql`diffusion` : texte(b.diffusion, 'diffusion', { min: 0, max: 80 })},
        maj_le = now() where id = ${pid} returning id, nom, description, diffusion, maj_le`;
    return c.json({ projet: p });
  });

  // Renommer un projet, changer sa description ou sa mention de diffusion : réservé au propriétaire.
  app.patch('/api/projets/:id', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const b = await corps(c);
    const [avant] = await sql`select nom, description, diffusion from projets where id = ${pid}`;
    const nom = b.nom === undefined ? avant.nom : texte(b.nom, 'nom', { max: 120 });
    const description = b.description === undefined ? avant.description : texte(b.description, 'description', { min: 0, max: 2000, defaut: '' });
    const diffusion = b.diffusion === undefined ? avant.diffusion : texte(b.diffusion, 'diffusion', { min: 0, max: 80, defaut: '' });
    const [projet] = await sql`update projets set nom = ${nom}, description = ${description}, diffusion = ${diffusion}, maj_le = now() where id = ${pid} returning id, nom, description, diffusion, maj_le`;
    await journal(sql, u.id, pid, 'projet.modifie', { avant: avant.nom, nom });
    return c.json({ projet: { ...projet, role: 'proprietaire' } });
  });

  app.delete('/api/projets/:id', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    await sql`delete from projets where id = ${pid}`;
    await journal(sql, u.id, null, 'projet.supprime', { projet: pid });
    return c.body(null, 204);
  });

  // Vider un projet : ses diagrammes et leur historique partent, les membres et le projet restent.
  app.post('/api/projets/:id/vider', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const retires = await sql.begin(async tx => {
      // Un lien qui ne montrait qu'un diagramme n'a plus rien à montrer : il est révoqué.
      await tx`update partages set revoque_le = coalesce(revoque_le, now()) where projet_id = ${pid} and diagramme_id is not null`;
      const r = await tx`delete from diagrammes where projet_id = ${pid} returning id`;
      await tx`update projets set maj_le = now() where id = ${pid}`;
      await journal(tx, u.id, pid, 'projet.vide', { diagrammes: r.length });
      return r;
    });
    retires.forEach(d => diffuser(d.id, 'supprime', { auteur: u.nom, par: u.id }));
    return c.json({ diagrammes: retires.length });
  });

  // ---------- Membres : partage d'un projet entre utilisateurs ----------
  app.post('/api/projets/:id/membres', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const b = await corps(c), email = texte(b.email, 'email', { max: 320 }).toLowerCase();
    if (!RANG[b.role]) refus(400, 'Rôle attendu : proprietaire, editeur ou lecteur.');
    const [cible] = await sql`select id, nom, email from utilisateurs where email = ${email} and actif`;
    if (!cible) refus(404, 'Aucun compte avec cette adresse. La personne doit d’abord avoir un compte.');
    await sql.begin(async tx => {
      await tx`insert into membres (projet_id, utilisateur_id, role) values (${pid}, ${cible.id}, ${b.role})
        on conflict (projet_id, utilisateur_id) do update set role = excluded.role`;
      const [{ n }] = await tx`select count(*)::int as n from membres where projet_id = ${pid} and role = 'proprietaire'`;
      if (n === 0) refus(409, 'Un projet doit garder au moins un propriétaire.');
      await journal(tx, u.id, pid, 'membre.ajoute', { utilisateur: cible.id, role: b.role });
    });
    return c.json({ membre: { ...cible, role: b.role } }, 201);
  });
  app.patch('/api/projets/:id/membres/:uid', async c => {
    const u = await exiger(c), pid = id(c), uid = id(c, 'uid'); await role(u, pid, 'proprietaire');
    const b = await corps(c);
    if (!RANG[b.role]) refus(400, 'Rôle attendu : proprietaire, editeur ou lecteur.');
    await sql.begin(async tx => {
      const r = await tx`update membres set role = ${b.role} where projet_id = ${pid} and utilisateur_id = ${uid} returning 1`;
      if (!r.length) refus(404, 'Introuvable.');
      const [{ n }] = await tx`select count(*)::int as n from membres where projet_id = ${pid} and role = 'proprietaire'`;
      if (n === 0) refus(409, 'Un projet doit garder au moins un propriétaire.');
      await journal(tx, u.id, pid, 'membre.role', { utilisateur: uid, role: b.role });
    });
    return c.json({ role: b.role });
  });
  // Retirer un membre (propriétaire), ou quitter soi-même le projet.
  app.delete('/api/projets/:id/membres/:uid', async c => {
    const u = await exiger(c), pid = id(c), uid = id(c, 'uid');
    await role(u, pid, uid === u.id ? 'lecteur' : 'proprietaire');
    await sql.begin(async tx => {
      const r = await tx`delete from membres where projet_id = ${pid} and utilisateur_id = ${uid} returning 1`;
      if (!r.length) refus(404, 'Introuvable.');
      const [{ n }] = await tx`select count(*)::int as n from membres where projet_id = ${pid} and role = 'proprietaire'`;
      if (n === 0) refus(409, 'Un projet doit garder au moins un propriétaire.');
      await journal(tx, u.id, pid, 'membre.retire', { utilisateur: uid });
    });
    return c.body(null, 204);
  });

  // ---------- Diagrammes : plusieurs par projet, chaque enregistrement garde une version ----------
  // Journal des lectures, pour les projets TLP:RED seulement : qui a lu quel diagramme, et par quel jeton.
  // Une entrée par personne et par diagramme toutes les dix minutes au plus.
  const lecturesNotees = new Map();
  async function noterLecture(u, projetId, did, nom) {
    const [p] = await sql`select diffusion from projets where id = ${projetId}`;
    if (!p || !estRouge(p.diffusion)) return;
    const cle = u.id + '|' + did + '|' + (u.jeton ? u.jeton.id : ''), t = Date.now();
    if (t - (lecturesNotees.get(cle) || 0) < 600000) return;
    lecturesNotees.set(cle, t); if (lecturesNotees.size > 5000) for (const [k, v] of lecturesNotees) if (t - v > 600000) lecturesNotees.delete(k);
    await journal(sql, u.id, projetId, 'diagramme.lu', { diagramme: did, nom, jeton: u.jeton ? u.jeton.nom : undefined });
  }
  async function diagramme(u, did, minimum = 'lecteur') {
    const [d] = await sql`select id, projet_id, nom, type, position, version, maj_le from diagrammes where id = ${did}`;
    if (!d) refus(404, 'Introuvable.');
    return { d, monRole: await role(u, d.projet_id, minimum) };
  }
  const parAgent = (u, commentaire) => u.jeton ? ('[agent · ' + u.jeton.nom + '] ' + commentaire).trim().slice(0, 300) : commentaire;
  const mettreEnPage = contenu => { try { return placer(contenu); } catch (x) { refus(422, 'Mise en page impossible : ' + x.message); } };
  const verifierContenu = (nom, contenu) => { const e = erreursContenu(nom, contenu); if (e.length) refus(422, 'Le diagramme contient des incohérences.', e.slice(0, 50)); };

  // Contrôle à blanc : dit si un diagramme serait accepté, sans rien enregistrer. Utile aux agents avant d'écrire.
  app.post('/api/diagrammes/controler', async c => {
    await exiger(c);
    const b = await corps(c), nom = typeof b.nom === 'string' && b.nom.trim() ? b.nom.trim() : 'Diagramme';
    // « placer » : l'instance met en page le contenu (bandes, positions) et le rend, prêt à enregistrer.
    const contenu = b.placer === true ? mettreEnPage(b.contenu) : b.contenu, erreurs = erreursContenu(nom, contenu);
    return c.json({ valide: erreurs.length === 0, erreurs: erreurs.slice(0, 50), avertissements: avertissementsContenu(nom, contenu), contenu: b.placer === true ? contenu : undefined });
  });

  // ---------- Jetons d'accès : créés et révoqués par leur propriétaire, connecté sur le site ----------
  // Un connecteur (accès accordé par OAuth) se renouvelle seul : sa vraie fin est celle de son renouvellement.
  const colonnesJeton = sql`j.id, j.nom, j.debut, j.ecriture, j.projet_id, p.nom as projet_nom, coalesce(j.rafraichir_expire_le, j.expire_le) as expire_le, j.cree_le, j.dernier_usage_le, (coalesce(j.rafraichir_expire_le, j.expire_le) <= now()) as expire, (j.oauth_client_id is not null) as connecteur, j.tlp_rouge, j.proposition`;
  app.get('/api/jetons', async c => {
    const u = await exigerPersonne(c);
    const jetons = await sql`select ${colonnesJeton} from jetons j left join projets p on p.id = j.projet_id where j.utilisateur_id = ${u.id} and j.revoque_le is null and not j.interne order by j.cree_le desc`;
    return c.json({ jetons });
  });
  app.post('/api/jetons', async c => {
    const u = await exigerPersonne(c), b = await corps(c);
    const nom = texte(b.nom, 'nom', { max: 80 }), proposition = b.proposition === true, ecriture = b.ecriture === true || proposition, tlpRouge = b.tlpRouge === true;
    const jours = b.jours == null ? 30 : b.jours;
    if (!Number.isInteger(jours) || jours < 1 || jours > 365) refus(400, 'Durée : entre 1 et 365 jours.');
    let projet = null;
    if (b.projetId != null && b.projetId !== '') {
      if (typeof b.projetId !== 'string' || !UUID.test(b.projetId)) refus(400, 'Projet invalide.');
      projet = b.projetId.toLowerCase(); await role(u, projet);
    }
    const [{ n }] = await sql`select count(*)::int as n from jetons where utilisateur_id = ${u.id} and oauth_client_id is null and not interne and revoque_le is null and expire_le > now()`;
    if (n >= 20) refus(400, 'Vingt jetons actifs au plus : révoquez-en un.');
    const secret = 'atlas_' + nouveauJeton();
    const [j] = await sql.begin(async tx => {
      const r = await tx`insert into jetons (utilisateur_id, nom, jeton_hash, debut, ecriture, projet_id, tlp_rouge, proposition, expire_le) values (${u.id}, ${nom}, ${empreinte(secret)}, ${secret.slice(0, 12)}, ${ecriture}, ${projet}, ${tlpRouge}, ${proposition}, now() + ${jours + ' days'}::interval) returning id, nom, debut, ecriture, projet_id, tlp_rouge, expire_le, cree_le`;
      await journal(tx, u.id, projet, 'jeton.cree', { nom, ecriture, jours });
      return r;
    });
    // Le jeton n'est donné qu'ici, une seule fois.
    return c.json({ jeton: j, secret }, 201);
  });
  app.delete('/api/jetons/:id', async c => {
    const u = await exigerPersonne(c), jid = id(c);
    const [j] = await sql`update jetons set revoque_le = now() where id = ${jid} and utilisateur_id = ${u.id} and revoque_le is null returning nom, projet_id`;
    if (!j) refus(404, 'Introuvable.');
    await journal(sql, u.id, j.projet_id, 'jeton.revoque', { nom: j.nom });
    return c.body(null, 204);
  });

  app.post('/api/projets/:id/diagrammes', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'editeur');
    const b = await corps(c), nom = texte(b.nom, 'nom', { max: 120 });
    if (b.placer === true) b.contenu = mettreEnPage(b.contenu);
    verifierContenu(nom, b.contenu);
    const d = await sql.begin(async tx => {
      await quotaDiagrammes(tx, pid);
      const [{ pos }] = await tx`select coalesce(max(position), -1) + 1 as pos from diagrammes where projet_id = ${pid}`;
      const [d] = await tx`insert into diagrammes (projet_id, nom, position, contenu, maj_par) values (${pid}, ${nom}, ${pos}, ${tx.json(b.contenu)}, ${u.id}) returning id, projet_id, nom, type, position, version, maj_le`;
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${d.id}, 1, ${tx.json(b.contenu)}, ${u.id}, ${parAgent(u, texte(b.commentaire, 'commentaire', { min: 0, max: 300, defaut: 'Création' }))})`;
      await quotaVolume(tx, d.id);
      await tx`update projets set maj_le = now() where id = ${pid}`;
      await journal(tx, u.id, pid, 'diagramme.cree', { diagramme: d.id, nom });
      return d;
    });
    prevenir(d.id, ['version.creee']);
    return c.json({ diagramme: d, avertissements: avertissementsContenu(nom, b.contenu) }, 201);
  });

  app.get('/api/diagrammes/:id', async c => {
    const u = await exiger(c), did = id(c), { monRole } = await diagramme(u, did);
    const [d] = await sql`select id, projet_id, nom, type, position, version, contenu, maj_le from diagrammes where id = ${did}`;
    await noterLecture(u, d.projet_id, did, d.nom);
    return c.json({ diagramme: d, role: monRole });
  });

  // Enregistrement : « version » est celle que le client a chargée. Si quelqu'un a enregistré entre-temps : 409, rien n'est écrasé.
  app.put('/api/diagrammes/:id', async c => {
    const u = await exiger(c), did = id(c), { d } = await diagramme(u, did, 'editeur');
    const b = await corps(c), nom = b.nom == null ? d.nom : texte(b.nom, 'nom', { max: 120 });
    if (!Number.isInteger(b.version)) refus(400, 'Champ « version » manquant.');
    if (b.placer === true) b.contenu = mettreEnPage(b.contenu);
    verifierContenu(nom, b.contenu);
    if (u.jeton && u.jeton.proposition) { const pr = await proposer(sql, u, did, b.version, b.contenu, b.commentaire); prevenir(did, ['proposition.deposee']); return c.json(pr, 202); }
    const maj = await sql.begin(async tx => {
      const [r] = await tx`update diagrammes set nom = ${nom}, contenu = ${tx.json(b.contenu)}, version = version + 1, maj_par = ${u.id}, maj_le = now()
        where id = ${did} and version = ${b.version} returning id, projet_id, nom, type, position, version, maj_le`;
      if (!r) {
        const [actuel] = await tx`select d.version, u.nom as auteur from diagrammes d left join utilisateurs u on u.id = d.maj_par where d.id = ${did}`;
        refus(409, `Ce diagramme a été modifié entre-temps${actuel && actuel.auteur ? ' par ' + actuel.auteur : ''}. Rechargez-le avant d’enregistrer.`, { version: actuel && actuel.version });
      }
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${did}, ${r.version}, ${tx.json(b.contenu)}, ${u.id}, ${parAgent(u, texte(b.commentaire, 'commentaire', { min: 0, max: 300, defaut: '' }))})`;
      await quotaVolume(tx, did);
      await tx`update projets set maj_le = now() where id = ${r.projet_id}`;
      return r;
    });
    diffuser(did, 'version', { version: maj.version, auteur: u.nom, par: u.id });
    return c.json({ diagramme: maj, avertissements: avertissementsContenu(nom, b.contenu) });
  });
  // ---------- Propositions : la modification d'un jeton « proposition seulement » attend un accord ----------
  async function proposer(q, u, did, baseVersion, contenu, commentaire) {
    const [{ n }] = await q`select count(*)::int as n from propositions where diagramme_id = ${did} and etat = 'ouverte'`;
    if (n >= 20) refus(409, 'Vingt propositions attendent déjà sur ce diagramme : il faut d’abord les traiter.');
    const [d] = await q`select projet_id from diagrammes where id = ${did}`;
    const [pr] = await q`insert into propositions (diagramme_id, auteur_id, origine, base_version, contenu, commentaire) values (${did}, ${u.id}, ${u.jeton.nom}, ${baseVersion}, ${q.json(contenu)}, ${String(commentaire || '').trim().slice(0, 300)}) returning id, base_version, etat, cree_le`;
    await journal(q, u.id, d.projet_id, 'proposition.deposee', { diagramme: did, proposition: pr.id, jeton: u.jeton.nom });
    return { proposition: pr, diagramme: { id: did }, message: 'Proposition enregistrée. Le diagramme n’est pas modifié : un propriétaire ou un éditeur doit l’accepter.' };
  }
  app.get('/api/diagrammes/:id/propositions', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const [d] = await sql`select version, contenu from diagrammes where id = ${did}`;
    const toutes = c.req.query('etat') === 'toutes';
    const lignes = await sql`select p.id, p.origine, p.commentaire, p.base_version, p.etat, p.cree_le, p.traite_le, p.contenu, a.nom as auteur from propositions p left join utilisateurs a on a.id = p.auteur_id
      where p.diagramme_id = ${did} ${toutes ? sql`` : sql`and p.etat = 'ouverte'`} order by p.cree_le desc limit 50`;
    return c.json({ version: d.version, propositions: lignes.map(({ contenu, ...p }) => ({ ...p, perimee: p.etat === 'ouverte' && p.base_version !== d.version, differences: p.etat === 'ouverte' ? differ(d.contenu, contenu) : undefined })) });
  });
  // Accepter : la proposition devient une version. Refusé si le diagramme a changé depuis : on ne fusionne pas à l'aveugle.
  app.post('/api/propositions/:id/accepter', async c => {
    const u = await exigerPersonne(c), pid = id(c);
    const [p] = await sql`select id, diagramme_id, origine, base_version, contenu, commentaire, etat from propositions where id = ${pid}`;
    if (!p) refus(404, 'Introuvable.');
    const { d } = await diagramme(u, p.diagramme_id, 'editeur');
    if (p.etat !== 'ouverte') refus(409, 'Cette proposition est déjà traitée.');
    verifierContenu(d.nom, p.contenu);
    const maj = await sql.begin(async tx => {
      const [r] = await tx`update diagrammes set contenu = ${tx.json(p.contenu)}, version = version + 1, maj_par = ${u.id}, maj_le = now() where id = ${p.diagramme_id} and version = ${p.base_version} returning id, projet_id, nom, version, maj_le`;
      if (!r) refus(409, 'Le diagramme a changé depuis cette proposition. Refusez-la et demandez-en une nouvelle.');
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${r.id}, ${r.version}, ${tx.json(p.contenu)}, ${u.id}, ${('[proposition · ' + p.origine + '] ' + p.commentaire).trim().slice(0, 300)})`;
      await quotaVolume(tx, r.id);
      await tx`update propositions set etat = 'acceptee', traite_le = now(), traite_par = ${u.id} where id = ${pid}`;
      await tx`update projets set maj_le = now() where id = ${r.projet_id}`;
      await journal(tx, u.id, r.projet_id, 'proposition.acceptee', { diagramme: r.id, proposition: pid });
      return r;
    });
    diffuser(maj.id, 'version', { version: maj.version, auteur: u.nom, par: u.id });
    return c.json({ diagramme: maj });
  });
  app.post('/api/propositions/:id/refuser', async c => {
    const u = await exigerPersonne(c), pid = id(c);
    const [p] = await sql`select diagramme_id, etat from propositions where id = ${pid}`;
    if (!p) refus(404, 'Introuvable.');
    const { d } = await diagramme(u, p.diagramme_id, 'editeur');
    if (p.etat !== 'ouverte') refus(409, 'Cette proposition est déjà traitée.');
    await sql`update propositions set etat = 'refusee', traite_le = now(), traite_par = ${u.id} where id = ${pid}`;
    await journal(sql, u.id, d.projet_id, 'proposition.refusee', { diagramme: p.diagramme_id, proposition: pid });
    return c.body(null, 204);
  });

  // Retouches : des modifications fines (une carte, un flux, une fiche, un point ouvert), appliquées par l'instance
  // au contenu courant. Rien d'autre n'est touché. « version » est facultative : donnée, elle doit être la version courante.
  app.post('/api/diagrammes/:id/retouches', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did, 'editeur');
    const b = await corps(c);
    if (b.version != null && !Number.isInteger(b.version)) refus(400, 'Champ « version » invalide.');
    const r = await sql.begin(async tx => {
      const [d] = await tx`select nom, contenu, version from diagrammes where id = ${did} for update`;
      if (b.version != null && b.version !== d.version) refus(409, 'Ce diagramme a été modifié entre-temps. Relisez-le, ou refaites la retouche sans « version ».', { version: d.version });
      let fait; try { fait = retoucher(d.contenu, b.operations); } catch (x) { refus(422, x.message); }
      verifierContenu(d.nom, fait.contenu);
      if (u.jeton && u.jeton.proposition) return { propose: await proposer(tx, u, did, d.version, fait.contenu, b.commentaire || fait.faits.join(' ; ')) };
      const commentaire = parAgent(u, texte(b.commentaire, 'commentaire', { min: 0, max: 300, defaut: '' }) || (fait.faits.join(' ; ').slice(0, 1).toUpperCase() + fait.faits.join(' ; ').slice(1, 240)));
      const [maj] = await tx`update diagrammes set contenu = ${tx.json(fait.contenu)}, version = version + 1, maj_par = ${u.id}, maj_le = now() where id = ${did} returning id, projet_id, nom, type, position, version, maj_le`;
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${did}, ${maj.version}, ${tx.json(fait.contenu)}, ${u.id}, ${commentaire})`;
      await quotaVolume(tx, did);
      await tx`update projets set maj_le = now() where id = ${maj.projet_id}`;
      return { maj, faits: fait.faits, avertissements: avertissementsContenu(d.nom, fait.contenu) };
    });
    if (r.propose) { prevenir(did, ['proposition.deposee']); return c.json(r.propose, 202); }
    diffuser(did, 'version', { version: r.maj.version, auteur: u.nom, par: u.id });
    return c.json({ diagramme: r.maj, faits: r.faits, avertissements: r.avertissements });
  });
  // « simulation » : la clé d'une simulation du diagramme. Le dessin la rejoue alors en boucle (SVG animé, sans script).
  const simulationDemandee = (contenu, cle) => {
    if (cle == null || cle === '') return null;
    const sim = typeof cle === 'string' && Object.prototype.hasOwnProperty.call((contenu && contenu.SCN) || {}, cle) ? resumeSimulation(contenu, cle) : null;
    if (!sim || !sim.etapes) refus(422, 'Simulation inconnue ou sans étape. Simulations de ce diagramme : ' + (Object.keys((contenu && contenu.SCN) || {}).join(', ') || 'aucune') + '.');
    return sim;
  };
  // Aperçu : un dessin simple du schéma (SVG) et ce qui s'y lit mal (croisements, flux sous une carte, chevauchements).
  // Sur un contenu non enregistré (POST), ou sur un diagramme (GET).
  const habillageDemande = v => { if (v == null || v === '') return 'cartes'; if (!HABILLAGES_APERCU.includes(v)) refus(400, `Habillage inconnu : ${HABILLAGES_APERCU.join(', ')}.`); return v; };
  app.post('/api/diagrammes/apercu', async c => {
    await exiger(c);
    const b = await corps(c), contenu = b.placer === true ? mettreEnPage(b.contenu) : b.contenu;
    if (!contenu || typeof contenu !== 'object' || Array.isArray(contenu)) refus(400, 'Champ « contenu » manquant.');
    const sim = simulationDemandee(contenu, b.simulation);
    return c.json({ svg: apercuSvg(contenu, sim && sim.cle, habillageDemande(b.habillage)), simulation: sim || undefined, lisibilite: lisibilite(contenu), contenu: b.placer === true ? contenu : undefined });
  });
  app.get('/api/diagrammes/:id/apercu', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const [d] = await sql`select contenu from diagrammes where id = ${did}`;
    const sim = simulationDemandee(d.contenu, c.req.query('simulation'));
    return c.json({ svg: apercuSvg(d.contenu, sim && sim.cle, habillageDemande(c.req.query('habillage'))), simulation: sim || undefined, lisibilite: lisibilite(d.contenu) });
  });
  // Règles à créer : ce que les flux prévus et demandés exigent du pare-feu. ?statuts=prevu,demande (par défaut).
  app.get('/api/diagrammes/:id/regles', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const demandes = String(c.req.query('statuts') || 'prevu,demande').split(',').map(x => x.trim()).filter(Boolean);
    if (!demandes.length || demandes.some(x => !STATUTS_FLUX.includes(x))) refus(400, 'Statuts : ' + STATUTS_FLUX.join(', ') + '.');
    const [d] = await sql`select nom, contenu from diagrammes where id = ${did}`;
    // ?format=nftables|iptables|fortigate|pfsense : les mêmes règles, écrites pour ce pare-feu (texte à relire, rien n'est appliqué).
    const format = c.req.query('format');
    if (format != null && !CONSIGNES_PF.FORMATS[format]) refus(400, 'Format : ' + Object.keys(CONSIGNES_PF.FORMATS).join(', ') + '.');
    const consignes = format ? CONSIGNES_PF.rendre(d.contenu, format, { statuts: demandes, nom: d.nom }) : null;
    return c.json({ diagramme: { id: did, nom: d.nom }, statuts: demandes, ...reglesACreer(d.contenu, demandes), ...(consignes ? { format, consignes: consignes.texte, adresses_a_renseigner: consignes.adresses_a_renseigner } : {}) });
  });
  // Analyses de sécurité, en lecture seule : chemins d'attaque depuis une carte, effet d'une panne, score d'exposition.
  app.get('/api/diagrammes/:id/analyse', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const type = String(c.req.query('type') || 'exposition'), carte = String(c.req.query('carte') || ''), prevus = ['1', 'true', 'oui'].includes(String(c.req.query('prevus') || ''));
    if (!['attaque', 'panne', 'exposition', 'revue'].includes(type)) refus(400, 'Type : attaque, panne, exposition ou revue.');
    const [d] = await sql`select nom, contenu from diagrammes where id = ${did}`;
    const entete = { diagramme: { id: did, nom: d.nom }, type };
    if (type === 'exposition') return c.json({ ...entete, ...ANALYSE.exposition(d.contenu) });
    if (type === 'revue') { const j = c.req.query('jours'); if (j != null && !(Number.isInteger(Number(j)) && Number(j) >= 1 && Number(j) <= 3650)) refus(400, '« jours » : un entier de 1 à 3650.'); return c.json({ ...entete, ...ANALYSE.revue(d.contenu, { jours: j == null ? 180 : Number(j) }) }); }
    if (!carte) refus(400, 'Indiquez la carte : ?carte=IDENTIFIANT.');
    const r = type === 'attaque' ? ANALYSE.atteignable(d.contenu, carte, { prevus }) : ANALYSE.panne(d.contenu, carte, { prevus });
    if (!r) refus(404, 'Carte inconnue dans ce diagramme : ' + carte.slice(0, 60) + '.');
    return c.json({ ...entete, ...r });
  });
  // Tableau de bord : l'état de tous les projets visibles, diagramme par diagramme. Lecture seule, calculé à la demande.
  // Dérive (dernier dépôt), flux à revoir, commentaires ouverts, cartes exposées (score ≥ 50), points ouverts.
  app.get('/api/tableau-de-bord', async c => {
    const u = await exiger(c), j = c.req.query('jours');
    if (j != null && !(Number.isInteger(Number(j)) && Number(j) >= 1 && Number(j) <= 3650)) refus(400, '« jours » : un entier de 1 à 3650.');
    const jours = j == null ? 180 : Number(j);
    let projets = await sql`select p.id, p.nom, p.diffusion, p.maj_le, m.role from projets p join membres m on m.projet_id = p.id and m.utilisateur_id = ${u.id} order by p.maj_le desc`;
    if (u.jeton) projets = projets.filter(p => (!u.jeton.projet || p.id === u.jeton.projet) && (u.jeton.tlpRouge || !estRouge(p.diffusion)));
    const ids = projets.map(p => p.id);
    const diagrammes = ids.length ? await sql`select id, projet_id, nom, contenu, maj_le from diagrammes where projet_id in ${sql(ids)} order by position, cree_le` : [];
    const dids = diagrammes.map(d => d.id);
    const derives = dids.length ? await sql`select distinct on (diagramme_id) diagramme_id, derive, cree_le, resume from derives where diagramme_id in ${sql(dids)} order by diagramme_id, cree_le desc` : [];
    const notes = dids.length ? await sql`select diagramme_id, count(*)::int as n from commentaires where resolu = false and diagramme_id in ${sql(dids)} group by diagramme_id` : [];
    const parDerive = new Map(derives.map(x => [x.diagramme_id, x])), parNote = new Map(notes.map(x => [x.diagramme_id, x.n]));
    const ligne = d => {
      const P = d.contenu || {}, x = parDerive.get(d.id);
      let expo = { cartes: [] }, rev = { total: 0, a_revoir: [] };
      try { expo = ANALYSE.exposition(P); rev = ANALYSE.revue(P, { jours }); } catch (e) { /* contenu illisible : compté à zéro */ }
      const exposees = expo.cartes.filter(k => k.score >= 50), haut = expo.cartes[0];
      return { id: d.id, nom: d.nom, maj_le: d.maj_le,
        derive: x ? { etat: x.derive ? 'derive' : 'conforme', le: x.cree_le, resume: x.resume } : null,
        flux_suivis: rev.total, a_revoir: rev.a_revoir.length, commentaires: parNote.get(d.id) || 0,
        exposition: { exposees: exposees.length, max: haut ? haut.score : 0, niveau: haut ? haut.niveau : null, carte: haut && haut.score > 0 ? { id: haut.id, nom: haut.nom } : null },
        points: pointsDe(P).filter(p => !p.clos).length };
    };
    const somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
    const resume = l => ({ derives: l.filter(x => x.derive && x.derive.etat === 'derive').length, a_revoir: somme(l, x => x.a_revoir), commentaires: somme(l, x => x.commentaires), exposees: somme(l, x => x.exposition.exposees), points: somme(l, x => x.points) });
    const vue = projets.map(p => { const l = diagrammes.filter(d => d.projet_id === p.id).map(ligne); return { id: p.id, nom: p.nom, diffusion: p.diffusion, role: p.role, maj_le: p.maj_le, ...resume(l), diagrammes: l }; });
    const tous = vue.flatMap(p => p.diagrammes);
    return c.json({ jours, genere_le: new Date().toISOString(), totaux: { projets: vue.length, diagrammes: tous.length, ...resume(tous) }, projets: vue });
  });
  // Dérive : un script dépose régulièrement un export de journaux (ou de règles). Atlas compare, garde le résultat (jamais le fichier)
  // et prévient les webhooks quand l'écart change. Il y a dérive si le terrain montre un flux non dessiné, un flux fermé encore vu, ou un flux dessiné refusé.
  const GARDER_DERIVES = 30;
  const vueDerive = l => l && ({ id: l.id, source: l.source, version: l.version, lignes: l.lignes, derive: l.derive, resume: l.resume, ...l.ecarts, depose_par: l.auteur || null, agent: l.origine || null, cree_le: l.cree_le });
  app.post('/api/diagrammes/:id/derive', async c => {
    const u = await exiger(c), did = id(c), { d: dg } = await diagramme(u, did, 'editeur');
    const b = await corps(c), source = b.origine == null || b.origine === '' ? 'journaux' : b.origine;
    if (source !== 'parefeu' && source !== 'journaux') refus(400, 'Origine : journaux ou parefeu.');
    if (typeof b.csv !== 'string' || !b.csv.trim()) refus(400, 'Donnez « csv » : les lignes vues (source, destination, port, protocole, action).');
    if (b.csv.length > MAX_CSV) refus(413, 'CSV trop long : ' + MAX_CSV + ' caractères au plus.');
    // « csv » porte un CSV ou l'export JSON natif d'un pare-feu (FortiGate, OPNsense, pfSense), reconnu seul.
    const lu = lireTerrain(b.csv, b.format);
    if (lu.erreur) refus(400, lu.erreur);
    if (lu.lignes > MAX_LIGNES) refus(413, 'Trop de lignes : ' + MAX_LIGNES + ' au plus.');
    if (!lu.regles.length) refus(422, 'Aucune ligne lisible. Colonnes attendues : source, destination, port, protocole, action.', lu.ignorees.map(x => 'Ligne ' + x.ligne + ' : ' + x.raison));
    const [d] = await sql`select nom, contenu from diagrammes where id = ${did}`, r = comparerRegles(d.contenu, lu, source);
    const cles = L => L.map(f => f.flux).sort(), signature = JSON.stringify([cles(r.hors_schema), cles(r.ouverts_a_tort), cles(r.refuses)]);
    const derive = r.hors_schema.length + r.ouverts_a_tort.length + r.refuses.length > 0;
    const ecarts = { hors_schema: r.hors_schema.slice(0, 50), ouverts_a_tort: r.ouverts_a_tort.slice(0, 50), refuses: r.refuses.slice(0, 50), sans_regle: r.sans_regle.slice(0, 50), non_reconnues: r.non_reconnues.slice(0, 20) };
    const [avant] = await sql`select signature from derives where diagramme_id = ${did} order by cree_le desc limit 1`;
    const [l] = await sql`insert into derives (diagramme_id, depose_par, origine, source, version, lignes, derive, signature, resume, ecarts) values (${did}, ${u.id}, ${u.jeton ? u.jeton.nom : null}, ${source}, ${dg.version}, ${lu.lignes}, ${derive}, ${signature}, ${sql.json(r.resume)}, ${sql.json(ecarts)}) returning *`;
    await sql`delete from derives where diagramme_id = ${did} and id not in (select id from derives where diagramme_id = ${did} order by cree_le desc limit ${GARDER_DERIVES})`;
    // On ne prévient que si l'écart est nouveau : un dépôt horaire identique ne sonne pas toutes les heures.
    const nouveau = derive && (!avant || avant.signature !== signature);
    if (nouveau) prevenir(did, ['derive.detectee']);
    return c.json({ diagramme: { id: did, nom: d.nom }, format: lu.format, desactivees: lu.desactivees, derive: vueDerive({ ...l, auteur: u.nom }), nouveau, propositions: r.propositions }, 201);
  });
  app.get('/api/diagrammes/:id/derive', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const lignes = await sql`select x.*, a.nom as auteur from derives x left join utilisateurs a on a.id = x.depose_par where x.diagramme_id = ${did} order by x.cree_le desc limit ${GARDER_DERIVES}`;
    return c.json({ diagramme: did, dernier: vueDerive(lignes[0]) || null, historique: lignes.map(l => ({ cree_le: l.cree_le, source: l.source, derive: l.derive, resume: l.resume })) });
  });
  // Commentaires épinglés sur une carte, un flux ou le diagramme. Tout membre du projet peut commenter ; commenter ne crée pas de version.
  const MAX_COMMENTAIRES = 300;
  const cibleDe = (contenu, valeur) => {
    const v = String(valeur == null ? '' : valeur).trim(); if (!v) return { type: 'diagramme', cible: '' };
    const P = contenu || {}, N = Array.isArray(P.N) ? P.N : [], E = Array.isArray(P.E) ? P.E : [];
    if (v.includes('>')) { if (!E.some(e => e && e.s + '>' + e.t === v)) refus(422, 'Flux inconnu dans ce diagramme : ' + v.slice(0, 80) + '.'); return { type: 'flux', cible: v }; }
    if (!N.some(n => n && n.id === v)) refus(422, 'Carte inconnue dans ce diagramme : ' + v.slice(0, 80) + '.'); return { type: 'carte', cible: v };
  };
  const versCommentaire = (l, u, contenu) => {
    const P = contenu || {}, existe = l.cible_type === 'diagramme' || (l.cible_type === 'carte' ? (P.N || []).some(n => n && n.id === l.cible) : (P.E || []).some(e => e && e.s + '>' + e.t === l.cible));
    return { id: l.id, cible_type: l.cible_type, cible: l.cible, texte: l.texte, resolu: l.resolu, cree_le: l.cree_le, resolu_le: l.resolu_le, auteur: l.auteur || 'compte supprimé', agent: l.origine || null, a_moi: l.auteur_id === u.id, orphelin: !existe };
  };
  app.get('/api/diagrammes/:id/commentaires', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const tous = ['1', 'true', 'oui'].includes(String(c.req.query('tous') || '')), cible = c.req.query('cible');
    const [d] = await sql`select contenu from diagrammes where id = ${did}`;
    const lignes = await sql`select k.id, k.auteur_id, k.origine, k.cible_type, k.cible, k.texte, k.resolu, k.cree_le, k.resolu_le, a.nom as auteur from commentaires k left join utilisateurs a on a.id = k.auteur_id where k.diagramme_id = ${did} order by k.cree_le`;
    const liste = lignes.map(l => versCommentaire(l, u, d.contenu)).filter(k => (tous || !k.resolu) && (cible == null || k.cible === cible));
    return c.json({ diagramme: did, ouverts: lignes.filter(l => !l.resolu).length, resolus: lignes.filter(l => l.resolu).length, commentaires: liste });
  });
  app.post('/api/diagrammes/:id/commentaires', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const b = await c.req.json().catch(() => ({})), texte = typeof b.texte === 'string' ? b.texte.trim() : '';
    if (!texte) refus(400, 'Donnez « texte » : le commentaire.');
    if (texte.length > 1000) refus(400, 'Commentaire trop long : 1000 caractères au plus.');
    const [d] = await sql`select contenu from diagrammes where id = ${did}`, cible = cibleDe(d.contenu, b.cible);
    const [{ n }] = await sql`select count(*)::int as n from commentaires where diagramme_id = ${did}`;
    if (n >= MAX_COMMENTAIRES) refus(409, 'Ce diagramme porte déjà ' + MAX_COMMENTAIRES + ' commentaires : supprimez-en ou résolvez-en d’abord.');
    const [l] = await sql`insert into commentaires (diagramme_id, auteur_id, origine, cible_type, cible, texte) values (${did}, ${u.id}, ${u.jeton ? u.jeton.nom : null}, ${cible.type}, ${cible.cible}, ${texte}) returning id, auteur_id, origine, cible_type, cible, texte, resolu, cree_le, resolu_le`;
    return c.json({ commentaire: versCommentaire({ ...l, auteur: u.nom }, u, d.contenu) }, 201);
  });
  // Résoudre ou rouvrir : l'auteur, ou un éditeur du projet.
  const commentaire = async (u, kid) => {
    const [k] = await sql`select k.id, k.diagramme_id, k.auteur_id, k.origine, k.cible_type, k.cible, k.texte, k.resolu, k.cree_le, k.resolu_le, a.nom as auteur from commentaires k left join utilisateurs a on a.id = k.auteur_id where k.id = ${kid}`;
    if (!k) refus(404, 'Introuvable.');
    const { monRole } = await diagramme(u, k.diagramme_id);
    if (k.auteur_id !== u.id && RANG[monRole] < RANG.editeur) refus(403, 'Seuls l’auteur du commentaire et les éditeurs du projet peuvent le modifier.');
    return k;
  };
  app.patch('/api/commentaires/:id', async c => {
    const u = await exiger(c), kid = id(c), k = await commentaire(u, kid), b = await c.req.json().catch(() => ({}));
    if (typeof b.resolu !== 'boolean') refus(400, 'Donnez « resolu » : true ou false.');
    const [l] = await sql`update commentaires set resolu = ${b.resolu}, resolu_le = ${b.resolu ? sql`now()` : null}, resolu_par = ${b.resolu ? u.id : null} where id = ${kid} returning id, auteur_id, origine, cible_type, cible, texte, resolu, cree_le, resolu_le`;
    const [d] = await sql`select contenu from diagrammes where id = ${k.diagramme_id}`;
    return c.json({ commentaire: versCommentaire({ ...l, auteur: k.auteur }, u, d.contenu) });
  });
  app.delete('/api/commentaires/:id', async c => {
    const u = await exigerPersonne(c), kid = id(c); await commentaire(u, kid);
    await sql`delete from commentaires where id = ${kid}`;
    return c.body(null, 204);
  });
  // Comparaison avec le terrain : un export de règles pare-feu, ou de journaux, en CSV. Lecture seule : rend des écarts et des retouches proposées.
  app.post('/api/diagrammes/:id/regles/comparaison', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const b = await corps(c), origine = b.origine == null || b.origine === '' ? 'parefeu' : b.origine;
    if (origine !== 'parefeu' && origine !== 'journaux') refus(400, 'Origine : parefeu ou journaux.');
    if (typeof b.csv !== 'string' || !b.csv.trim()) refus(400, 'Donnez « csv » : les règles, une par ligne (source, destination, port, protocole, action).');
    if (b.csv.length > MAX_CSV) refus(413, 'CSV trop long : ' + MAX_CSV + ' caractères au plus.');
    // « csv » porte un CSV ou l'export JSON natif d'un pare-feu (FortiGate, OPNsense, pfSense), reconnu seul.
    const lu = lireTerrain(b.csv, b.format);
    if (lu.erreur) refus(400, lu.erreur);
    if (lu.lignes > MAX_LIGNES) refus(413, 'Trop de lignes : ' + MAX_LIGNES + ' au plus.');
    if (!lu.regles.length) refus(422, 'Aucune règle lisible. Colonnes attendues : source, destination, port, protocole, action.', lu.ignorees.map(x => 'Ligne ' + x.ligne + ' : ' + x.raison));
    const [d] = await sql`select nom, contenu from diagrammes where id = ${did}`;
    return c.json({ diagramme: { id: did, nom: d.nom }, format: lu.format, desactivees: lu.desactivees, ...comparerRegles(d.contenu, lu, origine) });
  });
  // Référentiel du projet : chaque carte, les diagrammes où elle figure, et ce qui ne concorde pas de l'un à l'autre.
  app.get('/api/projets/:id/actifs', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'lecteur');
    const lignes = await sql`select id, nom, contenu from diagrammes where projet_id = ${pid} order by position limit 200`;
    return c.json({ projet: pid, ...actifsCommuns(lignes) });
  });
  // Copie d'un diagramme, dans son projet ou dans un autre où l'on peut écrire. L'historique ne suit pas : la copie repart de la version 1.
  app.post('/api/diagrammes/:id/copie', async c => {
    const u = await exiger(c), did = id(c), { d } = await diagramme(u, did);
    const b = await corps(c);
    let pid = d.projet_id;
    if (b.projetId != null && b.projetId !== '') { if (typeof b.projetId !== 'string' || !UUID.test(b.projetId)) refus(400, 'Projet invalide.'); pid = b.projetId.toLowerCase(); }
    await role(u, pid, 'editeur');
    const nom = b.nom == null || b.nom === '' ? (d.nom + ' (copie)').slice(0, 120) : texte(b.nom, 'nom', { max: 120 });
    const copie = await sql.begin(async tx => {
      const [src] = await tx`select contenu from diagrammes where id = ${did}`;
      await quotaDiagrammes(tx, pid);
      const [{ pos }] = await tx`select coalesce(max(position), -1) + 1 as pos from diagrammes where projet_id = ${pid}`;
      const [n] = await tx`insert into diagrammes (projet_id, nom, position, contenu, maj_par) values (${pid}, ${nom}, ${pos}, ${tx.json(src.contenu)}, ${u.id}) returning id, projet_id, nom, type, position, version, maj_le`;
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${n.id}, 1, ${tx.json(src.contenu)}, ${u.id}, ${parAgent(u, 'Copie de « ' + d.nom + ' »').slice(0, 300)})`;
      await quotaVolume(tx, n.id);
      await tx`update projets set maj_le = now() where id = ${pid}`;
      await journal(tx, u.id, pid, 'diagramme.copie', { diagramme: n.id, source: did, nom });
      return n;
    });
    return c.json({ diagramme: copie }, 201);
  });
  // Recherche dans tous les diagrammes accessibles : cartes, flux, ports, fiches, points ouverts, équipements.
  app.get('/api/recherche', async c => {
    const u = await exiger(c), q = String(c.req.query('q') || '').trim();
    if (q.length < 2 || q.length > 80) refus(400, 'Recherche : entre 2 et 80 caractères.');
    const toutes = await sql`select d.id, d.nom, d.contenu, p.id as projet_id, p.nom as projet_nom, p.diffusion from diagrammes d join projets p on p.id = d.projet_id join membres m on m.projet_id = p.id and m.utilisateur_id = ${u.id}
      ${u.jeton && u.jeton.projet ? sql`where p.id = ${u.jeton.projet}` : sql``} order by p.maj_le desc, d.position limit 400`;
    const lignes = u.jeton && !u.jeton.tlpRouge ? toutes.filter(l => !estRouge(l.diffusion)) : toutes;
    const resultats = [];
    for (const l of lignes) for (const r of chercher(l.contenu, q)) { if (resultats.length >= 80) break; resultats.push({ projet: { id: l.projet_id, nom: l.projet_nom }, diagramme: { id: l.id, nom: l.nom }, ...r }); }
    return c.json({ question: q, resultats, tronque: resultats.length >= 80, diagrammes_parcourus: lignes.length });
  });
  // Différences entre deux versions : ?a=N&b=M. Sans « b » : la version courante. Sans « a » : celle d'avant.
  app.get('/api/diagrammes/:id/diff', async c => {
    const u = await exiger(c), did = id(c), { d } = await diagramme(u, did);
    const num = (v, defaut) => { if (v == null || v === '') return defaut; const n = Number(v); if (!Number.isInteger(n) || n < 1) refus(400, '« a » et « b » : des numéros de version.'); return n; };
    const nb = num(c.req.query('b'), d.version), na = num(c.req.query('a'), Math.max(1, nb - 1));
    const lignes = await sql`select numero, contenu, commentaire, cree_le from versions where diagramme_id = ${did} and numero in ${sql([na, nb])}`;
    const va = lignes.find(v => v.numero === na), vb = lignes.find(v => v.numero === nb);
    if (!va || !vb) refus(404, 'Version introuvable.');
    return c.json({ a: { numero: na, commentaire: va.commentaire, cree_le: va.cree_le }, b: { numero: nb, commentaire: vb.commentaire, cree_le: vb.cree_le }, differences: differ(va.contenu, vb.contenu) });
  });

  // Présentation pour les agents (convention llms.txt) : publique, sans donnée. L'adresse de l'instance remplace {{ORIGINE}}.
  app.get('/llms.txt', c => {
    const origine = site(c);
    return c.body(LLMS.replaceAll('{{ORIGINE}}', origine), 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  });
  // Guide des agents : lisible avec un jeton d'accès (ou une session ouverte sur le site), jamais sans.
  app.get('/agents.md', async c => {
    const u = await utilisateurCourant(c);
    if (!u) refus(401, 'Guide réservé : ajoutez l’en-tête « Authorization: Bearer » avec votre jeton d’accès.');
    if (!u.jeton && !u.a2f) refus(403, 'Double authentification requise.', { a2f: etapeA2f(u) });
    return c.body(GUIDE_AGENTS, 200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  });
  // Composer un diagramme à partir d'une liste de flux, d'un organigramme Mermaid, d'un dessin draw.io,
  // ou d'une description d'infrastructure : Docker Compose, Kubernetes, Nmap, Terraform.
  // Rien n'est enregistré : la réponse donne le contenu mis en page, à contrôler puis à enregistrer.
  app.post('/api/diagrammes/composer', async c => {
    await exiger(c);
    const b = await corps(c), nom = texte(b.nom, 'nom', { max: 120 });
    const sources = ['feuilles', 'mermaid', 'drawio', 'depot', ...Object.keys(INFRA.FORMATS)].filter(k => b[k] != null);
    if (sources.length !== 1) refus(400, 'Donnez une seule source : « feuilles », « mermaid », « drawio », « depot », « compose », « kubernetes », « nmap » ou « terraform ».');
    let feuilles, dessin = null, notes = [], positions = null;
    try {
      if (b.feuilles != null) {
        if (!Array.isArray(b.feuilles) || !b.feuilles.length || b.feuilles.length > 12 || b.feuilles.some(f => !f || typeof f.nom !== 'string' || !Array.isArray(f.lignes) || f.lignes.length > 5000 || f.lignes.some(l => !Array.isArray(l) || l.length > 40)))
          refus(400, '« feuilles » : une liste de { nom, lignes }, chaque ligne étant une liste de cases.');
        feuilles = b.feuilles.map(f => ({ nom: f.nom.slice(0, 60), lignes: f.lignes.map(l => l.map(x => x == null ? '' : String(x).slice(0, 500))) }));
      } else if (b.depot != null) {
        const fichiers = Array.isArray(b.depot) ? b.depot : b.depot.fichiers;
        if (!Array.isArray(fichiers) || !fichiers.length || fichiers.some(f => !f || typeof f.chemin !== 'string' || typeof f.texte !== 'string'))
          refus(400, '« depot » : une liste de { chemin, texte }, ou { fichiers: [...] }.');
        const lu = DEPOT.versFeuilles(fichiers);
        feuilles = lu.feuilles; notes = lu.notes; dessin = 'Dépôt de code';
      } else {
        if (typeof b[sources[0]] !== 'string') refus(400, '« ' + sources[0] + ' » doit être un texte.');
        const lu = INFRA.FORMATS[sources[0]] ? INFRA.versFeuilles(sources[0], b[sources[0]]) : sources[0] === 'mermaid' ? mermaidVersFeuilles(b.mermaid) : await drawioVersFeuilles(b.drawio);
        feuilles = lu.feuilles; notes = lu.notes; positions = lu.positions; dessin = INFRA.FORMATS[sources[0]] || (sources[0] === 'mermaid' ? 'Mermaid' : 'draw.io');
      }
      const { projet, rapport } = tableurVersProjet(feuilles, { nom, fichier: nom, dessin, notes, positions });
      const contenu = JSON.parse(JSON.stringify(projet, (k, v) => (k.startsWith('_') || typeof v === 'function' ? undefined : v)));
      delete contenu.slug; delete contenu.nom;
      const erreurs = erreursContenu(nom, contenu);
      return c.json({ nom, contenu, valide: erreurs.length === 0, erreurs: erreurs.slice(0, 50),
        rapport: { flux: rapport.flux, cartes: rapport.noeuds, liens: rapport.liens, couches: rapport.couches, simulations: rapport.simulations, equipements: rapport.serveurs, cables: rapport.cables, colonnes: rapport.colonnes, ignorees: rapport.ignorees, sansPort: rapport.sansPort, fusions: rapport.fusions, notes: rapport.notes } });
    } catch (x) { if (x instanceof Refus) throw x; refus(422, 'Source illisible : ' + String(x.message || x).slice(0, 300)); }
  });

  // ---------- En direct : qui est sur le diagramme, qui le modifie, qui vient d'enregistrer ----------
  // Un flux d'événements (SSE) par personne et par diagramme. L'état est gardé en mémoire : il vaut pour une seule machine.
  const salons = new Map();
  const presents = did => [...(salons.get(did) || new Map()).values()].map(x => ({ cid: x.cid, id: x.u.id, nom: x.u.nom, edition: x.edition }));
  const diffuser = (did, evenement, donnees) => { for (const x of (salons.get(did) || new Map()).values()) x.envoyer(evenement, donnees); if (evenement === 'version') prevenir(did, ['version.creee']); };
  app.get('/api/diagrammes/:id/direct', async c => {
    const u = await exigerPersonne(c), did = id(c);
    await diagramme(u, did);
    if ((salons.get(did) || new Map()).size >= 60) refus(429, 'Trop de personnes sur ce diagramme.');
    return streamSSE(c, async flux => {
      const cid = nouveauJeton().slice(0, 16), salon = salons.get(did) || salons.set(did, new Map()).get(did);
      let ouvert = true;
      const moi = { cid, u, edition: false, envoyer: (evenement, donnees) => { if (ouvert) flux.writeSSE({ event: evenement, data: JSON.stringify(donnees) }).catch(() => {}); } };
      const fin = new Promise(suite => flux.onAbort(suite));
      salon.set(cid, moi);
      moi.envoyer('bonjour', { cid });
      diffuser(did, 'presence', { presents: presents(did) });
      // Un signe de vie toutes les 25 s : les relais coupent les connexions muettes.
      const battement = setInterval(() => moi.envoyer('battement', {}), 25000);
      await fin;
      ouvert = false; clearInterval(battement);
      salon.delete(cid); if (!salon.size) salons.delete(did);
      diffuser(did, 'presence', { presents: presents(did) });
    });
  });
  // La personne dit si elle est en train de modifier (mode modification ouvert).
  app.post('/api/diagrammes/:id/direct/etat', async c => {
    const u = await exigerPersonne(c), did = id(c), b = await corps(c);
    const moi = (salons.get(did) || new Map()).get(String(b.cid || ''));
    if (!moi || moi.u.id !== u.id) refus(404, 'Introuvable.');
    moi.edition = b.edition === true;
    diffuser(did, 'presence', { presents: presents(did) });
    return c.body(null, 204);
  });

  // Renommer un diagramme : le contenu et les versions ne bougent pas.
  app.patch('/api/diagrammes/:id', async c => {
    const u = await exiger(c), did = id(c), { d } = await diagramme(u, did, 'editeur');
    const nom = texte((await corps(c)).nom, 'nom', { max: 120 });
    const [r] = await sql`update diagrammes set nom = ${nom} where id = ${did} returning id, projet_id, nom, type, position, version, maj_le`;
    await sql`update projets set maj_le = now() where id = ${d.projet_id}`;
    await journal(sql, u.id, d.projet_id, 'diagramme.renomme', { diagramme: did, avant: d.nom, nom });
    return c.json({ diagramme: r });
  });
  // Ordre des diagrammes d'un projet : la liste complète des identifiants, dans l'ordre voulu.
  app.put('/api/projets/:id/diagrammes/ordre', async c => {
    const u = await exiger(c), pid = id(c);
    await role(u, pid, 'editeur');
    const ordre = (await corps(c)).ordre;
    if (!Array.isArray(ordre) || ordre.length > 500 || ordre.some(x => !UUID.test(String(x)))) refus(400, 'Ordre invalide.');
    await sql.begin(async tx => {
      const actuels = (await tx`select id from diagrammes where projet_id = ${pid} for update`).map(x => x.id);
      const voulus = ordre.map(x => String(x).toLowerCase());
      if (voulus.length !== actuels.length || new Set(voulus).size !== voulus.length || voulus.some(x => !actuels.includes(x))) refus(409, 'La liste des diagrammes a changé. Rechargez la page.');
      for (let i = 0; i < voulus.length; i++) await tx`update diagrammes set position = ${i} where id = ${voulus[i]}`;
      await tx`update projets set maj_le = now() where id = ${pid}`;
    });
    await journal(sql, u.id, pid, 'diagramme.ordre', { nombre: ordre.length });
    return c.body(null, 204);
  });

  app.delete('/api/diagrammes/:id', async c => {
    const u = await exiger(c), did = id(c), { d } = await diagramme(u, did, 'editeur');
    await sql`delete from diagrammes where id = ${did}`;
    await journal(sql, u.id, d.projet_id, 'diagramme.supprime', { diagramme: did, nom: d.nom });
    diffuser(did, 'supprime', { auteur: u.nom, par: u.id });
    return c.body(null, 204);
  });

  app.get('/api/diagrammes/:id/versions', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const versions = await sql`select v.numero, v.commentaire, v.cree_le, u.nom as auteur from versions v left join utilisateurs u on u.id = v.auteur_id where v.diagramme_id = ${did} order by v.numero desc limit 200`;
    return c.json({ versions });
  });
  const numero = c => { const n = Number(c.req.param('n')); if (!Number.isInteger(n) || n < 1) refus(404, 'Introuvable.'); return n; };
  app.get('/api/diagrammes/:id/versions/:n', async c => {
    const u = await exiger(c), did = id(c); await diagramme(u, did);
    const [v] = await sql`select numero, contenu, commentaire, cree_le from versions where diagramme_id = ${did} and numero = ${numero(c)}`;
    return v ? c.json({ version: v }) : refus(404, 'Introuvable.');
  });
  // Restaurer une ancienne version crée une nouvelle version : l'historique n'est jamais réécrit.
  app.post('/api/diagrammes/:id/versions/:n/restaurer', async c => {
    const u = await exiger(c), did = id(c), n = numero(c); await diagramme(u, did, 'editeur');
    const maj = await sql.begin(async tx => {
      const [v] = await tx`select contenu from versions where diagramme_id = ${did} and numero = ${n}`;
      if (!v) refus(404, 'Introuvable.');
      const [r] = await tx`update diagrammes set contenu = ${tx.json(v.contenu)}, version = version + 1, maj_par = ${u.id}, maj_le = now() where id = ${did} returning id, projet_id, nom, type, position, version, maj_le`;
      await tx`insert into versions (diagramme_id, numero, contenu, auteur_id, commentaire) values (${did}, ${r.version}, ${tx.json(v.contenu)}, ${u.id}, ${'Restauration de la version ' + n})`;
      await quotaVolume(tx, did);
      return r;
    });
    diffuser(did, 'version', { version: maj.version, auteur: u.nom, par: u.id });
    return c.json({ diagramme: maj });
  });

  // ---------- Liens de partage publics : lecture seule, révocables, avec ou sans date de fin ----------
  app.post('/api/projets/:id/partages', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const [{ diffusion: mention }] = await sql`select diffusion from projets where id = ${pid}`;
    if (estRouge(mention)) refus(403, 'Projet TLP:RED : pas de lien de partage. Ajoutez la personne comme membre.');
    const b = await corps(c);
    let did = null, expire = null;
    if (b.diagrammeId != null) {
      if (!UUID.test(String(b.diagrammeId))) refus(400, 'Diagramme inconnu.');
      const [d] = await sql`select id from diagrammes where id = ${b.diagrammeId} and projet_id = ${pid}`;
      if (!d) refus(400, 'Diagramme inconnu dans ce projet.');
      did = d.id;
    }
    if (b.expireLe != null) { expire = new Date(b.expireLe); if (isNaN(expire) || expire <= new Date()) refus(400, 'Date de fin invalide ou passée.'); }
    // Simulation jouée à l'arrivée du visiteur : un diagramme que le lien montre, et une de ses simulations.
    let lectureDiag = null, lectureSim = null;
    if (b.lecture != null) {
      const l = b.lecture;
      if (!l || typeof l !== 'object' || !UUID.test(String(l.diagrammeId)) || typeof l.simulation !== 'string' || !l.simulation || l.simulation.length > 80) refus(400, 'Lecture automatique invalide.');
      if (did && String(l.diagrammeId).toLowerCase() !== did) refus(400, 'La simulation doit appartenir au diagramme que le lien montre.');
      const [d] = await sql`select id, contenu from diagrammes where id = ${l.diagrammeId} and projet_id = ${pid}`;
      if (!d || !d.contenu || !d.contenu.SCN || !Object.prototype.hasOwnProperty.call(d.contenu.SCN, l.simulation)) refus(400, 'Simulation inconnue dans ce diagramme.');
      lectureDiag = d.id; lectureSim = l.simulation;
    }
    // Mot de passe facultatif : le visiteur devra le saisir avant de voir quoi que ce soit.
    let mdp = null;
    if (b.motDePasse != null && b.motDePasse !== '') {
      if (typeof b.motDePasse !== 'string' || b.motDePasse.length < 6 || b.motDePasse.length > 200) refus(400, 'Mot de passe du lien : 6 caractères au moins.');
      mdp = await hacher(b.motDePasse);
    }
    const jeton = nouveauJeton();
    const [p] = await sql`insert into partages (jeton_hash, projet_id, diagramme_id, cree_par, expire_le, lecture_diagramme, lecture_simulation, mdp_hash) values (${empreinte(jeton)}, ${pid}, ${did}, ${u.id}, ${expire}, ${lectureDiag}, ${lectureSim}, ${mdp}) returning id, diagramme_id, expire_le, cree_le, lecture_diagramme, lecture_simulation, (mdp_hash is not null) as protege`;
    await journal(sql, u.id, pid, 'partage.cree', { partage: p.id, diagramme: did, lecture: lectureSim, protege: !!mdp });
    // Le jeton n'est montré qu'une fois : seule son empreinte est gardée.
    return c.json({ partage: { ...p, jeton, url: `${config.origine}/?partage=${jeton}` } }, 201);
  });
  app.get('/api/projets/:id/partages', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const partages = await sql`select p.id, p.diagramme_id, d.nom as diagramme, p.expire_le, p.revoque_le, p.cree_le, u.nom as auteur, (p.mdp_hash is not null) as protege,
        p.lecture_simulation, (l.contenu #>> array['SCN', p.lecture_simulation, 'name']) as lecture
      from partages p left join diagrammes d on d.id = p.diagramme_id left join diagrammes l on l.id = p.lecture_diagramme left join utilisateurs u on u.id = p.cree_par where p.projet_id = ${pid} order by p.cree_le desc`;
    return c.json({ partages });
  });
  // Mot de passe d'un lien : le fixer, le changer ou le retirer, sans changer le lien.
  app.patch('/api/partages/:id', async c => {
    const u = await exiger(c), sid = id(c), b = await corps(c);
    const [p] = await sql`select projet_id, revoque_le from partages where id = ${sid}`;
    if (!p) refus(404, 'Introuvable.');
    await role(u, p.projet_id, 'proprietaire');
    if (p.revoque_le) refus(409, 'Ce lien est révoqué.');
    if (!('motDePasse' in b)) refus(400, 'Rien à modifier.');
    let mdp = null;
    if (b.motDePasse != null && b.motDePasse !== '') {
      if (typeof b.motDePasse !== 'string' || b.motDePasse.length < 6 || b.motDePasse.length > 200) refus(400, 'Mot de passe du lien : 6 caractères au moins.');
      mdp = await hacher(b.motDePasse);
    }
    await sql`update partages set mdp_hash = ${mdp} where id = ${sid}`;
    await journal(sql, u.id, p.projet_id, 'partage.mot_de_passe', { partage: sid, protege: !!mdp });
    return c.json({ partage: { id: sid, protege: !!mdp } });
  });
  app.delete('/api/partages/:id', async c => {
    const u = await exiger(c), sid = id(c);
    const [p] = await sql`select projet_id from partages where id = ${sid}`;
    if (!p) refus(404, 'Introuvable.');
    await role(u, p.projet_id, 'proprietaire');
    await sql`update partages set revoque_le = coalesce(revoque_le, now()) where id = ${sid}`;
    await journal(sql, u.id, p.projet_id, 'partage.revoque', { partage: sid });
    return c.body(null, 204);
  });
  // Accès public par le lien : sans compte, lecture seule.
  // Lecture publique d'un lien. S'il a un mot de passe, GET répond 401 et le visiteur l'envoie par POST.
  async function lirePartage(c, motDePasse) {
    const jeton = c.req.param('jeton');
    if (!/^[A-Za-z0-9_-]{43}$/.test(jeton)) refus(404, 'Lien de partage invalide ou expiré.');
    const [p] = await sql`select s.id, s.projet_id, s.diagramme_id, s.lecture_diagramme, s.lecture_simulation, s.mdp_hash, pr.nom, pr.diffusion from partages s join projets pr on pr.id = s.projet_id
      where s.jeton_hash = ${empreinte(jeton)} and s.revoque_le is null and (s.expire_le is null or s.expire_le > now())`;
    // Un projet passé en TLP:RED coupe ses liens déjà distribués.
    if (!p || estRouge(p.diffusion)) refus(404, 'Lien de partage invalide ou expiré.');
    if (p.mdp_hash) {
      // Rien du projet n'est dit avant le bon mot de passe, pas même son nom.
      if (motDePasse === undefined) refus(401, 'Ce lien est protégé par un mot de passe.', { motDePasse: true });
      const cle = 'partage|' + p.id + '|' + (c.req.header('fly-client-ip') || (c.req.header('x-forwarded-for') || '').split(',')[0].trim() || 'local');
      if (essais.bloque(cle)) refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
      if (!(await verifier(String(motDePasse || ''), p.mdp_hash))) { essais.echec(cle); refus(401, 'Mot de passe incorrect.', { motDePasse: true }); }
      essais.succes(cle);
    }
    const diagrammes = await sql`select id, nom, type, contenu, maj_le from diagrammes
      where projet_id = ${p.projet_id} and (${p.diagramme_id}::uuid is null or id = ${p.diagramme_id}) order by position, cree_le`;
    // La lecture automatique ne vaut que si le diagramme et sa simulation existent encore.
    const cible = p.lecture_simulation && diagrammes.find(d => d.id === p.lecture_diagramme);
    const lecture = cible && cible.contenu && cible.contenu.SCN && cible.contenu.SCN[p.lecture_simulation] ? { diagramme: cible.id, simulation: p.lecture_simulation } : undefined;
    return c.json({ projet: { nom: p.nom, diffusion: p.diffusion }, diagrammes, lecture });
  }
  app.get('/api/partage/:jeton', c => lirePartage(c));
  app.post('/api/partage/:jeton', async c => lirePartage(c, String((await corps(c)).motDePasse || '')));

  // ---------- Journal du projet ----------
  app.get('/api/projets/:id/journal', async c => {
    const u = await exiger(c), pid = id(c); await role(u, pid, 'proprietaire');
    const journalP = await sql`select j.action, j.details, j.cree_le, u.nom as auteur from journal j left join utilisateurs u on u.id = j.utilisateur_id where j.projet_id = ${pid} order by j.cree_le desc limit 200`;
    return c.json({ journal: journalP });
  });

  // ---------- Avis des personnes connectées ----------
  const depotsAvis = limiteur({ max: 10, fenetreMs: 60 * 60 * 1000 });
  app.post('/api/avis', async c => {
    const u = await exigerPersonne(c), b = await corps(c);
    if (!['probleme', 'idee', 'autre'].includes(b.genre)) refus(400, 'Genre : « probleme », « idee » ou « autre ».');
    const t = texte(b.texte, 'texte', { min: 5, max: 2000 }), page = typeof b.page === 'string' ? b.page.slice(0, 200) : '';
    if (depotsAvis.bloque('avis|' + u.id)) refus(429, 'Trop d’avis en une heure. Réessayez plus tard, ou écrivez au support.');
    depotsAvis.echec('avis|' + u.id);
    const [a] = await sql`insert into avis (utilisateur_id, genre, texte, page, version_site) values (${u.id}, ${b.genre}, ${t}, ${page}, ${VERSION}) returning id, cree_le`;
    return c.json({ avis: a }, 201);
  });
  // Lecture et suivi : un administrateur, sur le site ou par un jeton à lui qui porte sur tous ses projets.
  const exigerLecteurAvis = async c => { const u = await exiger(c); if (u.jeton ? !(u.jeton.admin && !u.jeton.projet) : !u.admin) refus(403, 'Réservé aux administrateurs.'); return u; };
  app.get('/api/avis', async c => {
    await exigerLecteurAvis(c);
    const tous = c.req.query('etat') === 'tous';
    const avis = await sql`select a.id, a.genre, a.texte, a.page, a.version_site, a.cree_le, a.traite_le, a.note, u.nom as auteur from avis a left join utilisateurs u on u.id = a.utilisateur_id
      ${tous ? sql`` : sql`where a.traite_le is null`} order by a.cree_le desc limit 200`;
    const [{ n }] = await sql`select count(*)::int as n from avis where traite_le is null`;
    return c.json({ avis, ouverts: n });
  });
  app.patch('/api/avis/:id', async c => {
    const u = await exigerLecteurAvis(c), aid = id(c), b = await corps(c);
    if (typeof b.traite !== 'boolean') refus(400, 'Champ « traite » manquant.');
    const note = b.note === undefined ? null : parAgent(u, texte(b.note, 'note', { min: 0, max: 600, defaut: '' }));
    const [a] = await sql`update avis set traite_le = ${b.traite ? sql`coalesce(traite_le, now())` : null}, note = ${note === null ? sql`note` : note} where id = ${aid} returning id, traite_le, note`;
    if (!a) refus(404, 'Introuvable.');
    return c.json({ avis: a });
  });

  // ---------- Webhooks ----------
  prevenir = brancherWebhooks(app, { sql, config, reseau, aides: { refus, corps, exigerPersonne, role, journal, id } }).notifier;

  // ---------- Assistant du site ----------
  brancherAssistant(app, { sql, config, modele, aides: Object.assign(aidesAssistant, { refus, corps, exigerPersonne, exigerAdmin, journal, consommerAssistant, guide: GUIDE_AGENTS }) });

  // ---------- Connecteur MCP et autorisation OAuth ----------
  brancherMcp(app, { sql, config, aides: { refus, corps, journal, utilisateurParJeton, exigerPersonne, role, version: VERSION, guide: GUIDE_AGENTS } });

  return app;
}
