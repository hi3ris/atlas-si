import postgres from 'postgres';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dossier = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

export function ouvrir(url, options = {}) {
  if (!url) throw new Error('DATABASE_URL manquant');
  return postgres(url, { max: 10, onnotice: () => {}, ...options });
}

// Applique dans l'ordre les fichiers serveur/migrations/*.sql pas encore appliqués, chacun dans une transaction.
export async function migrer(sql) {
  await sql`create table if not exists migrations (nom text primary key, appliquee_le timestamptz not null default now())`;
  const faites = new Set((await sql`select nom from migrations`).map(r => r.nom));
  const appliquees = [];
  for (const f of readdirSync(dossier).filter(f => f.endsWith('.sql')).sort()) {
    if (faites.has(f)) continue;
    await sql.begin(async tx => {
      await tx.unsafe(readFileSync(join(dossier, f), 'utf8'));
      await tx`insert into migrations (nom) values (${f})`;
    });
    appliquees.push(f);
  }
  return appliquees;
}
