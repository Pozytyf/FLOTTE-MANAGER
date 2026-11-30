# Audit approfondi — sécurité, finances, GPS et synchronisation

Date : 30 novembre 2026  
Branche : `codex/hardening-2026-11-30`  
Périmètre : audit statique du code et des migrations présents sur la branche. Aucun changement de production ni déploiement de migration n'a été effectué.

> Les notes ci-dessous mesurent le niveau de maîtrise technique observé dans le dépôt, pas une certification de sécurité ni une preuve de fonctionnement en production. Les contrôles SQL et intégrations externes restent à exécuter sur un projet Supabase isolé.

## Tableau de notation provisoire

| Domaine | Note | État | Motif principal |
|---|---:|---|---|
| RLS et permissions multi-comptes | **4,5/10** | Risque élevé / modèle à clarifier | Isolation par propriétaire présente, mais rôle `admin` global et absence de modèle d'organisation/tenant |
| Paiements, abonnements, factures et finances | **6,0/10** | Base technique correcte, intégration non prouvée | Vérification CinetPay et RPC atomique, mais dérive possible entre migrations Drizzle/Supabase et contrôles de factures côté client |
| GPS, notifications, offline et performances | **6,0/10** | Améliorations appliquées, SQL non validé | Ingestion GPS et file offline structurées ; reprise des notifications défaillante et absence de tests de charge |
| **Moyenne indicative** | **5,5/10** | **Non validé pour production** | Les validations réelles en base et avec les fournisseurs sont bloquantes |

## 1. RLS et permissions multi-comptes — 4,0/10

### Points positifs observés
- Les premières tables métier (`profiles`, `vehicles`, `incomes`, `expenses`, `maintenance`, `drivers`, `shifts`) possèdent des politiques RLS fondées sur `auth.uid() = user_id`.
- Les insertions usuelles sont généralement limitées au propriétaire avec `WITH CHECK`.
- Les fichiers de documents utilisent un bucket privé et des chemins de stockage préfixés par l'identifiant utilisateur.
- Les données GPS sont liées à un propriétaire et les fonctions d'import vérifient l'accès au véhicule.
- Les opérations hors ligne réappliquent un filtre `user_id` sur UPDATE et DELETE et la file est séparée par compte.

### Risques et lacunes
1. **Privilège admin transversal.** Le type `app_role` ne définit que `admin` et `driver`. De nombreuses politiques autorisent `auth.uid() = user_id OR has_role(auth.uid(), 'admin')`. Un compte `admin` peut donc lire, modifier ou supprimer des données de tous les utilisateurs sur les tables concernées. Ce n'est pas une fuite entre utilisateurs ordinaires, mais cela ne constitue pas une isolation de flottes/organisations.
2. **Pas de tenant organisationnel visible.** Le schéma examiné repose principalement sur `user_id`; aucun modèle général `organization_id` / appartenance / rôle par organisation n'a été trouvé. Un gestionnaire de flotte ne peut donc pas être distingué proprement d'un administrateur plateforme.
3. **Gestion des rôles très privilégiée.** Les politiques permettent à un admin de créer, modifier et supprimer les rôles. Il faut définir un processus d'attribution audité et vérifier qu'aucun compte de gestion de flotte ne reçoit le rôle global par erreur.
4. **Tables annexes à couvrir dans la matrice RLS.** Factures, documents, GPS, abonnements, paiements, dépenses récurrentes, préférences et journaux de notifications utilisent des politiques distinctes. Il faut vérifier chaque table, vue, fonction SECURITY DEFINER et objet Storage, y compris les droits SQL GRANT.
5. **État d'écran non systématiquement isolé.** L'audit a trouvé des pages personnelles (notamment factures, shifts, maintenance et paramètres) dont les états locaux peuvent survivre à un changement de compte pendant le chargement. Le filtrage RLS protège les nouvelles requêtes, mais ne masque pas automatiquement les données déjà présentes en mémoire. Les pages Factures, Paramètres, Shifts et Maintenance ont été durcies contre les changements de compte ; les parcours financiers serveur restent à valider.
6. **Tests d'isolation manquants.** Aucun test automatisé exécuté contre une base réelle n'a démontré les scénarios utilisateur A / utilisateur B / admin plateforme / gestionnaire de flotte.

### Décision
Ne pas remplacer globalement les politiques admin avant de définir les rôles et les frontières métier attendues. La correction sûre est de formaliser le modèle d'organisation et les rôles, puis de migrer les tables et RPC par lot, avec des tests négatifs A-vers-B.

### Tests requis
- A ne lit, ne modifie ni ne supprime aucune ligne de B.
- A ne peut pas rattacher une ligne à B en changeant `user_id`.
- Le rôle driver ne peut ni attribuer un rôle ni appeler une RPC administrative.
- Un gestionnaire de flotte ne voit que les membres et véhicules de son organisation.
- Seul l'admin plateforme dispose du périmètre global, avec journalisation des accès privilégiés.
- Les chemins Storage ne permettent aucun accès croisé.

## 2. Paiements, abonnements, factures et finances — 6,0/10

### Points positifs observés
- Le checkout exige un utilisateur authentifié, valide le forfait et la durée, calcule le prix côté serveur et crée une transaction en attente.
- Le webhook ne fait pas confiance au statut transmis par le navigateur ou le webhook : il interroge CinetPay et compare le montant exact.
- `process_cinetpay_payment` verrouille la transaction, sérialise les règlements d'un utilisateur et active l'abonnement dans la même transaction SQL. Les accès à cette RPC sont réservés à `service_role`.
- Le démarrage et la clôture de shift ont des RPC atomiques avec verrouillage et contrôles de propriété dans les migrations de durcissement.
- Les index uniques sur `shift_id` visent à empêcher la création répétée de recettes/dépenses à la clôture.

### Risques et lacunes
1. **Deux chaînes de migrations.** Les tables `subscriptions`, `subscription_payments`, `notification_log` et plusieurs tables GPS sont définies dans `drizzle/migrations`, alors que les RPC de paiement et de shifts durcies sont dans `supabase/migrations`. Le dépôt ne documente pas un ordre de déploiement unique. La RPC de paiement dépend de tables créées dans l'autre chaîne : il faut prouver que les deux chaînes sont appliquées dans le bon ordre sur un environnement vierge.
2. **Checkout non idempotent.** Des clics répétés peuvent créer plusieurs transactions en attente pour le même utilisateur/forfait. Une panne du fournisseur après l'insertion laisse une ligne `pending`; l'appel HTTP n'a pas de délai d'expiration explicite.
3. **Factures validées côté navigateur.** Les totaux, taxes et lignes sont calculés dans le frontend. Aucune contrainte ou RPC serveur examinée ne garantit que `subtotal`, `tax_amount`, `total`, le taux de taxe ou les quantités correspondent aux lignes JSON. L'API peut donc recevoir des totaux incohérents si un client modifie directement la requête.
4. **Numérotation facture.** La migration examinée ne rend pas `invoice_number` unique par utilisateur/organisation et ne garantit pas l'absence de doublons concurrents.
5. **Dérive de définition de RPC.** Une ancienne implémentation de `close_shift` existe dans Drizzle et une version plus récente dans Supabase migrations. Il faut confirmer la version réellement installée et supprimer l'ambiguïté des sources de vérité.
6. **Pas de test transactionnel réel.** L'idempotence, les courses concurrentes, les rollbacks, les erreurs fournisseur et les remboursements/annulations n'ont pas été validés sur une base et un compte CinetPay de test.

### Décision
Conserver les vérifications CinetPay et les RPC atomiques existantes. Avant toute mise en production : unifier la stratégie de migrations, ajouter une clé d'idempotence de checkout, imposer les calculs de facture côté serveur et tester les scénarios de concurrence et d'échec.

### Tests requis
- Paiement accepté avec montant exact ; montant erroné ; transaction inconnue ; refus ; notification répétée.
- Deux webhooks simultanés pour une même transaction et deux paiements simultanés d'un même utilisateur.
- Panne CinetPay après création locale, timeout, reprise et expiration des transactions en attente.
- Création/modification de facture avec valeurs falsifiées, arrondis, taux limites et numéros concurrents.
- Clôture de shift concurrente, rollback si une écriture recette/dépense échoue, propriétaire différent et véhicule incohérent.

## 3. GPS, notifications, synchronisation hors ligne et performances — 5,5/10

### Points positifs observés
- L'ingestion Teltonika est POST-only, protégée par un secret serveur, limitée en taille, vérifie l'IMEI actif et passe par une RPC avec déduplication par hash.
- Les coordonnées et vitesses sont contrôlées côté serveur ; l'import met à jour les points, l'odomètre et l'état du tracker dans une transaction.
- Les imports GPS ont des limites de points et des index sur véhicule/temps ; l'interface limite les historiques chargés.
- La file offline est isolée par utilisateur, réessaie avec backoff exponentiel, bloque les opérations suivantes sur le même enregistrement après échec et vérifie le compte courant avant chaque opération.
- Le cache local est scindé par utilisateur et les réponses tardives de l'ancien compte ne sont plus affichées.

### Risques et lacunes
1. **Bug de reprise des notifications confirmé par lecture du code.** `deliver()` insère une ligne `notification_log` au statut `sent` avant l'envoi externe. En cas d'échec, elle passe à `failed`. Lors d'une nouvelle tentative, l'upsert utilise `ignoreDuplicates: true` : la ligne existante n'est pas reprise et la notification est classée `already_sent`. Une notification échouée ne sera donc pas retentée par ce chemin.
2. **Erreurs de lecture ignorées dans le traitement quotidien.** Les erreurs des requêtes véhicules, documents, dépenses récurrentes, recettes et maintenances ne sont pas toutes contrôlées avant de calculer les notifications. Une panne partielle peut produire des rappels faux ou manquer des rappels.
3. **Notifications navigateur non isolées par compte.** `usePushNotifications` utilise une clé de cooldown localStorage et un `hasNotified` qui ne sont pas associés à l'identifiant utilisateur. Le changement de compte dans une même session peut empêcher le second compte de recevoir ses alertes.
4. **Sécurité SQL GPS à harmoniser.** Les fonctions GPS définies dans les migrations Drizzle utilisent `search_path = public, pg_temp`, moins strict que `pg_catalog, public, pg_temp` utilisé dans les migrations de durcissement récentes.
5. **Index GPS à optimiser.** Les lectures de points filtrent par `vehicle_id` et `import_id`, puis trient par `recorded_at`. L'index composite correspondant n'est pas visible dans les migrations consultées.
6. **Absence de tests de charge.** Les plafonds de 2 000 points affichés et de 10 000 points importés ne remplacent pas un test sur plusieurs centaines de véhicules, les requêtes simultanées, la croissance de l'historique et la taille du stockage.
7. **Observabilité insuffisante.** Il faut suivre l'âge du dernier point GPS, les retards d'ingestion, le taux d'échec des notifications, le nombre de retries et la profondeur de la file offline.

### Corrections appliquées sur la branche après cet audit
- Pages Shifts : filtrage explicite des lectures par `user_id`, effacement des données et formulaires lors du changement de compte, rejet des réponses tardives, filtrage propriétaire sur les mises à jour et suppressions.
- Pages Maintenance : séparation des chargements par version de requête, effacement des historiques/véhicules/formulaires lors du changement de compte et filtrage `user_id` sur les modifications de maintenance et de véhicule.
- Factures : validation frontend des quantités strictement positives, prix unitaires non négatifs et taux de taxe compris entre 0 et 100 ; filtrage propriétaire explicite sur UPDATE et DELETE.
- Ajout de `drizzle/migrations/0009_retryable_notification_delivery.sql` : états `pending/sent/failed`, compteur de tentatives et fonction SQL de claim atomique avec bail expirant. Les lignes en échec peuvent être reprises ; les workers concurrents ne doivent pas réclamer une livraison encore active.
- `send-notifications/index.ts` utilise désormais cette fonction de claim, enregistre le succès après l'envoi, journalise les erreurs de persistance et applique un timeout de 15 secondes aux fournisseurs email et WhatsApp.
- Le traitement quotidien abandonne le compte si une des cinq lectures de données échoue, au lieu de fabriquer des alertes à partir d'un instantané incomplet.
- `usePushNotifications` associe maintenant le cooldown au compte connecté, évitant qu'un compte bloque les alertes du suivant dans le même navigateur.

**Limite importante :** la migration 0009 appartient à la chaîne Drizzle qui crée déjà `notification_log`. Elle n'a pas été exécutée sur une base réelle. Le déploiement de la nouvelle fonction Edge doit attendre la confirmation que cette migration est bien appliquée dans l'environnement cible.

### Décision
Priorité immédiate à la reprise fiable des notifications (claim atomique avec statut/lease/attempts), au contrôle strict des erreurs du traitement quotidien et à l'isolation des cooldowns navigateur par utilisateur. Pour GPS, ajouter l'index composite après mesure et tester l'import continu avec doublons, retards et lots hors ordre.

### Tests requis
- Notification envoyée, échec fournisseur, retry, deux workers concurrents, reprise d'un lease expiré et déduplication par canal.
- Échec d'une seule requête quotidienne : aucun rappel fondé sur un jeu de données incomplet.
- Changement de compte sans notification croisée ni blocage de cooldown.
- Import GPS dupliqué, hors ordre, coordonnées invalides, saut de vitesse, lots concurrents et reprise après interruption.
- Synchronisation offline : changement de compte pendant l'envoi, perte réseau, conflit RLS, doublon d'insert et reprise après backoff.
- Tests de charge sur 100, 500 et 1 000 véhicules avec historique GPS croissant.

## État des validations

- La CI applicative et le contrôle TypeScript Deno ont été verts sur le commit de code précédent `d5e9839`.
- Le commit suivant ne modifiait que la documentation ; son exécution CI doit être confirmée.
- Les migrations SQL, politiques RLS, transactions, paiements CinetPay et ingestion GPS n'ont pas été exécutés sur une base Supabase de test accessible.
- Aucun changement n'a été appliqué à la production. La PR doit rester en brouillon jusqu'à validation de ces points.

## Plan d'action suivant

1. Clarifier le modèle de tenant et la séparation admin plateforme / gestionnaire de flotte / conducteur ; construire une matrice RLS exhaustive.
2. Unifier et ordonner les migrations Drizzle et Supabase, puis ajouter des tests SQL d'isolation et de transactions.
3. Corriger la machine d'état des notifications et les erreurs silencieuses ; isoler les cooldowns par compte.
4. Sécuriser la création des factures côté serveur et rendre le checkout idempotent.
5. Ajouter les index GPS nécessaires après mesure et exécuter les tests de charge.
