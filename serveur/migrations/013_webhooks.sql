-- Webhooks d'un projet : Atlas prévient une adresse quand il s'y passe quelque chose.
-- Le message porte un événement et un lien, jamais le contenu d'un diagramme. Le secret de signature est chiffré.
create table webhooks (
  id uuid primary key default gen_random_uuid(),
  projet_id uuid not null references projets(id) on delete cascade,
  url text not null,
  secret_chiffre text not null,
  evenements text[] not null,
  actif boolean not null default true,
  cree_par uuid references utilisateurs(id) on delete set null,
  cree_le timestamptz not null default now(),
  dernier_le timestamptz,
  dernier_statut integer,
  dernier_message text not null default ''
);
create index webhooks_projet on webhooks(projet_id);
