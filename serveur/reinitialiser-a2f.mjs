// Remet à zéro la double authentification d'un compte, depuis le serveur.
// À utiliser quand le seul administrateur a perdu son téléphone et ses codes de secours.
// Usage : DATABASE_URL=… node serveur/reinitialiser-a2f.mjs adresse@exemple.org
import { ouvrir } from './bd.mjs';
import { lireConfig } from './config.mjs';

const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email) { console.error('Usage : node serveur/reinitialiser-a2f.mjs adresse@exemple.org'); process.exit(2); }
const sql = ouvrir(lireConfig().baseDeDonnees);
try {
  const fait = await sql.begin(async tx => {
    const [u] = await tx`update utilisateurs set a2f_secret = null, a2f_active_le = null, a2f_dernier_pas = 0 where email = ${email} returning id`;
    if (!u) return false;
    await tx`delete from codes_secours where utilisateur_id = ${u.id}`;
    await tx`delete from sessions where utilisateur_id = ${u.id}`;
    await tx`insert into journal (utilisateur_id, projet_id, action, details) values (${u.id}, null, 'a2f.reinitialisee', ${tx.json({ email, par: 'ligne de commande' })})`;
    return true;
  });
  console.log(fait ? `Double authentification remise à zéro pour ${email}. Ses sessions sont fermées ; elle sera configurée de nouveau à la prochaine connexion.` : `Aucun compte ${email}.`);
  process.exitCode = fait ? 0 : 1;
} finally { await sql.end(); }
