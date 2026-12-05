-- Jetons d'accès pour agents et scripts : créés par une personne connectée, bornés dans le temps, révocables.
-- Seule l'empreinte du jeton est stockée.
create table jetons (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  nom text not null,
  jeton_hash text not null unique,
  debut text not null,
  ecriture boolean not null default false,
  projet_id uuid references projets(id) on delete cascade,
  expire_le timestamptz not null,
  cree_le timestamptz not null default now(),
  dernier_usage_le timestamptz,
  revoque_le timestamptz
);
create index jetons_utilisateur on jetons(utilisateur_id);
