# Une page d'un autre hôte

Une page fictive (marque fictive Grenat Papeterie, déjà employée par `fixtures/app-fictive/`) qui n'est pas le site de la démonstration : une feuille à elle (`/feuilles/site.css`) et un bandeau de consentement à elle (`.consentement`). Elle sert de piège à D107 : jouée avec les sources d'Orbe Café (`fixtures/marque-demo/sources.json`), aucune règle ne reconnaît sa feuille, et le bandeau fictif déclaré (`.tiers-cookies`) n'est sur aucune de ses pages. Son propre bandeau entre alors dans la mesure.

Servie par `startFixtureServers({ root })` (`test/helpers/serveur.js`), sur une autre origine que le site fictif.
