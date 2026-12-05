-- Dérive : ce que le terrain montre et que le schéma ne dit pas.
-- Un script dépose régulièrement un export de journaux (ou de règles) ; Atlas garde le résultat de chaque comparaison, jamais le fichier.
create table derives (
  id uuid primary key default gen_random_uuid(),
  diagramme_id uuid not null references diagrammes(id) on delete cascade,
  depose_par uuid references utilisateurs(id) on delete set null,
  origine text,
  source text not null check (source in ('journaux', 'parefeu')),
  version integer not null,
  lignes integer not null,
  derive boolean not null,
  signature text not null,
  resume jsonb not null,
  ecarts jsonb not null,
  cree_le timestamptz not null default now()
);
create index derives_diagramme on derives(diagramme_id, cree_le desc);
