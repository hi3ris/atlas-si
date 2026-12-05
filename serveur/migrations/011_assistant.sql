-- Réglages de l'instance, posés par un administrateur (ici : l'assistant). Une clé d'API n'y est jamais écrite en clair.
create table reglages (
  cle text primary key,
  valeur jsonb not null,
  maj_le timestamptz not null default now()
);

-- Jeton interne : créé par le serveur pour le temps d'une réponse de l'assistant, jamais montré, absent des listes.
alter table jetons add column interne boolean not null default false;
