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
