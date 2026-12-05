-- Lien de partage : mot de passe facultatif (haché, jamais en clair).
alter table partages add column mdp_hash text;
