// Envoi de courriels par SMTP, sans dépendance. Fait pour un compte Google avec un mot de passe d'application
// (smtp.gmail.com, port 465, TLS dès la connexion), mais vaut pour tout serveur SMTP qui accepte AUTH PLAIN.
// Sans identifiants, rien n'est envoyé : « actif » vaut false et le site s'en passe.
import tls from 'node:tls';
import net from 'node:net';

const b64 = t => Buffer.from(t, 'utf8').toString('base64');
const enTete = t => /^[\x20-\x7e]*$/.test(t) ? t : '=?UTF-8?B?' + b64(t) + '?=';
const ADRESSE = /^[^\s@<>]{1,64}@[^\s@<>]{1,255}$/;

// Le message, prêt à partir : texte brut, UTF-8, encodé en base64 (aucune ligne trop longue, aucun point à doubler).
export function composer({ de, nom = 'Atlas', a, sujet, texte }) {
  const corps = (b64(texte).match(/.{1,76}/g) || []).join('\r\n');
  return [`From: ${enTete(nom)} <${de}>`, `To: <${a}>`, `Subject: ${enTete(sujet)}`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@${de.split('@')[1]}>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', 'Auto-Submitted: auto-generated', '', corps, ''].join('\r\n');
}

// Un échange SMTP complet pour un message. Rejette avec la réponse du serveur si une étape est refusée.
function dialoguer(conf, a, message) {
  return new Promise((oui, non) => {
    const prise = conf.tls ? tls.connect({ host: conf.hote, port: conf.port, servername: conf.hote }) : net.connect({ host: conf.hote, port: conf.port });
    let tampon = '', fini = false;
    const etapes = [
      [220, () => 'EHLO atlas'],
      [250, () => 'AUTH PLAIN ' + b64('\u0000' + conf.utilisateur + '\u0000' + conf.motDePasse)],
      [235, () => `MAIL FROM:<${conf.expediteur}>`],
      [250, () => `RCPT TO:<${a}>`],
      [250, () => 'DATA'],
      [354, () => message + '.'],
      [250, () => 'QUIT'],
    ];
    const finir = erreur => { if (fini) return; fini = true; prise.destroy(); erreur ? non(erreur) : oui(); };
    prise.setTimeout(15000, () => finir(new Error('SMTP : délai dépassé.')));
    prise.on('error', e => finir(new Error('SMTP : ' + e.message)));
    prise.on('close', () => finir(new Error('SMTP : connexion fermée trop tôt.')));
    prise.on('data', d => {
      tampon += d.toString('utf8');
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) {
        const ligne = tampon.slice(0, i).replace(/\r$/, ''); tampon = tampon.slice(i + 1);
        if (/^\d{3}-/.test(ligne)) continue; // réponse sur plusieurs lignes : on attend la dernière
        const etape = etapes.shift();
        if (!etape) return finir();
        // Jamais le mot de passe dans un message d'erreur : on ne cite que la réponse du serveur.
        if (Number(ligne.slice(0, 3)) !== etape[0]) return finir(new Error('SMTP : ' + ligne.slice(0, 200)));
        prise.write(etape[1]() + '\r\n');
        if (!etapes.length) return finir();
      }
    });
  });
}

export function creerCourriel(conf = {}) {
  const actif = !!(conf.hote && conf.utilisateur && conf.motDePasse && ADRESSE.test(conf.expediteur || ''));
  return {
    actif,
    async envoyer({ a, sujet, texte }) {
      if (!actif) throw new Error('Envoi de courriels non configuré.');
      if (!ADRESSE.test(a)) throw new Error('Adresse du destinataire invalide.');
      await dialoguer(conf, a, composer({ de: conf.expediteur, a, sujet, texte }));
    },
  };
}
