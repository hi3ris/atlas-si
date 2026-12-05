-- Durée de validité d'un compte : passé cette date, le compte ne peut plus se connecter (ses projets restent).
alter table utilisateurs add column expire_le timestamptz;
