-- Projets TLP:RED : un jeton d'accès (ou un connecteur) ne les voit que si on le lui a accordé explicitement.
alter table jetons add column tlp_rouge boolean not null default false;
alter table oauth_codes add column tlp_rouge boolean not null default false;
