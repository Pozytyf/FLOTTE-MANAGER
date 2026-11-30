# FLOTTE-MANAGER — plan de remédiation qualité / sécurité

## Règles de pilotage
- Toutes les modifications sont développées sur une branche dédiée, jamais directement sur `main`.
- Une tâche ne passe à « terminée » qu'après revue du code, tests ciblés, lint, vérification TypeScript et build.
- Les changements de schéma SQL doivent être versionnés, relus, puis appliqués à une base de test avant toute production.
- Aucun secret, jeton, clé de service ou donnée client ne doit être ajouté au dépôt.
- Les dépendances externes et comptes de production ne sont pas déclarés opérationnels sans test réel de bout en bout.

## Lots
1. Authentification, rôles, autorisations et isolation multi-comptes.
2. Migrations PostgreSQL, contraintes, fonctions transactionnelles et politiques RLS.
3. Paiements CinetPay, webhooks, idempotence, abonnements et rapprochements.
4. GPS, Teltonika, validation des messages, anti-rejeu et surveillance des imports.
5. Mode hors ligne, cloisonnement du cache et reprise idempotente des opérations.
6. Exactitude des calculs de recettes, coûts, marges, kilométrage et facturation.
7. Parcours UX, accessibilité, robustesse mobile et performances.
8. Tests, CI, observabilité, sauvegardes, procédures de restauration et documentation.

## Critères de sortie
- Tests unitaires et d'intégration pertinents verts.
- Lint, typecheck et build verts.
- Tests d'autorisation négatifs (compte A ne lit/modifie jamais les données du compte B).
- Tests de concurrence et d'idempotence pour les écritures financières.
- Migrations appliquées sur une base de test propre et sur une copie de mise à niveau.
- Tests de parcours réels pour les intégrations, avec environnements et identifiants dédiés.
- Aucun défaut critique ou élevé ouvert. Les limites non testables en local sont documentées et restent explicitement non validées.

## État initial
- Branche de travail : `codex/hardening-2026-11-30`.
- Premier correctif : résolution des rôles en mode fermé en cas d'erreur / valeur inconnue, avec tests unitaires.
- Scripts `test` et `typecheck` ajoutés.
- CI GitHub ajoutée pour typecheck, lint, tests et build.
- Les lots suivants restent à auditer et corriger ; aucune mise en production n'est autorisée sur la seule base d'une compilation.
