-- Avis laissés par les personnes connectées : un problème, une idée, autre chose.
-- Un administrateur (ou un agent agissant pour lui) les lit, puis les marque traités avec une note.
create table avis (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid references utilisateurs(id) on delete set null,
  genre text not null check (genre in ('probleme', 'idee', 'autre')),
  texte text not null,
  page text not null default '',
  version_site text not null default '',
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  note text not null default ''
);
create index avis_ouverts on avis(cree_le) where traite_le is null;
