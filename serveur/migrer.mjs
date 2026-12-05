// Usage : DATABASE_URL=… node serveur/migrer.mjs
import { ouvrir, migrer } from './bd.mjs';
import { lireConfig } from './config.mjs';

const sql = ouvrir(lireConfig().baseDeDonnees);
const faites = await migrer(sql);
console.log(faites.length ? 'Migrations appliquées : ' + faites.join(', ') : 'Base à jour.');
await sql.end();
