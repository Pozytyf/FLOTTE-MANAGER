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


## Phase 2 — parcours métier et confidentialité des sessions (30/11/2026)

### Corrections livrées dans la branche
- [x] Cache de lecture : masquer synchroniquement les données d'un ancien compte pendant un changement de session.
- [x] File hors ligne : ajouter le filtre `user_id` aux opérations UPDATE et DELETE, en plus de l'identifiant de ligne.
- [x] Démonstration : sérialiser la rotation du mot de passe partagé avec un verrou SQL à bail expirant.
- [x] Démonstration : vérifier les erreurs de chaque opération de réinitialisation et d'insertion des données d'exemple ; ne pas déclarer la remise à zéro réussie si une étape échoue.
- [x] Démarrage de shift : transaction SQL unique pour créer le shift et actualiser le kilométrage ; véhicule strictement limité au propriétaire authentifié ; refus d'un kilométrage inférieur à l'odomètre.
- [x] Clôture de shift : fonction SECURITY DEFINER avec vérification explicite du propriétaire et du rôle administrateur avant les écritures financières contrôlées.
- [x] CinetPay : retirer l'en-tête Origin fourni par l'appelant de la liste de confiance des URL de retour ; autoriser uniquement des origines exactes configurées.
- [x] Alertes : respecter un seuil documentaire explicitement égal à zéro jour ; isoler l'état des alertes par compte et afficher les erreurs de chargement.
- [x] Tableau de bord : purger les états visibles au changement de compte et ignorer les réponses réseau obsolètes.
- [x] Durcir le search_path des RPC SECURITY DEFINER ajoutées.

### Validation
- Les tests unitaires couvrent le cache multi-compte, la file hors ligne, les seuils d'alerte et la validation des URL de retour.
- Le pipeline GitHub complet est vert sur le commit `d5e98391172a0b978ba5a90ed7cfca8748ada855` : installation Bun verrouillée, vérification Deno de toutes les Edge Functions, typecheck frontend, lint, tests unitaires et build.
- Les migrations ne sont pas appliquées à une base Supabase : l'accès au projet configuré demeure refusé. Aucune modification distante ou de production n'a été exécutée.

### Gates restant obligatoires
- [ ] Exécuter les migrations sur une base Supabase de test vierge et sur une copie de mise à niveau.
- [ ] Tests SQL d'autorisation (compte A / compte B / administrateur), concurrence et rollback pour `start_shift`, `close_shift`, paiement et compte démo.
- [ ] Vérifier les schémas/contraintes réels de toutes les tables concernées avant déploiement.
- [ ] Tests end-to-end des paiements et notifications avec comptes de test et identifiants dédiés.
