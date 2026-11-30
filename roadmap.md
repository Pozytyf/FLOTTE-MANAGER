# Roadmap

- [x] Envoyer tout le projet (code + config) vers https://github.com/Pozytyf/vtc-manager avec un jeton d'accès fine-grained

## Mission audit & validation (doc MISSION_AUDIT_CORRECTIONS_ET_VALIDATION)
- [ ] P1 Secrets / .env / .gitignore / .env.example / erreur explicite si variable manquante
- [ ] P2 Sync hors ligne (useOfflineCache) : contrôle {error}, isolation userId, tests
- [ ] P3 Clôture shift : RPC atomique (migration validée par l'utilisateur le 01/11)
- [ ] P4 Rôles : protection des routes admin, vérif RLS
- [ ] P5 Alertes : seuils réels + push_enabled respecté, tests
- [ ] P6 Cache PWA : ne plus mettre en cache les réponses privées, purge à la déconnexion
- [ ] P7 CSV : neutralisation des formules, tests
- [ ] P8 Auth : navigation pendant le rendu
- [ ] P9 Cohérence schéma / dépendances
- [ ] P10 Typage lié aux corrections
- [ ] Rapport final

## Nouvelles demandes (01/11)
- [ ] Factures Côte d'Ivoire : FCFA au lieu de €, remplacer SIRET par RCCM / NCC (compte contribuable)
- [ ] Dépenses récurrentes : enregistrement automatique des charges périodiques + coût mensuel prévu

## Nouvelles demandes (02/11)
- [ ] Rappels au tableau de bord : dépenses récurrentes à venir
- [ ] Notifications WhatsApp (numéro par utilisateur, bouton Connecter) — envois actifs quand le numéro WhatsApp Business sera connecté
- [ ] Notifications e-mail via le Gmail connecté
- [ ] Types : recette enregistrée, rappel de versement, versement en retard, expiration documents, assurance J-7, visite J-7, vidange

## Nouvelles demandes (30/11)
- [x] Historique GPS : import CSV/GPX, calcul des distances, kilométrage et alertes d'entretien
- [x] Teltonika FMB150 : association IMEI/véhicule, passerelle de réception et calcul continu des distances
- [ ] Installation FMB150 : faire vérifier par l’installateur la SIM/APN, le serveur de réception TCP et la transmission HTTPS sécurisée


## Remise à niveau CTO (30/11/2026)
- [x] Créer une branche de travail isolée pour les corrections.
- [x] Rendre la résolution du rôle fail-closed et ignorer les réponses obsolètes.
- [x] Ajouter des tests unitaires sur la résolution des rôles.
- [x] Ajouter les scripts `test` et `typecheck`.
- [x] Ajouter une CI de validation (typecheck, lint, tests, build).
- [ ] Sécuriser et rendre atomique le traitement des paiements CinetPay.
- [ ] Vérifier les autorisations SQL et l'isolation des comptes.
- [ ] Durcir le compte démo et ses protections anti-abus.
- [ ] Tester les synchronisations hors ligne, conflits et changements de compte.
- [ ] Auditer calculs financiers, GPS, alertes et parcours métier.
- [ ] Exécuter les validations complètes sur base de test et environnement déployé.

## Remédiation CTO — phase 1 (30/11/2026)
- [x] Branche dédiée et stratégie de livraison documentée.
- [x] Résolution des rôles en mode fermé, sans réutilisation du rôle de l'ancien compte.
- [x] Tests de non-régression sur les rôles.
- [x] Validation stricte des montants et identifiants CinetPay, avec tests.
- [x] Traitement atomique paiement + abonnement par RPC SQL idempotente.
- [x] Vérification du propriétaire du shift et du véhicule dans la clôture ; écritures comptables conservant le propriétaire initial.
- [x] CI GitHub : installation Bun verrouillée, typecheck, lint, tests et build.
- [x] Corriger les erreurs de typage préexistantes détectées par la CI.
- [ ] Appliquer et valider les migrations sur une base Supabase de test puis production.
- [ ] Auditer et tester l'isolation réelle entre comptes et la portée du rôle administrateur global.
- [ ] Durcir l'endpoint de démonstration (anti-abus, concurrence et gestion du compte partagé).
- [ ] Vérifier la synchronisation hors ligne et les conflits sur plusieurs sessions.
- [ ] Auditer les calculs de rentabilité, exports, facturation et alertes avec jeux de données métier.
- [ ] Tests end-to-end sur les flux réels et les intégrations avant déclaration de disponibilité.

## Phase 1 — validation complémentaire (30/11/2026)
- [x] Tests de la file hors ligne : isolation utilisateur, arrêt lors d'un changement de compte, backoff, doublons d'insertion et protection du propriétaire.
- [x] Limitation persistante de l'endpoint public demo-login (30 appels / 10 minutes / adresse hachée).
- [x] Dernière CI verte : installation Bun, TypeScript, ESLint, tests unitaires et build de production.
- [ ] Validation SQL sur un environnement Supabase de développement.
- [ ] Déploiement contrôlé des migrations et Edge Functions après validation sur l'environnement de test.
- [ ] Revue RLS complète avec deux comptes réels et tests négatifs d'accès croisé.

**Blocage externe identifié :** le projet configuré dans `supabase/config.toml` (`ebvvlyjbvkuqqztqqyty`) renvoie un refus d'autorisation via la connexion Supabase disponible. Aucune migration ni Edge Function n'a été déployée sur un environnement distant.


## Remédiation CTO — phase 2 (30/11/2026)
- [x] Protéger le cache de lecture et les alertes contre l'affichage de données du compte précédent.
- [x] Filtrer les synchronisations hors ligne UPDATE/DELETE par propriétaire.
- [x] Sérialiser les connexions au compte démo et vérifier les erreurs de réinitialisation.
- [x] Rendre le démarrage de shift atomique avec mise à jour du kilométrage.
- [x] Durcir les URL de retour CinetPay contre les origines arbitraires.
- [x] Corriger le seuil d'alerte documentaire à zéro jour et afficher les échecs de chargement.
- [ ] Appliquer et tester les migrations SQL sur Supabase de développement.
- [ ] Vérifier l'isolation réelle entre comptes, les droits admin et les flux d'intégration.
